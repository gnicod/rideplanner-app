import { afterEach, expect, it, vi } from 'vitest'
import { currentOwner, setOwner } from '../lib/access'
import { PRO_SERIES } from '../lib/race/pro-series'
import { nextStageRef } from '../lib/race/stage-race'
import { GRAND_TOURS } from './grand-tours'
import { canRide, enter, finishRide, newSeason, sendTeam, teamTable } from './season'
import { fixtures, rounds, seasonFixtures } from './season-calendar'
import { seasonCourse, seasonRoute } from './season-course'
import { readSeason, storeSeason } from './season-save'
import { hrefFor, parseHash } from './use-hash-route'

const user = { weightKg: 73, ftpW: 216 }
const first = () => newSeason(81476)
const ready = (stop: number) => ({ ...sendTeam(first(), stop, user, true), review: false })

it('opens the season and the dedicated ride through stable bookmarks', () => {
  for (const route of [{ name: 'home', page: 'season' }, { name: 'seasonStage' }] as const) {
    expect(parseHash(hrefFor(route))).toEqual(route)
  }
})

it('has every playable stage of all 35 events in chronological order', () => {
  expect(rounds).toHaveLength(35)
  expect(fixtures.map(f => f.date)).toEqual(fixtures.map(f => f.date).sort((a, b) => a - b))
  for (const e of PRO_SERIES) expect(rounds.find(r => r[0].slug === e.slug)).toHaveLength(e.finales.length)
  for (const t of GRAND_TOURS) expect(rounds.find(r => r[0].slug === t.id)).toHaveLength(21)
  expect(fixtures.at(-1)?.slug).toBe('dragon-week')
})

it('keeps a unique lineup for each simultaneous race and all 13 teams enter each event', () => {
  const starts = new Map<string, string[]>()
  let s = first()
  for (const [i, f] of fixtures.entries()) {
    const field = enter(s, 'test', user, true).active[f.slug].field
    const ids = field.riders.map(p => p.rosterId!)
    expect(field.teams).toHaveLength(13)
    expect(new Set(ids).size).toBe(ids.length)
    if (f.stage > 1) expect(ids).toEqual(starts.get(f.slug))
    else starts.set(f.slug, ids)
    const prev = fixtures[i - 1]
    if (prev?.date === f.date) expect(ids.filter(id => starts.get(prev.slug)!.includes(id))).toEqual([])
    s = { ...sendTeam(s, i + 1, user, true), review: false }
  }
  expect(s.active).toEqual({})
  expect(s).toEqual(ready(fixtures.length))
  expect(s.scores.every(r => !r.played && r.teamPlace > 0)).toBe(true)
  expect(teamTable(s.scores).every(t => t.points > 0)).toBe(true)
  expect(canRide(s)).toBe(false)
})

it('takes over after two simulated days, awards GC once and never repeats a finish', () => {
  const s = ready(2)
  const f = fixtures[2]
  const race = enter(s, 'test', user, true)
  const state = race.active[f.slug]
  const stages = Array.from({ length: f.total }, () => ({ name: 'road', routeId: 'test', distanceM: 12345 }))
  const next = nextStageRef({ state, stages })!
  expect(next.n).toBe(3)
  expect(next.config.jerseys).toBeDefined()
  const rows = state.field.riders.map(({ id }, i) => ({
    id, position: i + 1, finished: true, gap: i * 1200, time: 1600 + i * 1200, rawTime: 1600 + i * 1200, d: 0,
  }))
  const res = { rows, lines: [], points: {}, kom: {}, bonusS: {} }
  const done = finishRide(race, res, {})
  expect(done.scores[2]).toMatchObject({ place: 1, played: true, gc: 1 })
  expect(done.scores[2].points[0]).toBe(30)
  expect(done.active[f.slug].done).toBe(3)
  let after = done
  for (let day = 4; day <= 6; day++) {
    after = finishRide(enter({ ...after, review: false }, 'test', user, true), res, {})
  }
  expect(after.scores[5].points[0]).toBe(260)
  expect(after.active).toEqual({})
  expect(() => finishRide(done, res, {})).toThrow()
  expect(() => sendTeam(done, 4, user, true)).toThrow()
  expect(canRide({ ...done, review: false })).toBe(true)
})

it('locks the second start after riding on the same date', () => {
  const i = fixtures.findIndex((f, j) => f.date === fixtures[j - 1]?.date)
  const s = ready(i)
  expect(canRide(s)).toBe(true)
  s.scores[i - 1].played = true
  expect(canRide(s)).toBe(false)
  expect(sendTeam(s, i + 1, user, true).scores).toHaveLength(i + 1)
})

it('reopens the same real road across rider changes for all three duration options', () => {
  for (const slug of ['ochre-week', 'ronde-bergen', 'regions-2027', 'giro-2027']) {
    const f = fixtures.find(e => e.slug === slug && e.stage === e.total)!
    for (const minutes of [20, 30, 45] as const) {
      const course = seasonCourse(f, minutes, 73, 216)
      expect(seasonRoute(course).profile.length).toBeGreaterThan(10)
      expect(seasonCourse(f, minutes, 65, 300, course.id).id).toBe(course.id)
    }
  }
}, 30000)

const owner = currentOwner()
afterEach(() => { vi.unstubAllGlobals(); setOwner(owner) })

it('resumes offline, guards stale writes and keeps different accounts isolated', () => {
  const store = new Map()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) })
  setOwner('a')
  const blank = readSeason()!
  const saved = storeSeason(blank, enter(ready(1), 'test', user, true))
  expect(readSeason()!.raw).toEqual(saved.raw)
  expect(() => storeSeason(blank, first())).toThrow()
  setOwner('b')
  expect(readSeason()!.season.scores).toHaveLength(0)
  expect(() => storeSeason(saved, first())).toThrow()
  setOwner('a')
  for (const bad of ['{', '{}', saved.raw!.replace('ochre-week/1', 'invalid')]) {
    store.set(saved.key, bad)
    expect(readSeason()).toBeNull()
  }
})

