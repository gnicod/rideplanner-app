// UCR (Union Cycliste RidePlanner) classification engine.
// Supports a configurable rolling 52-week window (default) or calendar season years.
// Merges the rider's own LocalRace results with simulated UCR World Calendar results
// for the persistent AI peloton, while keeping head-to-head strictly from shared races.

import { scopedKey } from '../access'
import { raceDifficulty, type RaceDifficulty } from './difficulty'
import type { Jersey } from './jerseys'
import { localRaces, type LocalRace, type StageResultsWire } from './race-local'
import type { Personality, Role, TeamKit } from './riders'
import {
  currentSeasonYear,
  normalizeRosterId,
  riderFormCurve,
  riderSeasonalForm,
  seasonRoster,
  USER_ROSTER_ID,
  USER_TEAM_ID,
  type FormState,
  type NationalityCode,
  type RiderRatings,
} from './season-roster'
import { standings } from './stage'
import { simulateCalendarForWindow } from './world-calendar'

/** Rolling 52-week window duration in milliseconds */
export const ROLLING_52W_MS = 52 * 7 * 86_400_000

/** UCR points for one-day race finishes (1st..15th), scaled by difficulty */
export const UCR_ONEDAY_POINTS = [100, 75, 60, 50, 40, 35, 30, 25, 20, 15, 12, 10, 8, 6, 4] as const

/** UCR points per stage finish in a stage race (1st..10th), scaled by difficulty */
export const UCR_STAGE_POINTS = [30, 20, 15, 10, 8, 6, 4, 3, 2, 1] as const

/** Difficulty multipliers so racing harder fields pays more UCR points */
export const UCR_DIFFICULTY_MULT: Record<RaceDifficulty, number> = {
  easy: 0.6,
  normal: 1.0,
  hard: 1.25,
  pro: 1.5,
}

/** Final classification jersey bonuses on completed stage races, scaled by difficulty */
export const UCR_JERSEY_POINTS = {
  green: 35,
  polka: 35,
  white: 25,
} as const

/** Final GC points multiplier based on number of stages (clamped at 2.5x) */
export function stageGcMultiplier(stages: number): number {
  return Math.min(2.5, 0.8 + Math.max(1, stages) * 0.25)
}

export type UcrWindow = { kind: 'rolling52' } | { kind: 'season'; year: number }

export function windowBounds(win: UcrWindow, nowMs = Date.now()): { startMs: number; endMs: number; labelYear: number } {
  if (win.kind === 'rolling52') {
    return {
      startMs: nowMs - ROLLING_52W_MS,
      endMs: nowMs,
      labelYear: new Date(nowMs).getUTCFullYear(),
    }
  }
  const yearStart = Date.UTC(win.year, 0, 1, 0, 0, 0)
  const yearEnd = Date.UTC(win.year, 11, 31, 23, 59, 59, 999)
  return {
    startMs: yearStart,
    // Never leak future calendar events in the current year
    endMs: Math.min(yearEnd, nowMs),
    labelYear: win.year,
  }
}

export function availableUcrWindows(nowMs = Date.now()): UcrWindow[] {
  const cur = new Date(nowMs).getUTCFullYear()
  return [
    { kind: 'rolling52' },
    { kind: 'season', year: cur },
    { kind: 'season', year: cur - 1 },
  ]
}

const WINDOW_STORAGE_KEY = 'rideplanner:ucr-window-v1'

export function readUcrWindow(): UcrWindow {
  try {
    const raw = localStorage.getItem(scopedKey(WINDOW_STORAGE_KEY))
    if (!raw) return { kind: 'rolling52' }
    const parsed = JSON.parse(raw) as Partial<UcrWindow>
    if (parsed.kind === 'season' && typeof parsed.year === 'number' && Number.isInteger(parsed.year) && parsed.year >= 2000 && parsed.year <= 2100) {
      return { kind: 'season', year: parsed.year }
    }
  } catch {
    // Storage optional
  }
  return { kind: 'rolling52' }
}

