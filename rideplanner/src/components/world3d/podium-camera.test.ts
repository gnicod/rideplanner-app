import { PerspectiveCamera, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { podiumShot } from './podium-camera'

it('frames the flowers, shoes and runners-up below the labels on rotated roads', () => {
  const centre = { x: 1200, y: 440, z: -900, fx: .6, fz: -.8 }
  const camera = new PerspectiveCamera(52, 1, .3, 100)
  const p = new Vector3()
  let maxX = 0, top = 0, bottom = 0
  for (const aspect of [390 / 844, 1, 4 / 3, 16 / 9, 21 / 9]) {
    for (const fov of [46, 52, 58, 71]) {
      camera.aspect = aspect
      camera.fov = fov
      camera.updateProjectionMatrix()
      for (const player of [1, 2, 3, undefined]) {
        for (const seconds of [0, 1, 2, 3, 4.5, 5, 6, 14]) {
          const { pos, look } = podiumShot({ ...centre, player }, seconds, aspect, fov, false)
          camera.position.copy(pos)
          camera.lookAt(look.x, look.y, look.z)
          camera.updateMatrixWorld()
          for (const [side, height] of [[-.62, 1.55], [.62, 1.55], [-1.6, .6], [1.6, .8], [1.55, -1.02], [0, -.72], [-1.55, -1.28]]) {
            p.set(centre.x - centre.fz * side, centre.y + height, centre.z + centre.fx * side).project(camera)
            maxX = Math.max(maxX, Math.abs(p.x))
            top = Math.max(top, p.y)
            bottom = Math.min(bottom, p.y)
          }
        }
      }
    }
  }
  expect(maxX).toBeLessThan(.95)
  expect(top).toBeLessThan(.74)
  expect(bottom).toBeGreaterThan(-.74)
})

it('moves towards the player on their own step and stays locked under reduced motion', () => {
  for (const [player, direction] of [[1, 0], [2, 1], [3, -1]]) {
    const focus = { x: 0, y: 2, z: 0, fx: 1, fz: 0, player }
    const start = podiumShot(focus, 0, 1.7, 52, false)
    const end = podiumShot(focus, 5, 1.7, 52, false)
    expect(start.look.z).toBe(0)
    expect(end.look.z).toBeCloseTo(direction * .55)
    expect(end.pos.x).toBeLessThan(start.pos.x * .55)
    expect(podiumShot(focus, 0, 1.7, 52, true)).toEqual(podiumShot(focus, 30, 1.7, 52, true))
  }
})
