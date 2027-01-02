import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { CameraInstances, clipBatch, clipPlacements, clipRibbon, indexStageModel } from '../../packages/terrae-worlds/src/shared-scene/tour-visibility'
import { supporter } from '../../packages/terrae-worlds/src/shared-scene/tour-roadside'
import { detailedBuilding } from '../../packages/terrae-worlds/src/shared-scene/architecture'
import { markWindows } from '../../packages/terrae-worlds/src/shared-scene/village-glass'
import { rideModel } from '../../packages/terrae-worlds/src/shared-scene/world-model'

function look(x: number) {
  const view = new THREE.OrthographicCamera(-12, 12, 12, -12, 1, 100)
  view.position.set(x, 0, 15)
  view.updateMatrixWorld()
  return new THREE.Frustum().setFromProjectionMatrix(view.projectionMatrix.clone().multiply(view.matrixWorldInverse))
}
describe('Grand Tour rendering', () => {
  it('restores every packed terrain band after another part of the course occupied its slots', () => {
    const g = new THREE.PlaneGeometry(2304, 48, 768, 6)
    const mesh = new THREE.Mesh(g)
    const source = g.index!.array
    const snapshot = source.slice()
    clipRibbon(mesh)
    const draw = (x: number) => {
      mesh.intersectsFrustum(look(x))
      return Array.from(g.index!.array.slice(g.drawRange.start, g.drawRange.start + g.drawRange.count))
    }
    const left = draw(-980)
    expect(left.length).toBeGreaterThan(0)
    const version = g.index!.version
    expect(draw(-980)).toEqual(left)
    expect(g.index!.version).toBe(version)
    expect(draw(850)).not.toEqual(left)
    expect(draw(8000)).toEqual([])
    expect(draw(-980)).toEqual(left)
    mesh.matrixWorld.makeTranslation(1960, 0, 0)
    expect(draw(980)).toEqual(left)
    expect(g.index!.array).not.toBe(source)
    expect(source).toEqual(snapshot)
  })

  it('slides past the first terrain tile without re-uploading the rest of the hillside', () => {
    const g = new THREE.PlaneGeometry(6, 2400, 6, 2400).rotateZ(Math.PI / 2)
    const source = g.index!.array
    const mesh = new THREE.Mesh(g)
    clipRibbon(mesh, 7)
    const draw = (x: number) => {
      const view = new THREE.OrthographicCamera(x, 950, 12, -12, 1, 100)
      view.position.z = 15
      view.updateMatrixWorld()
      mesh.intersectsFrustum(
        new THREE.Frustum().setFromProjectionMatrix(view.projectionMatrix.clone().multiply(view.matrixWorldInverse)),
      )
      const { start, count } = g.drawRange
      const rendered = g.index!.array.subarray(start, start + count)
      const first = Math.floor((1200 + x) / 24) * 24 * 36
      expect(count).toBe(Math.ceil(2150 / 24) * 24 * 36 - first)
      expect(rendered.every((v, i) => v === source[first + i])).toBe(true)
      return start
    }
    const start = draw(-990)
    expect(draw(-964)).toBe(start + 24 * 36)
    expect(g.index!.updateRanges.reduce((n, r) => n + r.count, 0)).toBeLessThan(g.drawRange.count / 4)
    expect(draw(-990)).toBe(start)
    draw(-1199)
    draw(910)
  })

  it('matches individual frustum tests on valley grids, partial tiles and repeated camera cuts', () => {
    for (const columns of [29, 55, 98]) {
      const g = new THREE.PlaneGeometry(columns - 1, 237, columns - 1, 237)
      const mesh = new THREE.Mesh(g), reference = new THREE.Mesh(g.clone())
      const original = g.index!.array.slice()
      clipRibbon(mesh, columns)
      clipRibbon(reference, columns)
      const visible = (geometry: THREE.BufferGeometry) => {
        const { start, count } = geometry.drawRange
        return geometry.index!.array.slice(start, start + count)
      }
      const camera = new THREE.PerspectiveCamera(54, 16 / 9, 1, 155)
      for (const x of [-35, 18, 240, -1, 37, -35]) {
        camera.position.set(x, x / 2, 30)
        camera.lookAt(x * .5, x + 12, 0)
        camera.updateMatrixWorld()
        const view = new THREE.Frustum().setFromProjectionMatrix(camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse))
        // A custom view takes the individual box path, without plane masks.
        const boxes = { intersectsBox: (box: THREE.Box3) => view.intersectsBox(box) } as THREE.Frustum
        expect(mesh.intersectsFrustum(view)).toBe(reference.intersectsFrustum(boxes))
        const packed = visible(g), simple = visible(reference.geometry)
        expect(packed.length).toBe(simple.length)
        expect(packed.every((v, i) => v === simple[i])).toBe(true)
      }
      // A wide view contains even the last incomplete tile. Retain the
      // full triangle set including each face's original winding.
      mesh.intersectsFrustum(new THREE.Frustum().setFromProjectionMatrix(new THREE.OrthographicCamera(-150, 150, 150, -150, -1, 1).projectionMatrix))
      const drawn = visible(g)
      expect(drawn.length).toBe(original.length)
      const triples = (a: typeof original) => {
        const ids = new Set<number>()
        const n = g.attributes.position.count
        for (let i = 0; i < a.length; i += 3) ids.add((a[i] * n + a[i + 1]) * n + a[i + 2])
        return ids
      }
      const faces = triples(original)
      for (const id of triples(drawn)) faces.delete(id)
      expect(faces.size).toBe(0)
      reference.geometry.dispose()
      g.dispose()
    }
  })

  it('culls individual crowns even in a short row, keeping shadow casters on the far side', () => {
    const geometry = new THREE.BoxGeometry(2, 8, 2)
    geometry.setAttribute('aLeaf', new THREE.BufferAttribute(new Uint8Array(geometry.attributes.position.count), 1))
    const row = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial(), 5)
    row.userData.caster = true
    for (let i = 0; i < row.count; i++) {
      row.setMatrixAt(i, new THREE.Matrix4().makeTranslation(8 * i, 0, 0))
      row.setColorAt(i, new THREE.Color(i / 4, 0, 0))
    }
    const sun = look(32)
    clipBatch(row, sun)
    const [main, depth] = row.children as THREE.InstancedMesh[]
    row.updateMatrixWorld()
    expect(main.intersectsFrustum(look(0))).toBe(true)
    expect(main.count).toBe(2)
    expect(depth.intersectsFrustum(sun)).toBe(true)
    expect(depth.count).toBe(2)
    expect(depth.instanceMatrix.array[12]).toBe(24)
    // The branch padding must retain the crown at x=16 as the view approaches.
    expect(main.intersectsFrustum(look(2))).toBe(true)
    expect(main.count).toBe(3)
    expect(main.instanceColor!.getX(2)).toBe(.5)
    expect(row.count).toBe(5)
  })

  it('reuses complete stands, but rechecks boundaries, caster receivers and seasonal paint', () => {
    const row = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 12)
    row.userData.caster = true
    for (let i = 0; i < row.count; i++) {
      row.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i - 6, 0, 0))
      row.setColorAt(i, new THREE.Color(i / 12, 0, 0))
    }
    const view = look(0), sun = look(0)
    const boxes = vi.spyOn(view, 'intersectsBox')
    let cutoff = -10
    clipBatch(row, sun, { intersectsBox: b => b.min.x > cutoff }, true)
    const [main, depth] = row.children as THREE.InstancedMesh[]
    row.updateMatrixWorld()
    expect(main.intersectsFrustum(view)).toBe(true)
    const version = main.instanceMatrix.version
    expect(main.intersectsFrustum(view)).toBe(true)
    expect(main.count).toBe(12)
    expect(boxes).not.toHaveBeenCalled()
    row.setColorAt(11, new THREE.Color('cyan'))
    row.instanceColor!.needsUpdate = true
    main.intersectsFrustum(view)
    expect(main.instanceColor!.getY(11)).toBe(1)
    expect(main.instanceMatrix.version).toBe(version)
    depth.intersectsFrustum(sun)
    expect(depth.count).toBe(12)
    cutoff = 0
    depth.intersectsFrustum(sun)
    expect(depth.count).toBe(3)
    main.intersectsFrustum(look(16))
    expect(main.count).toBe(4)
    expect(main.instanceColor!.getY(3)).toBe(1)
    const partial = main.instanceMatrix.version
    row.setColorAt(8, new THREE.Color('blue'))
    row.instanceColor!.needsUpdate = true
    main.intersectsFrustum(look(16))
    expect(main.instanceMatrix.version).toBe(partial)
    expect(main.instanceColor!.getZ(0)).toBe(1)
    main.intersectsFrustum(view)
    expect(main.instanceMatrix.array).toEqual(row.instanceMatrix.array)
    expect(main.instanceColor!.array).toEqual(row.instanceColor!.array)
  })

  it('keeps exact contacts on both sides of the view across full and partial bands', () => {
    const source = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 37)
    const page = new CameraInstances()
    const out = new THREE.InstancedBufferAttribute(new Float32Array(16 * source.count), 16)
    const boxes = Array.from({ length: source.count }, (_, i) => {
      const matrix = new THREE.Matrix4().makeTranslation(3 * i, i % 4, -(i % 5))
      source.setMatrixAt(i, matrix)
      return new THREE.Box3().setFromBufferAttribute(source.geometry.getAttribute('position') as THREE.BufferAttribute)
        .applyMatrix4(matrix).expandByScalar(1.6)
    })
    for (const sign of [-1, 1]) {
      for (const i of [0, 15, 16, 31, 32, 36]) {
        const x = sign > 0 ? boxes[i].max.x : boxes[i].min.x
        const view = look(x)
        const plane = view.planes.find(p => p.normal.x === sign)!
        for (const delta of [0, -1e-10, 1e-10]) {
          plane.constant = -sign * x + delta
          page.update(source, view)
          page.copy(source.instanceMatrix, out, 0)
          const actual = Array.from({ length: page.count }, (_, j) => out.array[16 * j + 12])
          expect(actual).toEqual(boxes.flatMap((box, j) => view.intersectsBox(box) ? [3 * j] : []))
        }
      }
    }
  })

  it('retains a multi-band selection until any caster changes, including in the last partial band', () => {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 35)
    const colours = new THREE.InstancedBufferAttribute(new Float32Array(35 * 3), 3)
    const target = new THREE.InstancedBufferAttribute(new Float32Array(36 * 3).fill(-1), 3)
    for (let i = 0; i < mesh.count; i++) {
      mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i / 10, 0, 0))
      colours.setXYZ(i, i, 0, 0)
    }
    const page = new CameraInstances()
    const view = look(0)
    function read(skip: number) {
      page.update(mesh, view, { intersectsBox: box => Math.round((box.min.x + box.max.x) * 5) !== skip })
      page.copy(colours, target, 1)
      expect(target.getX(0)).toBe(-1)
      expect(Array.from({ length: page.count }, (_, i) => target.getX(i + 1)))
        .toEqual(Array.from({ length: mesh.count }, (_, i) => i).filter(i => i !== skip))
    }
    read(33)
    const revision = page.revision
    read(33)
    expect(page.revision).toBe(revision)
    read(34)
    expect(page.revision).toBeGreaterThan(revision)
    read(15)
    read(16)
    mesh.count = 2
    read(0)
    mesh.count = 0
    read(-1)
    mesh.count = 35
    read(-1)
  })

  it('keeps free ride instance order on equal-size selections, transforms and tile changes', () => {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 16)
    for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(3 * i, 0, 0))
    const page = new CameraInstances()
    const out = new THREE.InstancedBufferAttribute(new Float32Array(16 * 16), 16)
    function visible(x: number) {
      page.update(mesh, look(x))
      page.copy(mesh.instanceMatrix, out, 0)
      return Array.from({ length: page.count }, (_, i) => out.array[16 * i + 12])
    }
    expect(visible(0)).toEqual([0, 3, 6, 9, 12])
    const revision = page.revision
    visible(0)
    expect(page.revision).toBe(revision)
    expect(visible(45)).toEqual([33, 36, 39, 42, 45])
    expect(page.revision).toBeGreaterThan(revision)
    mesh.position.x = 45
    mesh.updateMatrixWorld()
    expect(visible(45)).toEqual([0, 3, 6, 9, 12])
    mesh.count = 5
    expect(visible(0)).toEqual([])
    expect(visible(51)).toEqual([0, 3, 6, 9, 12])
    mesh.setMatrixAt(3, new THREE.Matrix4().makeTranslation(200, 0, 0))
    mesh.instanceMatrix.needsUpdate = true
    expect(visible(51)).toEqual([0, 3, 6, 12])
  })

  it('keeps offscreen shadow casters, full inventories, paint and transform changes after seeks', () => {
    const source = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 48)
    source.userData.caster = true
    for (let i = 0; i < 48; i++) {
      source.setMatrixAt(i, new THREE.Matrix4().makeTranslation(3 * i, 0, 0))
      source.setColorAt(i, new THREE.Color(i / 48, 0, 0))
    }
    const sun = look(102)
    clipBatch(source, sun)
    const [main, depth] = source.children as THREE.InstancedMesh[]
    source.updateMatrixWorld()
    const seen = (child: THREE.InstancedMesh, view: THREE.Frustum) => {
      if (!child.intersectsFrustum(view)) return []
      return Array.from({ length: child.count }, (_, i) => child.instanceMatrix.array[i * 16 + 12])
    }
    expect(seen(main, look(0))).toContain(0)
    expect(seen(main, look(0))).not.toContain(102)
    expect(seen(depth, look(0))).toEqual([])
    expect(seen(depth, sun)).toContain(102)
    expect(seen(depth, sun)).not.toContain(0)
    expect(seen(main, look(102))).toContain(102)
    expect(seen(main, look(350))).toEqual([])
    source.setColorAt(0, new THREE.Color('cyan'))
    source.instanceColor!.needsUpdate = true
    expect(seen(main, look(0))).toContain(0)
    expect(main.instanceColor!.getY(0)).toBe(1)
    expect(source.count).toBe(48)
    source.position.x = 400
    source.updateMatrixWorld()
    expect(seen(main, look(0))).toEqual([])
    expect(seen(main, look(400))).toContain(0)
  })

  it('replays partial bands in order across camera cuts, paint changes and moving receivers', () => {
    const source = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 49)
    source.userData.caster = true
    for (let i = 0; i < source.count; i++) {
      source.setMatrixAt(i, new THREE.Matrix4().makeTranslation((i % 7) - 3, 0, 0))
      source.setColorAt(i, new THREE.Color(i / 64, 0, 0))
    }
    const view = look(0), sun = look(0)
    let cut = 0
    clipBatch(source, sun, { intersectsBox: b => b.min.x + b.max.x >= cut * 2 }, true)
    const [main, depth] = source.children as THREE.InstancedMesh[]
    source.updateMatrixWorld()
    const ids = Array.from({ length: source.count }, (_, i) => i)
    const x = (i: number) => i % 7 - 3
    function verify(batch: THREE.InstancedMesh, lens: THREE.Frustum, visible: number[]) {
      expect(batch.intersectsFrustum(lens)).toBe(visible.length > 0)
      expect(batch.count).toBe(visible.length)
      expect(Array.from({ length: batch.count }, (_, i) => batch.instanceMatrix.array[16 * i + 12])).toEqual(visible.map(x))
      if (batch.instanceColor)
        expect(Array.from({ length: batch.count }, (_, i) => batch.instanceColor!.getX(i)))
          .toEqual(visible.map(i => source.instanceColor!.getX(i)))
    }
    for (const edge of [-6, 0, 3, 0, 1, 0, -6]) {
      view.planes[0].setComponents(1, 0, 0, -edge - 2)
      const visible = ids.filter(i => x(i) >= edge)
      verify(main, view, visible)
      const revision = main.instanceMatrix.version
      source.setColorAt(48, new THREE.Color(1, .2, .3))
      source.instanceColor!.needsUpdate = true
      verify(main, view, visible)
      expect(main.instanceMatrix.version).toBe(revision)
      for (cut of [3, 4, -3, 0]) verify(depth, sun, ids.filter(i => x(i) >= cut))
    }
    // Same size, different people, including both sides of the 16th bit.
    view.planes[0].setComponents(-1, 0, 0, -2)
    verify(main, view, ids.filter(i => x(i) <= 0))
    view.planes[0].setComponents(1, 0, 0, -2)
    verify(main, view, ids.filter(i => x(i) >= 0))
  })

  it('rechecks the world matrix for both stand passes and respects custom object tests', () => {
    const row = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 12)
    row.userData.caster = true
    for (let i = 0; i < row.count; i++) {
      row.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i - 6, 0, 0))
      row.setColorAt(i, new THREE.Color())
    }
    const eye = look(0), sun = look(60)
    clipBatch(row, sun)
    const [main, depth] = row.children as THREE.InstancedMesh[]
    for (const x of [0, 60, 0]) {
      row.matrixWorld.makeTranslation(x, 0, 0)
      expect(main.intersectsFrustum(eye)).toBe(x === 0)
      expect(depth.intersectsFrustum(sun)).toBe(x === 60)
    }
    const reject = vi.spyOn(eye, 'intersectsObject').mockReturnValue(false)
    expect(main.intersectsFrustum(eye)).toBe(false)
    expect(reject).toHaveBeenCalledWith(main)
    row.geometry.dispose()
    row.material.dispose()
    main.dispose()
    depth.dispose()
    row.dispose()
  })

  it('checks the previous tree against each new eye and preserves the full transform for rotated rows', () => {
    const geo = new THREE.BoxGeometry()
    const trees = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), 3)
    const boxes = [-40, 0, 40].map((x, i) => {
      trees.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, 0))
      return new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, 0, 0), new THREE.Vector3(2, 4, 2))
    })
    clipPlacements(trees, boxes)
    const view = look(40)
    const check = vi.spyOn(view, 'intersectsBox')
    expect(trees.intersectsFrustum(view)).toBe(true)
    expect(check).toHaveBeenCalledTimes(3)
    check.mockClear()
    expect(trees.intersectsFrustum(view)).toBe(true)
    expect(check).toHaveBeenCalledTimes(1)
    expect(trees.intersectsFrustum(look(20))).toBe(false)
    expect(trees.intersectsFrustum(look(-40))).toBe(true)
    for (const transform of [
      new THREE.Matrix4().makeTranslation(-53, 2, 1),
      new THREE.Matrix4().makeRotationY(.5).scale(new THREE.Vector3(2, 1, .5)),
    ]) {
      trees.matrixWorld.copy(transform)
      for (let x = -100; x < 100; x += 2) {
        const eye = look(x)
        const visible = eye.intersectsObject(trees) && boxes.some(b => eye.intersectsBox(b.clone().applyMatrix4(transform)))
        expect(trees.intersectsFrustum(eye)).toBe(visible)
      }
    }
    trees.matrixWorld.identity()
    trees.geometry = new THREE.BoxGeometry(2, 3, 2)
    expect(trees.intersectsFrustum(look(20))).toBe(true)
  })

  it('keeps the original terrain triangles and road contact index when changing cameras', () => {
    for (const columns of [undefined, 17]) {
      const g = new THREE.PlaneGeometry(32, 600, 16, 300).rotateZ(Math.PI / 2)
      const snapshot = g.index!.array.slice(),
        contact = g.index!.array
      const mesh = new THREE.Mesh(g)
      clipRibbon(mesh, columns)
      for (const x of [203, -205, 0, 203]) {
        expect(mesh.intersectsFrustum(look(x))).toBe(true)
        const drawn = new Set(g.index!.array.slice(g.drawRange.start, g.drawRange.start + g.drawRange.count))
        expect(g.drawRange.count).toBeLessThan(snapshot.length)
        for (let i = 0; i < g.attributes.position.count; i++) {
          if (Math.abs(g.attributes.position.getX(i) - x) <= 12) expect(drawn.has(i)).toBe(true)
        }
      }
      expect(contact).toEqual(snapshot)
    }
  })

  it('reuses corners without welding any pigment, facet normal or arm joint across a seam', () => {
    const geo = supporter()
    const count = geo.attributes.position.count
    indexStageModel(geo)
    const remap = geo.index!.array
    expect(remap.length).toBe(count)
    expect(new Set(remap).size).toBeLessThan(count)
    for (const a of Object.values(geo.attributes)) {
      const flat = Array.from(remap).flatMap((i) => Array.from(a.array.slice(i * a.itemSize, (i + 1) * a.itemSize)))
      expect(flat.every((value, i) => value === a.array[i])).toBe(true)
    }
    const fans = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), 14)
    fans.userData.caster = true
    fans.setColorAt(0, new THREE.Color('red'))
    clipBatch(fans, look(0))
    const [main, sun] = fans.children as THREE.InstancedMesh[]
    expect(main.geometry).toBe(geo)
    const depth = sun.geometry
    expect(depth.attributes.position.count).toBeLessThan(new Set(remap).size)
    const coords = depth.attributes.position
    const xyz = geo.attributes.position
    const keys = depth.index!.array
    expect(
      Array.from(keys).every((id, i) => depth.attributes.aPart.getX(id) < 0 === geo.attributes.aPart.getX(i) < 0),
    ).toBe(true)
    expect(keys.length).toBe(count)
    expect(
      keys.every(
        (id, i) =>
          coords.getX(id) === xyz.getX(i) && coords.getY(id) === xyz.getY(i) && coords.getZ(id) === xyz.getZ(i),
      ),
    ).toBe(true)
    const parts = new Set(geo.attributes.aPart.array)
    expect(parts).toEqual(new Set([-2, -1, 0, 1, 2, 3, 5]))
    geo.dispose()
  })
})

