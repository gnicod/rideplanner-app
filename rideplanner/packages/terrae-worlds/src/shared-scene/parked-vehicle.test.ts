import { expect, it } from 'vitest'
import { Vector3 } from 'three'
import { rideModel } from './world-model'

it.each(['car', 'van'] as const)('keeps the parked %s in one painted batch with four round grounded tyres', kind => {
  const mesh = rideModel(kind)
  const { position: p, normal: n, color: c } = mesh.attributes
  expect(mesh.index).toBeTruthy()
  expect(mesh.groups).toHaveLength(0)
  expect(mesh.index!.count / 3).toBeLessThan(800)
  const point = new Vector3(), normal = new Vector3()
  const contacts = new Set<string>()
  const axle = kind === 'car' ? 1.28 : 1.50
  let paint = 0, fixed = 0, tread = 0
  for (let i = 0; i < p.count; i++) {
    point.fromBufferAttribute(p, i)
    normal.fromBufferAttribute(n, i)
    if (!(normal.lengthSq() > .99 && point.y >= 0)) throw Error('Invalid body panel')
    if (Math.min(c.getX(i), c.getY(i), c.getZ(i)) >= .98) paint++
    else fixed++
    if (point.y < .01) contacts.add(Math.sign(point.x) + '/' + Math.sign(point.z))
    if (Math.abs(Math.hypot(point.y - .32, Math.abs(point.z) - axle) - .32) > .00001) continue
    if (Math.abs(normal.x) > .1) continue
    // Adjacent tread triangles share their normals, with the seam closed.
    if (normal.y * (point.y - .32) + normal.z * (point.z - Math.sign(point.z) * axle) < .31)
      throw Error('Tread points inward')
    tread++
  }
  expect(contacts.size).toBe(4)
  expect(tread).toBe(4 * 16 * 2)
  expect(paint).toBeGreaterThan(100)
  expect(fixed).toBeGreaterThan(100)
  mesh.computeBoundingBox()
  expect(mesh.boundingBox!.max.y).toBeCloseTo(kind === 'car' ? 1.494 : 1.994)
  expect(mesh.boundingBox!.max.z).toBeLessThan(kind === 'car' ? 2.03 : 2.25)
})
