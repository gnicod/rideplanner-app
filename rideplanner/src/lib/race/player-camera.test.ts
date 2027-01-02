import { expect, it } from 'vitest'
import { PlayerCamera, timeTrialMoment } from './player-camera'
import { createRace, type RaceEvent } from './race'
import { syntheticProfile } from './profiles'

function race() {
  const r = createRace({ size: 20, teammates: 4, difficulty: 'amateur', user: { ftpW: 220, weightKg: 70, sprintW: 850 } }, syntheticProfile('flat', 3, 8), 3)
  r.data.t = 40
  return r
}

it('holds the avatar through a personal attack and catch, ignoring moves by other riders', () => {
  const r = race()
  const shot = new PlayerCamera()
  const { userId } = r.data
  const jump: RaceEvent = { type: 'attack', rider: userId, group: 2, t: 40 }
  shot.update(r, [{ ...jump, rider: userId + 1 }, { type: 'split', from: 1, group: 2, riders: [userId + 1], t: 40 }], 3000)
  expect(shot.active).toBe(false)
  shot.update(r, [jump], 3000)
  for (const t of [40, 40, 46.9]) {
    r.data.t = t
    shot.update(r, [], 3000)
    expect(shot.active).toBe(true)
  }
  shot.update(r, [{ type: 'caught', t: 46.9, group: 2, by: 1, riders: [userId] }], 3000)
  r.data.t = 51
  shot.update(r, [], 3000)
  expect(shot.active).toBe(true)
  r.data.t = 52
  shot.update(r, [], 3000)
  expect(shot.active).toBe(false)
})

it.each(['sprint', 'kom'] as const)('holds four seconds beyond our own %s even outside the points', kind => {
  const r = race()
  const shot = new PlayerCamera()
  const u = r.data.riders[r.data.userId]
  r.data.lines[0].kind = kind
  r.data.lines[0].at = 1000
  u.d = 1001
  u.nextLine = 1
  shot.update(r, [], r.course.length - 999)
  expect(shot.active).toBe(true)
  for (const t of [41, 43.9, 44]) {
    r.data.t = t
    shot.update(r, [], r.course.length - u.d)
    expect(shot.active).toBe(t < 44)
  }
})

it('protects dropped riders and the last ten seconds to their own finish', () => {
  const r = race()
  const shot = new PlayerCamera()
  const u = r.data.riders[r.data.userId]
  shot.update(r, [{ type: 'dropped', t: 40, rider: u.id, from: 2 }], 3000)
  expect(shot.active).toBe(true)
  r.data.t = 100
  u.v = 12
  u.d = r.course.length - 121
  shot.update(r, [], 122)
  expect(shot.active).toBe(false)
  u.d++
  shot.update(r, [], 121)
  expect(shot.active).toBe(true)
  u.finished = true
  shot.update(r, [], 1)
  expect(shot.active).toBe(false)
})

it('frames a time check on the way in and out, even with no rivals on the road', () => {
  const shot = (at: number) => timeTrialMoment(at, 10, 3000, [{ atM: 1200 }, { atM: 2500 }])
  expect([1129, 1130, 1200, 1230, 1231].map(shot)).toEqual([false, true, true, true, false])
  expect(shot(2490)).toBe(true)
  expect([2899, 2900, 2999, 3000].map(shot)).toEqual([false, true, true, false])
  expect(timeTrialMoment(500, 10, 3000)).toBe(false)
})

it.each(['sprint', 'kom'] as const)('protects the approach to our own %s when the points are gone and the pace changes', kind => {
  const r = race()
  const shot = new PlayerCamera()
  const u = r.data.riders[r.data.userId]
  Object.assign(r.data.lines[0], { kind, at: 1000, reported: true })
  const advance = (distance: number, speed: number) => {
    const before = r.course.length - u.d
    u.v = speed
    u.d = distance
    if (distance >= 1000) u.nextLine = 1
    shot.update(r, [], before)
    return shot.active
  }
  expect(advance(919, 10)).toBe(false)
  expect(advance(920, 10)).toBe(true)
  expect(advance(935, 3)).toBe(true)
  expect(advance(1000, 3)).toBe(true)
  r.data.t += 4
  expect(advance(1012, 3)).toBe(false)
})

it('leaves time checks to the time trial camera and bounds the lead-in at speed', () => {
  const r = race()
  const u = r.data.riders[r.data.userId]
  u.v = 30
  const shot = new PlayerCamera()
  for (const kind of ['checkpoint', 'sprint'] as const) {
    Object.assign(r.data.lines[0], { kind, at: 1000 })
    u.d = 839
    shot.update(r, [], r.course.length - u.d)
    expect(shot.active).toBe(false)
    u.d++
    shot.update(r, [], r.course.length - u.d)
    expect(shot.active).toBe(kind === 'sprint')
  }
})
