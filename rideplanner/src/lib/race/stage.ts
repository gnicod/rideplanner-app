// Stage races: the general classification over 2–21 stages, with the four jerseys.
//   GC (yellow): stage group times minus time bonuses (10/6/4 at the finish, 3/2/1 at sprints)
//   points (green): finish and intermediate sprint points
//   KOM (polka dot): points by climb category
//   young rider (white): best GC among riders aged 25 or under (the user if they say so)
// The field carries over between stages: batteries reset, form is re-rolled each day, and a
// hard day costs a little form the next. The state is plain data for save and resume.

import { results, type Race, type RaceConfig, type RaceResults, type StageStanding } from './race'
import { buildField, type Field, type FieldConfig } from './riders'
import { buildSeasonField } from './season-roster'
import { gauss, makeRng } from './rng'

export const YOUNG_MAX_AGE = 25
/** Time given to a rider who did not finish a stage, after the last finisher, s */
export const DNF_PENALTY_S = 600
/** Form lost per hour-at-CP of work above FATIGUE_FREE_H on a stage */
const FATIGUE_PER_H = 0.006
const FATIGUE_FREE_H = 1.2

export interface StageRaceState {
  version: 1
  seed: number
  config: FieldConfig
  field: Field
  stages: number
  /** Stages ridden so far */
  done: number
  /** Seconds, bonuses already taken off */
  gcTime: Record<number, number>
  points: Record<number, number>
  kom: Record<number, number>
  /** Form lost to the previous days */
  fatigue: Record<number, number>
  /** Sum of stage positions: the GC tie-break */
  placeSum: Record<number, number>
  winners: number[]
}

export function createStageRace(config: FieldConfig, stages: number, seed: number): StageRaceState {
  const field = config.seasonYear ? buildSeasonField(config, seed, config.seasonYear) : buildField(config, seed)
  const zero = () => Object.fromEntries(field.riders.map((r) => [r.id, 0])) as Record<number, number>
  return {
    version: 1, seed, config, field, stages: Math.max(1, Math.min(21, Math.round(stages))), done: 0,
    gcTime: zero(), points: zero(), kom: zero(), fatigue: zero(), placeSum: zero(), winners: [],
  }
}

/** The config for the next stage: the same field, with today's form */
export function nextStageConfig(state: StageRaceState): RaceConfig {
  const r = makeRng(state.seed * 131 + state.done + 1)
  const riders = state.field.riders.map((p) => {
    const roll = p.isUser ? 0 : Math.max(-0.03, Math.min(0.03, gauss(r) * 0.015))
    return { ...p, form: roll - (state.fatigue[p.id] ?? 0) }
  })
  const team = state.field.teams.find(t => t.isUser)
  const wins = state.winners.filter(id => state.field.riders[id].team === team?.id).length
  const tour = state.stages > 1 ? { stage: state.done + 1, total: state.stages, wins } : undefined
  return { ...state.config, tour, field: { riders, teams: state.field.teams }, ...(state.done > 0 ? { standing: stageStanding(state) } : {}) }
}

/** Where everyone stands before the next stage, for the racing (race.ts StageStanding) */
export function stageStanding(state: StageRaceState): StageStanding {
  const st = standings(state)
  const top = (list: Standing[]) => list.slice(0, 3).filter((s) => s.value > 0).map((s) => s.id)
  return {
    gcGapS: Object.fromEntries(st.gc.map((s) => [s.id, Math.round(s.gap)])),
    yellow: st.jerseys.yellow,
    komTop: top(st.kom),
    pointsTop: top(st.points),
  }
}

/** Seed for the next stage's race */
export function nextStageSeed(state: StageRaceState): number {
  return state.seed * 1009 + state.done + 1
}

/**
 * Add a stage's results. `effortH` (hours at CP equivalent per rider) drives tomorrow's
 * fatigue; leave it out to skip fatigue.
 */
export function applyStageResults(state: StageRaceState, res: RaceResults, effortH?: Record<number, number>): StageRaceState {
  const next: StageRaceState = {
    ...state, done: state.done + 1, gcTime: { ...state.gcTime }, points: { ...state.points }, kom: { ...state.kom },
    fatigue: { ...state.fatigue }, placeSum: { ...state.placeSum }, winners: [...state.winners],
  }
  let last = 0
  for (const row of res.rows) if (row.finished) last = Math.max(last, row.time)
  for (const row of res.rows) {
    const time = row.finished ? row.time : last + DNF_PENALTY_S
    next.gcTime[row.id] = (next.gcTime[row.id] ?? 0) + time - (res.bonusS[row.id] ?? 0)
    next.placeSum[row.id] = (next.placeSum[row.id] ?? 0) + row.position
  }
  for (const [id, v] of Object.entries(res.points)) next.points[+id] = (next.points[+id] ?? 0) + v
  for (const [id, v] of Object.entries(res.kom)) next.kom[+id] = (next.kom[+id] ?? 0) + v
  if (res.rows.length && res.rows[0].finished) next.winners.push(res.rows[0].id)
  if (effortH) {
    for (const [id, h] of Object.entries(effortH)) {
      next.fatigue[+id] = Math.min(0.03, (next.fatigue[+id] ?? 0) * 0.5 + Math.max(0, h - FATIGUE_FREE_H) * FATIGUE_PER_H)
    }
  }
  return next
}

/** Add a finished stage race (reads the riders' work for the fatigue) */
export function applyStage(state: StageRaceState, race: Race): StageRaceState {
  const effortH: Record<number, number> = {}
  for (const r of race.data.riders) effortH[r.id] = r.work / (r.cp0 * 3600)
  return applyStageResults(state, results(race), effortH)
}

export interface Standing {
  id: number
  value: number
  /** GC: seconds behind the leader; points and KOM: points behind */
  gap: number
}

export interface Standings {
  gc: Standing[]
  points: Standing[]
  kom: Standing[]
  young: Standing[]
  jerseys: { yellow: number; green: number; polka: number; white: number }
}

export function standings(state: StageRaceState): Standings {
  const ids = state.field.riders.map((r) => r.id)
  const gc = ids
    .map((id) => ({ id, value: state.gcTime[id] ?? 0, gap: 0 }))
    .sort((a, b) => a.value - b.value || (state.placeSum[a.id] ?? 0) - (state.placeSum[b.id] ?? 0) || a.id - b.id)
  for (const s of gc) s.gap = s.value - gc[0].value
  const byPoints = (m: Record<number, number>) => {
    const gcRank = new Map(gc.map((s, i) => [s.id, i]))
    const list = ids.map((id) => ({ id, value: m[id] ?? 0, gap: 0 })).sort((a, b) => b.value - a.value || (gcRank.get(a.id) ?? 0) - (gcRank.get(b.id) ?? 0))
    for (const s of list) s.gap = list[0].value - s.value
    return list
  }
  const points = byPoints(state.points)
  const kom = byPoints(state.kom)
  const youngIds = new Set(state.field.riders.filter((r) => r.age <= YOUNG_MAX_AGE).map((r) => r.id))
  const young = gc.filter((s) => youngIds.has(s.id)).map((s, _i, all) => ({ ...s, gap: s.value - all[0].value }))
  return {
    gc, points, kom, young,
    jerseys: { yellow: gc[0]?.id ?? -1, green: points[0]?.value ? points[0].id : -1, polka: kom[0]?.value ? kom[0].id : -1, white: young[0]?.id ?? -1 },
  }
}