export function writeUcrWindow(win: UcrWindow): void {
  try {
    localStorage.setItem(scopedKey(WINDOW_STORAGE_KEY), JSON.stringify(win))
  } catch {
    // Storage optional
  }
}

export function sameUcrWindow(a: UcrWindow, b: UcrWindow): boolean {
  if (a.kind !== b.kind) return false
  return a.kind === 'rolling52' ? true : b.kind === 'season' && a.year === b.year
}

/** Timestamp (ms) of when a race took place */
export function raceDateMsOf(race: Pick<LocalRace, 'config' | 'updatedAt'>): number {
  const raw = race.config?.raceDateMs
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw
  return race.updatedAt
}

/** The season year a race belongs to (defaults to updatedAt's year for older races) */
export function raceSeasonYear(race: Pick<LocalRace, 'config' | 'updatedAt'>): number {
  const raw = race.config?.seasonYear
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 2000 && raw <= 2100) return raw
  return new Date(raceDateMsOf(race)).getFullYear()
}

export interface UcrOptions {
  window?: UcrWindow
  nowMs?: number
  userName?: string
  includeCalendar?: boolean
}

export interface UcrPointsBreakdown {
  oneDay: number
  gc: number
  stages: number
  jerseys: number
}

export interface UcrJerseyCounts {
  yellow: number
  green: number
  polka: number
  white: number
}

export interface UcrHeadToHead {
  userAhead: number
  botAhead: number
}

export interface UcrRiderForm {
  score: number
  powerDelta: number
  state: FormState
  peakMonth: number
  hotStreak: boolean
}

export interface UcrRaceHistoryEntry {
  clientId: string
  raceName: string
  source: 'user' | 'calendar'
  kind: 'one-day' | 'stage'
  difficulty: RaceDifficulty
  dateMs: number
  done: boolean
  stagesTotal: number
  stagesDone: number
  /** Final place (or current GC place for an active stage race); 0 if DNF/unknown */
  position: number
  fieldSize: number
  points: number
  stageWins: number
  jerseys: Jersey[]
  /** User's place in the same race (0 for calendar-only races) */
  userPlace: number
  finished: boolean
}

export interface UcrRiderStandingRow {
  rosterId: string
  rank: number
  name: string
  nickname: string
  nationality: NationalityCode
  age: number
  teamId: string
  teamName: string
  teamCode: string
  colour: string
  secondaryColour: string
  personality: Personality
  role: Role
  skill: number
  ratings: RiderRatings
  isUser: boolean
  isUserMate: boolean
  points: number
  breakdown: UcrPointsBreakdown
  races: number
  raceDays: number
  wins: number
  stageWins: number
  podiums: number
  top10s: number
  jerseys: UcrJerseyCounts
  h2h: UcrHeadToHead
  /** Last up to 5 race finishes (newest first) */
  recentPlaces: number[]
  form: UcrRiderForm
}

export interface UcrTeamStandingRow {
  teamId: string
  rank: number
  name: string
  code: string
  nationality: NationalityCode
  kit: TeamKit
  points: number
  wins: number
  stageWins: number
  podiums: number
  topRiderId: string
  topRiderName: string
  riderIds: string[]
}

export interface UcrSeasonSummary {
  window: UcrWindow
  seasonYear: number
  racesCounted: number
  userRacesCounted: number
  calendarRacesCounted: number
  /** Maps calendarEventId (e.g. 'cal-2026-strade-rosse') to the player's LocalRace clientId */
  playedCalendarMap: Record<string, string>
  riders: UcrRiderStandingRow[]
  teams: UcrTeamStandingRow[]
  /** Only riders with > 0 points, for clean live HUD badges */
  rankByRosterId: Record<string, number>
  /** Every rider's current rank, for startlists and fiches */
  allRanksByRosterId: Record<string, number>
  user: UcrRiderStandingRow | null
}

