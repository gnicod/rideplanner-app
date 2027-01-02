import { afterEach, expect, it, vi } from 'vitest'
import { currentOwner, setOwner } from '../lib/access'
import { PRO_SERIES } from '../lib/race/pro-series'
import { nextStageRef } from '../lib/race/stage-race'
import { GRAND_TOURS } from './grand-tours'
import { canRide, enter, finishRide, newSeason, sendTeam, teamTable } from './season'
import { fixtures, rounds } from './season-calendar'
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
  const stages = [1, 2, 3].map(() => ({ name: 'road', routeId: 'test', distanceM: 12345 }))
  const next = nextStageRef({ state, stages })!
  expect(next.n).toBe(3)
  expect(next.config.jerseys).toBeDefined()
  const rows = state.field.riders.map(({ id }, i) => ({
    id, position: i + 1, finished: true, gap: i * 1200, time: 1600 + i * 1200, rawTime: 1600 + i * 1200, d: 0,
  }))
  const res = { rows, lines: [], points: {}, kom: {}, bonusS: {} }
  const done = finishRide(race, res, {})
  expect(done.scores[2]).toMatchObject({ place: 1, played: true, gc: 1 })
  expect(done.scores[2].points[0]).toBe(185)
  expect(done.active).toEqual({})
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
