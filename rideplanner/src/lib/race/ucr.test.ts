import { afterEach, describe, expect, it, vi } from 'vitest'
import { setOwner } from '../access'
import { scaleFieldToFtp } from './adaptive-ftp'
import type { RaceResults } from './race'
import type { LocalRace, StageResultsWire } from './race-local'
import { applyStageResults, createStageRace, standings } from './stage'
import {
  buildSeasonField,
  normalizeRosterId,
  riderFormCurve,
  riderSeasonalForm,
  seasonRoster,
  USER_ROSTER_ID,
} from './season-roster'
import {
  buildRiderFiche,
  computeUcrStandings,
  readUcrWindow,
  ROLLING_52W_MS,
  stageGcMultiplier,
  UCR_DIFFICULTY_MULT,
  UCR_JERSEY_POINTS,
  UCR_ONEDAY_POINTS,
  UCR_STAGE_POINTS,
  writeUcrWindow,
} from './ucr'
import { simulateCalendarForWindow } from './world-calendar'

const YEAR = 2026
const NOW_MS = Date.UTC(YEAR, 9, 20, 12, 0, 0) // Oct 20, 2026 (full calendar season elapsed)
const USER = { ftpW: 250, weightKg: 70, name: 'Test Rider' }

function makeWire(riderIds: number[], komId = -1): StageResultsWire {
  return {
    rows: riderIds.map((id, i) => ({
      id,
      position: i + 1,
      time: 3600 + i * 5,
      rawTime: 3600 + i * 5,
      gap: i * 5,
      finished: true,
      d: 25000,
    })),
    points: Object.fromEntries(riderIds.slice(0, 5).map((id, i) => [id, (5 - i) * 10])),
    kom: komId >= 0 ? { [komId]: 20 } : {},
    bonusS: { [riderIds[0]]: 10, [riderIds[1]]: 6, [riderIds[2]]: 4 },
  }
}

function toRaceResults(wire: StageResultsWire): RaceResults {
  return {
    rows: wire.rows.map((r) => ({
      id: r.id,
      position: r.position,
      time: r.time,
      rawTime: r.rawTime ?? r.time,
      gap: r.gap ?? 0,
      finished: r.finished,
      d: r.d ?? 0,
    })),
    lines: [],
    points: wire.points,
    kom: wire.kom,
    bonusS: wire.bonusS,
  }
}

function makeOneDayRace(opts: {
  clientId: string
  name: string
  seed: number
  difficulty?: 'easy' | 'normal' | 'hard' | 'pro'
  seasonYear?: number
  raceDateMs?: number
  updatedAt?: number
  orderIds?: (ids: number[]) => number[]
  dnfLast?: boolean
}): LocalRace {
  const year = opts.seasonYear ?? YEAR
  const raceDateMs = opts.raceDateMs ?? Date.UTC(year, 3, 10, 12, 0, 0)
  const state0 = createStageRace(
    { size: 20, difficulty: 'amateur', tier: opts.difficulty ?? 'normal', mix: 'balanced', teammates: 2, seasonYear: year, raceDateMs, user: USER },
    1,
    opts.seed,
  )
  const rawIds = state0.field.riders.map((r) => r.id)
  const ordered = opts.orderIds ? opts.orderIds(rawIds) : rawIds
  const wire = makeWire(ordered)
  if (opts.dnfLast && wire.rows.length > 0) {
    const last = wire.rows[wire.rows.length - 1]
    last.finished = false
    last.time = 0
  }
  const state = applyStageResults(state0, toRaceResults(wire))
  return {
    clientId: opts.clientId,
    name: opts.name,
    kind: 'one-day',
    config: { difficulty: opts.difficulty ?? 'normal', seasonYear: year, raceDateMs },
    stages: [{ routeId: 'r1', name: opts.name, distanceM: 25000, profile: [[0, 100], [25000, 300]] }],
    initialState: state0,
    state,
    pending: [],
    stageResults: [wire],
    updatedAt: opts.updatedAt ?? raceDateMs,
  }
}

afterEach(() => {
  setOwner()
  vi.unstubAllGlobals()
})

