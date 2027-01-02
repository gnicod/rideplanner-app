import { expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { prepareRiderShadows, RideShadows, SunCoverage, sunTarget, installDepthClear } from './ride-shadows'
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
  const restore = installDepthClear(renderer, sun)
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
    expect(samples.every((s) => s instanceof THREE.InstancedMesh && s.count === 0 && !s.parent && s.geometry === geometry)).toBe(true)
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

it('protects the full receiver cone and off-camera casters in every trimmed sun map', () => {
  const sun = new THREE.DirectionalLight()
  const shadow = sun.shadow
  const map = sunTarget(4096, false)
  shadow.map = map
  shadow.camera = new THREE.OrthographicCamera(-19, 19, 19, -19, 1, 900)
  sun.position.set(0, 360, 190)
  sun.updateMatrixWorld()
  const coverage = new SunCoverage()
  const camera = new THREE.PerspectiveCamera(54, 16 / 9, .1, 700)
  camera.position.set(2, 1.6, -2)
  coverage.camera = camera
  const box = new THREE.Vector4()
  const state = { scissor: (v: THREE.Vector4) => box.copy(v), setScissorTest: vi.fn() }
  const renderer = { shadowMap: { type: THREE.PCFShadowMap }, state } as unknown as THREE.WebGLRenderer
  const towardSun = sun.position.clone().normalize()
  const receiver = new THREE.Vector3()
  let trims = 0, checks = 0
  for (const shift of [0, 390]) {
    camera.setViewOffset(1920, 1080, shift, 0, 1920 - shift, 1080)
    for (let i = 0; i < 16; i++) {
      camera.rotation.y = Math.PI * i / 8
      camera.updateMatrixWorld()
      shadow.updateMatrices(sun)
      const full = shadow.getFrustum().clone()
      const matrix = shadow.matrix.clone()
      coverage.afterClear(renderer, shadow, map)
      expect(shadow.matrix.equals(matrix)).toBe(true)
      if (!coverage.cropped) continue
      trims++
      expect(box.z * box.w).toBeLessThan(map.width * map.height)
      for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const depth of [.1, 4, 12, 27, 60]) {
        receiver.set(x, y, .5).unproject(camera).sub(camera.position).normalize()
          .multiplyScalar(depth).add(camera.position)
        if (!full.containsPoint(receiver)) continue
        const uv = receiver.clone().applyMatrix4(shadow.matrix)
        expect(uv.x * map.width).toBeGreaterThanOrEqual(box.x)
        expect(uv.x * map.width).toBeLessThanOrEqual(box.x + box.z)
        expect(uv.y * map.height).toBeGreaterThanOrEqual(box.y)
        expect(uv.y * map.height).toBeLessThanOrEqual(box.y + box.w)
        // The caster may stand well outside the view and still shade the lane.
        expect(shadow.getFrustum().containsPoint(receiver.addScaledVector(towardSun, 80))).toBe(true)
        checks++
      }
    }
  }
  expect(trims).toBeGreaterThan(10)
  expect(checks).toBeGreaterThan(250)
  expect(state.setScissorTest).toHaveBeenCalledTimes(trims)
  expect(map.scissorTest).toBe(false)
  sun.dispose()
})

it('clears the whole depth target before cropping and leaves reusable or custom views alone', () => {
  const light = new THREE.DirectionalLight()
  const sun = light.shadow
  const map = sunTarget(2048, false)
  sun.map = map
  light.position.set(0, 4, 2)
  light.updateMatrixWorld()
  const coverage = new SunCoverage()
  const camera = new THREE.PerspectiveCamera(50, 1.5)
  const calls: string[] = []
  const renderer = {
    shadowMap: { type: THREE.PCFShadowMap },
    clear: () => calls.push('clear'),
    state: { scissor: () => calls.push('box'), setScissorTest: () => calls.push('enable') },
    getRenderTarget: () => map,
  } as unknown as THREE.WebGLRenderer
  const restore = installDepthClear(renderer, sun, undefined, coverage)
  coverage.camera = camera
  sun.updateMatrices(light)
  renderer.clear()
  expect(calls).toEqual(['clear', 'box', 'enable'])
  expect(coverage.cropped).toBe(true)
  calls.length = 0
  for (const eye of [null, new THREE.OrthographicCamera(), new THREE.ArrayCamera(), camera]) {
    coverage.camera = eye
    sun.autoUpdate = eye !== camera
    sun.updateMatrices(light)
    renderer.clear()
    expect(coverage.cropped).toBe(false)
  }
  sun.autoUpdate = true
  map.scissorTest = true
  renderer.clear()
  map.scissorTest = false
  renderer.clear(true, false)
  expect(calls).toEqual(Array(6).fill('clear'))
  restore()
  light.dispose()
})

