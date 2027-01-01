import { expect, it } from 'vitest'
import { Float32BufferAttribute, Frustum, Group, Matrix4, Mesh, MeshLambertMaterial, PlaneGeometry } from 'three'
import { horizonTiles } from '../../packages/terrae-worlds/src/shared-scene/horizon-tiles'

const camera = new Frustum().setFromProjectionMatrix(new Matrix4().makeOrthographic(-5, 5, 5, -5, 1, 100))

function tile(x: number, z: number, segments = 1) {
  const geo = new PlaneGeometry(2, 2, segments, segments).translate(x, 0, z)
  geo.setAttribute('color', new Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(.25), 3))
  return geo
}

function draw(mesh: Mesh) {
  if (!mesh.visible || !mesh.intersectsFrustum(camera)) return []
  return Array.from(mesh.geometry.index!.array.slice(0, mesh.geometry.drawRange.count))
}

it('keeps the original order in depth across resolutions and uploads only changes', () => {
  const parent = new Group()
  const material = new MeshLambertMaterial()
  const add = horizonTiles(parent, material, 3, 4)
  const far = tile(0, -70)
  const near = tile(0, -10, 2)
  add(far)
  const a = add(near)
  const b = add(tile(0, -20))
  b.visible = false
  expect(parent.children).toHaveLength(1)
  const mesh = parent.children[0] as Mesh
  expect(mesh.material).toBe(material)
  expect(mesh.receiveShadow).toBe(true)
  expect(mesh.castShadow).toBe(false)
  const coarse = Array.from(far.index!.array)
  const fine = Array.from(near.index!.array, i => i + 9)
  const indices = mesh.geometry.index!
  expect(draw(mesh)).toEqual([...fine, ...coarse])
  for (const key of ['position', 'color', 'normal']) {
    const attr = mesh.geometry.getAttribute(key)
    expect(attr.array.slice(27, 54)).toEqual(near.attributes[key].array)
  }
  indices.onUploadCallback()
  const version = indices.version
  expect(draw(mesh)).toEqual([...fine, ...coarse])
  expect(indices.version).toBe(version)
  expect(indices.updateRanges).toEqual([])
  // Same number of visible tiles. The second tile now starts earlier.
  a.visible = false
  b.visible = true
  expect(draw(mesh)).toEqual([...coarse.map(i => i + 18), ...coarse])
  expect(indices.updateRanges).toEqual([{ start: 0, count: 12 }])
})

it('preserves boundary tiles at a translated origin, including later additions and replacements', () => {
  const parent = new Group()
  const add = horizonTiles(parent, new MeshLambertMaterial(), 2, 2)
  const first = add(tile(106, -20))
  const mesh = parent.children[0] as Mesh
  expect(draw(mesh)).toEqual([])
  parent.position.x = -100
  parent.updateMatrixWorld(true)
  const visible = draw(mesh)
  expect(visible).toHaveLength(6)
  const second = add(tile(100, -10))
  expect(draw(mesh)).toEqual([...visible.map(i => i + 4), ...visible])
  first.release()
  const replacement = add(tile(0, -10))
  first.release()
  expect(draw(mesh)).toEqual(visible.map(i => i + 4))
  parent.position.x = 0
  parent.updateMatrixWorld(true)
  expect(draw(mesh)).toEqual(visible)
  expect(mesh.geometry.attributes.position.getX(0)).toBe(-1)
  second.release()
  replacement.release()
  expect(mesh.visible).toBe(false)
  add(tile(2, -20))
  expect(draw(mesh)).toEqual(visible)
  expect(parent.children).toHaveLength(1)
})

it('handles overflow during a seek and reuses retired slots', () => {
  const parent = new Group()
  const add = horizonTiles(parent, new MeshLambertMaterial(), 2, 1)
  const first = add(tile(0, -5))
  add(tile(1, -6))
  first.release()
  add(tile(2, -7))
  expect(parent.children).toHaveLength(2)
  for (const page of parent.children) expect(draw(page as Mesh)).toHaveLength(6)
})

it('reorders the same visible tiles after a camera reversal without touching their vertices', () => {
  const parent = new Group()
  const add = horizonTiles(parent, new MeshLambertMaterial(), 2, 2)
  const front = tile(0, -20)
  add(front)
  add(tile(0, -60))
  const mesh = parent.children[0] as Mesh
  const indices = Array.from(front.index!.array)
  const second = indices.map(i => i + 4)
  expect(draw(mesh)).toEqual([...indices, ...second])
  const position = mesh.geometry.attributes.position as Float32BufferAttribute
  const version = position.version
  const reverse = new Frustum().setFromProjectionMatrix(
    new Matrix4().makeOrthographic(-5, 5, 5, -5, 1, 100)
      .multiply(new Matrix4().makeRotationY(Math.PI))
      .multiply(new Matrix4().makeTranslation(0, 0, 90)),
  )
  expect(mesh.intersectsFrustum(reverse)).toBe(true)
  expect(Array.from(mesh.geometry.index!.array)).toEqual([...second, ...indices])
  expect(draw(mesh)).toEqual([...indices, ...second])
  expect(position.version).toBe(version)
})

it('addresses the last cells beyond the 16-bit vertex limit', () => {
  const parent = new Group()
  const add = horizonTiles(parent, new MeshLambertMaterial(), 19, 289)
  const hidden = tile(20, -40)
  for (let i = 0; i < 288; i++) add(hidden)
  const edge = tile(0, -10)
  add(edge)
  const page = parent.children[0] as Mesh
  expect(draw(page)).toEqual(Array.from(edge.index!.array, i => 288 * 19 * 19 + i))
})
