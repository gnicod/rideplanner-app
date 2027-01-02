import { expect, it } from 'vitest'
import { PelotonSight } from './peloton-sight'

const rider = (distanceM: number, lane = 1.3) => ({ id: 2, distanceM, lane, colour: '#fff' })

it('ignores a wheel ahead, beside us, off to one side or behind the camera', () => {
  const view = new PelotonSight()
  expect(view.step([rider(102), rider(100), rider(98, -1), rider(90), { ...rider(98), still: true }], 100, 1.3, 1)).toBe(0)
})

it.each([1, -1])('clears a following helmet without bobbing when the wheel changes at side %s', side => {
  const lane = 1.3 * side
  const settle = (hz: number) => {
    const view = new PelotonSight()
    for (let i = 0; i < hz; i++) view.step([rider(98, lane)], 100, lane, 1 / hz)
    return view
  }
  const v = settle(30)
  const slope = v.step([], 100, lane, 0)
  expect(slope).toBeCloseTo(settle(60).step([], 100, lane, 0), 6)
  expect(1.34 + (2 - .50) * slope).toBeGreaterThan(1.79)
  expect(v.step([], 100, lane, .04)).toBeGreaterThan(.95 * slope)
  expect(v.step([], 100, lane, 8)).toBe(0)
})
