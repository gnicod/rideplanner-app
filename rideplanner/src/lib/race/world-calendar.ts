// Playable series and deterministic parallel fields for riders outside the player's race.
import type { LocalRace } from './race-local'
import { raceDifficulty } from './difficulty'
import { UCR_ONEDAY_POINTS as ONEDAY_BASE, UCR_STAGE_POINTS as STAGE_BASE, UCR_JERSEY_POINTS as JERSEY_BASE, UCR_DIFFICULTY_MULT, stageGcMultiplier } from './ucr-points'
import type { Jersey } from './jerseys'
import { gauss, makeRng, next, type Rng } from './rng'
import {
  riderSeasonalForm,
  type SeasonRider,
} from './season-roster'

export type CalendarTerrain = 'flat' | 'hilly' | 'mountain' | 'tt'

export interface CalendarTemplate {
  slug: string
  name: string
  kind: 'one-day' | 'stage'
  terrain: CalendarTerrain
  /** Stage terrains when kind === 'stage' */
  stages?: readonly CalendarTerrain[]
}

export const CALENDAR_TEMPLATES: readonly CalendarTemplate[] = [
  { slug: 'riviera-opener', name: 'GP della Riviera', kind: 'one-day', terrain: 'flat' },
  { slug: 'valencia-classic', name: 'Clásica de Levante', kind: 'one-day', terrain: 'hilly' },
  { slug: 'tour-du-jura', name: 'Tour du Jura', kind: 'stage', terrain: 'hilly', stages: ['tt', 'hilly', 'mountain'] },
  { slug: 'strade-rosse', name: 'Strade Rosse', kind: 'one-day', terrain: 'hilly' },
  { slug: 'costa-brava', name: 'Vuelta a la Costa Brava', kind: 'stage', terrain: 'mountain', stages: ['flat', 'hilly', 'mountain', 'flat'] },
  { slug: 'flandria-classic', name: 'Omloop van Flandria', kind: 'one-day', terrain: 'flat' },
  { slug: 'hell-of-brabant', name: 'Brabant Pavé', kind: 'one-day', terrain: 'flat' },
  { slug: 'ardenne-arrow', name: 'Flèche Ardennaise', kind: 'one-day', terrain: 'hilly' },
  { slug: 'liege-peaks', name: 'Classique des Ardennes', kind: 'one-day', terrain: 'hilly' },
  { slug: 'vosges-tour', name: 'Tour des Vosges', kind: 'stage', terrain: 'hilly', stages: ['flat', 'hilly', 'tt', 'mountain'] },
  { slug: 'dolomiti-tour', name: 'Giro delle Dolomiti', kind: 'stage', terrain: 'mountain', stages: ['flat', 'hilly', 'mountain', 'tt', 'mountain'] },
  { slug: 'dauphine-peaks', name: 'Critérium des Cimes', kind: 'stage', terrain: 'mountain', stages: ['hilly', 'tt', 'mountain', 'mountain'] },
  { slug: 'summit-challenge', name: 'Mont Ventoux Challenge', kind: 'one-day', terrain: 'mountain' },
  { slug: 'grande-boucle', name: 'Tour des Régions', kind: 'stage', terrain: 'mountain', stages: ['flat', 'flat', 'hilly', 'tt', 'mountain', 'mountain', 'flat'] },
  { slug: 'basque-classic', name: 'Clásica Cantábrica', kind: 'one-day', terrain: 'mountain' },
  { slug: 'north-sea-gp', name: 'Grand Prix du Nord', kind: 'one-day', terrain: 'flat' },
  { slug: 'bretagne-classic', name: 'Classique d’Arvor', kind: 'one-day', terrain: 'hilly' },
  { slug: 'asturias-tour', name: 'GP de Asturias', kind: 'one-day', terrain: 'mountain' },
  { slug: 'autumn-leaves', name: 'Giro delle Foglie', kind: 'one-day', terrain: 'mountain' },
  { slug: 'paris-autumn', name: 'Grand Prix d’Automne', kind: 'one-day', terrain: 'flat' },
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

export function simulateParallelRaces(race: LocalRace, starters: SeasonRider[], dateMs: number): CalendarRaceResult[] {
  if (!starters.length) return []
  let seed = 17
  for (const c of race.clientId) seed = Math.imul(seed, 31) + c.charCodeAt(0)
  const r = makeRng(seed)
  for (let i = starters.length - 1; i > 0; i--) {
    const j = Math.floor(next(r) * (i + 1))
    ;[starters[i], starters[j]] = [starters[j], starters[i]]
  }
  // Divide evenly to avoid tiny leftover groups.
  const groups = Math.max(1, Math.round(starters.length / race.state.field.riders.length))
  const slug = String(race.config.calendarEventId ?? '').replace(/^cal-\d{4}-/, '')
  const event = CALENDAR_TEMPLATES.find(t => t.slug === slug)
  const terrains = race.stages.map((stage, i): CalendarTerrain => {
    if (stage.format === 'itt') return 'tt'
    const preset = event?.stages?.[i] ?? event?.terrain
    if (preset) return preset
    const gain = stage.gainM ?? stage.profile.reduce((sum, [, h], j, profile) =>
      sum + (j ? Math.max(0, h - profile[j - 1][1]) : 0), 0)
    const climb = gain / Math.max(1, stage.distanceM)
    return climb >= 0.02 ? 'mountain' : climb >= 0.008 ? 'hilly' : 'flat'
  })
  const tpl: CalendarTemplate = {
    slug: race.clientId, name: race.name, kind: race.kind,
    terrain: terrains[0] ?? 'hilly', stages: terrains,
  }
  return Array.from({ length: groups }, (_, i) => simulateGroup(
    tpl, 'parallel-' + race.clientId + '-' + i, r, dateMs, UCR_DIFFICULTY_MULT[raceDifficulty(race)],
    starters.slice(Math.floor(i * starters.length / groups), Math.floor((i + 1) * starters.length / groups)),
  ))
}

function simulateGroup(tpl: CalendarTemplate, id: string, r: Rng, dateMs: number, eventScale: number, starters: SeasonRider[]): CalendarRaceResult {
  const fieldSize = starters.length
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
      id,
      name: tpl.name,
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
  const whiteWinner = gcOrder.find((rec) => rec.rider.age <= 25)
  const yellowWinner = gcOrder[0]

  const gcMult = stageGcMultiplier(tpl.stages.length)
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
    id,
    name: tpl.name,
    kind: 'stage',
    dateMs,
    stagesTotal: tpl.stages.length,
    fieldSize,
    entries,
  }
}