it.each([true, false])('keeps animated triangles on one hand at every detail level (clapping %s)', (clap) => {
  const supporterMesh = supporter(clap)
  indexStageModel(supporterMesh)
  const { frontRow, backRow } = supporterMesh.userData
  const rows: THREE.BufferGeometry[] = [frontRow, supporterMesh, backRow]
  expect(rows[0].index!.count).toBeGreaterThan(rows[1].index!.count)
  expect(rows[1].index!.count).toBeGreaterThan(rows[2].index!.count)
  for (const row of rows) {
    const { position, aPart } = row.attributes
    expect(position.count).toBe(aPart.count)
    const triangles = row.index!.array
    let split = 0
    for (let i = 0; i < triangles.length; i += 3) {
      const k = triangles[i]
      if (aPart.getX(k) >= 0) continue
      const x = position.getX(k)
      if (x * position.getX(triangles[i + 1]) <= 0 || x * position.getX(triangles[i + 2]) <= 0) split++
    }
    expect(split).toBe(0)
  }
  supporterMesh.dispose()
})

it('resolves bucket collisions without quantising nearby vertices or changing colours', () => {
  const mesh = new THREE.BufferGeometry()
  // All four corners occupy the same millimetre in model space.
  const xyz = new Float32Array(60 * 3)
  const inks = new Uint8Array(60)
  for (let i = 0; i < 60; i++) {
    xyz[i * 3] = 0.0001 * (i % 4)
    inks[i] = i % 3
  }
  mesh.setAttribute('position', new THREE.BufferAttribute(xyz, 3))
  mesh.setAttribute('ink', new THREE.BufferAttribute(inks, 1, true))
  indexStageModel(mesh)
  expect(Array.from(mesh.index!.array)).toEqual(Array.from({ length: 60 }, (_, i) => i % 12))
  mesh.dispose()
})

