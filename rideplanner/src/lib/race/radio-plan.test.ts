import { expect, it } from 'vitest'
import { buildCourse } from './course'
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
  const { race, me, radio, rival, at } = grid()
  at(0, [])
  me.d = race.course.length - 995
  rival.d = me.d + 4
  expect(radio.update(race, [], 1003, 'essential')?.key).toBe('fight')
  me.d = race.course.length - 175
  rival.d = me.d + 4
  expect(radio.update(race, [], 183, 'off')).toBeUndefined()
  expect(radio.update(race, [], 183, 'regular')?.key).toBe('launch')
  expect(at(2, [{ type: 'blown', rider: me.id, t: 2 }])).toBeUndefined()
})

it('avoids nagging about a persistent solo lead or teammate ahead, even after a scoring call', () => {
  for (const move of ['clear', 'cover']) {
    const { race, me, ally, radio, at } = grid()
    at(0, [])
    for (const rider of race.data.riders) if (rider !== me) rider.d = 480
    if (move === 'cover') ally.d = 526
    const calls: string[] = []
    for (let t = 20; t < 300; t++) {
      if (t === 55) {
        const marker = { kind: 'sprint', id: 's', at: me.d } as const
        race.course.lines = [marker]
        race.data.lines = [{ ...marker, crossed: [{ id: me.id, t }], reported: false }]
        me.nextLine = 1
      }
      race.data.t = t
      const call = radio.update(race, [], race.course.length - me.d + (t === 55 ? 1 : 0), 'frequent')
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

it('waits for the rider to reach a scoring line, including points beyond the broadcast top three', () => {
  for (const [kind, category, paid] of [['sprint', undefined, 15], ['kom', 'HC', 8], ['kom', '4', 1]] as const) {
    for (const place of [paid, paid + 1]) {
      const { race, me, radio, at } = grid()
      at(0, [])
      const marker = { kind, id: 'm', category, at: 600 }
      race.course.lines = [marker]
      const order = race.data.riders.filter(r => r !== me).slice(0, place - 1).map(r => r.id)
      const crossed = order.map(id => ({ id, t: 59 }))
      race.data.lines = [{ ...marker, crossed, reported: true }]
      const event: RaceEvent = { type: 'line', line: marker.id, kind, t: 59, top: order.slice(0, 3) }
      expect(at(60, [event])).toBeUndefined()
      me.d = 601
      me.nextLine = 1
      crossed.push({ id: me.id, t: 70 })
      race.data.t = 70
      const call = radio.update(race, [], race.course.length - 599, 'regular')
      expect(call?.key).toBe(place === paid ? `${kind}You` : kind)
      if (place === paid) expect(call?.params?.position).toBe(place)
      expect(at(100, [event])).toBeUndefined()
    }
  }
})

it('only prepares a sprint once, with a reachable wheel and points still available', () => {
  for (const level of ['off', 'essential', 'regular', 'frequent'] as const) {
    const { race, me, ds, rival, at } = grid()
    ds.home.leader = me.id
    ds.call = 'sprinter'
    const marker = { kind: 'sprint', id: 'm', at: 720 } as const
    race.course.lines = [marker]
    race.data.lines = [{ ...marker, crossed: [], reported: false }]
    at(0, [], level)
    expect(at(20, [], level)).toBeUndefined()
    rival.d = 503
    me.bat.blown = true
    expect(at(25, [], level)).toBeUndefined()
    me.bat.blown = false
    const others = race.data.riders.filter(r => r !== me && r !== rival)
    for (const other of others) other.d = 524
    expect(at(28, [], level)).toBeUndefined()
    for (const other of others) other.d = 499
    const call = at(32, [], level)
    if (level === 'regular' || level === 'frequent') {
      expect(call?.key).toBe('teamtrain')
      expect(call?.params?.name).toBe(race.data.field.riders[rival.id].name)
    } else expect(call).toBeUndefined()
    expect(at(81, [], level)).toBeUndefined()
  }
})

it('offers a real wheel before a steep ramp only when exposed and working hard', () => {
  const { race, at, rival } = grid()
  const me = race.data.riders[race.data.userId]
  at(0, [])
  race.course = buildCourse([
    { distance: 0, elevation: 10 }, { distance: 560, elevation: 10 },
    { distance: 750, elevation: 24 }, { distance: 8000, elevation: 24 },
  ])
  me.power = me.bat.cp
  me.bat.wbal = me.bat.wPrimeJ * .6
  rival.d = 503
  me.draft = .68
  expect(at(31, [])).toBeUndefined()
  expect(at(32, [])).toBeUndefined()
  me.draft = .98
  expect(at(33, [])).toBeUndefined()
  expect(at(34, [])?.key).toBe('shelter')
})

it('preserves the kilometre call but skips a sprint order for a solo or blown rider', () => {
  for (const blown of [true, false]) {
    const { race, me, rival, radio, at } = grid()
    at(0, [])
    me.bat.blown = blown
    me.d = race.course.length - 990
    if (blown) rival.d = me.d + 2
    expect(radio.update(race, [], 1005, 'regular')?.key).toBe('flammeRouge')
    me.d = race.course.length - 179
    if (blown) rival.d = me.d + 2
    expect(radio.update(race, [], 182, 'regular')).toBeUndefined()
  }
})

it('reserves the approach for a points call but never suppresses a requested order', () => {
  const { race, ds, at, radio, jump } = grid()
  ds.call = 'gc'
  at(0, [])
  const marker = { kind: 'sprint', id: 'm', at: 535 } as const
  race.course.lines = [marker]
  race.data.lines = [{ ...marker, crossed: [], reported: false }]
  ds.serial++
  expect(at(30, [jump()])).toBeUndefined()
  ds.serial++
  expect(radio.order(race, 'regular')?.key).toBe('teamgc')
})

it('waits for a usable wheel instead of asking a sheltered or isolated rider to chase', () => {
  const { at, me, rival } = grid()
  at(0, [])
  me.power = me.bat.cp
  me.bat.wbal = me.bat.wPrimeJ * .15
  rival.d = me.d + 4
  me.draft = .68
  for (const t of [20, 21]) expect(at(t, [])).toBeUndefined()
  me.draft = 1
  rival.lat = me.lat + 3
  for (const t of [22, 23]) expect(at(t, [])).toBeUndefined()
  rival.lat = me.lat
  rival.v = me.v + 4
  for (const t of [24, 25]) expect(at(t, [])).toBeUndefined()
  rival.v = me.v
  expect(at(26, [])).toBeUndefined()
  expect(at(27, [])?.key).toBe('shelter')
})

it('anticipates sustained efforts that will exhaust the reserve on Frequent', () => {
  const { at, me, rival } = grid()
  at(0, [])
  me.draft = 1
  rival.d = me.d + 4
  me.bat.wbal = me.bat.wPrimeJ * .5
  const surge = me.bat.cp + me.bat.wbal / 13
  me.power = surge
  expect(at(40, [], 'frequent')).toBeUndefined()
  me.power = me.bat.cp
  expect(at(41, [], 'frequent')).toBeUndefined()
  me.power = surge
  for (const t of [42, 43]) expect(at(t, [])).toBeUndefined()
  expect(at(44, [], 'frequent')).toBeUndefined()
  expect(at(45, [], 'frequent')?.key).toBe('shelter')
})

it('sets up a flat bunch finish before the launch without chasing a passing attacker', () => {
  const { race, me, ds, rival, radio, at } = grid()
  ds.home.leader = me.id
  ds.call = 'sprinter'
  at(0, [])
  me.d = race.course.length - 390
  me.nextLine = race.data.lines.findIndex(l => l.kind === 'finish')
  rival.d = me.d + 3
  rival.v = me.v + 5
  expect(at(25, [])).toBeUndefined()
  rival.v = me.v
  expect(at(30, [], 'essential')).toBeUndefined()
  expect(at(31, [])?.key).toBe('teamtrain')
  expect(at(43, [])).toBeUndefined()
  me.d = race.course.length - 179
  rival.d = me.d + 2
  expect(radio.update(race, [], 181, 'regular')?.key).toBe('launch')
})

it('leaves a summit finish free of sprint train instructions', () => {
  const { race, me, ds, rival, at } = grid()
  ds.home.leader = me.id
  at(0, [])
  const length = race.course.length
  race.course = buildCourse([{ distance: 0, elevation: 0 }, { distance: length, elevation: length * .09 }])
  me.d = length - 390
  me.nextLine = race.data.lines.findIndex(l => l.kind === 'finish')
  rival.d = me.d + 3
  expect(at(30, [])).toBeUndefined()
})

it('waits for a teammate to go clear without asking the rider to close that gap', () => {
  const { at, me, ally } = grid()
  at(0, [])
  Object.assign(ally, { d: me.d + 7, v: me.v + 1, intent: 'attack' })
  for (const t of [20, 21, 22]) expect(at(t, [], 'frequent')).toBeUndefined()
  ally.d = me.d + 23
  expect(at(23, [], 'frequent')).toBeUndefined()
  expect(at(24, [], 'frequent')?.key).toBe('cover')
})

it('announces an escort only once their wheel is usable', () => {
  const { at, me, ally } = grid()
  at(0, [])
  Object.assign(ally, { d: me.d + 3, intent: 'escort', target: me.id, v: me.v - 3 })
  for (const t of [20, 21]) expect(at(t, [])).toBeUndefined()
  ally.v = me.v
  ally.bat.blown = true
  for (const t of [22, 23]) expect(at(t, [])).toBeUndefined()
  ally.bat.blown = false
  expect(at(24, [])).toBeUndefined()
  expect(at(25, [])?.key).toBe('helper')
})

it('warns earlier about a sustained split on a steep ramp only with reserve and Frequent guidance', () => {
  for (const level of ['regular', 'frequent'] as const) {
    const { at, me, rival, race } = grid()
    at(0, [], level)
    Object.assign(rival, { d: me.d + 4, v: me.v + .7 })
    for (const t of [20, 21]) expect(at(t, [], level)).toBeUndefined()
    race.course = buildCourse([{ distance: 0, elevation: 0 }, { distance: 8000, elevation: 560 }])
    me.bat.wbal = me.bat.wPrimeJ * .29
    for (const t of [22, 23]) expect(at(t, [], level)).toBeUndefined()
    me.bat.wbal = me.bat.wPrimeJ * .65
    expect(at(24, [], level)).toBeUndefined()
    expect(at(25, [], level)?.key).toBe(level === 'frequent' ? 'split' : undefined)
  }
})

it('protects an accelerating teammate before calling a split on the counterattack', () => {
  for (const level of ['regular', 'frequent'] as const) {
    const { at, me, ally, rival, jump } = grid()
    at(0, [], level)
    Object.assign(ally, { d: me.d + 14, v: me.v + 1, intent: 'attack' })
    Object.assign(rival, { d: me.d + 8, v: me.v + .7 })
    expect(at(20, [], level)).toBeUndefined()
    expect(at(21, [], level)?.key).toBe(level === 'frequent' ? 'cover' : undefined)
    if (level === 'frequent') expect(at(30, [jump()], level)).toBeUndefined()
  }
})

it('leaves room for recovery advice when a teammate up the road has blown', () => {
  const { at, me, ally, rival } = grid()
  at(0, [])
  Object.assign(ally, { d: me.d + 22, v: me.v + 1, intent: 'attack' })
  ally.bat.blown = true
  Object.assign(rival, { d: me.d + 4, v: me.v })
  me.bat.wbal = me.bat.wPrimeJ * .15
  me.power = me.bat.cp
  expect(at(20, [])).toBeUndefined()
  expect(at(21, [])?.key).toBe('shelter')
})

it.each([-1, 1])('locates the usable side of an escort in a crosswind from direction %i', side => {
  const { race, me, ally, at } = grid()
  at(0, [])
  Object.assign(ally, { d: me.d + 3, intent: 'escort', target: me.id, lat: -.7 * side })
  race.wind = { head: Float32Array.of(0), cross: Float32Array.of(7 * side), exposed: Uint8Array.of(1), meanHead: 0 }
  for (const t of [20, 21]) expect(at(t, [])).toBeUndefined()
  ally.lat = 1.4 * side
  expect(at(22, [])).toBeUndefined()
  expect(at(23, [])?.key).toBe('helper')
})

it('only calls for shelter when a nearby wheel offers it on the current side of the road', () => {
  const { race, me, rival, at } = grid()
  at(0, [])
  me.power = me.bat.cp
  me.bat.wbal = me.bat.wPrimeJ * .15
  Object.assign(rival, { d: me.d + 3, lat: -1 })
  race.wind = { head: Float32Array.of(0), cross: Float32Array.of(6), exposed: Uint8Array.of(1), meanHead: 0 }
  for (const t of [20, 21]) expect(at(t, [])).toBeUndefined()
  race.wind.cross[0] = -6
  expect(at(22, [])).toBeUndefined()
  expect(at(23, [])?.key).toBe('shelter')
})
