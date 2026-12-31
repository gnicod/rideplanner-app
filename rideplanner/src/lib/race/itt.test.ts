import { expect, it } from 'vitest'
import { createRace, fastForwardToUserStart, ttUserStart } from './race'
import { resultLines, ttHud } from './race-view'
import { syntheticProfile } from './profiles'
import { createStageRace, standings } from './stage'
import { nextStageRef } from './stage-race'

const config = { size: 10, difficulty: 'amateur', adaptive: true, user: { ftpW: 250, weightKg: 70 } } as const
const profile = syntheticProfile('flat', 10, 10)

it('starts the GC leader last even with adaptive pacing and a tie on time', () => {
  const state = createStageRace(config, 2, 42)
  state.done = 1
  const user = state.field.riders.find(r => r.isUser)!
  for (const r of state.field.riders) {
    state.gcTime[r.id] = 900
    state.placeSum[r.id] = r.isUser ? 1 : r.id + 2
  }
  const stage = { routeId: 'flat', name: 'Flat', distanceM: 10000 }
  const next = nextStageRef({ state, stages: [stage, { ...stage, format: 'itt' }] })!
  const race = createRace(next.config, profile, next.seed)
  expect(race.data.tt!.order).toEqual(standings(state).gc.map(r => r.id).reverse())
  expect(race.data.tt!.order.at(-1)).toBe(user.id)
  fastForwardToUserStart(race)
  expect(race.data.t).toBe(ttUserStart(race))
  expect(race.data.riders.every(r => r.id === user.id ? r.d === 0 : r.d > 0)).toBe(true)
  const fallback = createRace({ ...next.config, startOrder: undefined }, profile, next.seed)
  expect(fallback.data.tt!.order.at(-1)).toBe(user.id)
})

it('ranks only riders through the current check by elapsed time from their own start', () => {
  const race = createRace({ ...config, format: 'itt' }, profile, 42)
  const { lines, field, tt, userId } = race.data
  const [a, b, c] = tt!.order.filter(id => id !== userId)
  const crossing = (id: number, timeS: number) => ({ id, t: tt!.startT[id] + timeS })
  lines[0].crossed.push(crossing(a, 330), crossing(b, 310))
  expect(ttHud(race)!.lastCheck).toBeNull()
  lines[0].crossed.push(crossing(userId, 320))
  expect(ttHud(race)!.lastCheck).toMatchObject({
    n: 1, timeS: 320, place: 2, gapBestS: 10,
    rivals: [
      { id: b, name: field.riders[b].name, timeS: 310, place: 1 },
      { id: a, name: field.riders[a].name, timeS: 330, place: 3 },
    ],
  })
  lines[0].crossed.push(crossing(c, 310))
  expect(ttHud(race)!.lastCheck!.rivals.map(r => r.place)).toEqual([1, 1, 4])
  lines[1].crossed.push(crossing(userId, 620))
  expect(ttHud(race)!.lastCheck).toMatchObject({ n: 2, place: 1, rivals: [] })
})

it('compares elapsed pace across staggered starts and stops reporting power at the finish', () => {
  const race = createRace({ ...config, format: 'itt' }, [{ distance: 0, elevation: 0 }, { distance: 1000, elevation: 0 }], 42)
  const { tt, riders, field } = race.data
  const [a, b, c] = tt!.order
  race.data.t = 110
  Object.assign(riders[a], { finished: true, finishT: 105, d: 1000 })
  Object.assign(riders[b], { d: 500, power: 280 })
  const live = ttHud(race)!.live
  expect(live.find(r => r.id === c)).toBeUndefined()
  expect(live.find(r => r.id === a)).toMatchObject({ watts: null, wKg: null, stage: { place: 2, timeS: 105 } })
  const active = live.find(r => r.id === b)!
  expect(active.watts).toBe(280)
  expect(active.wKg).toBeCloseTo(280 / field.riders[b].weightKg)
  expect(active.stage!.timeS).toBeCloseTo(100)
  expect(active.stage!.place).toBe(1)
  expect(active.gc).toBeNull()
})