it.each(['casa-blue', 'casa-red', 'casa-tall', 'house', 'cottage', 'locanda', 'casa_torre'] as const)(
  'preserves existing lights and maps separate lit panes on the new elevations of %s',
  (name) => {
    const base = rideModel(name)
    const result = detailedBuilding(name, base)
    markWindows(result)
    const original = base.getAttribute('aPart')
    const part = result.getAttribute('aPart')
    const uv = result.getAttribute('aPane')
    expect(uv.count).toBe(part.count)
    expect(uv.normalized).toBe(true)
    expect(part.array.slice(0, original.count)).toEqual(original.array)
    const old = new Set(original.array)
    const added = new Map<number, Set<string>>()
    for (let i = original.count; i < part.count; i++) {
      const room = part.getX(i)
      if (!room) continue
      expect(old.has(room)).toBe(false)
      expect(room).toBeLessThan(90)
      if (!added.has(room)) added.set(room, new Set())
      added.get(room)!.add([uv.getX(i), uv.getY(i)].join(','))
    }
    expect(added.size).toBeGreaterThan(0)
    for (const corners of added.values()) expect([...corners].sort()).toEqual(['0,0', '0,1', '1,0', '1,1'])
    indexStageModel(result)
    expect(result.index!.count).toBe(part.count)
    expect(base.hasAttribute('aPane')).toBe(false)
    expect(base.index).toBe(null)
    for (const a of Object.values(result.attributes)) {
      const correct = result.index!.array.every((k, i) => {
        for (let j = 0; j < a.itemSize; j++) if (a.array[k * a.itemSize + j] !== a.array[i * a.itemSize + j]) return false
        return true
      })
      expect(correct).toBe(true)
    }
    base.dispose()
    result.dispose()
  },
)

