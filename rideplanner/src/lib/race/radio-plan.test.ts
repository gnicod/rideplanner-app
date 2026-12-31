import { expect, it } from 'vitest'
import { createRace, type RaceEvent } from './race'
import { syntheticProfile } from './profiles'
import { RadioPlan } from './radio-plan'

function grid() {
  const race = createRace({
    size: 20, teammates: 4, difficulty: 'amateur', user: { ftpW: 220, weightKg: 70, sprintW: 1500 },
  }, syntheticProfile('flat', 3, 8), 3)
  const { field, userId, riders } = race.data
  const ds = race.data.director!
  const me = riders[userId]
  const rival = riders.find(r => field.riders[r.id].team !== field.riders[userId].team)!
  const ally = riders.find(r => r !== me && field.riders[r.id].team === field.riders[userId].team)!
  for (const r of riders) Object.assign(r, { d: 499, lat: 0, v: 10, power: 180, group: 0, intent: 'sit' })
  me.d = 500
  const radio = new RadioPlan()
  const at = (t: number, events: RaceEvent[], level: 'regular' | 'off' | 'frequent' | 'essential' = 'regular') => {
    race.data.t = t
    return radio.update(race, events, race.course.length - me.d, level)
  }
  const jump = (rider = rival.id): RaceEvent => ({ type: 'attack', rider, group: me.group, t: 60 })
  return { race, me, ally, rival, radio, ds, at, jump }
}

it('keeps live events on team-managed stages, with space for orders and topic cooldowns', () => {
  const { ds, at, jump, ally, me } = grid()
  expect(at(0, [])?.key).toBe(`team${ds.call}`)
  expect(at(2, [jump()])).toBeUndefined()
  expect(at(60, [jump(ally.id)])).toBeUndefined()
  expect(at(61, [jump()])?.key).toBe('attack')
  expect(at(73, [jump()])).toBeUndefined()
  expect(at(74, [jump(), { type: 'blown', t: 74, rider: me.id }])).toMatchObject({ kind: 'warn', key: 'blownYou' })
  ds.call = 'pull'
  ds.serial++
  expect(at(80, [jump()])?.key).toBe('teampull')
  expect(at(120, [jump()])).toBeUndefined()
})

it('offers a wheel gap cue only for a sustained move outside team duty', () => {
  const { ds, at, rival } = grid()
  at(0, [])
  Object.assign(rival, { d: 507, v: 11 })
  expect(at(32, [])).toBeUndefined()
  expect(at(33, [])?.key).toBe('split')
  ds.call = 'recover'
  ds.serial++
  expect(at(40, [])?.key).toBe('teamrecover')
  expect(at(100, [])).toBeUndefined()
  expect(at(101, [])).toBeUndefined()
})

it('respects live frequency changes and never replays a skipped instruction', () => {
  const { ds, at, jump, me } = grid()
  expect(at(0, [], 'off')).toBeUndefined()
  expect(at(10, [], 'regular')).toBeUndefined()
  expect(at(13, [jump()], 'essential')).toBeUndefined()
  expect(at(14, [{ type: 'dropped', rider: me.id, from: me.group, t: 14 }], 'essential')?.key).toBe('droppedYou')
  expect(at(20, [jump()], 'regular')).toBeUndefined()
  expect(at(20, [jump()], 'frequent')?.key).toBe('attack')
  ds.serial++
  expect(at(30, [jump()], 'off')).toBeUndefined()
  expect(at(35, [], 'frequent')).toBeUndefined()
  expect(at(46, [jump()], 'frequent')?.key).toBe('attack')
})

it('reminds the sprinter once on the run-in when the plan still applies', () => {
  const { race, me, ds, at } = grid()
  ds.call = 'sprinter'
  at(0, [])
  expect(at(85, [], 'frequent')).toBeUndefined()
  me.d = race.course.length - 2000
  expect(at(90, [], 'regular')).toBeUndefined()
  expect(at(92, [], 'frequent')?.key).toBe('teamsprinter')
  expect(at(200, [], 'frequent')).toBeUndefined()
})

it('gives the player their own finish cues and leaves time for the sprint', () => {
  const { race, me, radio, at } = grid()
  at(0, [])
  me.d = race.course.length - 995
  expect(radio.update(race, [], 1003, 'essential')?.key).toBe('fight')
  me.d = race.course.length - 175
  expect(radio.update(race, [], 183, 'off')).toBeUndefined()
  expect(radio.update(race, [], 183, 'regular')?.key).toBe('launch')
  expect(at(2, [{ type: 'blown', rider: me.id, t: 2 }])).toBeUndefined()
})

it('avoids nagging about a persistent solo lead or teammate ahead, even after a scoring call', () => {
  for (const move of ['clear', 'cover']) {
    const { race, me, ally, at } = grid()
    at(0, [])
    for (const rider of race.data.riders) if (rider !== me) rider.d = 480
    if (move === 'cover') ally.d = 526
    const calls: string[] = []
    for (let t = 20; t < 300; t++) {
      const events: RaceEvent[] = t === 55 ? [{ type: 'line', kind: 'sprint', line: 's', top: [me.id], t }] : []
      const call = at(t, events, 'frequent')
      if (call) calls.push(call.key)
    }
    expect(calls.filter(key => key === move)).toHaveLength(1)
    expect(calls).toContain('sprintYou')
  }
})

it('leaves room for an order and reserves unrelated drops for Frequent', () => {
  const { at, me, rival, race } = grid()
  race.data.field.riders[rival.id].rival = false
  at(0, [])
  expect(at(1, [{ type: 'dropped', rider: me.id, from: me.group, t: 1 }], 'frequent')).toBeUndefined()
  const event: RaceEvent = { type: 'dropped', rider: rival.id, from: me.group, t: 20 }
  expect(at(20, [event])).toBeUndefined()
  expect(at(20, [event], 'frequent')?.key).toBe('dropped')
})

it('ignores start ramp groups in a time trial but reports real splits, passes and the last kilometre', () => {
  const race = createRace({
    format: 'itt', size: 20, difficulty: 'amateur', user: { ftpW: 220, weightKg: 70 },
  }, syntheticProfile('flat', 3, 8), 3)
  const { riders, userId } = race.data
  const me = riders[userId]
  const other = riders.find(r => r.id !== userId)!
  const split = { timeS: 45, place: 2, gapBestS: 3, gapPrevS: 3 }
  for (const level of ['essential', 'regular', 'frequent'] as const) {
    const radio = new RadioPlan()
    const at = (t: number, events: RaceEvent[]) => {
      race.data.t = t
      return radio.update(race, events, race.course.length - me.d, level)?.key
    }
    me.d = 0
    expect(at(30, [
      { type: 'dropped', t: 30, rider: userId, from: me.group },
      { type: 'caught', t: 30, group: me.group, riders: [userId], by: other.group },
    ])).toBeUndefined()
    me.d = 500
    expect(at(45, [
      { type: 'dropped', t: 45, rider: userId, from: me.group },
      { type: 'ttSplit', t: 45, rider: userId, check: 1, split },
    ])).toBe('ttBehind')
    expect(at(65, [{ type: 'ttCatch', t: 65, rider: userId, caught: other.id }])).toBe('ttCatch')
    expect(at(95, [{ type: 'ttCatch', t: 95, rider: other.id, caught: userId }])).toBe('ttCaught')
    expect(at(120, [{ type: 'blown', t: 120, rider: userId }])).toBe('blownYou')
    me.d = race.course.length - 995
    expect(radio.update(race, [], 1005, level)?.key).toBe('flammeRouge')
  }
})
