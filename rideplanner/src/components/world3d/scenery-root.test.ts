import { crownTips, paintCrown, weatherSpruce } from '../../../packages/terrae-worlds/src/shared-scene/canopy-light'
import { treeModel } from '../../../packages/terrae-worlds/src/shared-scene/tree-models'
import { StageBox } from '../../../packages/terrae-worlds/stage-box'
import { clipBatch, indexStageModel, stageDepth } from '../../../packages/terrae-worlds/src/shared-scene/tour-visibility'
import { ShadowBounds } from './shadow-bounds'
import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { SceneryRoot } from './scenery-root'
import { SceneryDraws } from './scenery-draws'
import { RideShadows } from './ride-shadows'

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

function stands(prefill = false) {
  const light = new THREE.Frustum()
  const camera = new THREE.Frustum()
  const queue = new SceneryDraws(light, prefill)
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
  it('shares small stage stands with the camera but retains every instance for the sun', () => {
    const { queue, light } = stands()
    const model = new THREE.BoxGeometry()
    model.clearGroups()
    model.setAttribute('aLeaf', new THREE.BufferAttribute(new Uint8Array(model.attributes.position.count), 1))
    const material = new THREE.MeshLambertMaterial()
    const pair = (x: number) => {
      const row = new THREE.InstancedMesh(model, material, 3)
      row.userData.caster = true
      for (let i = 0; i < row.count; i++) {
        row.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x + (i === 1 ? 80 : i), 0, 0))
        row.setColorAt(i, new THREE.Color((x + i) / 16, 0, 0))
      }
      clipBatch(row, light)
      queue.track(row)
      return row
    }
    const a = pair(1), b = pair(6)
    const camera = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().makeOrthographic(-2, 10, 4, -4, -5, 5))
    light.setFromProjectionMatrix(new THREE.Matrix4().makeOrthographic(65, 92, 4, -4, -5, 5))
    queue.begin()
    for (const mesh of [a, b]) {
      expect(mesh.intersectsFrustum(camera)).toBe(false)
      expect(mesh.intersectsFrustum(light)).toBe(true)
      expect(mesh.count).toBe(3)
      expect(mesh.userData.caster).toBe(true)
    }
    expect(queue.children).toHaveLength(1)
    const page = queue.children[0] as THREE.InstancedMesh
    expect(page.count).toBe(4)
    for (const [i, x] of [1, 3, 6, 8].entries()) {
      expect(page.instanceMatrix.array[i * 16 + 12]).toBe(x)
      expect(page.instanceColor!.getX(i)).toBe(x / 16)
    }
    queue.dispose()
    a.dispose()
    b.dispose()
    model.dispose()
    material.dispose()
  })

  it('gathers scattered instances in order, even when a camera cut keeps the same count', () => {
    const { queue, light } = stands()
    const model = new THREE.BoxGeometry()
    model.clearGroups()
    const fade = new THREE.InstancedBufferAttribute(new Float32Array([0.75]), 1, false, 40)
    model.setAttribute('aFade', fade)
    const source = new THREE.InstancedMesh(model, new THREE.MeshLambertMaterial(), 40)
    source.userData.cameraInstances = true
    source.intersectsFrustum = () => true
    const pose = new THREE.Matrix4()
    for (let i = 0; i < source.count; i++) {
      source.setMatrixAt(i, pose.makeTranslation(i % 3 * 12, i, 0))
      source.setColorAt(i, new THREE.Color(i / 64, 0, 0))
    }
    queue.track(source)
    const view = (x: number, radius = 4) => {
      queue.begin()
      const camera = new THREE.Frustum().setFromProjectionMatrix(
        new THREE.Matrix4().makeOrthographic(x - radius, x + radius, 60, -5, -5, 5),
      )
      expect(source.intersectsFrustum(camera)).toBe(false)
      expect(source.intersectsFrustum(light)).toBe(true)
      expect(source.count).toBe(40)
      const page = queue.children.find((c) => c.visible) as THREE.InstancedMesh | undefined
      queue.end()
      return page
    }
    const group = (start: number) => Array.from({ length: 13 }, (_, i) => start + i * 3)
    const keys = (d: THREE.InstancedMesh) =>
      Array.from({ length: d.count }, (_, i) => d.instanceMatrix.array[i * 16 + 13])
    const draw = view(12)!
    expect(keys(draw)).toEqual(group(1))
    const version = draw.instanceMatrix.version
    expect(view(12)!.instanceMatrix.version).toBe(version)
    expect(keys(view(24)!)).toEqual(group(2))
    expect(draw.instanceMatrix.version).toBeGreaterThan(version)
    expect(draw.instanceColor!.getX(0)).toBe(2 / 64)
    const stable = draw.instanceMatrix.version
    source.setColorAt(2, new THREE.Color(1, 0, 0))
    source.instanceColor!.needsUpdate = true
    fade.setX(0, 0.25)
    expect(view(24)!.instanceColor!.getX(0)).toBe(1)
    expect(draw.geometry.attributes.aFade.getX(draw.count - 1)).toBe(0.25)
    expect(draw.instanceMatrix.version).toBe(stable)
    expect(view(-20)).toBeUndefined()
    expect(view(12, 50)!.count).toBe(40)
    source.matrixWorld.makeTranslation(12, 0, 0)
    expect(keys(view(24)!)).toEqual(group(1))
    source.setMatrixAt(1, pose.makeTranslation(0, 1, 0))
    source.instanceMatrix.needsUpdate = true
    expect(keys(view(24)!)).toEqual(group(1).slice(1))
    source.geometry = model.clone().scale(40, 1, 1)
    expect(view(24)!.count).toBe(40)
    expect(source.intersectsFrustum(new THREE.Frustum())).toBe(true)
    queue.dispose()
    source.geometry.dispose()
    source.material.dispose()
    source.dispose()
    model.dispose()
  })

  it('keeps opaque canopies on the fast shader while neighbouring stands fade', () => {
    const { queue, make, camera, light } = stands()
    const a = make(2, 1)
    const b = make(7, 0.6)
    const solid = new THREE.MeshLambertMaterial()
    a.material.userData.fullCoverage = solid
    const render = (...meshes: THREE.InstancedMesh[]) => {
      queue.begin()
      for (const mesh of meshes) {
        expect(mesh.intersectsFrustum(camera)).toBe(false)
        expect(mesh.intersectsFrustum(light)).toBe(true)
      }
      const draws = queue.children.filter((c) => c.visible) as THREE.InstancedMesh[]
      expect(draws.reduce((sum, d) => sum + d.count, 0)).toBe(3 * meshes.length)
      queue.end()
      return draws
    }
    expect(render(a)[0].material).toBe(solid)
    for (const pair of [
      [a, b],
      [b, a],
    ]) {
      const draws = render(...pair)
      expect(draws).toHaveLength(2)
      const opaque = draws.find((d) => d.material === solid)!
      const fading = draws.find((d) => d.material === a.material)!
      expect(opaque.instanceMatrix.array[12]).toBe(2)
      expect(fading.instanceMatrix.array[12]).toBe(7)
      expect(fading.geometry.attributes.aFade.getX(0)).toBeCloseTo(0.6)
    }
    b.geometry.attributes.aFade.setX(0, 1)
    expect(render(a, b)).toHaveLength(1)
    a.geometry.attributes.aFade.setX(0, 0.9)
    expect(render(a, b).find((d) => d.material === solid)!.instanceMatrix.array[12]).toBe(7)
    queue.dispose()
    solid.dispose()
  })

  it('keeps fully visible distant crowns opaque and both halves of a crossfade dithered', () => {
    const { queue, make, camera, light } = stands()
    const near = make(2, 1)
    const far = make(7, -2)
    const solid = new THREE.MeshLambertMaterial()
    near.material.userData.fullCoverage = solid
    const render = (share: number) => {
      near.geometry.attributes.aFade.setX(0, share)
      far.geometry.attributes.aFade.setX(0, share - 2)
      queue.begin()
      for (const mesh of share === 0 ? [far] : share === 1 ? [near] : [near, far]) {
        expect(mesh.intersectsFrustum(camera)).toBe(false)
        expect(mesh.intersectsFrustum(light)).toBe(true)
      }
      const active = queue.children.filter(c => c.visible) as THREE.InstancedMesh[]
      expect(active).toHaveLength(1)
      queue.end()
      return active[0]
    }
    for (const amount of [1, 0.75, 0.25, 0, 0.5, 1]) {
      const draw = render(amount)
      const fade = draw.geometry.attributes.aFade
      if (amount === 1 || amount === 0) {
        expect(draw.material).toBe(solid)
        expect(draw.count).toBe(3)
        expect(draw.instanceMatrix.array[12]).toBe(amount ? 2 : 7)
        expect(fade.count).toBe(1)
      } else {
        expect(draw.material).toBe(near.material)
        expect(draw.count).toBe(6)
        expect(fade.getX(0)).toEqual(amount)
        expect(fade.getX(3)).toEqual(amount - 2)
      }
    }
    queue.dispose()
    solid.dispose()
  })

  it('prefills only dense, opaque nearby stands with the exact camera transforms', () => {
    const { queue, make, camera } = stands(true)
    const solid = new THREE.MeshLambertMaterial()
    const trees = make(7, 1, 80)
    trees.material.userData.fullCoverage = solid
    trees.material.userData.isFoliage = true
    trees.geometry.setAttribute(
      'aLeaf',
      new THREE.BufferAttribute(new Uint8Array(trees.geometry.attributes.position.count), 1),
    )
    const eye = new THREE.PerspectiveCamera()
    function prepare(lens: THREE.Camera) {
      lens.updateMatrixWorld()
      queue.begin(lens)
      expect(trees.intersectsFrustum(camera)).toBe(false)
      const page = queue.children.find((c) => c.visible) as THREE.InstancedMesh
      queue.end()
      return page
    }
    const page = prepare(eye)
    const cover = page.children[0] as THREE.InstancedMesh
    expect((cover.material as THREE.Material).colorWrite).toBe(false)
    expect((cover.material as THREE.Material).depthWrite).toBe(true)
    expect(cover.renderOrder).toBeLessThan(page.renderOrder)
    expect(cover.intersectsFrustum(camera)).toBe(true)
    expect(cover.instanceMatrix).toBe(page.instanceMatrix)
    expect(cover.geometry).toBe(page.geometry)
    expect(cover.count).toBe(page.count)
    expect(cover.castShadow).toBe(false)
    // Only the edge of a distant grouping crosses the distance boundary.
    eye.position.x = -54
    prepare(eye)
    expect(cover.intersectsFrustum(camera)).toBe(false)
    eye.position.z = 700
    prepare(eye)
    expect(cover.intersectsFrustum(camera)).toBe(false)
    prepare(new THREE.OrthographicCamera())
    expect(cover.intersectsFrustum(camera)).toBe(false)
    trees.geometry.attributes.aFade.setX(0, 0.5)
    expect(prepare(eye).children).toHaveLength(0)
    queue.dispose()
    solid.dispose()
  })

  it('primes only the nearby trees of a sparse bend while keeping every tree in colour', () => {
    const { queue, make, camera } = stands(true)
    const solid = new THREE.MeshLambertMaterial()
    const trees = make(7, 1, 21)
    trees.material.userData.fullCoverage = solid
    trees.material.userData.isFoliage = true
    trees.geometry.setAttribute('aLeaf', new THREE.BufferAttribute(new Uint8Array(trees.geometry.attributes.position.count), 1))
    for (let i = 3; i < trees.count; i++) trees.setMatrixAt(i, new THREE.Matrix4().makeTranslation(140 + i, 0, 0))
    // Another bend puts one tree back in view, after several distant stands.
    trees.setMatrixAt(9, new THREE.Matrix4().makeTranslation(39, 0, 0))
    const eye = new THREE.PerspectiveCamera()
    function prepare(x: number) {
      eye.position.x = x
      eye.updateMatrixWorld()
      queue.begin(eye)
      expect(trees.intersectsFrustum(camera)).toBe(false)
      const page = queue.children.find((c) => c.visible) as THREE.InstancedMesh
      queue.end()
      expect(page.count).toBe(21)
      const cover = page.children[0] as THREE.InstancedMesh
      if (!cover.intersectsFrustum(camera)) return 0
      expect(cover.instanceMatrix).toBe(page.instanceMatrix)
      expect(cover.instanceColor).toBe(page.instanceColor)
      expect(cover.castShadow).toBe(false)
      return cover.count
    }
    expect(prepare(0)).toBe(10)
    expect(prepare(-9)).toBe(3)
    expect(prepare(-15)).toBe(0)
    expect(prepare(0)).toBe(10)
    queue.dispose()
    solid.dispose()
  })

  it('keeps the same nearby crowns when the world origin or the camera changes', () => {
    const { queue, make, camera } = stands(true)
    const solid = new THREE.MeshLambertMaterial()
    const trees = make(11, 1, 5)
    trees.material.userData.fullCoverage = solid
    trees.material.userData.isFoliage = true
    trees.geometry.setAttribute('aLeaf', new THREE.BufferAttribute(new Uint8Array(trees.geometry.attributes.position.count), 1))
    for (const [j, x] of [11, 89, 39, 73, 110].entries()) trees.setMatrixAt(j, new THREE.Matrix4().makeTranslation(x, 0, 0))
    const lens = new THREE.PerspectiveCamera()
    function prepare(origin: THREE.Matrix4, x = 0) {
      trees.matrixWorld.copy(origin)
      lens.position.set(x, 0, 0).applyMatrix4(origin)
      lens.updateMatrixWorld()
      queue.begin(lens)
      expect(trees.intersectsFrustum(camera)).toBe(false)
      const page = queue.children[0] as THREE.InstancedMesh
      const cover = page.children[0] as THREE.InstancedMesh
      expect(page.count).toBe(5)
      const count = cover.intersectsFrustum(camera) ? cover.count : 0
      queue.end()
      return count
    }
    const offset = new THREE.Matrix4().makeTranslation(5500, -4, -1840)
    expect(prepare(new THREE.Matrix4())).toBe(3)
    expect(prepare(offset)).toBe(3)
    expect(prepare(offset, -20)).toBe(0)
    expect(prepare(offset, 84)).toBe(5)
    const turn = offset.clone().multiply(new THREE.Matrix4().makeRotationY(1.3))
    expect(prepare(turn)).toBe(3)
    expect(prepare(turn.scale(new THREE.Vector3(2, 1, 1)))).toBe(0)
    solid.transparent = true
    expect(prepare(offset)).toBe(0)
    queue.dispose()
    solid.dispose()
  })

  it('shares the full fir silhouette with the sun and draws fine tips only beside the rider', () => {
    const { queue, make, camera } = stands(true)
    const solid = new THREE.MeshLambertMaterial()
    const trees = make(0, 1, 4)
    trees.material.userData.fullCoverage = solid
    trees.material.userData.isFoliage = true
    const fir = treeModel('silver-fir')
    weatherSpruce(fir)
    paintCrown(fir)
    const detail = crownTips(fir)!
    const release = vi.spyOn(detail, 'dispose')
    const fade = trees.geometry.attributes.aFade
    const view = new THREE.BufferGeometry()
    for (const [k, attr] of Object.entries(fir.attributes)) view.setAttribute(k, attr)
    view.setAttribute('aFade', fade)
    view.setIndex(fir.index)
    trees.geometry = view
    trees.matrixWorld.makeTranslation(5500, 0, -1840)
    for (const [i, x] of [5, 96, 42, 170].entries()) trees.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, 0))
    const lens = new THREE.PerspectiveCamera()
    function prepare(x: number) {
      lens.position.set(x + 5500, 0, -1840)
      lens.updateMatrixWorld()
      queue.begin(lens)
      expect(trees.intersectsFrustum(camera)).toBe(false)
      const page = queue.children.find((c) => c.visible) as THREE.InstancedMesh
      expect(page.count).toBe(4)
      expect(page.geometry.index).toBe(fir.index)
      queue.end()
      return page
    }
    const page = prepare(0)
    const tips = page.children.find(c => c.name === 'Fir shoots') as THREE.InstancedMesh
    expect(tips.intersectsFrustum(camera)).toBe(true)
    expect(tips.count).toBe(2)
    expect(tips.instanceMatrix.array[12]).toBe(5)
    expect(tips.instanceMatrix.array[28]).toBe(42)
    expect(tips.material).toBe(solid)
    expect(tips.geometry).toBe(detail)
    expect(tips.instanceMatrix).not.toBe(page.instanceMatrix)
    expect(tips.instanceColor!.array.slice(3, 6)).toEqual(page.instanceColor!.array.slice(6, 9))
    const version = tips.instanceMatrix.version
    prepare(0)
    expect(tips.intersectsFrustum(camera)).toBe(true)
    expect(tips.instanceMatrix.version).toBe(version)
    expect(tips.castShadow).toBe(false)
    prepare(-62)
    expect(tips.intersectsFrustum(camera)).toBe(false)
    prepare(169)
    expect(tips.intersectsFrustum(camera)).toBe(true)
    expect(tips.count).toBe(1)
    expect(tips.instanceMatrix.array[12]).toBe(170)
    // The guard band includes the fir exactly 50 m away.
    prepare(46)
    expect(tips.intersectsFrustum(camera)).toBe(true)
    expect(tips.count).toBe(3)
    expect(tips.instanceMatrix.array[28]).toBe(96)
    trees.setColorAt(1, new THREE.Color(.51, .64, .22))
    trees.instanceColor!.needsUpdate = true
    prepare(46)
    expect(tips.intersectsFrustum(camera)).toBe(true)
    expect(tips.instanceColor!.array[3]).toBeCloseTo(.51)
    expect(page.count).toBe(4)
    fade.setX(0, .35)
    expect(prepare(0).children).toHaveLength(0)
    queue.dispose()
    expect(release).not.toHaveBeenCalled()
    fir.dispose()
    expect(release).toHaveBeenCalledOnce()
    solid.dispose()
  })

  it('trims just the depth pass beyond the last close tree and restores it as the rider moves', () => {
    const { queue, make, camera } = stands(true)
    const solid = new THREE.MeshLambertMaterial()
    const trees = make(7, 1, 160)
    trees.material.userData.fullCoverage = solid
    trees.material.userData.isFoliage = true
    trees.geometry.setAttribute(
      'aLeaf',
      new THREE.BufferAttribute(new Uint8Array(trees.geometry.attributes.position.count), 1),
    )
    // A bend brings an out-of-order tree back to the road.
    trees.setMatrixAt(100, new THREE.Matrix4().makeTranslation(0, 0, 90))
    const lens = new THREE.PerspectiveCamera()
    function prefix(x: number) {
      lens.position.x = x
      lens.updateMatrixWorld()
      queue.begin(lens)
      expect(trees.intersectsFrustum(camera)).toBe(false)
      const page = queue.children.find((c) => c.visible) as THREE.InstancedMesh
      const depth = page.children[0] as THREE.InstancedMesh
      expect(depth.intersectsFrustum(camera)).toBe(true)
      expect(page.count).toBe(160)
      expect(depth.instanceMatrix).toBe(page.instanceMatrix)
      queue.end()
      return depth.count
    }
    expect(prefix(0)).toBe(101)
    expect(prefix(55)).toBe(145)
    expect(prefix(80)).toBe(160)
    expect(prefix(0)).toBe(101)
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

it('primes only dense opaque facade sectors with the current clipped camera buffer', () => {
  const { queue, camera } = stands(true)
  const material = new THREE.MeshLambertMaterial({ flatShading: true })
  const geometry = new THREE.BoxGeometry()
  const block = new THREE.InstancedMesh(geometry, material, 1800)
  const walls = new THREE.InstancedMesh(geometry, material, 0)
  walls.name = 'box/view'
  walls.userData.sharedScenery = true
  block.add(walls)
  queue.track(walls)
  queue.track(walls)
  expect(walls.children).toHaveLength(1)
  const depth = walls.children[0] as THREE.InstancedMesh
  const depthMaterial = depth.material as THREE.Material
  const dispose = vi.spyOn(depthMaterial, 'dispose')
  expect(depthMaterial.colorWrite).toBe(false)
  expect(depth.castShadow).toBe(false)
  expect(depth.renderOrder).toBeLessThan(walls.renderOrder)
  queue.begin(new THREE.PerspectiveCamera())
  expect(depth.intersectsFrustum(camera)).toBe(false)
  walls.instanceMatrix = block.instanceMatrix
  walls.count = 1520
  expect(depth.intersectsFrustum(camera)).toBe(true)
  expect(depth.instanceMatrix).toBe(block.instanceMatrix)
  expect(depth.matrixWorld).toBe(walls.matrixWorld)
  expect(depth.geometry).toBe(walls.geometry)
  expect(depth.count).toBe(1520)
  material.transparent = true
  expect(depth.intersectsFrustum(camera)).toBe(false)
  material.transparent = false
  walls.count = 10
  expect(depth.intersectsFrustum(camera)).toBe(false)
  queue.dispose()
  walls.dispose()
  expect(dispose).toHaveBeenCalledOnce()
  block.dispose()
  material.dispose()
  geometry.dispose()
})

it('shares all eight rigid corners across facade and sun depth without touching paint seams', () => {
  const { queue, camera } = stands(true)
  const box = new StageBox()
  const shadow = new THREE.Frustum()
  const material = new THREE.MeshLambertMaterial()
  const walls = new THREE.InstancedMesh(box, material, 1800)
  walls.name = 'box'
  walls.userData.caster = true
  walls.setColorAt(0, new THREE.Color('white'))
  clipBatch(walls, shadow)
  const [view, sun] = walls.children as THREE.InstancedMesh[]
  queue.track(view)
  queue.begin(new THREE.PerspectiveCamera())
  const cover = view.children[0] as THREE.InstancedMesh
  expect(view.geometry).toBe(box)
  expect(box.attributes.position.count).toBe(24)
  expect(box.attributes.normal.count).toBe(24)
  expect(box.attributes.uv.count).toBe(24)
  expect(cover.geometry).toBe(box.depth)
  expect(sun.geometry).toBe(box.depth)
  expect(view.intersectsFrustum(camera)).toBe(true)
  expect(cover.intersectsFrustum(camera)).toBe(true)
  expect(cover.instanceMatrix).toBe(view.instanceMatrix)
  expect(box.depth.attributes.position.count).toBe(8)
  const vertices = (g: THREE.BufferGeometry) => Array.from(g.index!.array, i =>
    new THREE.Vector3().fromBufferAttribute(g.attributes.position, i).toArray(),
  )
  expect(vertices(box.depth)).toEqual(vertices(box))
  const dispose = vi.spyOn(box.depth, 'dispose')
  queue.dispose()
  view.dispose()
  sun.dispose()
  walls.dispose()
  material.dispose()
  expect(dispose).not.toHaveBeenCalled()
  box.dispose()
  expect(dispose).toHaveBeenCalledOnce()
})

it('compiles one detached canopy depth sample before the first dense group is visible', () => {
  const { queue, camera } = stands(true)
  const geometry = new THREE.BoxGeometry()
  geometry.clearGroups()
  geometry.setAttribute('aFade', new THREE.InstancedBufferAttribute(new Float32Array([1]), 1, false, 32))
  geometry.setAttribute('aLeaf', new THREE.BufferAttribute(new Uint8Array(geometry.attributes.position.count), 1))
  const leaves = new THREE.MeshLambertMaterial()
  const solid = new THREE.MeshLambertMaterial()
  leaves.userData.isFoliage = true
  leaves.userData.fullCoverage = solid
  const trees = new THREE.InstancedMesh(geometry, leaves, 32)
  trees.setColorAt(0, new THREE.Color())
  trees.intersectsFrustum = () => true
  const other = new THREE.InstancedMesh(geometry, leaves, 8)
  queue.track(trees)
  queue.track(other)
  expect(queue.children).toHaveLength(0)
  const samples = queue.shaderSamples()
  expect(samples).toHaveLength(1)
  const [sample] = samples
  expect(sample.parent).toBeNull()
  expect(sample.count).toBe(0)
  expect(sample.instanceColor?.itemSize).toBe(3)
  expect(sample.material.colorWrite).toBe(false)
  const release = vi.spyOn(sample.material, 'dispose')
  queue.begin(new THREE.PerspectiveCamera())
  expect(trees.intersectsFrustum(camera)).toBe(false)
  const cover = queue.children[0].children[0] as THREE.InstancedMesh
  expect(cover.material).toBe(sample.material)
  expect(cover.intersectsFrustum(camera)).toBe(true)
  expect(cover.count).toBe(trees.count)
  queue.dispose()
  expect(release).toHaveBeenCalledOnce()
  expect(queue.shaderSamples()).toHaveLength(0)
  trees.dispose()
  other.dispose()
  geometry.dispose()
  leaves.dispose()
  solid.dispose()
})

it('reuses camera instances for nearby solid houses and skips distant or translucent walls', () => {
  const { queue, camera } = stands(true)
  const geometry = new THREE.BoxGeometry()
  geometry.clearGroups()
  geometry.setAttribute('aPane', new THREE.BufferAttribute(new Uint8Array(geometry.attributes.position.count * 2), 2, true))
  const material = new THREE.MeshLambertMaterial()
  const house = new THREE.InstancedMesh(geometry, material, 1)
  house.userData.sharedScenery = true
  house.setMatrixAt(0, new THREE.Matrix4().makeTranslation(56, 0, 0))
  house.setColorAt(0, new THREE.Color())
  house.intersectsFrustum = () => true
  queue.track(house)
  expect(queue.shaderSamples()).toHaveLength(1)
  const [sample] = queue.shaderSamples()
  const release = vi.spyOn(sample.material, 'dispose')
  const eye = new THREE.PerspectiveCamera()
  const drawAt = (x: number) => {
    eye.position.x = x
    eye.updateMatrixWorld()
    queue.begin(eye)
    expect(house.intersectsFrustum(camera)).toBe(false)
    return queue.children[0] as THREE.InstancedMesh
  }
  const page = drawAt(30)
  const depth = page.children[0] as THREE.InstancedMesh
  expect(depth.intersectsFrustum(camera)).toBe(true)
  expect(depth.geometry).toBe(page.geometry)
  expect(depth.instanceMatrix).toBe(page.instanceMatrix)
  expect(depth.instanceColor).toBe(page.instanceColor)
  expect(depth.count).toBe(1)
  expect(depth.material).toBe(sample.material)
  expect(sample.material.colorWrite).toBe(false)
  material.transparent = true
  expect(depth.intersectsFrustum(camera)).toBe(false)
  material.transparent = false
  drawAt(0)
  expect(depth.intersectsFrustum(camera)).toBe(false)
  house.matrixWorld.makeTranslation(5500, 0, 0)
  drawAt(5530)
  expect(depth.intersectsFrustum(camera)).toBe(true)
  drawAt(30)
  expect(depth.intersectsFrustum(camera)).toBe(false)
  queue.dispose()
  expect(release).toHaveBeenCalledOnce()
  expect(queue.shaderSamples()).toHaveLength(0)
})

describe('Shared sun draws', () => {
  it('restores a returning group after its range was overwritten by a larger first group', () => {
    const { queue, light, camera, make } = stands()
    const shadows = new RideShadows()
    const a = make(10, .25, 3), b = make(20, .5, 6), c = make(30, .75, 6)
    b.setColorAt(0, new THREE.Color('blue'))
    c.setColorAt(3, new THREE.Color('red'))
    for (const mesh of [a, b, c]) {
      mesh.castShadow = true
      shadows.prepare(mesh)
    }
    const show = (...groups: THREE.InstancedMesh[]) => {
      queue.begin()
      for (const mesh of groups) {
        expect(mesh.intersectsFrustum(camera)).toBe(false)
        expect(mesh.intersectsFrustum(light)).toBe(false)
      }
      queue.end()
    }
    show(a, b)
    const [eye, sun] = queue.children as THREE.InstancedMesh[]
    show(c)
    expect(sun.instanceMatrix.array[3 * 16 + 12]).toBe(33)
    show(a, b)
    for (const draw of [eye, sun]) {
      expect(draw.count).toBe(9)
      expect(draw.instanceMatrix.array[3 * 16 + 12]).toBe(20)
    }
    expect(eye.instanceColor!.getZ(3)).toBe(1)
    expect(eye.geometry.attributes.aFade.getX(3)).toBe(.5)
    const version = sun.instanceMatrix.version
    show()
    show(a, b)
    expect(sun.instanceMatrix.version).toBe(version)
    queue.dispose()
    shadows.dispose()
  })

  it('uses the same compact stone shadow for short stands and preserves camera seams', () => {
    const { queue, light, camera } = stands()
    const shadows = new RideShadows()
    const model = new THREE.IcosahedronGeometry(1, 0)
    model.computeVertexNormals()
    const original = model.attributes.position
    indexStageModel(model)
    const depth = stageDepth(model)
    expect(depth.attributes.position.count).toBe(12)
    expect(depth.index!.count).toBe(original.count)
    const released = vi.fn()
    depth.addEventListener('dispose', released)
    const material = new THREE.MeshLambertMaterial()
    const rows = [2, 4].map(count => {
      const row = new THREE.InstancedMesh(model, material, count)
      row.castShadow = row.userData.caster = true
      row.setColorAt(0, new THREE.Color('red'))
      row.intersectsFrustum = () => true
      clipBatch(row, light)
      shadows.prepare(row)
      queue.track(row)
      return row
    })
    queue.begin()
    for (const row of rows) {
      expect(row.intersectsFrustum(camera)).toBe(false)
      expect(row.intersectsFrustum(light)).toBe(false)
    }
    const [eye, sun] = queue.children as THREE.InstancedMesh[]
    expect(eye.geometry.attributes.position).toBe(original)
    expect(eye.geometry.index).toBe(model.index)
    expect(sun.count).toBe(6)
    expect(sun.geometry.attributes.position).toBe(depth.attributes.position)
    for (let i = 0; i < original.count; i++) {
      const at = sun.geometry.index!.getX(i)
      expect(new THREE.Vector3().fromBufferAttribute(sun.geometry.attributes.position, at))
        .toEqual(new THREE.Vector3().fromBufferAttribute(original, i))
    }
    const subset = new THREE.BufferGeometry().setAttribute('position', original).setIndex([0, 1, 2])
    expect(stageDepth(subset)).toBe(subset)
    subset.setIndex(model.index)
    subset.setDrawRange(3, 6)
    expect(stageDepth(subset)).toBe(subset)
    subset.setDrawRange(0, Infinity)
    subset.addGroup(0, 3)
    expect(stageDepth(subset)).toBe(subset)
    subset.clearGroups()
    subset.morphAttributes.position = [original.clone()]
    expect(stageDepth(subset)).toBe(subset)
    queue.dispose()
    shadows.dispose()
    model.dispose()
    expect(released).toHaveBeenCalledOnce()
    expect(stageDepth(model)).toBe(model)
  })

  it('keeps all caster poses and uploads colours and fade masks only for the camera', () => {
    const { queue, light, camera, make } = stands()
    const shadows = new RideShadows()
    const one = make(8, 0.25)
    const two = make(22, 0.5)
    for (const mesh of [one, two]) {
      mesh.castShadow = true
      shadows.prepare(mesh)
    }
    queue.begin()
    expect(one.intersectsFrustum(camera)).toBe(false)
    expect(one.intersectsFrustum(light)).toBe(false)
    expect(two.intersectsFrustum(light)).toBe(false)
    const [eye, sun] = queue.children as THREE.InstancedMesh[]
    expect(queue.children).toHaveLength(2)
    expect(eye.count).toBe(3)
    expect(sun.castShadow).toBe(true)
    expect(sun.intersectsFrustum(camera)).toBe(false)
    expect(sun.intersectsFrustum(light)).toBe(true)
    expect(sun.customDepthMaterial).toBeInstanceOf(THREE.MeshDepthMaterial)
    expect(sun.customDepthMaterial).not.toBe(one.customDepthMaterial)
    const released = vi.fn()
    sun.customDepthMaterial!.addEventListener('dispose', released)
    expect(sun.count).toBe(6)
    expect(sun.instanceMatrix.array[3 * 16 + 12]).toBe(22)
    expect(eye.instanceColor!.getX(1)).toBe(one.instanceColor!.getX(1))
    expect(Array.from(eye.geometry.attributes.aFade.array.slice(0, 3))).toEqual([.25, .25, .25])
    expect(sun.instanceColor).toBeNull()
    expect(sun.geometry.attributes.aFade.count).toBe(1)
    const version = sun.instanceMatrix.version
    one.instanceColor!.needsUpdate = true
    two.geometry.attributes.aFade.setX(0, .75)
    queue.end()
    queue.begin()
    one.intersectsFrustum(light)
    two.intersectsFrustum(light)
    expect(sun.instanceMatrix.version).toBe(version)
    queue.end()
    expect(two.intersectsFrustum(light)).toBe(true)
    queue.begin()
    expect(sun.visible).toBe(false)
    expect(two.intersectsFrustum(light)).toBe(false)
    expect(sun.count).toBe(3)
    expect(sun.instanceMatrix.array[12]).toBe(22)
    expect(eye.visible).toBe(false)
    queue.dispose()
    expect(released).toHaveBeenCalledOnce()
    shadows.dispose()
  })

  it.each([3, 6, 33])('reselects sun instances on a lens cut across %i fixed trees', count => {
    const light = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().makeOrthographic(-900, 900, 100, -100, -100, 100))
    const casters = new ShadowBounds()
    const queue = new SceneryDraws(light, false, casters)
    const shadows = new RideShadows()
    const model = new THREE.BoxGeometry()
    model.clearGroups()
    const row = new THREE.InstancedMesh(model, new THREE.MeshLambertMaterial(), count)
    row.castShadow = row.userData.sharedScenery = row.userData.cameraInstances = true
    for (let i = 0; i < count; i++) {
      row.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 20, 0, -10))
      row.setColorAt(i, new THREE.Color('green'))
    }
    shadows.prepare(row)
    queue.track(row)
    const look = (camera: THREE.Camera | null) => {
      casters.update(camera, new THREE.Vector3(0, 1, 0))
      queue.begin()
      expect(row.intersectsFrustum(light)).toBe(false)
      queue.end()
      return queue.children[0] as THREE.InstancedMesh
    }
    const camera = new THREE.OrthographicCamera(-4, 4, 4, -4, .1, 100)
    for (const x of [0, (count - 1) * 20, 20]) {
      camera.position.x = x
      camera.updateMatrixWorld()
      const draw = look(camera)
      expect(draw.count).toBe(1)
      expect(draw.instanceMatrix.array[12]).toBe(x)
      const version = draw.instanceMatrix.version
      expect(look(camera).instanceMatrix.version).toBe(version)
      expect(row.count).toBe(count)
    }
    expect(look(new THREE.ArrayCamera()).count).toBe(count)
    expect(look(camera).count).toBe(1)
    expect(look(null).count).toBe(count)
    queue.dispose()
    row.dispose()
    model.dispose()
    row.material.dispose()
    shadows.dispose()
  })

  it('clips fixed stands to the sun map independently of the camera and keeps offscreen shadows', () => {
    const { queue, light, camera } = stands()
    const shadows = new RideShadows()
    const model = new THREE.BoxGeometry()
    model.clearGroups()
    const material = new THREE.MeshLambertMaterial()
    const row = new THREE.InstancedMesh(model, material, 6)
    row.castShadow = row.userData.sharedScenery = row.userData.cameraInstances = true
    row.intersectsFrustum = () => true
    for (let i = 0; i < row.count; i++) {
      row.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 20, 0, 0))
      row.setColorAt(i, new THREE.Color('green'))
    }
    shadows.prepare(row)
    queue.track(row)
    const slice = (view: THREE.Frustum, x: number, radius = 4) =>
      view.setFromProjectionMatrix(new THREE.Matrix4().makeOrthographic(x - radius, x + radius, 5, -5, -5, 5))
    const draw = (x: number, radius = 4) => {
      queue.begin()
      expect(row.intersectsFrustum(slice(camera, 0))).toBe(false)
      expect(row.intersectsFrustum(slice(light, x, radius))).toBe(false)
      expect(row.count).toBe(6)
      queue.end()
      const [eye, sun] = queue.children as THREE.InstancedMesh[]
      expect(eye.count).toBe(1)
      expect(eye.instanceMatrix.array[12]).toBe(0)
      return sun
    }
    const page = draw(80)
    expect(page.count).toBe(1)
    expect(page.instanceMatrix.array[12]).toBe(80)
    const version = page.instanceMatrix.version
    expect(draw(80).instanceMatrix.version).toBe(version)
    expect(draw(60).instanceMatrix.array[12]).toBe(60)
    expect(draw(50, 70).count).toBe(6)
    expect(draw(180).visible).toBe(false)
    expect(draw(20).instanceMatrix.array[12]).toBe(20)
    row.onBeforeShadow = vi.fn()
    queue.begin()
    expect(row.intersectsFrustum(slice(light, 180))).toBe(true)
    queue.end()
    queue.dispose()
    row.dispose()
    model.dispose()
    material.dispose()
    shadows.dispose()
  })

  it('updates a clipped shadow view when a camera cut leaves the number of casters unchanged', () => {
    const { queue, light } = stands()
    const shadows = new RideShadows()
    const model = new THREE.BoxGeometry()
    model.clearGroups()
    const row = new THREE.InstancedMesh(model, new THREE.MeshLambertMaterial(), 12)
    row.userData.caster = true
    for (let i = 0; i < row.count; i++) {
      row.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 35, 0, 0))
      row.setColorAt(i, new THREE.Color(1, 0, 0))
    }
    clipBatch(row, light)
    const caster = row.children[1] as THREE.InstancedMesh
    caster.castShadow = true
    shadows.prepare(caster)
    queue.track(caster)
    for (const x of [70, 315, 0]) {
      light.setFromProjectionMatrix(new THREE.Matrix4().makeOrthographic(x - 5, x + 5, 5, -5, -5, 5))
      queue.begin()
      expect(caster.intersectsFrustum(light)).toBe(false)
      expect(queue.children).toHaveLength(1)
      const page = queue.children[0] as THREE.InstancedMesh
      expect(page.count).toBe(1)
      expect(page.instanceMatrix.array[12]).toBe(x)
      queue.end()
    }
    queue.dispose()
    shadows.dispose()
  })

  it('respects per-sector culling and falls back for custom shadows', () => {
    const { queue, light } = stands()
    const shadows = new RideShadows()
    const model = new THREE.BoxGeometry()
    model.clearGroups()
    const material = new THREE.MeshLambertMaterial()
    const create = (visible: boolean) => {
      const row = new THREE.InstancedMesh(model, material, 4)
      row.castShadow = row.userData.sharedCaster = true
      row.intersectsFrustum = view => view === light && visible
      shadows.prepare(row)
      queue.track(row)
      return row
    }
    const a = create(true), b = create(true), culled = create(false)
    queue.begin()
    expect(culled.intersectsFrustum(light)).toBe(false)
    expect(queue.children).toHaveLength(0)
    expect(a.intersectsFrustum(light)).toBe(false)
    expect(b.intersectsFrustum(light)).toBe(false)
    const [page] = queue.children as THREE.InstancedMesh[]
    expect(page.instanceColor).toBeNull()
    expect(page.count).toBe(8)
    const custom = create(true)
    custom.customDepthMaterial = new THREE.MeshDepthMaterial()
    expect(custom.intersectsFrustum(light)).toBe(true)
    const hooked = create(true)
    hooked.onBeforeShadow = vi.fn()
    expect(hooked.intersectsFrustum(light)).toBe(true)
    expect(queue.children).toHaveLength(1)
    expect(page.count).toBe(8)
    custom.customDepthMaterial.dispose()
    queue.dispose()
    shadows.dispose()
  })
})

