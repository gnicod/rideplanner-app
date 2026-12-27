import { Mesh, Object3D, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { finishMotion, poseArm, RiderMotion } from '../../../packages/terrae-cycling/src/shared-scene/rider-motion'

it('keeps rolling through the fade and eases off the last pedal stroke', () => {
  const at = (seconds: number) => finishMotion(seconds, false, 9)
  expect(at(0)).toMatchObject({ crank: 0, distance: 0, release: 0 })
  expect(at(8).distance).toBeGreaterThan(at(7).distance)
  expect(at(8).crank).toBeGreaterThan(at(7).crank)
  expect(at(8).crank - at(7).crank).toBeLessThan(at(1).crank)
  expect(finishMotion(5, true, 0).crank).toBe(0)
})

it('lifts both hands above the head only for the winner', () => {
  const motion = new RiderMotion()
  const body = new Object3D(), head = new Object3D(), bottle = new Object3D()
  const hand = new Vector3()
  for (const won of [false, true]) {
    const finish = finishMotion(5, won, 0)
    const grip = motion.pose(body, head, bottle, { grip: new Vector3(), angle: 0 }, 0, 0, 5, undefined, finish)
    const neck = head.position.clone().applyMatrix4(body.matrix)
    for (const side of [-1, 1]) {
      poseArm(side, body, bottle, grip, new Mesh(), new Mesh(), (_, _a, b) => hand.copy(b), 0, finish)
      expect(hand.y > neck.y + .2).toBe(won)
      expect(hand.z * side).toBeGreaterThan(.18)
    }
  }
})