it('keeps the raised hand at the edge of the sun pass under lean and nonuniform scaling', () => {
  const geo = new THREE.BoxGeometry(.4, 1.8, .4).translate(0, .9, 0)
  geo.userData.crowd = true
  const stand = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), 12)
  stand.name = 'summit-fans'
  stand.userData.caster = true
  const m = new THREE.Matrix4().makeRotationZ(-.5).scale(new THREE.Vector3(.6, 1.4, .7))
  for (let i = 0; i < stand.count; i++) {
    stand.setMatrixAt(i, m.clone().setPosition(-i, 0, 0))
    stand.setColorAt(i, new THREE.Color('white'))
  }
  const sun = new THREE.Frustum()
  for (const plane of sun.planes) plane.setComponents(1, 0, 0, 100)
  clipBatch(stand, sun)
  const depth = stand.children[1] as THREE.InstancedMesh
  const reach = new THREE.Vector3(.4, 2, 0).applyMatrix4(m)
  sun.planes[0].constant = -reach.x
  expect(depth.intersectsFrustum(sun)).toBe(true)
  expect(depth.count).toBe(4)
  sun.planes[0].constant = -2
  expect(depth.intersectsFrustum(sun)).toBe(false)
  expect(stand.count).toBe(12)
  stand.dispose()
  geo.dispose()
})
