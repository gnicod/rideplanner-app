import { ShadowBounds } from './shadow-bounds'
import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { SceneryRoot } from './scenery-root'
import { SceneryDraws } from './scenery-draws'

describe('Ride scenery', () => {
  it('skips hidden sections and refreshes their frozen descendants the moment they return', () => {
    const world = new SceneryRoot()
    const block = new THREE.Group()
    const hill = new THREE.Mesh()
    hill.position.set(1, 2, -3)
    hill.updateMatrix()
    hill.matrixAutoUpdate = false
    world.add(block)
    block.add(hill)
    const update = vi.spyOn(hill, 'updateMatrixWorld')
    world.updateMatrixWorld()
    block.visible = false
    world.position.x = 250
    block.position.z = -700
    world.updateMatrixWorld(true)
    expect(update).toHaveBeenCalledTimes(1)
    block.visible = true
    world.updateMatrixWorld(false)
    expect(update).toHaveBeenCalledTimes(2)
    expect(new THREE.Vector3().setFromMatrixPosition(hill.matrixWorld).toArray()).toEqual([251, 2, -703])
  })

  it('uses the native update for a visible custom node and for explicit world queries', () => {
    const world = new SceneryRoot()
    const custom = new THREE.Group()
    const child = new THREE.Mesh()
    custom.add(child)
    world.add(custom)
    const update = vi.spyOn(custom, 'updateMatrixWorld')
    world.updateMatrixWorld()
    expect(update).toHaveBeenCalledOnce()
    custom.visible = false
    custom.position.x = 9
    world.updateWorldMatrix(false, true, true)
    expect(child.matrixWorld.elements[12]).toBe(9)
  })
})

function stands() {
  const light = new THREE.Frustum()
  const camera = new THREE.Frustum()
  const queue = new SceneryDraws(light)
  const base = new THREE.BoxGeometry()
  const mat = new THREE.MeshLambertMaterial()
  function make(x: number, amount: number, count = 3) {
    const g = new THREE.BufferGeometry()
    for (const [k, a] of Object.entries(base.attributes)) g.setAttribute(k, a)
    g.setIndex(base.index)
    g.setAttribute('aFade', new THREE.InstancedBufferAttribute(new Float32Array([amount]), 1, false, count))
    const mesh = new THREE.InstancedMesh(g, mat, count)
    mesh.intersectsFrustum = () => true
    for (let i = 0; i < count; i++) {
      mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x + i, 0, 0))
      mesh.setColorAt(i, new THREE.Color(i / count, 0, 0))
    }
    queue.track(mesh)
    return mesh
  }
  return { queue, make, camera, light }
}

