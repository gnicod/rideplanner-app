import { nations, nationalChampionships, simulateNation } from './nationals'
import { expect, it } from 'vitest'
import { DEFAULT_SCHEDULE, finishKey } from './championship-schedule'
import { championships, hasRainbowPaint, stageKits, worldKit, type Championship } from './championships'
import { createStageRace } from './stage'
import { createRace, draftFactorFor } from './race'
import { nextStageRef } from './stage-race'
import { syntheticProfile } from './profiles'
import { raceProps } from './props'
import { racerPositions } from './race-view'
import { computeUcrStandings } from './ucr'
import { seasonRoster } from './season-roster'
import type { LocalRace } from './race-local'

const config = { size: 40, difficulty: 'amateur', seasonYear: 2026, user: { ftpW: 250, weightKg: 70 } } as const
const profile = syntheticProfile('flat',10,10)
function event(id: number, championship?: Championship, winner = 0): LocalRace {
  const state = createStageRace(config,1,id+10)
  state.done = 1
  return { clientId: String(id), name: 'Test', kind: 'one-day', config: { championship }, state, initialState: state,
    pending: [], updatedAt: Date.now(), stages: [{ routeId: 'tour-tossa', name: 'Road', distanceM: 10000, profile: [], format: championship?.discipline }],
    stageResults: [{ rows: [{ id: winner, position: 1, finished: true, time: 100 }], points: {}, kom: {}, bonusS: {} }] }
}

it('credits each stage, resumes a pending championship and resets after the road title', () => {
  const races = Array.from({length:7},(_,i) => event(i))
  const tour = races[0]
  tour.kind = 'stage'
  tour.stages.push(tour.stages[0])
  expect(championships(races).remaining).toBe(1)
  tour.state.done = 2
  const ready = championships(races)
  expect(ready.remaining).toBe(0)
  expect(ready.next.discipline).toBe('itt')
  const tt = event(9,ready.next)
  tt.state.done = 0
  races.push(tt)
  expect(championships(races).active).toBe(tt)
  tt.state.done = 1
  expect(championships(races).next.discipline).toBe('road')
  races.push(event(10,championships(races).next))
  expect(championships(races)).toMatchObject({ remaining: 8, next: { edition: 2, discipline: 'itt' } })
  expect(championships(races).titles).toHaveLength(2)
})

it('keeps titles separate and respects leader priority, former champions, retries and DNF', () => {
  const first = event(1,{ edition: 1, ordinaryCount: 8, discipline: 'road' })
  const tt = event(2,{ edition: 1, ordinaryCount: 8, discipline: 'itt' })
  const second = event(3,{ edition: 2, ordinaryCount: 16, discipline: 'road' },1)
  const dnf = event(4,{ edition: 3, ordinaryCount: 24, discipline: 'road' })
  dnf.stageResults![0].rows[0].finished = false
  const { titles } = championships([dnf,first,tt,second,second])
  expect(titles).toHaveLength(3)
  expect(stageKits(titles,'itt')).toEqual({user:'rainbow'})
  const worldKits = stageKits(titles,'road')
  const field = second.state.field
  const race = createRace({...config,field,worldKits},profile,42)
  expect(raceProps(race,0).userWorldKit).toBe('cuffs')
  expect(racerPositions(race,0).find(r=>r.id===1)).toMatchObject({worldKit:'rainbow',colour:'#ffffff'})
  expect(worldKit({...config,worldKits,jerseys:{1:'yellow'}},field.riders[1])).toBeUndefined()
  expect(computeUcrStandings([tt]).user!.breakdown.oneDay).toBe(200)
})

it('invites the defender, groups nations, and uses the individual start and no draft', () => {
  const defender = seasonRoster(2026).riders.slice().sort((a,b)=>a.ratings.flat-b.ratings.flat)[0].rosterId
  const state = createStageRace({...config, worldField:{country:'ES',discipline:'itt',defender}},1,54)
  expect(state.field.riders).toHaveLength(40)
  expect(state.field.riders[1].rosterId).toBe(defender)
  for (const p of state.field.riders) expect(state.field.teams[p.team].name).toContain(p.teamCode)
  const next = nextStageRef({state, stages:event(9,{edition:1,ordinaryCount:8,discipline:'itt'}).stages})!
  const race = createRace(next.config,profile,next.seed)
  expect(race.data.tt?.order).toHaveLength(40)
  expect(draftFactorFor(race)).toBe(1)
  expect(raceProps(race,5)).toMatchObject({worldsStartM:5,nationalColour:'#db2128'})
})

