import { describe, expect, it } from 'vitest'
import { createRace } from './race'
import { syntheticProfile } from './profiles'
import { racerPositions, raceHud } from './race-view'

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
