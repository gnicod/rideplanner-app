import { expect, it } from 'vitest'
import { descentFov, surfaceMotion } from './rider-motion'

it('limits extra chase motion to fast riding and widens only downhill', () => {
  expect(descentFov(12, -.08)).toBe(0)
  expect(descentFov(20, 0)).toBe(0)
  expect(descentFov(25, -.1)).toBe(2)
  expect(surfaceMotion(0, 10, 10)).toBe(0)
  expect(Math.abs(surfaceMotion(0, 10, 20))).toBeGreaterThan(0)
  expect(Math.abs(surfaceMotion(0, 10, 20))).toBeLessThanOrEqual(.005)
})
