import { expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { prepareRiderShadows, RideShadows, sunTarget, useDepthClear } from './ride-shadows'
import { clipBatch } from '../../../packages/terrae-worlds/src/shared-scene/tour-visibility'

it('keeps stable shadow variants and leaves cutouts, custom depth and ordinary draws untouched', () => {
  const cache = new RideShadows()
  const make = () => {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial(), 12)
    m.castShadow = true
    return m
  }
  const a = make(),
    b = make(),
    c = make(),
    d = make(),
    e = make()
  const custom = (d.customDepthMaterial = new THREE.MeshDepthMaterial())
  b.setColorAt(0, new THREE.Color('gold'))
  e.material.alphaTest = 0.2
  for (const m of [a, b, c, d, e]) cache.prepare(m)
  expect(a.customDepthMaterial).toBeInstanceOf(THREE.MeshDepthMaterial)
  expect(a.customDepthMaterial).toBe(c.customDepthMaterial)
  expect(b.customDepthMaterial).not.toBe(a.customDepthMaterial)
  expect(d.customDepthMaterial).toBe(custom)
  expect(e.customDepthMaterial).toBeUndefined()
  const done = vi.fn()
  for (const m of [a, b, d]) m.customDepthMaterial!.addEventListener('dispose', done)
  cache.dispose()
  expect(done).toHaveBeenCalledTimes(2)
})

it('preserves both windings for matched outlines and leaves offset outlines independent', () => {
  const root = new THREE.Group()
  const add = (offset: number) => {
    const part = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial())
    const ink = new THREE.Mesh(part.geometry, new THREE.MeshBasicMaterial({ side: THREE.BackSide }))
    ink.position.x = offset
    root.add(part)
    part.add(ink)
    return { part, ink }
  }
  const a = add(0),
    b = add(0.1)
  prepareRiderShadows(root)
  expect(a.ink.visible).toBe(true)
  expect(a.ink.userData.caster).toBe(false)
  expect(b.ink.userData.caster).toBe(true)
  const depth = new THREE.MeshDepthMaterial()
  a.part.onBeforeShadow(null!, null!, null!, null!, a.part.geometry, depth, null!)
  expect(depth.side).toBe(THREE.DoubleSide)
  expect(a.part.material.side).toBe(THREE.FrontSide)
  expect(a.ink.material.side).toBe(THREE.BackSide)
})

it('matches individual visibility tests in original order across grouped runs, light views and seeks', () => {
  const source = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial(), 257)
  source.userData.caster = true
  const boxes: THREE.Box3[] = []
  for (let i = 0; i < source.count; i++) {
    const x = i * 28 - 3400
    source.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, 0))
    source.setColorAt(i, new THREE.Color())
    boxes.push(new THREE.Box3(new THREE.Vector3(x - 2.1, -2.1, -2.1), new THREE.Vector3(x + 2.1, 2.1, 2.1)))
  }
  const sun = new THREE.Frustum()
  const receiver = { intersectsBox: (b: THREE.Box3) => b.min.x < 190 }
  clipBatch(source, sun, receiver)
  const [main, depth] = source.children as THREE.InstancedMesh[]
  const camera = new THREE.OrthographicCamera(-580, 580, 80, -80, 0.1, 800)
  for (const dx of [0, 5, 0]) {
    source.position.x = dx
    source.updateMatrixWorld()
    for (const x of [0, -2800, 0, 2980, 340, -800, 3500, 10000]) {
      camera.position.set(x, 0, 100)
      camera.updateMatrixWorld()
      for (const draw of [main, depth]) {
        const v = draw === main ? new THREE.Frustum() : sun
        v.setFromProjectionMatrix(camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse))
        const expected = boxes.flatMap((b, i) => {
          const w = b.clone().applyMatrix4(draw.matrixWorld)
          return v.intersectsBox(w) && (draw === main || receiver.intersectsBox(w)) ? [i * 28 - 3400] : []
        })
        const got = draw.intersectsFrustum(v)
          ? Array.from({ length: draw.count }, (_, i) => draw.instanceMatrix.array[i * 16 + 12])
          : []
        expect(got).toEqual(expected)
      }
    }
  }
})