export interface RiderFiche extends UcrRiderStandingRow {
  window: UcrWindow
  seasonYear: number
  /** 1-based rank among seasonal AI riders sharing the same personality (null for User) */
  specialtyRank: number | null
  specialtyTotal: number | null
  /** 12 monthly seasonal form curve values (-1..+1, Jan..Dec) */
  formCurve: number[]
  /** Chronological race history, newest first (user + simulated calendar races) */
  history: UcrRaceHistoryEntry[]
  /** Current teammates with their UCR rank and points */
  teammates: Array<{
    rosterId: string
    name: string
    rank: number
    points: number
    role: Role
    personality: Personality
    nationality: NationalityCode
    colour: string
  }>
}

function emptyBreakdown(): UcrPointsBreakdown {
  return { oneDay: 0, gc: 0, stages: 0, jerseys: 0 }
}

function emptyJerseys(): UcrJerseyCounts {
  return { yellow: 0, green: 0, polka: 0, white: 0 }
}

function rosterIdOf(p: { isUser?: boolean; rosterId?: string } | undefined): string | null {
  if (!p) return null
  if (p.isUser) return USER_ROSTER_ID
  return typeof p.rosterId === 'string' && p.rosterId.length > 0 ? normalizeRosterId(p.rosterId) : null
}

function isFinishedOneDayWire(race: LocalRace): StageResultsWire | null {
  return race.stageResults?.[0] ?? null
}

function computeHotStreak(recentPlaces: readonly number[]): boolean {
  const last3 = recentPlaces.slice(0, 3)
  if (last3.length < 2) return false
  const top5 = last3.filter((p) => p > 0 && p <= 5).length
  const wins = last3.filter((p) => p === 1).length
  const podiums = last3.filter((p) => p > 0 && p <= 3).length
  return top5 >= 2 || (wins >= 1 && podiums >= 2)
}

function pushRecent(list: Array<{ dateMs: number; pos: number }>, dateMs: number, pos: number): void {
  if (pos <= 0) return
  list.push({ dateMs, pos })
}