it('reuses the rigid facade depth index and stops after the last close house around a bend', () => {
  const { queue, camera } = stands(true)
  const model = new THREE.IcosahedronGeometry(1, 0)
  const n = model.attributes.position.count
  model.setAttribute('aPane', new THREE.Uint8BufferAttribute(new Uint8Array(2 * n), 2, true))
  indexStageModel(model)
  const common = stageDepth(model)
  expect(common.attributes.position.count).toBe(12)
  const material = new THREE.MeshLambertMaterial()
  material.userData.fixedFacade = true
  const homes = new THREE.InstancedMesh(model, material, 5)
  homes.userData.sharedScenery = true
  const offsets = [21, 100, -32, 45, 80]
  for (const [i, x] of offsets.entries()) {
    homes.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, 0))
    homes.setColorAt(i, new THREE.Color())
  }
  homes.intersectsFrustum = () => true
  queue.track(homes)
  const eye = new THREE.PerspectiveCamera()
  const check = (x: number, count: number) => {
    eye.position.x = x
    eye.updateMatrixWorld()
    queue.begin(eye)
    expect(homes.intersectsFrustum(camera)).toBe(false)
    const page = queue.children[0] as THREE.InstancedMesh
    const cover = page.children[0] as THREE.InstancedMesh
    expect(cover.intersectsFrustum(camera)).toBe(count > 0)
    if (count) expect(cover.count).toBe(count)
    expect(cover.geometry).toBe(common)
    expect(cover.instanceMatrix).toBe(page.instanceMatrix)
    expect(page.geometry.index).toBe(model.index)
    for (const [key, a] of Object.entries(model.attributes)) expect(page.geometry.attributes[key]).toBe(a)
    expect(page.count).toBe(offsets.length)
  }
  check(0, 3)
  check(80, 5)
  check(145, 0)
  homes.matrixWorld.makeTranslation(5500, 0, 0)
  check(5500, 3)
  check(0, 0)
  queue.dispose()
  homes.dispose()
  material.dispose()
  model.dispose()
})
