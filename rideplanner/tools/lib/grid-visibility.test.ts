import { expect, it } from 'vitest'
import { Frustum, Matrix4, Mesh, PlaneGeometry } from 'three'
import { clipGrid } from '../../packages/terrae-worlds/src/shared-scene/grid-visibility'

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
