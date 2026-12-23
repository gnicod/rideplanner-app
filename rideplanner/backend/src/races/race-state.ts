// The stage-race maths the server re-applies to a stored race: a twin of the frontend's
// src/lib/race/stage.ts (applyStageResults, standings). The simulation runs on the client; the
// server only adds a posted stage result to the stored state and reads the standings for the
// race list. race-state.spec.ts runs both on the same states: any difference fails.

export const YOUNG_MAX_AGE = 25
/** Time given to a rider who did not finish a stage, after the last finisher, s */
export const DNF_PENALTY_S = 600
const FATIGUE_PER_H = 0.006
const FATIGUE_FREE_H = 1.2
/** Field size cap (the client offers 20 / 40 / 60) */
export const MAX_RIDERS = 80
export const MAX_STAGES = 21

/** The fields of a field rider the server reads; the rest is stored as the client sent it */
export interface StateRider {
  id: number
  age: number
  isUser?: boolean
  [key: string]: unknown
}

/** The serialisable stage-race state (frontend StageRaceState, version 1) */
export interface StageRaceState {
  version: 1
  seed: number
  config: Record<string, unknown>
  field: { riders: StateRider[]; teams: unknown[] }
  stages: number
  done: number
  gcTime: Record<number, number>
  points: Record<number, number>
  kom: Record<number, number>
  fatigue: Record<number, number>
  placeSum: Record<number, number>
  winners: number[]
}

export interface ResultRow {
  id: number
  position: number
  time: number
  finished: boolean
}

/** What applyStageResults reads of a stage's results (frontend RaceResults) */
export interface StageResults {
  rows: ResultRow[]
  points: Record<number, number>
  kom: Record<number, number>
  bonusS: Record<number, number>
}

export function applyStageResults(
  state: StageRaceState,
  res: StageResults,
  effortH?: Record<number, number>,
): StageRaceState {
  const next: StageRaceState = {
    ...state,
    done: state.done + 1,
    gcTime: { ...state.gcTime },
    points: { ...state.points },
    kom: { ...state.kom },
    fatigue: { ...state.fatigue },
    placeSum: { ...state.placeSum },
    winners: [...state.winners],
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
      next.fatigue[+id] = Math.min(
        0.03,
        (next.fatigue[+id] ?? 0) * 0.5 + Math.max(0, h - FATIGUE_FREE_H) * FATIGUE_PER_H,
      )
    }
  }
  return next
}

export interface Standing {
  id: number
  value: number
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
    const list = ids
      .map((id) => ({ id, value: m[id] ?? 0, gap: 0 }))
      .sort((a, b) => b.value - a.value || (gcRank.get(a.id) ?? 0) - (gcRank.get(b.id) ?? 0))
    for (const s of list) s.gap = list[0].value - s.value
    return list
  }
  const points = byPoints(state.points)
  const kom = byPoints(state.kom)
  const youngIds = new Set(state.field.riders.filter((r) => r.age <= YOUNG_MAX_AGE).map((r) => r.id))
  const young = gc.filter((s) => youngIds.has(s.id)).map((s, _i, all) => ({ ...s, gap: s.value - all[0].value }))
  return {
    gc,
    points,
    kom,
    young,
    jerseys: {
      yellow: gc[0]?.id ?? -1,
      green: points[0]?.value ? points[0].id : -1,
      polka: kom[0]?.value ? kom[0].id : -1,
      white: young[0]?.id ?? -1,
    },
  }
}

export type Jersey = 'yellow' | 'green' | 'polka' | 'white'

/** The race list's line for the user: next stage, GC place and gap, jerseys held */
export interface RaceSummary {
  stages: number
  done: number
  /** 1-based; null once every stage is ridden */
  nextStage: number | null
  /** 1-based GC place of the user; null before the first stage */
  gcPlace: number | null
  /** Seconds behind the GC leader; null before the first stage */
  gcGapS: number | null
  jerseys: Jersey[]
  riders: number
}

export function summarize(state: StageRaceState): RaceSummary {
  const user = state.field.riders.find((r) => r.isUser)
  const base = {
    stages: state.stages,
    done: state.done,
    nextStage: state.done < state.stages ? state.done + 1 : null,
    riders: state.field.riders.length,
  }
  if (!user || state.done === 0) return { ...base, gcPlace: null, gcGapS: null, jerseys: [] }
  const st = standings(state)
  const i = st.gc.findIndex((s) => s.id === user.id)
  const jerseys = (Object.keys(st.jerseys) as Jersey[]).filter((k) => st.jerseys[k] === user.id)
  return { ...base, gcPlace: i + 1, gcGapS: st.gc[i].gap, jerseys }
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** A map of rider id to a finite number, every id in the field */
export function isRiderNumberMap(v: unknown, ids: Set<number>): v is Record<number, number> {
  return isObj(v) && Object.entries(v).every(([k, n]) => ids.has(Number(k)) && isNum(n))
}

/**
 * Why a posted state can't be stored, or null when it can. Only the shape the server reads
 * is checked (the rest is the client's simulation data, stored as is)
 */
export function stateProblem(state: unknown, stages: number): string | null {
  if (!isObj(state)) return 'state must be an object'
  if (state.version !== 1) return 'state.version must be 1'
  if (!isNum(state.seed)) return 'state.seed must be a number'
  if (!isObj(state.config)) return 'state.config must be an object'
  const field = state.field
  if (!isObj(field) || !Array.isArray(field.riders) || !Array.isArray(field.teams))
    return 'state.field must hold riders and teams'
  const riders = field.riders as unknown[]
  if (riders.length < 2 || riders.length > MAX_RIDERS) return `state.field.riders must hold 2 to ${MAX_RIDERS} riders`
  if (!riders.every((r) => isObj(r) && Number.isInteger(r.id) && isNum(r.age)))
    return 'every rider needs an integer id and an age'
  const ids = new Set(riders.map((r) => (r as StateRider).id))
  if (ids.size !== riders.length) return 'rider ids must be unique'
  if (riders.filter((r) => (r as StateRider).isUser === true).length !== 1)
    return 'the field must hold exactly one user rider'
  if (state.stages !== stages) return 'state.stages must match the stage list'
  if (state.done !== 0) return 'a new race starts with no stage done'
  for (const key of ['gcTime', 'points', 'kom', 'fatigue', 'placeSum'] as const) {
    if (!isRiderNumberMap(state[key], ids)) return `state.${key} must map rider ids to numbers`
  }
  if (!Array.isArray(state.winners) || state.winners.length !== 0) return 'state.winners must be empty'
  return null
}
