import { describe, expect, it } from 'vitest'
import { createRace, step } from './race'
import { syntheticProfile } from './profiles'
import { pelotonAudioAt, racerPositions, raceHud } from './race-view'

describe('race gestures', () => {
  it('checks a shoulder after a turn, then stands to attack', () => {
    const race = createRace({ size: 10, difficulty: 'amateur', user: { ftpW: 250, weightKg: 70 } }, syntheticProfile('flat', 10, 10), 42)
    const r = race.data.riders.find(r => r.id !== race.data.userId)!
    race.data.t = 10.8
    Object.assign(r, { intent: 'swing', intentT: 10, lat: -1, d: 0 })
    const pose = () => racerPositions(race, 0).find(p => p.id === r.id)!
    expect(pose().glance).toBeLessThan(-1)
    r.intent = 'attack'
    expect(pose()).toMatchObject({ standing: true, glance: 0 })
    expect(raceHud(race)?.near.find(n => n.id === r.id)?.action).toBe('attacking')
  })
})

it('shows the initial jump and tiring legs only under load', () => {
  const race = createRace({ size: 10, difficulty: 'amateur', user: { ftpW: 250, weightKg: 70 } }, syntheticProfile('flat', 10, 10), 42)
  const rider = race.data.riders.find(r => r.id !== race.data.userId)!
  const pose = () => racerPositions(race, 0).find(r => r.id === rider.id)!
  rider.intent = 'attack'
  rider.intentT = race.data.t
  expect(pose().jumping).toBe(true)
  race.data.t += 5
  rider.bat.wbal = rider.bat.wPrimeJ * .15
  rider.power = rider.bat.cp
  expect(pose().jumping).toBe(false)
  expect(pose().strain).toBeCloseTo(.5)
  rider.power = 0
  expect(pose().strain).toBe(0)
})

it('never assigns a rider sitting behind another wheel to lead', () => {
  const race = createRace({ size: 10, difficulty: 'amateur', user: { ftpW: 250, weightKg: 70 } }, syntheticProfile('flat', 10, 10), 42)
  const { riders, userId } = race.data
  for (const r of riders) r.d = r.id === userId ? 998 : r.id === 1 ? 1000 : 800
  step(race, 1, 200)
  const group = race.data.groups.find(g => g.members.includes(userId))!
  expect(group.members[0]).not.toBe(userId)
  expect(group.pullerId).not.toBe(userId)
})

it('reacts to a local attack and lets the cheer fade with distance and time', () => {
  const race = createRace({ size: 10, difficulty: 'amateur', user: { ftpW: 250, weightKg: 70 } }, syntheticProfile('flat', 10, 10), 42)
  const { riders, userId } = race.data
  const rider = riders.find(r => r.id !== userId)!
  Object.assign(rider, { intent: 'attack', intentT: race.data.t, d: riders[userId].d })
  expect(pelotonAudioAt(race).reaction).toBe(1)
  rider.d += 30
  expect(pelotonAudioAt(race).reaction).toBe(0)
  rider.d -= 30
  race.data.t += 9
  expect(pelotonAudioAt(race).reaction).toBe(0)
  race.data.groups[0].mode = 'break'
  expect(pelotonAudioAt(race).reaction).toBe(.45)
})

it('stops pedalling while coasting and checks the chase only at moderate speed', () => {
  const race = createRace({ size: 10, difficulty: 'amateur', user: { ftpW: 250, weightKg: 70 } }, syntheticProfile('flat', 10, 10), 42)
  const { riders, userId, groups } = race.data
  const rider = riders.find(r => r.id !== userId)!
  groups[0].mode = 'break'
  Object.assign(rider, { group: groups[0].id, v: 9, power: 0, intent: 'sit' })
  race.data.t = 87.8 - rider.id * 7
  const pose = () => racerPositions(race, 0).find(p => p.id === rider.id)!
  expect(pose().cadence).toBe(0)
  expect(Math.abs(pose().glance!)).toBeGreaterThan(1)
  rider.v = 19
  expect(pose().glance).toBe(0)
})