describe('seasonRoster & seasonal form', () => {
  it('is deterministic with stable year-independent IDs, unique names, and valid form curves', () => {
    const a = seasonRoster(YEAR)
    const b = seasonRoster(YEAR + 1)
    expect(a.teams).toHaveLength(12)
    expect(a.riders).toHaveLength(72)
    expect(a.userMates).toHaveLength(4)
    expect(a.riders.map((r) => r.rosterId)).toEqual(b.riders.map((r) => r.rosterId))
    expect(a.riders.map((r) => r.name)).toEqual(b.riders.map((r) => r.name))
    expect(normalizeRosterId('ucr-2026-01')).toBe('ucr-01')
    expect(normalizeRosterId('ucr-2026-mate-2')).toBe('ucr-mate-2')

    const ids = new Set([...a.riders, ...a.userMates].map((r) => r.rosterId))
    const names = new Set([...a.riders, ...a.userMates].map((r) => r.name))
    expect(ids.size).toBe(76)
    expect(names.size).toBe(76)

    for (const r of [...a.riders, ...a.userMates]) {
      const f = riderSeasonalForm(r, NOW_MS)
      expect(f.score).toBeGreaterThanOrEqual(-1)
      expect(f.score).toBeLessThanOrEqual(1)
      expect(Math.abs(f.powerDelta)).toBeLessThanOrEqual(0.025)
      const curve = riderFormCurve(r)
      expect(curve).toHaveLength(12)
      for (const v of curve) {
        expect(v).toBeGreaterThanOrEqual(-1)
        expect(v).toBeLessThanOrEqual(1)
      }
    }
  })

  it('produces recurring riders across seeds and preserves scaleFieldToFtp parity with raceDateMs', () => {
    const dateMs = Date.UTC(YEAR, 6, 10)
    const f1 = buildSeasonField({ size: 20, difficulty: 'amateur', tier: 'normal', mix: 'balanced', teammates: 2, raceDateMs: dateMs, user: USER }, 101, YEAR)
    const f2 = buildSeasonField({ size: 20, difficulty: 'amateur', tier: 'normal', mix: 'balanced', teammates: 2, raceDateMs: dateMs, user: USER }, 202, YEAR)
    const set1 = new Set(f1.riders.filter((r) => !r.isUser).map((r) => r.rosterId))
    const overlap = f2.riders.filter((r) => !r.isUser && set1.has(r.rosterId)).length
    expect(overlap).toBeGreaterThan(0)
    expect(f1.riders.some((r) => r.rival)).toBe(true)

    const fixed = buildSeasonField({ size: 20, difficulty: 'amateur', raceDateMs: dateMs, user: { ftpW: 160, weightKg: 65 } }, 77, YEAR)
    const scaled = scaleFieldToFtp(buildSeasonField({ size: 20, difficulty: 'amateur', raceDateMs: dateMs, user: { ftpW: 260, weightKg: 65 } }, 77, YEAR), 160)
    for (const rider of scaled.riders) {
      expect(rider.ftpWkg).toBeCloseTo(fixed.riders[rider.id].ftpWkg)
      expect(rider.sprintW).toBeCloseTo(fixed.riders[rider.id].sprintW)
      expect(rider.wPrimeJ).toBeCloseTo(fixed.riders[rider.id].wPrimeJ)
    }
  })
})

describe('UCR world calendar', () => {
  it('simulates deterministic past-only events with realistic #1 season points', () => {
    const roster = seasonRoster(YEAR)
    const startMs = NOW_MS - ROLLING_52W_MS
    const a = simulateCalendarForWindow(startMs, NOW_MS, roster)
    const b = simulateCalendarForWindow(startMs, NOW_MS, roster)
    expect(a.length).toBeGreaterThanOrEqual(15)
    expect(a).toEqual(b)
    expect(a.every((e) => e.dateMs >= startMs && e.dateMs <= NOW_MS)).toBe(true)

    const midMarch = Date.UTC(YEAR, 2, 15, 12, 0, 0)
    const partial = simulateCalendarForWindow(Date.UTC(YEAR, 0, 1), midMarch, roster)
    expect(partial.length).toBeLessThan(a.length)
    expect(partial.every((e) => e.dateMs <= midMarch)).toBe(true)

    const summary = computeUcrStandings([], { window: { kind: 'rolling52' }, nowMs: NOW_MS, includeCalendar: true })
    expect(summary.calendarRacesCounted).toBe(a.length)
    expect(summary.userRacesCounted).toBe(0)
    expect(summary.riders[0].points).toBeGreaterThanOrEqual(150)
    expect(summary.riders[0].points).toBeLessThanOrEqual(800)
    expect(summary.riders.every((r) => r.h2h.userAhead === 0 && r.h2h.botAhead === 0)).toBe(true)
  })
})