it('accounts for the climb still to come when projecting stage times', () => {
  const race = createRace({ ...config, format: 'itt' }, [
    { distance: 0, elevation: 0 }, { distance: 500, elevation: 0 }, { distance: 1000, elevation: 50 },
  ], 42)
  race.data.t = 50
  race.data.riders[race.data.userId].d = 500
  expect(ttHud(race)!.live[0].stage!.timeS).toBeGreaterThan(100)
})

it('uses full precision prior GC gaps and configured bonuses for virtual GC', () => {
  const state = createStageRace(config, 2, 42)
  state.done = 1
  const [a, b] = state.field.riders
  for (const r of state.field.riders) state.gcTime[r.id] = 1000
  state.gcTime[a.id] = 900
  state.gcTime[b.id] = 907.25
  state.placeSum[a.id] = 3
  state.placeSum[b.id] = 1
  const stage = { routeId: 'flat', name: 'Flat', distanceM: 10000 }
  const next = nextStageRef({ state, stages: [stage, { ...stage, format: 'itt' }] })!
  const race = createRace(next.config, profile, next.seed)
  for (const r of race.data.riders) {
    r.finished = true
    r.d = race.course.length
    r.finishT = race.data.tt!.startT[r.id] + (r.id === a.id ? 905 : r.id === b.id ? 900 : 950)
  }
  race.data.t = 2000
  const before = ttHud(race)!.live
  expect(before[b.id]).toMatchObject({ stage: { place: 1 }, gc: { place: 2, gapS: 2.25 } })
  race.data.riders[a.id].finishT += 2.25
  const tied = ttHud(race)!.live
  expect(tied[b.id].gc).toEqual({ place: 1, gapS: 0 })
  race.data.riders[a.id].finishT -= 2.25
  race.data.config.ttBonuses = true
  const after = ttHud(race)!.live
  expect(after[a.id]).toMatchObject({ stage: { place: 2 }, gc: { place: 2, gapS: 1.75 } })
})

it('explains a later starter winning by a fraction of a second', () => {
  const race = createRace({ ...config, format: 'itt' }, profile, 42)
  const { lines, riders, tt, userId } = race.data
  const rival = riders.find(r => r.id !== userId)!
  tt!.startT[userId] = 0
  tt!.startT[rival.id] = 60
  for (const [id, t] of [[userId, 900], [rival.id, 959.75]]) {
    riders[id].finished = true
    riders[id].finishT = t
    lines.find(l => l.kind === 'finish')!.crossed.push({ id, t })
  }
  expect(resultLines(race).find(r => r.isUser)).toMatchObject({ position: 2, fasterLater: 1, gap: '+0.25 s' })
})

it('starts a standalone TT in reverse UCR, even with a prebuilt field and adaptive pacing', () => {
  const state = createStageRace({ ...config, seasonYear: 2026 }, 1, 42)
  const stage = { routeId: 'flat', name: 'Flat', format: 'itt' as const, distanceM: 10000 }
  const next = nextStageRef({ state, stages: [stage] })!
  const [a, b] = next.config.field!.riders.filter(r => !r.isUser)
  a.rosterId = 'ucr-2026-7'
  b.rosterId = 'ucr-2026-8'
  const ucrRanks = { user: 1, 'ucr-7': 3, 'ucr-8': 14 }
  const race = createRace({ ...next.config, ucrRanks }, profile, 42)
  const { tt, userId } = race.data
  expect(tt!.order.slice(-3)).toEqual([b.id, a.id, userId])
  expect(tt!.startT[userId]).toBe(Math.max(...Object.values(tt!.startT)))
  const second = createRace({ ...next.config, ucrRanks: { ...ucrRanks, user: 7 } }, profile, 42)
  expect(second.data.tt!.order.slice(-3)).toEqual([b.id, userId, a.id])
})
