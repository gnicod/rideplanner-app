import { expect, it, vi } from 'vitest'
import { Color, Mesh, MeshLambertMaterial, Triangle, Vector3 } from 'three'
import { makeRider, RiderMotion } from '../../../packages/terrae-cycling/riders'
import { COLLECTION } from './rider-locker'

it('keeps the main triangle clear of the bottle and both tyres across frame shapes and fits', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  const paint = new Color('#00ff00')
  const axles = [new Vector3(-0.41, 0.34, 0), new Vector3(0.585, 0.34, 0)]
  const face = new Triangle()
  const nearest = new Vector3()
  try {
    for (const variant of COLLECTION.frame.keys()) {
      for (const geometry of [undefined, 'level', 'compact'] as const) {
        const rider = makeRider(opts => new MeshLambertMaterial(opts), 1, {
          body: '#ff0000', band: '#ffffff', frame: '#00ff00',
          equipment: { frame: { variant, geometry }, rims: { variant: 5 } },
        })
        rider.pose(0, 0)
        const bottle = rider.group.getObjectByName('bidon')!
        // Sample the centreline from the base to the cap of the 74 mm bottle.
        const centres = Array.from({ length: 19 }, (_, i) =>
          new Vector3(0, -0.15 + i * 0.01, 0).applyQuaternion(bottle.quaternion).add(bottle.position))
        let bottleGap = Infinity
        let clearance = Infinity
        rider.group.traverse(obj => {
          if (!(obj instanceof Mesh)) return
          const { position, color } = obj.geometry.attributes
          if (!color) return
          const indices = obj.geometry.index
          for (let corner = 0; corner < (indices?.count ?? position.count); corner += 3) {
            const i = indices?.getX(corner) ?? corner
            if (color.getY(i) !== paint.g || color.getX(i) !== paint.r || color.getZ(i) !== paint.b) continue
            face.a.fromBufferAttribute(position, i)
            face.b.fromBufferAttribute(position, indices?.getX(corner + 1) ?? corner + 1)
            face.c.fromBufferAttribute(position, indices?.getX(corner + 2) ?? corner + 2)
            for (const centre of centres) {
              face.closestPointToPoint(centre, nearest)
              bottleGap = Math.min(bottleGap, nearest.distanceTo(centre) - 0.037)
            }
            // Exclude the paired stays and fork blades on either side of the wheel.
            if (Math.min(...[face.a, face.b, face.c].map(p => Math.abs(p.z))) > 0.001) continue
            for (const axle of axles) {
              face.closestPointToPoint(axle, nearest)
              clearance = Math.min(clearance, nearest.distanceTo(axle) - 0.3415)
            }
          }
        })
        const motion = new RiderMotion()
        const parked = bottle.position.clone()
        motion.step(39, true)
        motion.step(2.5, true)
        rider.pose(0, 0, 0, motion)
        expect(bottle.position.y).toBeGreaterThan(parked.y + 0.3)
        motion.step(4, true)
        rider.pose(0, 0, 0, motion)
        expect(bottle.position).toEqual(parked)
        rider.dispose()
        expect(bottleGap, `bottle on frame ${variant}, ${geometry}`).toBeGreaterThan(0.003)
        expect(Number.isFinite(clearance)).toBe(true)
        expect(clearance, `frame ${variant}, ${geometry}`).toBeGreaterThan(0.008)
      }
    }
  } finally {
    vi.unstubAllGlobals()
  }
})
