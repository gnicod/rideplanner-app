import { expect, it } from 'vitest'
import { syntheticProfile } from './profiles'
import { createRace } from './race'
import { raceProps } from './props'

it('waits for the field to clear the grid before placing each team car', () => {
  const race = createRace({ size: 20, difficulty: 'amateur', user: { ftpW: 230, weightKg: 70 } }, syntheticProfile('flat', 1, 25), 9)
  expect(raceProps(race, 0).cars).toBeUndefined()
  for (const rider of race.data.riders) rider.d = 20
  expect(raceProps(race, 0).cars?.map(c => c.distanceM)).toEqual([2])
  for (const rider of race.data.riders) rider.d = 40
  expect(raceProps(race, 0).cars?.map(c => c.distanceM)).toEqual([22, 9])
})

it('moves the break car behind the following group as the gap closes to one minute', () => {
  const race = createRace({ size: 10, difficulty: 'amateur', user: { ftpW: 230, weightKg: 70 } }, syntheticProfile('flat', 1, 25), 9)
  const all = race.data.riders.map(r => r.id)
  for (const rider of race.data.riders) rider.d = rider.id === 0 ? 1500 : 800
  const base = race.views[0]
  race.views = [
    { ...base, id: 1, riders: [0], headD: 1500, gapS: 0 },
    { ...base, id: 2, riders: all.slice(1), headD: 800, gapS: 61 },
  ]
  const car = () => raceProps(race, 0).cars!.find(c => c.role === 'break')!.distanceM
  expect(car()).toBe(1485)
  for (const gap of [60, 59, 0]) {
    race.views[1].gapS = gap
    expect(car()).toBeLessThan(800)
    expect(car()).toBeLessThan(raceProps(race, 0).cars![0].distanceM)
  }
  race.views[1].gapS = 60.1
  expect(car()).toBe(1485)
})

it('uses adjacent gaps, including dropped riders behind the peloton', () => {
  const race = createRace({ size: 10, difficulty: 'amateur', user: { ftpW: 230, weightKg: 70 } }, syntheticProfile('flat', 1, 25), 9)
  const base = race.views[0]
  for (const rider of race.data.riders) rider.d = rider.id === 0 ? 2000 : rider.id === 1 ? 600 : 1200
  race.views = [
    { ...base, id: 1, riders: [0], headD: 2000, gapS: 0 },
    { ...base, id: 2, riders: race.data.riders.slice(2).map(r => r.id), headD: 1200, gapS: 65 },
    { ...base, id: 3, riders: [1], headD: 600, gapS: 120 },
  ]
  const car = () => raceProps(race, 0).cars!.find(c => c.role === 'peloton')!.distanceM
  expect(car()).toBeLessThan(600)
  race.views[2].gapS = 126
  expect(car()).toBe(1182)
})