it('keeps the comparison sampler and depth precision in the smaller PCF target', () => {
  for (const reversed of [true, false]) {
    const target = sunTarget(4096, reversed)
    expect(target.texture.format).toBe(THREE.RedFormat)
    expect(target.texture.type).toBe(THREE.UnsignedByteType)
    const depth = target.depthTexture!
    expect([depth.image.width, depth.image.height]).toEqual([4096, 4096])
    expect(depth.type).toBe(THREE.UnsignedIntType)
    expect(depth.format).toBe(THREE.DepthFormat)
    expect(depth.minFilter).toBe(THREE.LinearFilter)
    expect(depth.magFilter).toBe(THREE.LinearFilter)
    expect(depth.compareFunction).toBe(reversed ? THREE.GreaterEqualCompare : THREE.LessEqualCompare)
    target.dispose()
  }
})

it('only skips clearing unused colour on this sun’s PCF target and restores the renderer', () => {
  const sun = new THREE.DirectionalLight().shadow
  const map = sunTarget(1024, false)
  sun.map = map
  const clear = vi.fn()
  let target: THREE.WebGLRenderTarget | null = map
  const renderer = { clear, getRenderTarget: () => target } as unknown as THREE.WebGLRenderer
  const restore = useDepthClear(renderer, sun)
  renderer.clear()
  expect(clear).toHaveBeenLastCalledWith(false, undefined, false)
  map.depthTexture!.compareFunction = null
  renderer.clear(true, false, true)
  expect(clear).toHaveBeenLastCalledWith(true, false, true)
  target = sunTarget(1024, false)
  renderer.clear(true, true, true)
  expect(clear).toHaveBeenLastCalledWith(true, true, true)
  target.dispose()
  target = null
  renderer.clear(false, true, true)
  expect(clear).toHaveBeenLastCalledWith(false, true, true)
  restore()
  expect(renderer.clear).toBe(clear)
  sun.dispose()
})

it('prepares one shader per animated prop shadow without mounting any sample', () => {
  const cache = new RideShadows()
  const lit = new THREE.MeshLambertMaterial()
  const geometry = new THREE.BoxGeometry()
  const atlas = new THREE.Texture()
  const card = new THREE.MeshDepthMaterial({ side: THREE.BackSide, map: atlas })
  const bell = new THREE.MeshDepthMaterial({ side: THREE.BackSide })
  const other = new THREE.MeshDepthMaterial()
  card.userData.warmShadow = bell.userData.warmShadow = true
  const mesh = new THREE.InstancedMesh(geometry, lit, 4)
  mesh.customDepthMaterial = card
  const scene = new THREE.Scene()
  const fog = (scene.fog = new THREE.Fog('white', 8, 100))
  const prepare = vi.fn()
  cache.prepare(mesh)
  cache.warmOpening(scene, prepare)
  expect(prepare).not.toHaveBeenCalled()
  mesh.castShadow = true
  for (const depth of [card, bell, card, other]) {
    mesh.customDepthMaterial = depth
    cache.prepare(mesh)
    expect(mesh.customDepthMaterial).toBe(depth)
  }
  cache.warmOpening(scene, (samples) => {
    expect(scene.fog).toBeNull()
    expect(samples.map((s) => s.material)).toEqual([card, bell])
    expect(samples.every((s) => s.count === 0 && !s.parent && s.geometry === geometry)).toBe(true)
  })
  expect(scene.fog).toBe(fog)
  expect(() => cache.warmOpening(scene, () => { throw Error('compile') })).toThrow('compile')
  expect(scene.fog).toBe(fog)
  expect(mesh.children).toHaveLength(0)
  cache.dispose()
  cache.warmOpening(scene, prepare)
  expect(prepare).not.toHaveBeenCalled()
  for (const part of [mesh, lit, geometry, atlas, card, bell, other]) part.dispose()
})