it('prelinks the motorbike and rigid sun passes without touching the live motorbike', () => {
  const cache = new RideShadows()
  const scene = new THREE.Scene()
  const geometry = new THREE.BoxGeometry()
  const pose = geometry.attributes.position
  geometry.morphAttributes.position = [pose.clone(), pose.clone()]
  const moto = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial())
  moto.userData.kind = 'race-props'
  const prepare = vi.fn()
  cache.prepare(moto)
  cache.warmOpening(scene, prepare)
  expect(prepare).not.toHaveBeenCalled()
  moto.castShadow = true
  cache.prepare(moto)
  cache.prepare(moto)
  const released = vi.fn()
  cache.warmOpening(scene, samples => {
    expect(samples).toHaveLength(2)
    const [moving, fixed] = samples
    expect(moving.geometry).toBe(geometry)
    expect(fixed.geometry.attributes.position).toBe(pose)
    expect(fixed.geometry.morphAttributes.position).toBeUndefined()
    expect(moving.material).toBeInstanceOf(THREE.MeshDepthMaterial)
    expect(fixed.material).toBe(moving.material)
    const depth = moving.material as THREE.MeshDepthMaterial
    expect(depth.side).toBe(THREE.BackSide)
    depth.addEventListener('dispose', released)
  })
  expect(moto.customDepthMaterial).toBeUndefined()
  expect(moto.geometry.morphAttributes.position).toHaveLength(2)
  expect(scene.children).toHaveLength(0)
  cache.dispose()
  expect(released).toHaveBeenCalledTimes(1)
  cache.warmOpening(scene, prepare)
  expect(prepare).not.toHaveBeenCalled()
  geometry.dispose()
  moto.material.dispose()
})

it('bounds both sides of a telephoto shot without dropping receivers near the padded edges', () => {
  const sun = new THREE.DirectionalLight()
  sun.position.set(0, 0, 400)
  sun.updateMatrixWorld()
  const shadow = sun.shadow
  const map = sunTarget(4096, false)
  shadow.map = map
  shadow.camera = new THREE.OrthographicCamera(-19, 19, 19, -19, 1, 900)
  shadow.normalBias = .12
  const coverage = new SunCoverage()
  const camera = new THREE.PerspectiveCamera(18, 16 / 9, .1, 700)
  coverage.camera = camera
  const box = new THREE.Vector4()
  const state = { scissor: (v: THREE.Vector4) => box.copy(v), setScissorTest: vi.fn() }
  const renderer = { shadowMap: { type: THREE.PCFShadowMap }, state } as unknown as THREE.WebGLRenderer
  for (const sign of [-1, 1]) for (const vertical of [true, false]) {
    const dir = new THREE.Vector3(vertical ? 0 : sign, vertical ? sign : 0, -.1).normalize()
    camera.position.copy(dir).multiplyScalar(-6)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    shadow.updateMatrices(sun)
    coverage.afterClear(renderer, shadow, map)
    expect(coverage.cropped).toBe(true)
    const side = vertical ? box.x : box.y
    const size = vertical ? box.z : box.w
    expect(side).toBeGreaterThan(0)
    expect(side + size).toBeLessThan(4096)
    expect(box.z * box.w).toBeLessThan(4096 * 4096 * .36)
    // The projected centre just misses the edge. A filter tap from
    // a biased receiver can still reference a caster inside the map.
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const ray = new THREE.Vector3(sx, sy, .5).unproject(camera).sub(camera.position).normalize()
      const axis = vertical ? 'y' : 'x'
      const t = (sign * 19.9 - camera.position[axis]) / ray[axis]
      const point = camera.position.clone().addScaledVector(ray, t)
      point[axis] = sign * 18.99
      const uv = point.clone().applyMatrix4(shadow.matrix)
      expect(uv.x * map.width).toBeGreaterThanOrEqual(box.x)
      expect(uv.x * map.width).toBeLessThanOrEqual(box.x + box.z)
      expect(uv.y * map.height).toBeGreaterThanOrEqual(box.y)
      expect(uv.y * map.height).toBeLessThanOrEqual(box.y + box.w)
      point.z += 60
      expect(shadow.getFrustum().containsPoint(point)).toBe(true)
    }
  }
  sun.dispose()
})
