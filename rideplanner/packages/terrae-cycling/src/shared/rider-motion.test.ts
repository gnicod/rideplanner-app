import { expect, it } from 'vitest'
import { PedalStroke, descentFov, surfaceMotion } from './rider-motion'

it('limits extra chase motion to fast riding and widens only downhill', () => {
  expect(descentFov(12, -.08)).toBe(0)
  expect(descentFov(20, 0)).toBe(0)
  expect(descentFov(25, -.1)).toBe(2)
  expect(surfaceMotion(0, 10, 10)).toBe(0)
  expect(Math.abs(surfaceMotion(0, 10, 20))).toBeGreaterThan(0)
  expect(Math.abs(surfaceMotion(0, 10, 20))).toBeLessThanOrEqual(.005)
})

it('builds strain over time and recovers without moving the pedals on pause', () => {
  const stroke = new PedalStroke()
  stroke.advance(1, 6, .1, 410)
  expect(stroke.fatigue).toBeLessThan(.1)
  stroke.advance(45, 6, .1, 410)
  const { fatigue, breath } = stroke
  expect(fatigue).toBeGreaterThan(.8)
  expect(stroke.advance(0, 0, 0, 0)).toBe(0)
  expect(stroke).toMatchObject({ fatigue, breath })
  stroke.advance(30, 8, 0, 0)
  expect(stroke.fatigue).toBeLessThan(fatigue / 2)
  expect(stroke.fatigue).toBeGreaterThan(0)
})

it('lowers only the outside pedal when freewheeling on either side', () => {
  const stroke = new PedalStroke()
  for (const side of [-1, 1]) {
    stroke.lean = .35 * side
    const a = stroke.coastTurn(0, 2, 10)
    expect(Math.sin(a)).toBeCloseTo(side)
    stroke.lean = 0
    expect(stroke.coastTurn(a, 2, 10)).toBe(a)
  }
  stroke.cadence = 90
  stroke.advance(.01, 10, 0, 0)
  stroke.lean = .4
  expect(stroke.coastTurn(0, 1, 10)).toBe(0)
})

it('settles the lens at constant speed and caps chase bank', () => {
  const stroke = new PedalStroke()
  stroke.advance(1, 8, 0, 200)
  expect(stroke.surge).toBe(0)
  stroke.advance(.1, 18, 0, 600)
  expect(stroke.surge).toBe(1.45)
  stroke.advance(10, 18, 0, 220)
  expect(stroke.surge).toBeCloseTo(0)
  stroke.lean = .42
  expect(Math.abs(stroke.bank(20, 18))).toBeLessThan(.03)
})