describe('Scenery draw sharing', () => {
  it('uses early depth only when every stand in a page has full coverage', () => {
    const { queue, make, camera } = stands()
    const a = make(2, 1)
    const b = make(7, 0.6)
    const solid = new THREE.MeshLambertMaterial()
    a.material.userData.fullCoverage = solid
    const render = (...meshes: THREE.InstancedMesh[]) => {
      queue.begin()
      for (const mesh of meshes) expect(mesh.intersectsFrustum(camera)).toBe(false)
      const draw = queue.children[0] as THREE.InstancedMesh
      expect(draw.count).toBe(3 * meshes.length)
      queue.end()
      return draw.material
    }
    expect(render(a)).toBe(solid)
    expect(render(a, b)).toBe(a.material)
    expect(render(b, a)).toBe(a.material)
    expect(render(a)).toBe(solid)
    queue.dispose()
    solid.dispose()
  })

  it('copies every transform, colour and complementary fade, leaving the sun view alone', () => {
    const { queue, make, camera, light } = stands()
    const a = make(2, 0.25),
      b = make(7, -1.75)
    expect(a.intersectsFrustum(camera)).toBe(true)
    queue.begin()
    expect(a.intersectsFrustum(camera)).toBe(false)
    expect(b.intersectsFrustum(camera)).toBe(false)
    expect(a.intersectsFrustum(light)).toBe(true)
    expect(b.intersectsFrustum(light)).toBe(true)
    expect(queue.children).toHaveLength(1)
    const draw = queue.children[0] as THREE.InstancedMesh
    expect(draw.count).toBe(6)
    expect(Array.from(draw.instanceMatrix.array.slice(0, 96))).toEqual([
      ...a.instanceMatrix.array,
      ...b.instanceMatrix.array,
    ])
    expect(Array.from(draw.instanceColor!.array.slice(0, 18))).toEqual([
      ...a.instanceColor!.array,
      ...b.instanceColor!.array,
    ])
    expect(Array.from(draw.geometry.attributes.aFade.array.slice(0, 6))).toEqual([
      0.25, 0.25, 0.25, -1.75, -1.75, -1.75,
    ])
    expect(draw.castShadow).toBe(false)
    const version = draw.instanceMatrix.version
    queue.end()
    queue.begin()
    a.intersectsFrustum(camera)
    b.intersectsFrustum(camera)
    expect(draw.instanceMatrix.version).toBe(version)
    queue.end()
    b.setColorAt(0, new THREE.Color('cyan'))
    b.instanceColor!.needsUpdate = true
    b.geometry.attributes.aFade.setX(0, -2)
    queue.begin()
    b.intersectsFrustum(camera)
    expect(draw.count).toBe(3)
    expect(draw.instanceMatrix.array[12]).toBe(7)
    expect(draw.instanceColor!.getY(0)).toBe(1)
    expect(draw.geometry.attributes.aFade.getX(0)).toBe(-2)
    queue.end()
    queue.dispose()
    expect(queue.children).toHaveLength(0)
  })

  it('keeps transforms, capacities and frustum decisions independent across cameras', () => {
    const { queue, make, camera } = stands()
    const a = make(0, 1, 700),
      b = make(1, 1, 700),
      c = make(2, 1)
    c.matrixWorld.makeTranslation(11, -2, 5)
    queue.begin()
    for (const m of [a, b, c]) expect(m.intersectsFrustum(camera)).toBe(false)
    expect(queue.children).toHaveLength(3)
    expect(queue.children[2].matrixWorld.equals(c.matrixWorld)).toBe(true)
    queue.end()
    queue.begin()
    c.intersectsFrustum(camera)
    expect(queue.children.filter((m) => m.visible)).toHaveLength(1)
    expect(queue.children[0].matrixWorld.equals(c.matrixWorld)).toBe(true)
    queue.dispose()
  })

  it('respects per-view index limits even after caching a model', () => {
    const { queue, make, camera } = stands()
    const source = make(0, 1)
    queue.begin()
    expect(source.intersectsFrustum(camera)).toBe(false)
    queue.end()
    source.geometry.setDrawRange(3, 9)
    queue.begin()
    expect(source.intersectsFrustum(camera)).toBe(true)
    expect(queue.children.some((mesh) => mesh.visible)).toBe(false)
    queue.dispose()
  })

  it('passes through unsupported materials, unrelated attributes and partial geometry', () => {
    const { queue, make, camera } = stands()
    const opaque = make(0, 1),
      glass = make(1, 1),
      paint = make(2, 1),
      partial = make(3, 1)
    glass.material = new THREE.MeshLambertMaterial({ transparent: true })
    paint.geometry.setAttribute('color', new THREE.Float32BufferAttribute([1, 0, 0], 3))
    partial.geometry.setDrawRange(0, 3)
    queue.begin()
    expect(opaque.intersectsFrustum(camera)).toBe(false)
    for (const m of [glass, paint, partial]) expect(m.intersectsFrustum(camera)).toBe(true)
    queue.dispose()
  })
})

describe('Shadows in the rider camera', () => {
  it('rejects only boxes whose shadow cannot reach the camera, including after a camera cut', () => {
    const bounds = new ShadowBounds()
    const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 1, 100)
    const sun = new THREE.Vector3(1, 1, 0).normalize()
    const block = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(40, 40, -10), new THREE.Vector3(1, 1, 1))
    expect(bounds.intersectsBox(block)).toBe(true)
    bounds.update(camera, sun)
    expect(bounds.intersectsBox(block)).toBe(true)
    block.translate(new THREE.Vector3(0, -42, 0))
    expect(bounds.intersectsBox(block)).toBe(false)
    camera.position.x = 40
    camera.updateMatrixWorld()
    bounds.update(camera, sun)
    expect(bounds.intersectsBox(block)).toBe(true)
    block.translate(new THREE.Vector3(0, 0, 50))
    expect(bounds.intersectsBox(block)).toBe(false)
  })

  it('preserves every sunward caster of a visible receiver at grazing and vertical angles', () => {
    const bounds = new ShadowBounds()
    const camera = new THREE.PerspectiveCamera(54, 16 / 9, 0.2, 900)
    camera.position.set(132, 70, 42)
    camera.lookAt(104, 50, -60)
    camera.updateMatrixWorld()
    for (const light of [
      [0, 1, 0],
      [1, 0.001, -1],
      [-1, 0.1, 1],
      [0, 0.3, 1],
    ]) {
      const sun = new THREE.Vector3(...light).normalize()
      bounds.update(camera, sun)
      for (const z of [-1, 0.6, 0.999])
        for (const x of [-1, 0, 1])
          for (const y of [-1, 0, 1]) {
            const source = new THREE.Vector3(x, y, z).unproject(camera).addScaledVector(sun, 71)
            expect(bounds.intersectsBox(new THREE.Box3(source, source))).toBe(true)
          }
    }
  })
})