/** Compute UCR individual & team classifications for a window (default rolling 52 weeks) */
export function computeUcrStandings(
  races: readonly LocalRace[],
  opts: UcrOptions = {},
): UcrSeasonSummary {
  const nowMs = opts.nowMs ?? Date.now()
  const win: UcrWindow = opts.window ?? { kind: 'rolling52' }
  const userName = opts.userName ?? 'You'
  const includeCalendar = opts.includeCalendar !== false
  const { startMs, endMs, labelYear } = windowBounds(win, nowMs)
  const roster = seasonRoster(labelYear)
  const rowsById = new Map<string, UcrRiderStandingRow>()
  const recentLog = new Map<string, Array<{ dateMs: number; pos: number }>>()

  for (const sr of roster.riders) {
    const f = riderSeasonalForm(sr, nowMs)
    rowsById.set(sr.rosterId, {
      rosterId: sr.rosterId,
      rank: 0,
      name: sr.name,
      nickname: sr.nickname,
      nationality: sr.nationality,
      age: sr.age,
      teamId: sr.teamId,
      teamName: sr.teamName,
      teamCode: sr.teamCode,
      colour: sr.kit.primary,
      secondaryColour: sr.kit.secondary,
      personality: sr.personality,
      role: sr.role,
      skill: sr.skill,
      ratings: sr.ratings,
      isUser: false,
      isUserMate: false,
      points: 0,
      breakdown: emptyBreakdown(),
      races: 0,
      raceDays: 0,
      wins: 0,
      stageWins: 0,
      podiums: 0,
      top10s: 0,
      jerseys: emptyJerseys(),
      h2h: { userAhead: 0, botAhead: 0 },
      recentPlaces: [],
      form: { ...f, hotStreak: false },
    })
    recentLog.set(sr.rosterId, [])
  }

  // Always include the user entry
  const userTeamDef = { teamId: USER_TEAM_ID, teamName: 'Your team', teamCode: 'YOU', colour: '#e0187a', secondaryColour: '#ffffff' }
  rowsById.set(USER_ROSTER_ID, {
    rosterId: USER_ROSTER_ID,
    rank: 0,
    name: userName,
    nickname: '',
    nationality: 'FR',
    age: 30,
    ...userTeamDef,
    personality: 'opportunist',
    role: 'leader',
    skill: 0.5,
    ratings: { climb: 70, sprint: 70, punch: 70, flat: 70, endurance: 70, descent: 70, overall: 70 },
    isUser: true,
    isUserMate: false,
    points: 0,
    breakdown: emptyBreakdown(),
    races: 0,
    raceDays: 0,
    wins: 0,
    stageWins: 0,
    podiums: 0,
    top10s: 0,
    jerseys: emptyJerseys(),
    h2h: { userAhead: 0, botAhead: 0 },
    recentPlaces: [],
    form: { score: 0, powerDelta: 0, state: 'steady', peakMonth: new Date(nowMs).getUTCMonth(), hotStreak: false },
  })
  recentLog.set(USER_ROSTER_ID, [])

  const ensureUserMate = (rosterId: string) => {
    const normalized = normalizeRosterId(rosterId)
    if (rowsById.has(normalized)) return rowsById.get(normalized)!
    const sr = roster.byId.get(normalized)
    if (!sr || !sr.isUserMate) return null
    const f = riderSeasonalForm(sr, nowMs)
    const row: UcrRiderStandingRow = {
      rosterId: sr.rosterId,
      rank: 0,
      name: sr.name,
      nickname: sr.nickname,
      nationality: sr.nationality,
      age: sr.age,
      teamId: sr.teamId,
      teamName: sr.teamName,
      teamCode: sr.teamCode,
      colour: sr.kit.primary,
      secondaryColour: sr.kit.secondary,
      personality: sr.personality,
      role: sr.role,
      skill: sr.skill,
      ratings: sr.ratings,
      isUser: false,
      isUserMate: true,
      points: 0,
      breakdown: emptyBreakdown(),
      races: 0,
      raceDays: 0,
      wins: 0,
      stageWins: 0,
      podiums: 0,
      top10s: 0,
      jerseys: emptyJerseys(),
      h2h: { userAhead: 0, botAhead: 0 },
      recentPlaces: [],
      form: { ...f, hotStreak: false },
    }
    rowsById.set(normalized, row)
    recentLog.set(normalized, [])
    return row
  }

  let userRacesCounted = 0
  let calendarRacesCounted = 0

  // Map calendarEventIds that the user has played (done > 0) so we replace simulated events
  const eligible = races
    .filter((race) => {
      if (race.state.done <= 0) return false
      const d = raceDateMsOf(race)
      return d >= startMs && d <= endMs
    })
    .slice()
    .sort((a, b) => raceDateMsOf(a) - raceDateMsOf(b))

  const playedCalendarMap: Record<string, string> = {}
  for (const race of eligible) {
    const cid = race.config?.calendarEventId
    if (typeof cid === 'string' && cid.length > 0) playedCalendarMap[cid] = race.clientId
  }

  // 1) Simulated UCR World Calendar events (AI pros only — skipped when played by the user)
  if (includeCalendar) {
    const calendarRaces = simulateCalendarForWindow(startMs, endMs, roster)
    for (const cal of calendarRaces) {
      if (playedCalendarMap[cal.id]) continue
      calendarRacesCounted++
      const isOneDay = cal.kind === 'one-day'
      for (const e of cal.entries) {
        const row = rowsById.get(e.rosterId)
        if (!row) continue
        row.races++
        row.raceDays += cal.stagesTotal
        row.points += e.points
        row.breakdown.oneDay += e.oneDay
        row.breakdown.gc += e.gc
        row.breakdown.stages += e.stages
        row.breakdown.jerseys += e.jerseysPts
        row.stageWins += e.stageWins
        if (e.position === 1) row.wins++
        if (e.position <= 3) row.podiums++
        if (e.position <= 10) row.top10s++
        for (const j of e.jerseys) row.jerseys[j]++
        if (isOneDay || e.position > 0) pushRecent(recentLog.get(e.rosterId)!, cal.dateMs, e.position)
      }
    }
  }

  // 2) User-ridden races within [startMs, endMs]

  for (const race of eligible) {
    const riders = race.state.field.riders
    const hasSeasonalRider = riders.some((p) => {
      if (p.isUser || typeof p.rosterId !== 'string') return false
      return roster.byId.has(normalizeRosterId(p.rosterId))
    })
    if (!hasSeasonalRider) continue

    userRacesCounted++
    const dMs = raceDateMsOf(race)
    const diff = raceDifficulty(race)
    const diffMult = UCR_DIFFICULTY_MULT[diff]
    const isOneDay = race.kind === 'one-day' || race.stages.length <= 1
    const isDone = race.state.done >= race.stages.length
    const userRider = riders.find((p) => p.isUser)

    if (userRider) {
      const uRow = rowsById.get(USER_ROSTER_ID)!
      uRow.age = userRider.age
      if (userName) uRow.name = userName
    }

    if (isOneDay) {
      const wire = isFinishedOneDayWire(race)
      const finishRows = wire
        ? wire.rows.map((r) => ({ id: r.id, position: r.position, finished: r.finished }))
        : standings(race.state).gc.map((s, i) => ({ id: s.id, position: i + 1, finished: true }))
      const userPos = userRider
        ? finishRows.find((r) => r.id === userRider.id && r.finished)?.position ?? 0
        : 0

      for (const fr of finishRows) {
        const p = riders[fr.id]
        const rid = rosterIdOf(p)
        if (!rid) continue
        const row = rowsById.get(rid) ?? ensureUserMate(rid)
        if (!row) continue
        row.races++
        row.raceDays++
        if (!fr.finished) continue
        if (fr.position <= 15) {
          const pts = Math.round(UCR_ONEDAY_POINTS[fr.position - 1] * diffMult)
          row.points += pts
          row.breakdown.oneDay += pts
        }
        if (fr.position === 1) row.wins++
        if (fr.position <= 3) row.podiums++
        if (fr.position <= 10) row.top10s++
        pushRecent(recentLog.get(rid)!, dMs, fr.position)
        if (!row.isUser && userPos > 0 && fr.position > 0) {
          if (userPos < fr.position) row.h2h.userAhead++
          else if (fr.position < userPos) row.h2h.botAhead++
        }
      }
      continue
    }

    // Multi-stage race
    for (const p of riders) {
      const rid = rosterIdOf(p)
      if (!rid) continue
      const row = rowsById.get(rid) ?? ensureUserMate(rid)
      if (!row) continue
      row.races++
      row.raceDays += race.state.done
    }

    const wires = race.stageResults ?? []
    for (const wire of wires) {
      const userStagePos = userRider
        ? wire.rows.find((r) => r.id === userRider.id && r.finished)?.position ?? 0
        : 0
      for (const fr of wire.rows) {
        if (!fr.finished) continue
        const p = riders[fr.id]
        const rid = rosterIdOf(p)
        if (!rid) continue
        const row = rowsById.get(rid) ?? ensureUserMate(rid)
        if (!row) continue
        if (fr.position <= 10) {
          const pts = Math.round(UCR_STAGE_POINTS[fr.position - 1] * diffMult)
          row.points += pts
          row.breakdown.stages += pts
        }
        if (fr.position === 1) row.stageWins++
        if (!row.isUser && userStagePos > 0 && fr.position > 0) {
          if (userStagePos < fr.position) row.h2h.userAhead++
          else if (fr.position < userStagePos) row.h2h.botAhead++
        }
      }
    }

    if (isDone) {
      const st = standings(race.state)
      const gcMult = stageGcMultiplier(race.stages.length)
      for (let i = 0; i < st.gc.length; i++) {
        const entry = st.gc[i]
        const pos = i + 1
        const p = riders[entry.id]
        const rid = rosterIdOf(p)
        if (!rid) continue
        const row = rowsById.get(rid) ?? ensureUserMate(rid)
        if (!row) continue
        if (pos <= 15) {
          const pts = Math.round(UCR_ONEDAY_POINTS[pos - 1] * gcMult * diffMult)
          row.points += pts
          row.breakdown.gc += pts
        }
        if (pos === 1) row.wins++
        if (pos <= 3) row.podiums++
        if (pos <= 10) row.top10s++
        pushRecent(recentLog.get(rid)!, dMs, pos)
      }

      const awardJersey = (riderId: number, jersey: Jersey) => {
        if (riderId < 0) return
        const p = riders[riderId]
        const rid = rosterIdOf(p)
        if (!rid) return
        const row = rowsById.get(rid) ?? ensureUserMate(rid)
        if (!row) return
        row.jerseys[jersey]++
        if (jersey !== 'yellow') {
          const bonus = Math.round(UCR_JERSEY_POINTS[jersey] * diffMult)
          row.points += bonus
          row.breakdown.jerseys += bonus
        }
      }
      awardJersey(st.jerseys.yellow, 'yellow')
      awardJersey(st.jerseys.green, 'green')
      awardJersey(st.jerseys.polka, 'polka')
      awardJersey(st.jerseys.white, 'white')
    }
  }

  // Finalize recentPlaces (newest first) & hotStreak
  for (const row of rowsById.values()) {
    const log = recentLog.get(row.rosterId) ?? []
    log.sort((a, b) => b.dateMs - a.dateMs)
    row.recentPlaces = log.slice(0, 5).map((x) => x.pos)
    row.form.hotStreak = computeHotStreak(row.recentPlaces)
  }

  const sortedRiders = [...rowsById.values()].sort(
    (a, b) =>
      b.points - a.points ||
      b.wins - a.wins ||
      b.stageWins - a.stageWins ||
      b.podiums - a.podiums ||
      b.races - a.races ||
      b.skill - a.skill ||
      a.name.localeCompare(b.name),
  )

  const rankByRosterId: Record<string, number> = {}
  const allRanksByRosterId: Record<string, number> = {}
  for (let i = 0; i < sortedRiders.length; i++) {
    const row = sortedRiders[i]
    row.rank = i + 1
    allRanksByRosterId[row.rosterId] = row.rank
    if (row.points > 0) rankByRosterId[row.rosterId] = row.rank
  }

  const teams: UcrTeamStandingRow[] = roster.teams.map((t) => {
    const members = t.riderIds
      .map((id) => rowsById.get(id))
      .filter((m): m is UcrRiderStandingRow => !!m)
      .sort((a, b) => b.points - a.points || a.rank - b.rank)
    const points = members.reduce((acc, m) => acc + m.points, 0)
    const wins = members.reduce((acc, m) => acc + m.wins, 0)
    const stageWins = members.reduce((acc, m) => acc + m.stageWins, 0)
    const podiums = members.reduce((acc, m) => acc + m.podiums, 0)
    const top = members[0]
    return {
      teamId: t.id,
      rank: 0,
      name: t.name,
      code: t.code,
      nationality: t.nationality,
      kit: t.kit,
      points,
      wins,
      stageWins,
      podiums,
      topRiderId: top?.rosterId ?? t.leaderId,
      topRiderName: top?.name ?? '',
      riderIds: t.riderIds,
    }
  })

  teams.sort(
    (a, b) =>
      b.points - a.points ||
      b.wins - a.wins ||
      b.stageWins - a.stageWins ||
      b.podiums - a.podiums ||
      a.name.localeCompare(b.name),
  )
  for (let i = 0; i < teams.length; i++) teams[i].rank = i + 1

  return {
    window: win,
    seasonYear: labelYear,
    racesCounted: userRacesCounted + calendarRacesCounted,
    userRacesCounted,
    calendarRacesCounted,
    playedCalendarMap,
    riders: sortedRiders,
    teams,
    rankByRosterId,
    allRanksByRosterId,
    user: rowsById.get(USER_ROSTER_ID) ?? null,
  }
}