describe('UCR standings, 52-week rolling window & rider fiche', () => {
  it('scores one-day races with difficulty multiplier, excludes DNFs, and tracks H2H strictly from shared races', () => {
    const race = makeOneDayRace({
      clientId: 'od-1',
      name: 'Grand Prix Test',
      seed: 11,
      difficulty: 'pro',
      dnfLast: true,
      raceDateMs: NOW_MS - 10 * 86_400_000,
      orderIds: (ids) => [ids[3], ids[0], ids[1], ...ids.slice(2).filter((id) => id !== ids[3])],
    })
    const summary = computeUcrStandings([race], { window: { kind: 'rolling52' }, nowMs: NOW_MS, includeCalendar: false })
    expect(summary.userRacesCounted).toBe(1)

    const winnerProfile = race.state.field.riders[3]
    const winnerRow = summary.riders.find((r) => r.rosterId === winnerProfile.rosterId)!
    expect(winnerRow.points).toBe(Math.round(UCR_ONEDAY_POINTS[0] * UCR_DIFFICULTY_MULT.pro))
    expect(winnerRow.wins).toBe(1)
    expect(winnerRow.h2h).toEqual({ userAhead: 0, botAhead: 1 })

    const userRow = summary.user!
    expect(userRow.points).toBe(Math.round(UCR_ONEDAY_POINTS[1] * UCR_DIFFICULTY_MULT.pro))

    const dnfProfile = race.state.field.riders[race.stageResults![0].rows.at(-1)!.id]
    const dnfRow = summary.riders.find((r) => r.rosterId === dnfProfile.rosterId)!
    expect(dnfRow.points).toBe(0)
    expect(dnfRow.races).toBe(1)
  })

  it('awards only stage points while a stage race is in progress, then GC + jerseys when done', () => {
    const dMs = NOW_MS - 20 * 86_400_000
    const state0 = createStageRace(
      { size: 20, difficulty: 'amateur', tier: 'normal', mix: 'balanced', teammates: 0, seasonYear: YEAR, raceDateMs: dMs, user: USER },
      2,
      33,
    )
    const ids = state0.field.riders.map((r) => r.id)
    const aiWinnerId = ids[1]
    const aiKomId = ids[2]
    const order = [aiWinnerId, ...ids.filter((id) => id !== aiWinnerId)]
    const s1 = makeWire(order, aiKomId)
    const state1 = applyStageResults(state0, toRaceResults(s1))

    const inProgress: LocalRace = {
      clientId: 'sr-1',
      name: 'Mini Tour',
      kind: 'stage',
      config: { difficulty: 'normal', seasonYear: YEAR, raceDateMs: dMs },
      stages: [
        { routeId: 's1', name: 'Stage 1', distanceM: 20000, profile: [[0, 100], [20000, 150]] },
        { routeId: 's2', name: 'Stage 2', distanceM: 20000, profile: [[0, 100], [20000, 500]] },
      ],
      initialState: state0,
      state: state1,
      pending: [],
      stageResults: [s1],
      updatedAt: dMs,
    }

    const mid = computeUcrStandings([inProgress], { window: { kind: 'rolling52' }, nowMs: NOW_MS, includeCalendar: false })
    const winnerRid = state0.field.riders[aiWinnerId].rosterId!
    const midWinner = mid.riders.find((r) => r.rosterId === winnerRid)!
    expect(midWinner.points).toBe(UCR_STAGE_POINTS[0])
    expect(midWinner.breakdown.gc).toBe(0)
    expect(midWinner.stageWins).toBe(1)

    const s2 = makeWire(order, aiKomId)
    const state2 = applyStageResults(state1, toRaceResults(s2))
    const completed: LocalRace = { ...inProgress, state: state2, stageResults: [s1, s2] }
    const fin = computeUcrStandings([completed], { window: { kind: 'rolling52' }, nowMs: NOW_MS, includeCalendar: false })
    const finWinner = fin.riders.find((r) => r.rosterId === winnerRid)!
    const gcPts = Math.round(UCR_ONEDAY_POINTS[0] * stageGcMultiplier(2))
    const st = standings(state2)
    const expectedJerseys =
      (st.jerseys.green === aiWinnerId ? UCR_JERSEY_POINTS.green : 0) +
      (st.jerseys.polka === aiWinnerId ? UCR_JERSEY_POINTS.polka : 0) +
      (st.jerseys.white === aiWinnerId ? UCR_JERSEY_POINTS.white : 0)
    expect(finWinner.breakdown.stages).toBe(UCR_STAGE_POINTS[0] * 2)
    expect(finWinner.breakdown.gc).toBe(gcPts)
    expect(finWinner.breakdown.jerseys).toBe(expectedJerseys)
    expect(finWinner.points).toBe(UCR_STAGE_POINTS[0] * 2 + gcPts + expectedJerseys)
    expect(finWinner.wins).toBe(1)
    expect(finWinner.jerseys.yellow).toBe(1)
  })

  it('respects rolling 52-week cutoff, season window, persisted preference, and builds mixed fiche history', () => {
    const inside51w = makeOneDayRace({
      clientId: 'r-51w',
      name: 'Late Autumn Classic',
      seed: 42,
      seasonYear: YEAR - 1,
      raceDateMs: NOW_MS - 51 * 7 * 86_400_000,
    })
    const outside53w = makeOneDayRace({
      clientId: 'r-53w',
      name: 'Expired Classic',
      seed: 42,
      seasonYear: YEAR - 1,
      raceDateMs: NOW_MS - 53 * 7 * 86_400_000,
    })

    const rolling = computeUcrStandings([inside51w, outside53w], { window: { kind: 'rolling52' }, nowMs: NOW_MS, includeCalendar: true })
    expect(rolling.userRacesCounted).toBe(1)

    const season2026 = computeUcrStandings([inside51w, outside53w], { window: { kind: 'season', year: YEAR }, nowMs: NOW_MS, includeCalendar: false })
    expect(season2026.userRacesCounted).toBe(0)

    const season2025 = computeUcrStandings([inside51w, outside53w], { window: { kind: 'season', year: YEAR - 1 }, nowMs: NOW_MS, includeCalendar: false })
    expect(season2025.userRacesCounted).toBe(2)

    const botRid = inside51w.state.field.riders.find((p) => !p.isUser && p.rosterId && !p.rosterId.includes('-mate-'))!.rosterId!
    const fiche = buildRiderFiche(botRid, [inside51w], { window: { kind: 'rolling52' }, nowMs: NOW_MS, includeCalendar: true })!
    expect(fiche.history.some((h) => h.source === 'user')).toBe(true)
    expect(fiche.history.some((h) => h.source === 'calendar')).toBe(true)
    expect(fiche.formCurve).toHaveLength(12)
    expect(fiche.teammates).toHaveLength(5)
    expect(buildRiderFiche(USER_ROSTER_ID, [inside51w], { window: { kind: 'rolling52' }, nowMs: NOW_MS })?.isUser).toBe(true)
    expect(buildRiderFiche('does-not-exist', [inside51w], { window: { kind: 'rolling52' }, nowMs: NOW_MS })).toBeNull()

    // Window preference persistence is owner-scoped
    const map = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => map.set(k, v),
    })
    setOwner('alice')
    expect(readUcrWindow()).toEqual({ kind: 'rolling52' })
    writeUcrWindow({ kind: 'season', year: 2025 })
    expect(readUcrWindow()).toEqual({ kind: 'season', year: 2025 })
    setOwner('bob')
    expect(readUcrWindow()).toEqual({ kind: 'rolling52' })
  })

  it('replaces a simulated calendar event when the user rides it', () => {
    const roster = seasonRoster(YEAR)
    const calRaces = simulateCalendarForWindow(NOW_MS - ROLLING_52W_MS, NOW_MS, roster)
    const target = calRaces.find((c) => c.kind === 'one-day')!
    const base = computeUcrStandings([], { window: { kind: 'rolling52' }, nowMs: NOW_MS, includeCalendar: true })
    expect(base.playedCalendarMap[target.id]).toBeUndefined()

    const played = makeOneDayRace({
      clientId: 'played-cal-1',
      name: target.name,
      seed: 99,
      raceDateMs: target.dateMs,
    })
    played.config.calendarEventId = target.id

    const after = computeUcrStandings([played], { window: { kind: 'rolling52' }, nowMs: NOW_MS, includeCalendar: true })
    expect(after.playedCalendarMap[target.id]).toBe('played-cal-1')
    expect(after.userRacesCounted).toBe(1)
    expect(after.calendarRacesCounted).toBe(base.calendarRacesCounted - 1)
    expect(after.racesCounted).toBe(base.racesCounted)
  })
})
