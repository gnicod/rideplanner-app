import { expect, it } from 'vitest'
import { Box3, Vector3, Frustum, Matrix4, Mesh, PlaneGeometry } from 'three'
import { clipBands, clipGrid } from '../../packages/terrae-worlds/src/shared-scene/grid-visibility'

it('retains shared band edges, the last partial row and the whole grid on a wider cut', () => {
  const mesh = new Mesh(new PlaneGeometry(4, 19, 4, 19))
  mesh.position.set(12, 0, -5)
  mesh.updateMatrixWorld()
  clipGrid(mesh, 4, 19)
  const visible = (top: number, bottom: number) => mesh.intersectsFrustum(
    new Frustum().setFromProjectionMatrix(new Matrix4().makeOrthographic(11, 13, top, bottom, 1, 10)),
  )
  expect(visible(11, 10)).toBe(false)
  expect(visible(1.6, 1.4)).toBe(true)
  expect(mesh.geometry.drawRange).toEqual({ start: 0, count: 16 * 4 * 6 })
  expect(visible(-8, -9)).toBe(true)
  expect(mesh.geometry.drawRange).toEqual({ start: 16 * 4 * 6, count: 3 * 4 * 6 })
  expect(visible(11, -11)).toBe(true)
  expect(mesh.geometry.drawRange).toEqual({ start: 0, count: 19 * 4 * 6 })
})

it('leaves irregular stream cutouts alone', () => {
  const mesh = new Mesh(new PlaneGeometry(4, 19, 4, 19))
  mesh.geometry.setIndex([0, 5, 1])
  clipGrid(mesh, 4, 19)
  expect(mesh.intersectsFrustum).toBe(Mesh.prototype.intersectsFrustum)
})

it('cuts only whole road triangles and restores the prefix when the camera turns', () => {
  const mesh = new Mesh(new PlaneGeometry(4, 3, 1, 3))
  const bands = [0, 1, 2].map(i => new Box3(new Vector3(-2, .5-i, 0), new Vector3(2, 1.5-i, 0)))
  clipBands(mesh, bands, 6)
  const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().makeOrthographic(-1, 1, .2, -.2, 1, 10))
  for (const y of [0, 1, -1]) {
    mesh.position.set(0, y, -5)
    mesh.updateMatrixWorld()
    expect(mesh.intersectsFrustum(frustum)).toBe(true)
    expect(mesh.geometry.drawRange).toEqual({ start: (y + 1) * 6, count: 6 })
  }
})
