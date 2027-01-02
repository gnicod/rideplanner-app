import { expect, it } from 'vitest'
import { RIDER_LANE_M as us } from '@terrae/engine/environment'
import { PassingLanes } from './passing-lanes'

const rider = (id: number, distanceM: number, lane: number) => ({ id, distanceM, lane, colour: '#ff0' })

it('keeps a passing side through a change of wheel, including when paused', () => {
  const view = new PassingLanes()
  const step = (distance: number, lane: number, dt = 1 / 30) => {
    const other = rider(4, distance, lane)
    view.place([other], 100, dt)
    return other.lane
  }
  let x = step(97.6, us - .1)
  expect(x).toBeLessThan(us)
  for (let i = 1; i <= 144; i++) {
    const d = 97.6 + i / 30
    const next = step(d, us + .45)
    expect(Math.abs(next - x)).toBeLessThan(.08)
    if (Math.abs(d - 100) < 1.5) expect(next).toBeLessThan(us - .55)
    expect(step(d, us + .8, 0)).toBe(next)
    x = next
  }
  expect(step(105, us + .3)).toBe(us + .3)
  expect(step(100, us + .3)).toBeGreaterThan(us + .55)
})

it('leaves room beside the player without changing distances, order or jersey colours', () => {
  const field = [rider(4, 201, us + .2), rider(3, 201, us + .5), rider(6, 201, us + .3),
    rider(1, 200, us - 1.3), rider(2, 194, us), { ...rider(22, 200, us), still: true }]
  const snapshot = field.map(({ id, distanceM, colour }) => [id, distanceM, colour])
  new PassingLanes().place(field, 200, 0)
  expect(field.map(({ id, distanceM, colour }) => [id, distanceM, colour])).toEqual(snapshot)
  const lanes = field.slice(0, 4).map(r => r.lane).sort((a, b) => a - b)
  expect(lanes.filter(x => x > us)).toHaveLength(2)
  for (const x of lanes) {
    expect(Math.abs(x)).toBeLessThanOrEqual(2.75)
    expect(Math.abs(x - us)).toBeGreaterThan(.60)
  }
  for (let i = 1; i < lanes.length; i++) expect(lanes[i] - lanes[i - 1]).toBeGreaterThan(.48)
  expect(field.slice(4).map(r => r.lane)).toEqual([us, us])
})

it('separates shoulders beyond the chase camera without changing their order or timing', () => {
  const view = new PassingLanes()
  const run = (dt: number) => {
    const field = [rider(4, 117, .1), rider(1, 84, 0), rider(9, 117.1, .1), rider(7, 84, .1),
      rider(5, 116.9, .1), rider(10, 98, 1.8)]
    view.place(field, 100, dt)
    expect(field.map(r => [r.id, r.distanceM])).toEqual([[4,117],[1,84],[9,117.1],[7,84],[5,116.9],[10,98]])
    const lanes = [field[0].lane, field[2].lane, field[4].lane].sort((a, b) => a - b)
    expect(lanes[1] - lanes[0]).toBeGreaterThan(.49)
    expect(lanes[2] - lanes[1]).toBeGreaterThan(.49)
    expect(Math.abs(field[1].lane - field[3].lane)).toBeGreaterThan(.5)
    return lanes
  }
  run(0)
  for (let i = 0; i < 30; i++) run(1 / 30)
  const before = run(1 / 30)
  expect(run(0)).toEqual(before)
})

it('turns the bicycle toward its new line, limits lateral speed and recentres on a seek', () => {
  for (const hz of [30, 60]) {
    const view = new PassingLanes()
    const frame = (lane: number, dt: number, distance = 122) => {
      const r = { ...rider(1, distance, lane), speedMs: 8, laneSlope: 0 }
      view.place([r], 100, dt)
      return r
    }
    let previous = frame(0, 0)
    for (let i = 0; i < hz; i++) {
      const next = frame(1.3, 1 / hz)
      expect(next.laneSlope).toBeGreaterThanOrEqual(0)
      expect(next.laneSlope).toBeLessThanOrEqual(.12)
      expect((next.lane - previous.lane) * hz).toBeLessThanOrEqual(1.650001)
      if (i === 3) expect(next.laneSlope).toBeGreaterThan(.05)
      previous = next
    }
    expect(previous.lane).toBeGreaterThan(1.1)
    expect(frame(.1, 0)).toEqual(previous)
    const reset = frame(-1.5, 1 / hz, 90)
    expect(reset.lane).toBe(-1.5)
    expect(reset.laneSlope).toBe(0)
  }
})