it('counts only finishes after the last road title when restoring another device', () => {
  const title = event(1,{ edition: 2, ordinaryCount: 16, discipline: 'road' })
  title.completedAt = 100
  const old = event(2)
  old.completedAt = 70
  const races = Array.from({length:8},(_,i) => ({...event(3+i),completedAt:101+i}))
  expect(championships([old,title,...races.slice(0,7)]).remaining).toBe(1)
  expect(championships([old,title,...races])).toMatchObject({ remaining: 0, next: { edition: 3, discipline: 'itt' } })
})

it('allows immediate entry and preserves the pair when changing schedules', () => {
  const immediate = { ...DEFAULT_SCHEDULE, races: 0 }
  const ready = championships([], immediate)
  expect(ready.eligible).toBe(true)
  expect(championships([event(1)], { ...immediate, races: 3 }).remaining).toBe(2)
  const tt = event(2, ready.next)
  tt.state.done = 0
  expect(championships([tt]).active).toBe(tt)
  tt.state.done = 1
  const road = championships([tt])
  expect(road.eligible).toBe(true)
  expect(road.next.discipline).toBe('road')
  expect(championships([tt, event(3, road.next)], immediate).eligible).toBe(true)
})

it('opens on local month boundaries or after the configured calendar days', () => {
  const monthly = { ...DEFAULT_SCHEDULE, mode: 'monthly' as const }
  const days = { ...DEFAULT_SCHEDULE, mode: 'days' as const, days: 3 }
  const road = event(1, { edition: 1, discipline: 'road', ordinaryCount: 0 })
  road.completedAt = new Date(2026, 11, 31, 22).getTime()
  expect(championships([], monthly).eligible).toBe(true)
  for (const [schedule, date] of [[monthly, 1], [days, 3]] as const) {
    const opening = new Date(2027, 0, date)
    expect(championships([road], schedule, opening.getTime() - 1)).toMatchObject({ eligible: false, opensAt: opening })
    expect(championships([road], schedule, opening.getTime()).eligible).toBe(true)
  }
})

it('keeps paint while either title is held and removes it when both pass to AI', () => {
  const races = [event(1, { edition: 1, discipline: 'itt', ordinaryCount: 0 })]
  expect(hasRainbowPaint(championships(races))).toBe(true)
  races.push(event(2, { edition: 1, discipline: 'road', ordinaryCount: 0 }))
  races.push(event(3, { edition: 2, discipline: 'itt', ordinaryCount: 0 }, 1))
  expect(hasRainbowPaint(championships(races))).toBe(true)
  races.push(event(4, { edition: 2, discipline: 'road', ordinaryCount: 0 }, 1))
  expect(hasRainbowPaint(championships(races))).toBe(false)
})

it('credits previous finishes across devices once, including races outside the recent list', () => {
  const account = new Map([['1', 10], ['2', 20], ['3', 30], ['4', 40]])
  const local = [event(1), event(5), event(6)]
  local[2].state.done = 0
  expect(championships(local, DEFAULT_SCHEDULE, 100, account)).toMatchObject({
    remaining: 3, eligible: false, next: { ordinaryCount: 5 },
  })
  for (let i = 7; i <= 70; i++) account.set(String(i), i)
  expect(championships(local, { ...DEFAULT_SCHEDULE, races: 69 }, 100, account).eligible).toBe(true)
})

it('counts only new finishes once the championship pair is over', () => {
  const road = event(1, { edition: 1, ordinaryCount: 8, discipline: 'road' })
  road.completedAt = 100
  const old = event(2)
  old.completedAt = 40
  const account = new Map([['2', 130], ['3', 60], ['4', 110]])
  expect(championships([road, old], DEFAULT_SCHEDULE, 200, account).remaining).toBe(7)
})

