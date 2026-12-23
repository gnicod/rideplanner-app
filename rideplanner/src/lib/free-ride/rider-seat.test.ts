import { expect, it, vi } from 'vitest'
import { Mesh, MeshLambertMaterial, Vector3 } from 'three'
import { makeRider, RiderMotion } from '../../../packages/terrae-cycling/riders'
import { PedalStroke, ROAD_FRAMES } from '../../../packages/terrae-cycling/riding'

it('keeps seated shorts on the saddle through pedal strokes, drinking and remounts', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  try {
    for (const variant of ROAD_FRAMES.keys()) {
      for (const geometry of [undefined, 'level', 'compact'] as const) {
        const rider = makeRider(opts => new MeshLambertMaterial(opts), 1, {
          body: '#ff0000', band: '#ffffff', equipment: { frame: { variant, geometry } },
        })
        try {
          const torso = rider.group.getObjectByName('rider-torso') as Mesh
          const shorts = torso.geometry.attributes.position
          const point = new Vector3()
          const motion = new RiderMotion()
          const stroke = new PedalStroke()
          stroke.effort = stroke.drive = 1
          motion.step(39, true)
          for (let i = 0; i <= 24; i++) {
            const standing = i === 22 ? 1 : 0
            stroke.tuck = i < 3 ? 1 : 0
            stroke.sprint = i > 18 ? 1 : 0
            rider.pose(i * Math.PI / 6, 0, standing, motion, 10, stroke)
            let bottom = Infinity
            for (let j = 0; j < shorts.count; j++) {
              point.fromBufferAttribute(shorts, j).applyMatrix4(torso.matrix)
              if (Math.abs(point.z) < 0.05 && point.x > -0.33 && point.x < -0.10) bottom = Math.min(bottom, point.y)
            }
            if (standing) {
              expect(bottom).toBeGreaterThan(1.01)
            } else {
              // Saddle padding at 0.978 m, allowing for mesh resolution and compression.
              expect(bottom).toBeGreaterThan(0.962)
              expect(bottom).toBeLessThanOrEqual(0.978)
            }
            motion.step(0.32, true)
          }
        } finally {
          rider.dispose()
        }
      }
    }
  } finally {
    vi.unstubAllGlobals()
  }
})

it('builds every time trial combination and returns to a seated road rider', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  try {
    for (let i = 0; i < 81; i++) {
      const rider = makeRider(opts => new MeshLambertMaterial(opts), 1, {
        body: '#ff0000', band: '#ffffff', equipment: {
          ttFrame: { variant: i % 3 }, ttWheels: { variant: Math.floor(i / 3) % 3 },
          ttBars: { variant: Math.floor(i / 9) % 3 }, ttHelmet: { variant: Math.floor(i / 27) },
        },
      })
      try {
        rider.setTT(true)
        const leg = rider.group.getObjectByName('right-thigh') as Mesh
        const torso = rider.group.getObjectByName('rider-torso')!
        expect(torso.visible).toBe(false)
        for (let step = 0; step < 12; step++) {
          rider.pose(step * Math.PI / 6, 0, 1)
          leg.updateMatrix()
          const hip = new Vector3(0, -0.5, 0).applyMatrix4(leg.matrix)
          expect(hip.y - 0.142 * 0.82).toBeCloseTo(0.966, 2)
        }
        rider.group.traverseVisible(obj => {
          if (obj instanceof Mesh) {
            obj.geometry.computeBoundingSphere()
            expect(Number.isFinite(obj.geometry.boundingSphere.radius)).toBe(true)
          }
        })
        rider.setTT(false)
        rider.pose(0, 0)
        expect(torso.visible).toBe(true)
      } finally {
        rider.dispose()
      }
    }
  } finally {
    vi.unstubAllGlobals()
  }
}, 20000)
