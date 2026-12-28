import { expect, it } from 'vitest'
import { Director, readMove } from './director'
import { passingLane } from './passing'
import { coordinateTeams, createRace } from './race'
import { syntheticProfile } from './profiles'

function setup() {
  const race = createRace({ size: 12, teammates: 1, difficulty: 'amateur', user: { ftpW: 250, weightKg: 70 } }, syntheticProfile('flat', 10, 10), 42)
  race.data.t = 60
  const [me, mate, rival] = race.data.riders
  for (const r of race.data.riders) Object.assign(r, { d: 480, lat: 0, v: 10, power: 200, intent: 'sit' })
  me.d = 500
  return { race, me, mate, rival }
}

it('waits for a sustained separation, leaves room for warnings and avoids repeated advice', () => {
  const { race, rival } = setup()
  const director = new Director()
  expect(director.update(race, true)).toBeUndefined()
  race.data.t++
  expect(director.update(race, false)).toBeUndefined()
  race.data.t++
  expect(director.update(race, true)).toBe('clear')
  race.data.t += 12
  expect(director.update(race, true)).toBeUndefined()
  Object.assign(rival, { d: 506, v: 12 })
  expect(readMove(race)).toBe('split')
  rival.v = 8
  expect(readMove(race)).toBeUndefined()
})

it('prioritizes team tactics and recovery over chasing', () => {
  const { race, me, mate, rival } = setup()
  Object.assign(rival, { d: 507, v: 11 })
  me.power = me.bat.cp
  me.bat.wbal = me.bat.wPrimeJ * .1
  expect(readMove(race)).toBe('shelter')
  mate.d = 525
  expect(readMove(race)).toBe('cover')
  Object.assign(mate, { d: 503, intent: 'escort', target: me.id })
  expect(readMove(race)).toBe('helper')
  me.finished = true
  expect(readMove(race)).toBeUndefined()
})

it('sends one fresh domestique to shelter a fatigued captain before the group splits', () => {
  const { race, me, mate } = setup()
  for (const r of race.data.riders) r.d = 500
  me.draft = 1
  me.bat.wbal = me.bat.wPrimeJ * .2
  me.power = me.bat.cp
  coordinateTeams(race)
  expect(mate).toMatchObject({ intent: 'escort', target: me.id, intentEnd: 75 })
})

it('passes on the open side and holds the line until the rear wheel clears', () => {
  const { race, me, mate, rival } = setup()
  me.d = 502
  mate.d = 501
  mate.lat = .76
  rival.d = 499
  rival.v = 13
  const lane = () => passingLane(race.data.riders, [0, 1, 2], 2, 0)
  expect(lane()).toBeCloseTo(-.76)
  rival.lat = lane()
  rival.d = 503
  expect(passingLane(race.data.riders, [2, 0, 1], 0, 0)).toBeCloseTo(-.76)
  rival.d = 505
  expect(passingLane(race.data.riders, [2, 0, 1], 0, 0)).toBe(0)
})