it('merges previously ridden stages even when a tour is still in progress', () => {
  const tour = event(1)
  tour.kind = 'stage'
  tour.stages = Array(5).fill(tour.stages[0])
  tour.state.done = 3
  const account = new Map(Array.from({ length: 4 }, (_, i) => [finishKey(tour.clientId, i), 10 + i] as const))
  expect(championships([tour]).remaining).toBe(5)
  expect(championships([tour], DEFAULT_SCHEDULE, 100, account).remaining).toBe(4)
  tour.state.done = 5
  expect(championships([tour], DEFAULT_SCHEDULE, 100, account).remaining).toBe(3)
})

it('only credits the stages ridden after a road championship in the same tour', () => {
  const title = event(1, { edition: 1, discipline: 'road', ordinaryCount: 1 })
  title.completedAt = 100
  const tour = event(2)
  tour.kind = 'stage'
  tour.stages.push(tour.stages[0])
  tour.state.done = 2
  tour.stageFinishedAt = [90, 110]
  expect(championships([title, tour]).remaining).toBe(7)
})

it('races and simulates each discipline with riders from the eligible country only', () => {
  for (const country of nations) for (const discipline of ['road','itt'] as const) {
    const worldField = { country, discipline, domestic: true }
    const { field } = createStageRace({ ...config, worldField },1,54)
    expect(field.riders.every(r => r.nationality === country)).toBe(true)
    const winner = simulateNation(country, discipline, 1, 2026)
    expect(winner).toEqual(simulateNation(country, discipline, 1, 2026))
    expect(field.riders.some(r => r.rosterId === winner.winner)).toBe(true)
    const race = createRace({ ...config, field, worldField },profile,42)
    expect(raceProps(race,0).championshipNation).toBe(country)
  }
})

it('counts ordinary finishes independently and keeps both national events in the same country', () => {
  const races = Array.from({length:10}, (_,i) => event(i))
  expect(nationalChampionships(races.slice(0,9),'IT').remaining).toBe(1)
  const ready = nationalChampionships(races,'IT')
  expect(ready.eligible).toBe(true)
  expect(ready.allTitles).toHaveLength(2 * (nations.length - 1))
  const tt = event(11,ready.next)
  races.push(tt)
  expect(computeUcrStandings([tt]).user!.breakdown.oneDay).toBe(100)
  const next = nationalChampionships(races,'CH')
  expect(next.next).toMatchObject({ discipline:'road', nation:'IT' })
  expect(next.paint).toBe('IT')
  races.push(event(12,next.next))
  const finished = nationalChampionships(races,'CH')
  expect(finished.next).toMatchObject({ edition:2, nation:'CH' })
  expect(finished.remaining).toBe(10)
  expect(finished.allTitles).toHaveLength(2 * nations.length)
  expect(championships(races)).toMatchObject({ remaining:0, titles:[] })
})

it('gives priority to leaders and world champions and retains national cuffs after a loss', () => {
  const first = event(1,{ edition:1, ordinaryCount:6, discipline:'road', nation:'IT' })
  const titles = nationalChampionships([first],'IT').allTitles
  const worldKits = stageKits([], 'road', titles)
  expect(worldKits.user).toBe('national-IT')
  expect(Object.keys(worldKits)).toHaveLength(nations.length)
  expect(stageKits([], 'itt', titles).user).toBeUndefined()
  expect(worldKit({ ...config, worldKits, jerseys:{0:'yellow'} },first.state.field.riders[0])).toBeUndefined()
  const worlds = championships([event(2,{ edition:1, ordinaryCount:8, discipline:'road' })])
  expect(stageKits(worlds.titles, 'road', titles).user).toBe('rainbow')
  const lost = event(3,{ edition:2, ordinaryCount:12, discipline:'road', nation:'IT' },1)
  const latest = nationalChampionships([first,lost],'IT')
  expect(latest.paint).toBeUndefined()
  expect(stageKits([], 'road', latest.allTitles).user).toBe('cuffs-IT')
})
