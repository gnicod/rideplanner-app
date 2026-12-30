import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { clipBatch, clipRibbon, indexStageModel } from '../../packages/terrae-worlds/src/shared-scene/tour-visibility'
import { supporter } from '../../packages/terrae-worlds/src/shared-scene/tour-roadside'

function look(x: number) {
  const view = new THREE.OrthographicCamera(-12, 12, 12, -12, 1, 100)
  view.position.set(x, 0, 15)
  view.updateMatrixWorld()
  return new THREE.Frustum().setFromProjectionMatrix(view.projectionMatrix.clone().multiply(view.matrixWorldInverse))
}
describe('Grand Tour rendering', () => {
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

  it('keeps the original terrain triangles and road contact index when changing cameras', () => {
    for (const columns of [undefined, 17]) {
      const g = new THREE.PlaneGeometry(32, 600, 16, 300).rotateZ(Math.PI / 2)
      const snapshot = g.index!.array.slice(),
        contact = g.index!.array
      const mesh = new THREE.Mesh(g)
      clipRibbon(mesh, columns)
      for (const x of [203, -205, 0, 203]) {
        expect(mesh.intersectsFrustum(look(x))).toBe(true)
        const drawn = new Set(g.index!.array.slice(0, g.drawRange.count))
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
    expect(keys.length).toBe(count)
    expect(
      keys.every(
        (id, i) =>
          coords.getX(id) === xyz.getX(i) && coords.getY(id) === xyz.getY(i) && coords.getZ(id) === xyz.getZ(i),
      ),
    ).toBe(true)
    const parts = new Set(geo.attributes.aPart.array)
    expect(parts).toEqual(new Set([-2, -1, 0, 2, 3]))
    geo.dispose()
  })
})