it('keeps a delegated captain in contention without guaranteeing a podium', () => {
  const ranks = Array.from({ length: 8 }, (_, i) => {
    const s = sendTeam(newSeason((i + 1) * 2221), fixtures.length, user, true)
    expect(s.scores.some(r => r.played)).toBe(false)
    return teamTable(s.scores).findIndex(t => !t.team) + 1
  })
  expect(Math.min(...ranks)).toBeLessThan(13)
  expect(Math.max(...ranks)).toBeGreaterThan(3)
  expect(new Set(ranks).size).toBeGreaterThan(1)
})

it('preserves both active races, the same team classification and the last day after reload', () => {
  const store = new Map()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) })
  const spring = fixtures.findIndex(f => f.slug === 'two-seas' && f.stage === 2)
  storeSeason(readSeason()!, ready(spring))
  const restored = readSeason()!
  expect(Object.keys(restored.season.active).sort()).toEqual(['race-to-sun', 'two-seas'])
  const final = sendTeam(restored.season, fixtures.length, user, true)
  storeSeason(restored, final)
  expect(readSeason()!.season.scores).toEqual(ready(fixtures.length).scores)
  expect(readSeason()!.season.review).toBe(true)
})

it('matches the 2027 calendar including overlaps, grand tour rest days and race names', () => {
  expect(fixtures).toHaveLength(141)
  expect(rounds.map(r => r.length)).toEqual([
    6, 1, 7, 1, 1, 8, 7, 1, 7, 1, 1, 1, 1, 1, 6, 1, 1, 1, 1, 6, 1, 21, 8, 1, 5, 21, 1, 7, 1, 5, 1, 1, 1, 1, 6,
  ])
  expect(rounds[0][0].name).toBe('Santos Tour Down Under')
  expect(rounds[4][0].name).toBe('Strade Bianche')
  expect(rounds[21][0].name).toBe('Giro d’Italia 2027')
  expect(rounds[25][0].name).toBe('Tour de France 2027')
  expect(fixtures.at(-1)?.name).toBe('Tour of Guangxi')
  const on = (m: number, d: number) => fixtures.filter(f => f.date === Date.UTC(2027, m - 1, d)).map(f => f.name)
  for (let d = 8; d <= 14; d++) expect(on(3, d)).toEqual(['Paris-Nice', 'Tirreno-Adriatico'])
  for (const d of [17, 24]) expect(on(5, d)).toEqual([])
  for (const d of [5, 12, 19]) expect(on(7, d)).toEqual([])
  expect(on(4, 30)).toEqual(['Tour de Romandie'])
  expect(on(5, 1)).toEqual(['Tour de Romandie'])
  expect(on(5, 2)).toEqual(['Tour de Romandie', 'Eschborn-Frankfurt'])
})

it('preserves a previous season’s route, result and GC, then expands every unstarted event', () => {
  const previous = seasonFixtures({ compactThrough: 34 })
  expect(previous).toHaveLength(105)
  const firstDay = { ...sendTeam({ ...first(), compactThrough: 34 }, 1, user, true), review: false }
  const route = seasonCourse(previous[1], 30, user.weightKg, user.ftpW)
  expect(route.id).toContain('-cup-ochre-week-2-path.')
  const active = enter(firstDay, route.id, user, true)
  let raw = JSON.stringify({ ...active, version: 1, compactThrough: undefined })
  vi.stubGlobal('localStorage', { getItem: () => raw, setItem: (_k: string, value: string) => { raw = value } })
  const saved = readSeason()!
  const schedule = seasonFixtures(saved.season)
  expect(schedule).toHaveLength(138)
  expect(schedule[1]).toMatchObject({ stage: 2, total: 3, date: Date.UTC(2027, 0, 21) })
  expect(saved.season.active).toEqual(active.active)
  expect(saved.season.scores).toEqual(active.scores)
  expect(seasonCourse(schedule[1], 30, 60, 300, saved.season.ride).world).toEqual(route.world)
  expect(seasonCourse(fixtures[1], 30, user.weightKg, user.ftpW).world).not.toEqual(route.world)
  const next = sendTeam({ ...saved.season, ride: undefined }, 3, user, true)
  expect(next.active).toEqual({})
  storeSeason(saved, next)
  expect(seasonFixtures(readSeason()!.season).filter(f => f.slug === 'desert-wind')).toHaveLength(7)
  const end = sendTeam({ ...next, review: false }, schedule.length, user, true)
  expect(end.active).toEqual({})
  expect(seasonFixtures(newSeason(55, 2))).toHaveLength(141)
})

it('keeps completed legacy seasons and overlapping starts resumable', () => {
  const compact = { ...first(), compactThrough: 34 }
  const previous = seasonFixtures(compact)
  for (const stop of [previous.findIndex(f => f.slug === 'two-seas' && f.stage === 2), previous.length]) {
    const season = sendTeam(compact, stop, user, true)
    const raw = JSON.stringify({ ...season, version: 1, compactThrough: undefined })
    vi.stubGlobal('localStorage', { getItem: () => raw })
    const restored = readSeason()!.season
    expect(restored.scores).toEqual(season.scores)
    expect(restored.review).toBe(true)
    const list = seasonFixtures(restored)
    if (stop === previous.length) expect(list).toHaveLength(stop)
    else {
      expect(list[stop]).toMatchObject({ slug: 'two-seas', stage: 2, total: 4 })
      expect(sendTeam({ ...restored, review: false }, list.length, user, true).active).toEqual({})
    }
  }
})
