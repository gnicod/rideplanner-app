import { expect, it } from 'vitest'
import { finishField } from './finish-field'

const field = [
  { id: 0, lane: 0, colour: '#abc', distanceM: 105, speedMs: 6 },
  { id: 1, lane: 1, colour: '#adb', distanceM: 98, speedMs: 4 },
  { id: 2, lane: -1, colour: '#adc', distanceM: 99, speedMs: 1 },
  { id: 3, lane: 0, colour: '#add', distanceM: 94, speedMs: 0 },
]
const riders = [{ team: 2 }, { team: 2 }, { team: 3 }, { team: 4 }]

it('updates the same visual riders and reactions without mutating the timing snapshot', () => {
  const step = finishField(field, 100, 0, 2, riders)
  const poses = step(0)
  const winner = poses[0].reaction
  expect(winner).toEqual({ won: true, teamWin: true, seconds: 0 })
  expect(poses[1].reaction).toBeUndefined()
  const t = Math.log(2)
  expect(step(t)).toBe(poses)
  expect(poses[1]).toMatchObject({ distanceM: 100, speedMs: 2, reaction: { won: false, teamWin: true, seconds: 0 } })
  expect(poses[0].reaction).toBe(winner)
  expect(poses[0].reaction?.seconds).toBeCloseTo(t)
  expect(field[1]).toMatchObject({ distanceM: 98, speedMs: 4 })
  expect(field[0]).not.toHaveProperty('reaction')
  expect(step(8)[2].reaction).toBeUndefined()
  expect(poses[3].distanceM).toBe(94)
  expect(step(0)[1].reaction).toBeUndefined()
})

it('follows the same positions across dropped frames and keeps time trials neutral', () => {
  const step = finishField(field, 100, 0, -1, riders)
  for (const seconds of [0, .04, .9, 3, 5, 8.25]) {
    const poses = step(seconds)
    poses.forEach((p, i) => {
      expect(p.speedMs).toBeCloseTo(field[i].speedMs * Math.exp(-seconds))
      expect(p.distanceM).toBeCloseTo(field[i].distanceM + field[i].speedMs * (1 - Math.exp(-seconds)))
      expect(p.reaction).toBeUndefined()
    })
  }
})
