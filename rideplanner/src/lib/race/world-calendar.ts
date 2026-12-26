// Deterministic simulated UCR World Calendar.
// Generates realistic season results for the 72 persistent AI pros across 20 iconic
// annual classics and stage races (Jan–Oct) so the UCR ranking, team standings and
// rider fiches feel alive from day one. Never simulates future events and never touches
// the user's head-to-head record.

import type { Jersey } from './jerseys'
import { gauss, makeRng, next, type Rng } from './rng'
import {
  riderSeasonalForm,
  type SeasonRider,
  type SeasonRoster,
  type SeasonTeam,
} from './season-roster'

export type CalendarTerrain = 'flat' | 'hilly' | 'mountain' | 'tt'

export interface CalendarTemplate {
  slug: string
  name: string
  kind: 'one-day' | 'stage'
  /** UTC month (0..11) and day (1..31) */
  month: number
  day: number
  terrain: CalendarTerrain
  /** Stage terrains when kind === 'stage' */
  stages?: readonly CalendarTerrain[]
  /** Multiplier on base UCR points (keeps AI season totals around 350–550 pts for #1) */
  pointsScale: number
  /** Number of teams invited (out of 12) */
  teams: number
  /** Riders per invited team */
  perTeam: number
}

const ONEDAY_BASE = [100, 75, 60, 50, 40, 35, 30, 25, 20, 15, 12, 10, 8, 6, 4] as const
const STAGE_BASE = [30, 20, 15, 10, 8, 6, 4, 3, 2, 1] as const
const JERSEY_BASE = { green: 35, polka: 35, white: 25 } as const
/** Global scale factor so #1 AI finishes a 52-week calendar around 400–550 pts */
const CALENDAR_POINTS_FACTOR = 0.6

function gcScaleForStages(stages: number): number {
  return Math.min(2.5, 0.8 + Math.max(1, stages) * 0.25)
}

export const CALENDAR_TEMPLATES: readonly CalendarTemplate[] = [
  { slug: 'riviera-opener', name: 'GP della Riviera', kind: 'one-day', month: 0, day: 18, terrain: 'flat', pointsScale: 0.35, teams: 7, perTeam: 4 },
  { slug: 'valencia-classic', name: 'Clásica de Levante', kind: 'one-day', month: 1, day: 8, terrain: 'hilly', pointsScale: 0.35, teams: 7, perTeam: 4 },
  { slug: 'tour-du-jura', name: 'Tour du Jura', kind: 'stage', month: 1, day: 22, terrain: 'hilly', stages: ['tt', 'hilly', 'mountain'], pointsScale: 0.36, teams: 7, perTeam: 4 },
  { slug: 'strade-rosse', name: 'Strade Rosse', kind: 'one-day', month: 2, day: 7, terrain: 'hilly', pointsScale: 0.5, teams: 8, perTeam: 4 },
  { slug: 'costa-brava', name: 'Vuelta a la Costa Brava', kind: 'stage', month: 2, day: 21, terrain: 'mountain', stages: ['flat', 'hilly', 'mountain', 'flat'], pointsScale: 0.38, teams: 7, perTeam: 4 },
  { slug: 'flandria-classic', name: 'Omloop van Flandria', kind: 'one-day', month: 3, day: 4, terrain: 'flat', pointsScale: 0.52, teams: 8, perTeam: 4 },
  { slug: 'hell-of-brabant', name: 'Brabant Pavé', kind: 'one-day', month: 3, day: 12, terrain: 'flat', pointsScale: 0.55, teams: 8, perTeam: 4 },
  { slug: 'ardenne-arrow', name: 'Flèche Ardennaise', kind: 'one-day', month: 3, day: 22, terrain: 'hilly', pointsScale: 0.45, teams: 8, perTeam: 4 },
  { slug: 'liege-peaks', name: 'Classique des Ardennes', kind: 'one-day', month: 3, day: 26, terrain: 'hilly', pointsScale: 0.52, teams: 8, perTeam: 4 },
  { slug: 'vosges-tour', name: 'Tour des Vosges', kind: 'stage', month: 4, day: 9, terrain: 'hilly', stages: ['flat', 'hilly', 'tt', 'mountain'], pointsScale: 0.36, teams: 7, perTeam: 4 },
  { slug: 'dolomiti-tour', name: 'Giro delle Dolomiti', kind: 'stage', month: 4, day: 24, terrain: 'mountain', stages: ['flat', 'hilly', 'mountain', 'tt', 'mountain'], pointsScale: 0.42, teams: 8, perTeam: 4 },
  { slug: 'dauphine-peaks', name: 'Critérium des Cimes', kind: 'stage', month: 5, day: 14, terrain: 'mountain', stages: ['hilly', 'tt', 'mountain', 'mountain'], pointsScale: 0.38, teams: 7, perTeam: 4 },
  { slug: 'summit-challenge', name: 'Mont Ventoux Challenge', kind: 'one-day', month: 5, day: 28, terrain: 'mountain', pointsScale: 0.42, teams: 7, perTeam: 4 },
  { slug: 'grande-boucle', name: 'Tour des Régions', kind: 'stage', month: 6, day: 19, terrain: 'mountain', stages: ['flat', 'flat', 'hilly', 'tt', 'mountain', 'mountain', 'flat'], pointsScale: 0.45, teams: 8, perTeam: 4 },
  { slug: 'basque-classic', name: 'Clásica Cantábrica', kind: 'one-day', month: 7, day: 8, terrain: 'mountain', pointsScale: 0.45, teams: 7, perTeam: 4 },
  { slug: 'north-sea-gp', name: 'Grand Prix du Nord', kind: 'one-day', month: 7, day: 23, terrain: 'flat', pointsScale: 0.38, teams: 7, perTeam: 4 },
  { slug: 'bretagne-classic', name: 'Classique d’Arvor', kind: 'one-day', month: 8, day: 6, terrain: 'hilly', pointsScale: 0.42, teams: 7, perTeam: 4 },
  { slug: 'asturias-tour', name: 'GP de Asturias', kind: 'one-day', month: 8, day: 19, terrain: 'mountain', pointsScale: 0.4, teams: 7, perTeam: 4 },
  { slug: 'autumn-leaves', name: 'Giro delle Foglie', kind: 'one-day', month: 9, day: 4, terrain: 'mountain', pointsScale: 0.52, teams: 8, perTeam: 4 },
  { slug: 'paris-autumn', name: 'Grand Prix d’Automne', kind: 'one-day', month: 9, day: 14, terrain: 'flat', pointsScale: 0.38, teams: 7, perTeam: 4 },
]