/** Build the complete dossier ("fiche") for a seasonal rider, user teammate, or You */
export function buildRiderFiche(
  rosterId: string,
  races: readonly LocalRace[],
  opts: UcrOptions = {},
): RiderFiche | null {
  const normalizedId = normalizeRosterId(rosterId)
  const nowMs = opts.nowMs ?? Date.now()
  const win: UcrWindow = opts.window ?? { kind: 'rolling52' }
  const includeCalendar = opts.includeCalendar !== false
  const { startMs, endMs, labelYear } = windowBounds(win, nowMs)
  const summary = computeUcrStandings(races, opts)
  const target = summary.riders.find((r) => r.rosterId === normalizedId)
  if (!target) return null

  const roster = seasonRoster(labelYear)
  const sr = roster.byId.get(normalizedId)
  const formCurve = sr ? riderFormCurve(sr) : Array(12).fill(0)

  let specialtyRank: number | null = null
  let specialtyTotal: number | null = null
  if (!target.isUser && !target.isUserMate) {
    const peers = summary.riders.filter((r) => !r.isUser && !r.isUserMate && r.personality === target.personality)
    specialtyTotal = peers.length
    const idx = peers.findIndex((r) => r.rosterId === normalizedId)
    specialtyRank = idx >= 0 ? idx + 1 : null
  }

  const history: UcrRaceHistoryEntry[] = []

  // Calendar race history (skipping any event the user played so it isn't double-counted)
  if (includeCalendar && !target.isUser && !target.isUserMate) {
    const calendarRaces = simulateCalendarForWindow(startMs, endMs, roster)
    for (const cal of calendarRaces) {
      if (summary.playedCalendarMap[cal.id]) continue
      const entry = cal.entries.find((e) => e.rosterId === normalizedId)
      if (!entry) continue
      history.push({
        clientId: cal.id,
        raceName: cal.name,
        source: 'calendar',
        kind: cal.kind,
        difficulty: 'normal',
        dateMs: cal.dateMs,
        done: true,
        stagesTotal: cal.stagesTotal,
        stagesDone: cal.stagesTotal,
        position: entry.position,
        fieldSize: cal.fieldSize,
        points: entry.points,
        stageWins: entry.stageWins,
        jerseys: entry.jerseys,
        userPlace: 0,
        finished: true,
      })
    }
  }

  // Shared user race history
  const eligible = races.filter((race) => {
    if (race.state.done <= 0) return false
    const d = raceDateMsOf(race)
    return d >= startMs && d <= endMs
  })

  for (const race of eligible) {
    const riders = race.state.field.riders
    const pIdx = riders.findIndex((p) => (p.isUser ? USER_ROSTER_ID : p.rosterId ? normalizeRosterId(p.rosterId) : '') === normalizedId)
    if (pIdx < 0) continue
    const p = riders[pIdx]
    const diff = raceDifficulty(race)
    const diffMult = UCR_DIFFICULTY_MULT[diff]
    const isOneDay = race.kind === 'one-day' || race.stages.length <= 1
    const isDone = race.state.done >= race.stages.length
    const userRider = riders.find((r) => r.isUser)
    const dMs = raceDateMsOf(race)

    if (isOneDay) {
      const wire = isFinishedOneDayWire(race)
      const finishRows = wire
        ? wire.rows.map((r) => ({ id: r.id, position: r.position, finished: r.finished }))
        : standings(race.state).gc.map((s, i) => ({ id: s.id, position: i + 1, finished: true }))
      const mine = finishRows.find((r) => r.id === p.id)
      const userPlace = userRider ? finishRows.find((r) => r.id === userRider.id && r.finished)?.position ?? 0 : 0
      const pos = mine?.finished ? mine.position : 0
      const pts = pos > 0 && pos <= 15 ? Math.round(UCR_ONEDAY_POINTS[pos - 1] * diffMult) : 0
      history.push({
        clientId: race.clientId,
        raceName: race.name,
        source: 'user',
        kind: 'one-day',
        difficulty: diff,
        dateMs: dMs,
        done: true,
        stagesTotal: 1,
        stagesDone: 1,
        position: pos,
        fieldSize: riders.length,
        points: pts,
        stageWins: 0,
        jerseys: [],
        userPlace,
        finished: !!mine?.finished,
      })
      continue
    }

    let pts = 0
    let stageWins = 0
    for (const wire of race.stageResults ?? []) {
      const fr = wire.rows.find((r) => r.id === p.id)
      if (!fr?.finished) continue
      if (fr.position <= 10) pts += Math.round(UCR_STAGE_POINTS[fr.position - 1] * diffMult)
      if (fr.position === 1) stageWins++
    }
    const st = standings(race.state)
    const gcIdx = st.gc.findIndex((s) => s.id === p.id)
    const pos = gcIdx >= 0 ? gcIdx + 1 : 0
    const userGcIdx = userRider ? st.gc.findIndex((s) => s.id === userRider.id) : -1
    const userPlace = userGcIdx >= 0 ? userGcIdx + 1 : 0
    const jerseys: Jersey[] = []
    if (isDone) {
      if (pos > 0 && pos <= 15) {
        pts += Math.round(UCR_ONEDAY_POINTS[pos - 1] * stageGcMultiplier(race.stages.length) * diffMult)
      }
      if (st.jerseys.yellow === p.id) jerseys.push('yellow')
      if (st.jerseys.green === p.id) {
        jerseys.push('green')
        pts += Math.round(UCR_JERSEY_POINTS.green * diffMult)
      }
      if (st.jerseys.polka === p.id) {
        jerseys.push('polka')
        pts += Math.round(UCR_JERSEY_POINTS.polka * diffMult)
      }
      if (st.jerseys.white === p.id) {
        jerseys.push('white')
        pts += Math.round(UCR_JERSEY_POINTS.white * diffMult)
      }
    }

    history.push({
      clientId: race.clientId,
      raceName: race.name,
      source: 'user',
      kind: 'stage',
      difficulty: diff,
      dateMs: dMs,
      done: isDone,
      stagesTotal: race.stages.length,
      stagesDone: race.state.done,
      position: pos,
      fieldSize: riders.length,
      points: pts,
      stageWins,
      jerseys,
      userPlace,
      finished: pos > 0,
    })
  }

  history.sort((a, b) => b.dateMs - a.dateMs)

  let teammateIds: string[] = []
  if (target.isUser || target.isUserMate) {
    teammateIds = [USER_ROSTER_ID, ...roster.userMates.map((m) => m.rosterId)].filter((id) => id !== normalizedId)
  } else {
    const team = roster.teams.find((t) => t.id === target.teamId)
    if (team) teammateIds = team.riderIds.filter((id) => id !== normalizedId)
  }

  const teammates = teammateIds
    .map((id) => summary.riders.find((r) => r.rosterId === id))
    .filter((m): m is UcrRiderStandingRow => !!m)
    .sort((a, b) => a.rank - b.rank)
    .map((m) => ({
      rosterId: m.rosterId,
      name: m.name,
      rank: m.rank,
      points: m.points,
      role: m.role,
      personality: m.personality,
      nationality: m.nationality,
      colour: m.colour,
    }))

  return {
    ...target,
    window: win,
    seasonYear: labelYear,
    specialtyRank,
    specialtyTotal,
    formCurve,
    history,
    teammates,
  }
}

/** Load races for the active owner and compute UCR classification using configured window */
export async function loadUcrStandings(opts: UcrOptions = {}): Promise<UcrSeasonSummary> {
  const races = await localRaces()
  const win = opts.window ?? readUcrWindow()
  return computeUcrStandings(races, { ...opts, window: win })
}

export { currentSeasonYear }