export interface CalendarRiderEntry {
  rosterId: string
  position: number
  points: number
  oneDay: number
  gc: number
  stages: number
  jerseysPts: number
  stageWins: number
  jerseys: Jersey[]
}

export interface CalendarRaceResult {
  id: string
  name: string
  kind: 'one-day' | 'stage'
  dateMs: number
  stagesTotal: number
  fieldSize: number
  entries: CalendarRiderEntry[]
}

function hashSeed(year: number, index: number): number {
  let h = Math.imul(year, 0x9e3779b1) ^ Math.imul(index + 1, 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

function pickWeighted<T>(r: Rng, items: readonly T[], weightOf: (item: T) => number): T {
  let total = 0
  for (const item of items) total += Math.max(0.05, weightOf(item))
  let x = next(r) * total
  for (const item of items) {
    x -= Math.max(0.05, weightOf(item))
    if (x < 0) return item
  }
  return items[items.length - 1]
}

function terrainRating(rider: SeasonRider, terrain: CalendarTerrain): number {
  const { ratings } = rider
  switch (terrain) {
    case 'flat':
      return ratings.sprint * 0.42 + ratings.flat * 0.33 + ratings.endurance * 0.15 + ratings.punch * 0.1
    case 'hilly':
      return ratings.punch * 0.4 + ratings.climb * 0.25 + ratings.descent * 0.15 + ratings.endurance * 0.1 + ratings.sprint * 0.1
    case 'mountain':
      return ratings.climb * 0.52 + ratings.endurance * 0.24 + ratings.descent * 0.14 + ratings.punch * 0.1
    case 'tt':
      return ratings.flat * 0.55 + ratings.endurance * 0.25 + ratings.climb * 0.1 + ratings.overall * 0.1
  }
}

function teamTerrainAffinity(roster: SeasonRoster, team: SeasonTeam, terrain: CalendarTerrain): number {
  let sum = 0
  for (const id of team.riderIds) {
    const rider = roster.byId.get(id)
    if (rider) sum += terrainRating(rider, terrain)
  }
  return sum / Math.max(1, team.riderIds.length)
}

function simulateOneEvent(tpl: CalendarTemplate, tplIndex: number, year: number, dateMs: number, roster: SeasonRoster): CalendarRaceResult {
  const r = makeRng(hashSeed(year, tplIndex))
  const pool = roster.teams.slice()
  const invited: SeasonTeam[] = []
  const teamCount = Math.min(pool.length, tpl.teams)
  while (invited.length < teamCount && pool.length > 0) {
    const chosen = pickWeighted(r, pool, (t) => Math.pow(teamTerrainAffinity(roster, t, tpl.terrain) / 70, 2.2))
    invited.push(chosen)
    const idx = pool.indexOf(chosen)
    if (idx >= 0) pool.splice(idx, 1)
  }

  const starters: SeasonRider[] = []
  for (const team of invited) {
    const squad = team.riderIds.map((id) => roster.byId.get(id)!).filter(Boolean)
    const leader = squad.find((s) => s.rosterId === team.leaderId) ?? squad[0]
    if (leader) starters.push(leader)
    const rest = squad.filter((s) => s.rosterId !== leader?.rosterId)
    let left = tpl.perTeam - 1
    while (left > 0 && rest.length > 0) {
      const pick = pickWeighted(r, rest, (s) => {
        const f = riderSeasonalForm(s, dateMs)
        return Math.pow(terrainRating(s, tpl.terrain) / 68, 1.8) * (1 + f.score * 0.28)
      })
      starters.push(pick)
      rest.splice(rest.indexOf(pick), 1)
      left--
    }
  }

  const fieldSize = starters.length
  const ageShift = year - roster.year

  const eventScale = tpl.pointsScale * CALENDAR_POINTS_FACTOR
  if (tpl.kind === 'one-day' || !tpl.stages?.length) {
    const ranked = starters
      .map((s) => {
        const f = riderSeasonalForm(s, dateMs)
        const base = terrainRating(s, tpl.terrain)
        const formBonus = f.score * 3.8
        const noise = gauss(r) * 5.2
        return { rider: s, score: base + formBonus + noise }
      })
      .sort((a, b) => b.score - a.score || a.rider.rosterId.localeCompare(b.rider.rosterId))

    const entries: CalendarRiderEntry[] = ranked.map((row, idx) => {
      const pos = idx + 1
      const pts = pos <= 15 ? Math.round(ONEDAY_BASE[pos - 1] * eventScale) : 0
      return {
        rosterId: row.rider.rosterId,
        position: pos,
        points: pts,
        oneDay: pts,
        gc: 0,
        stages: 0,
        jerseysPts: 0,
        stageWins: 0,
        jerseys: [],
      }
    })

    return {
      id: `cal-${year}-${tpl.slug}`,
      name: `${tpl.name} ${year}`,
      kind: 'one-day',
      dateMs,
      stagesTotal: 1,
      fieldSize,
      entries,
    }
  }

  // Stage race simulation
  const acc = new Map<string, {
    rider: SeasonRider
    gcScore: number
    sprintPts: number
    komPts: number
    stagePts: number
    stageWins: number
  }>()
  for (const s of starters) {
    acc.set(s.rosterId, { rider: s, gcScore: 0, sprintPts: 0, komPts: 0, stagePts: 0, stageWins: 0 })
  }

  for (let si = 0; si < tpl.stages.length; si++) {
    const stTerrain = tpl.stages[si]
    const stageWeight = stTerrain === 'mountain' ? 2.2 : stTerrain === 'tt' ? 1.4 : stTerrain === 'hilly' ? 1.1 : 0.35
    const stageRanked = starters
      .map((s) => {
        const f = riderSeasonalForm(s, dateMs + si * 86_400_000)
        const base = terrainRating(s, stTerrain)
        const score = base + f.score * 3.5 + gauss(r) * 5.0
        return { rider: s, score }
      })
      .sort((a, b) => b.score - a.score || a.rider.rosterId.localeCompare(b.rider.rosterId))

    for (let i = 0; i < stageRanked.length; i++) {
      const rec = acc.get(stageRanked[i].rider.rosterId)!
      const pos = i + 1
      rec.gcScore += stageRanked[i].score * stageWeight
      if (pos <= 10) {
        rec.stagePts += Math.round(STAGE_BASE[pos - 1] * eventScale)
      }
      if (pos === 1) rec.stageWins++
      if ((stTerrain === 'flat' || stTerrain === 'hilly') && pos <= 10) {
        rec.sprintPts += (11 - pos) * (stTerrain === 'flat' ? 2 : 1)
      }
      if ((stTerrain === 'mountain' || stTerrain === 'hilly') && pos <= 8) {
        rec.komPts += (9 - pos) * (stTerrain === 'mountain' ? 3 : 1)
      }
    }
  }

  const gcOrder = [...acc.values()].sort((a, b) => b.gcScore - a.gcScore || a.rider.rosterId.localeCompare(b.rider.rosterId))
  const greenWinner = [...acc.values()].sort((a, b) => b.sprintPts - a.sprintPts || b.gcScore - a.gcScore)[0]
  const polkaWinner = [...acc.values()].sort((a, b) => b.komPts - a.komPts || b.gcScore - a.gcScore)[0]
  const whiteWinner = gcOrder.find((rec) => rec.rider.age + ageShift <= 25)
  const yellowWinner = gcOrder[0]

  const gcMult = gcScaleForStages(tpl.stages.length)
  const entries: CalendarRiderEntry[] = gcOrder.map((rec, i) => {
    const pos = i + 1
    const gcPts = pos <= 15 ? Math.round(ONEDAY_BASE[pos - 1] * gcMult * eventScale) : 0
    const jerseys: Jersey[] = []
    let jerseysPts = 0
    if (yellowWinner?.rider.rosterId === rec.rider.rosterId) jerseys.push('yellow')
    if (greenWinner?.rider.rosterId === rec.rider.rosterId && greenWinner.sprintPts > 0) {
      jerseys.push('green')
      jerseysPts += Math.round(JERSEY_BASE.green * eventScale)
    }
    if (polkaWinner?.rider.rosterId === rec.rider.rosterId && polkaWinner.komPts > 0) {
      jerseys.push('polka')
      jerseysPts += Math.round(JERSEY_BASE.polka * eventScale)
    }
    if (whiteWinner?.rider.rosterId === rec.rider.rosterId) {
      jerseys.push('white')
      jerseysPts += Math.round(JERSEY_BASE.white * eventScale)
    }
    return {
      rosterId: rec.rider.rosterId,
      position: pos,
      points: rec.stagePts + gcPts + jerseysPts,
      oneDay: 0,
      gc: gcPts,
      stages: rec.stagePts,
      jerseysPts,
      stageWins: rec.stageWins,
      jerseys,
    }
  })

  return {
    id: `cal-${year}-${tpl.slug}`,
    name: `${tpl.name} ${year}`,
    kind: 'stage',
    dateMs,
    stagesTotal: tpl.stages.length,
    fieldSize,
    entries,
  }
}

const windowCache = new Map<string, CalendarRaceResult[]>()

/** Simulate all UCR World Calendar events whose UTC date falls in [startMs, endMs] */
export function simulateCalendarForWindow(startMs: number, endMs: number, roster: SeasonRoster): CalendarRaceResult[] {
  if (endMs < startMs) return []
  const startDay = Math.floor(startMs / 86_400_000)
  const endDay = Math.floor(endMs / 86_400_000)
  const cacheKey = `${roster.year}:${startDay}:${endDay}`
  const cached = windowCache.get(cacheKey)
  if (cached) return cached

  const startYear = new Date(startMs).getUTCFullYear()
  const endYear = new Date(endMs).getUTCFullYear()
  const out: CalendarRaceResult[] = []

  for (let y = startYear; y <= endYear; y++) {
    for (let i = 0; i < CALENDAR_TEMPLATES.length; i++) {
      const tpl = CALENDAR_TEMPLATES[i]
      const dateMs = Date.UTC(y, tpl.month, tpl.day, 12, 0, 0)
      if (dateMs < startMs || dateMs > endMs) continue
      out.push(simulateOneEvent(tpl, i, y, dateMs, roster))
    }
  }

  out.sort((a, b) => a.dateMs - b.dateMs)
  if (windowCache.size > 24) windowCache.clear()
  windowCache.set(cacheKey, out)
  return out
}
