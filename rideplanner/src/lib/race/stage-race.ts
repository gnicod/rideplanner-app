// Stage races in the Ride app (ride-app-plan.md A3): the race document the app keeps and the
// backend races module stores (config, stages with a profile snapshot, the stage-race state,
// the per-stage results), and the flow from stage to stage. Pure and JSON-serialisable: the
// simulation runs on the client, the server only keeps the document.

import { grandCourse } from '../../ride/grand-tours'
import { grandSprintPlan } from './grand-sprints'
import type { ElevationSample } from '../climbs'
import { jerseyPalette, type Jersey } from './jerseys'
import { adaptiveStartOrder, isHillyProfile, reverseGcOrder, strengthOrder, type RaceFormat } from './itt'
import { results, type Race, type RaceConfig } from './race'
import { clockText, resultLines, type ResultLine } from './race-view'
import type { PersonalityMix, UserSetup } from './riders'
import { USER_ROSTER_ID } from './season-roster'
import { applyStage, createStageRace, nextStageConfig, nextStageSeed, standings, type StageRaceState, type Standings } from './stage'

export const MIN_STAGES = 1
export const MAX_STAGES = 21
/** Profile snapshots keep one point every this many metres (a 150 km stage: 3,000 points) */
export const SNAPSHOT_STEP_M = 50

export type RaceKind = 'oneDay' | 'stage'
export type RaceLevel = 'cyclo' | 'amateur' | 'pro'

export interface RaceSetupInput {
  name: string
  kind: RaceKind
  size: number
  level: RaceLevel
  mix: PersonalityMix
  teammates: number
  seed: number
  /** Routes in stage order (1 for a one-day race) */
  stages: Array<{ routeId: string; name: string; points: readonly ElevationSample[] }>
}

export interface StageDoc {
  routeId: string
  name: string
  distanceM: number
  gainM: number
  /** The route's profile when the race was made: later route edits don't change the race */
  profile: ElevationSample[]
}

export interface StageResultDoc {
  stage: number
  /** The indoor ride stored by the rides module, when there is one */
  rideId?: string
  winnerId: number
  userPlace: number
  /** The stage's results sheet */
  lines: ResultLine[]
}

export interface RaceDoc {
  version: 1
  name: string
  kind: RaceKind
  config: { size: number; level: RaceLevel; mix: PersonalityMix; teammates: number; seed: number }
  stages: StageDoc[]
  state: StageRaceState
  results: StageResultDoc[]
  status: 'active' | 'done'
}

/** One point every `stepM` (the first and last always kept), distances from 0 */
export function snapshotProfile(points: readonly ElevationSample[], stepM = SNAPSHOT_STEP_M): ElevationSample[] {
  if (points.length === 0) return []
  const d0 = points[0].distance
  const out: ElevationSample[] = []
  let next = d0
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    if (p.distance < next && i < points.length - 1) continue
    out.push({ distance: Math.round((p.distance - d0) * 10) / 10, elevation: Math.round(p.elevation * 10) / 10 })
    next = p.distance + stepM
  }
  return out
}

function gainOf(profile: readonly ElevationSample[]): number {
  let g = 0
  for (let i = 1; i < profile.length; i++) g += Math.max(0, profile[i].elevation - profile[i - 1].elevation)
  return Math.round(g)
}

/** A new race document: the field is built once, around the user, and rides every stage */
export function newRaceDoc(input: RaceSetupInput, user: UserSetup): RaceDoc {
  const n = Math.max(MIN_STAGES, Math.min(MAX_STAGES, input.stages.length))
  const stages: StageDoc[] = input.stages.slice(0, n).map((s) => {
    const profile = snapshotProfile(s.points)
    return { routeId: s.routeId, name: s.name, distanceM: profile.at(-1)?.distance ?? 0, gainM: gainOf(profile), profile }
  })
  const config = { size: input.size, level: input.level, mix: input.mix, teammates: input.teammates, seed: input.seed }
  const state = createStageRace({ size: config.size, difficulty: config.level, mix: config.mix, teammates: config.teammates, user }, n, config.seed)
  return { version: 1, name: input.name.trim() || 'Race', kind: n > 1 ? input.kind : 'oneDay', config, stages, state, results: [], status: 'active' }
}

export interface NextStage {
  /** 1-based */
  n: number
  stage: StageDoc
  config: RaceConfig
  seed: number
}

/** The stage to ride next (null once the race is over) */
export function nextStage(doc: RaceDoc): NextStage | null {
  if (doc.status === 'done' || doc.state.done >= doc.stages.length) return null
  const i = doc.state.done
  // The jersey holders wear their jerseys on the road from stage 2
  const jerseys = i > 0 ? jerseysWorn(standings(doc.state)) : undefined
  return { n: i + 1, stage: doc.stages[i], config: { ...nextStageConfig(doc.state), ...stageKit(doc.stages[i]), ...(jerseys ? { jerseys } : {}) }, seed: nextStageSeed(doc.state) }
}

/** The document after a finished stage race (`race` from createRace with nextStage's config and seed) */
export function applyStageToDoc(doc: RaceDoc, race: Race, rideId?: string): RaceDoc {
  const n = doc.state.done + 1
  const state = applyStage(doc.state, race)
  const res = results(race)
  const userId = race.data.userId
  const stageResult: StageResultDoc = {
    stage: n,
    ...(rideId ? { rideId } : {}),
    winnerId: res.rows[0]?.id ?? -1,
    userPlace: res.rows.find((r) => r.id === userId)?.position ?? 0,
    lines: resultLines(race),
  }
  return { ...doc, state, results: [...doc.results, stageResult], status: state.done >= doc.stages.length ? 'done' : 'active' }
}

function stageKit({ routeId, distanceM }: { routeId: string; distanceM: number }) {
  const style = grandCourse(routeId)?.style
  const plan = grandSprintPlan(typeof style === 'object' ? style.landmark : undefined, distanceM)
  if (plan) return { jerseyPalette: plan.palette, course: { sprintsAt: plan.sprintsAt } }
  return jerseyPalette(routeId) === 'giro' ? { jerseyPalette: 'giro' as const } : {}
}

/** The jerseys a rider holds now */
export function jerseysOf(st: Standings, riderId: number): Jersey[] {
  const out: Jersey[] = []
  if (st.jerseys.yellow === riderId) out.push('yellow')
  if (st.jerseys.green === riderId) out.push('green')
  if (st.jerseys.polka === riderId) out.push('polka')
  if (st.jerseys.white === riderId) out.push('white')
  return out
}

/**
 * The jersey each holder wears on the road: one per rider, the most prestigious first (a rider
 * leading two classifications wears yellow; the next rider in the other one wears it, as in a
 * grand tour). Used to colour the riders in the 3D world
 */
export function jerseysWorn(st: Standings): Record<number, Jersey> {
  const worn: Record<number, Jersey> = {}
  const taken = new Set<number>()
  const order: Array<[Jersey, Array<{ id: number; value: number }>]> = [['yellow', st.gc], ['green', st.points], ['polka', st.kom], ['white', st.young]]
  for (const [jersey, list] of order) {
    const scoring = jersey === 'green' || jersey === 'polka' ? list.filter((s) => s.value > 0) : list
    const holder = scoring.find((s) => !taken.has(s.id))
    if (!holder) continue
    worn[holder.id] = jersey
    taken.add(holder.id)
  }
  return worn
}

export interface RaceSummary {
  name: string
  kind: RaceKind
  stagesTotal: number
  stagesDone: number
  /** The next stage's route name (null when the race is over) */
  next: { n: number; name: string; distanceM: number } | null
  gcPlace: number
  gcGapS: number
  jerseys: Jersey[]
  done: boolean
}

/** For Home ("Races in progress") and GET /v1/races summaries */
export function raceSummary(doc: RaceDoc): RaceSummary {
  const st = standings(doc.state)
  const userId = doc.state.field.riders.findIndex((r) => r.isUser)
  const gcIdx = st.gc.findIndex((s) => s.id === userId)
  const ns = nextStage(doc)
  return {
    name: doc.name,
    kind: doc.kind,
    stagesTotal: doc.stages.length,
    stagesDone: doc.state.done,
    next: ns ? { n: ns.n, name: ns.stage.name, distanceM: ns.stage.distanceM } : null,
    gcPlace: doc.state.done > 0 ? gcIdx + 1 : 0,
    gcGapS: doc.state.done > 0 && gcIdx >= 0 ? st.gc[gcIdx].gap : 0,
    jerseys: doc.state.done > 0 ? jerseysOf(st, userId) : [],
    done: doc.status === 'done',
  }
}

export type StandingKind = 'gc' | 'points' | 'kom' | 'young'

export interface StandingRow {
  position: number
  id: number
  name: string
  /** Team kit, #rrggbb */
  colour: string
  /** GC and young: the total time (leader) or +gap; points and KOM: the points */
  value: string
  isUser: boolean
  /** The jersey this classification gives, on its leader's row */
  jersey: Jersey | null
  rosterId?: string
  nationality?: string
}

const JERSEY_OF: Record<StandingKind, Jersey> = { gc: 'yellow', points: 'green', kom: 'polka', young: 'white' }

/** A classification as table rows, the user's row marked */
export function standingRows(state: StageRaceState, kind: StandingKind): StandingRow[] {
  const st = standings(state)
  const list = kind === 'gc' ? st.gc : kind === 'points' ? st.points : kind === 'kom' ? st.kom : st.young
  const timed = kind === 'gc' || kind === 'young'
  return list.map((s, i) => {
    const p = state.field.riders[s.id]
    const colour = state.field.teams.find((t) => t.id === p.team)?.kit.primary ?? '#888888'
    // Level on time (a gap under half a second): same time, as a GC sheet writes it
    const value = timed ? (i === 0 ? clockText(s.value) : s.gap < 0.5 ? 's.t.' : `+${clockText(s.gap)}`) : String(s.value)
    const leads = i === 0 && (timed || s.value > 0)
    const rosterId = p.isUser ? USER_ROSTER_ID : p.rosterId
    return {
      position: i + 1,
      id: s.id,
      name: p.name,
      colour,
      value,
      isUser: p.isUser,
      jersey: leads ? JERSEY_OF[kind] : null,
      ...(rosterId ? { rosterId } : {}),
      ...(p.nationality ? { nationality: p.nationality } : {}),
    }
  })
}

// ---- The ride app's races (race-local.ts LocalRace, /v1/races) -------------------------------

/** What these helpers read of a race: its stages and its state (a LocalRace or a RaceDoc fits) */
export interface RaceCore {
  stages: ReadonlyArray<{ routeId: string; name: string; distanceM: number; format?: RaceFormat; profile?: ReadonlyArray<readonly [number, number]> }>
  state: StageRaceState
}

export interface NextStageRef {
  /** 1-based */
  n: number
  routeId: string
  name: string
  /** 'itt': a time trial stage */
  format: RaceFormat
  config: RaceConfig
  seed: number
}

/**
 * The stage to ride next with the config and seed for createRace (null once all are ridden). A
 * time trial goes off in reverse GC (the leader last), or in reverse strength as stage 1 (a prologue)
 */
export function nextStageRef(core: RaceCore): NextStageRef | null {
  const i = core.state.done
  if (i >= core.stages.length || i >= core.state.stages) return null
  const st = i > 0 ? standings(core.state) : null
  const jerseys = st ? jerseysWorn(st) : undefined
  const format: RaceFormat = core.stages[i].format === 'itt' ? 'itt' : 'road'
  // The start list is decided here, once: reverse GC, or on a prologue reverse strength (by W/kg
  // on a hilly one), so Get ready and the engine always agree
  const config = nextStageConfig(core.state)
  const field = config.field
  // Virtual GC needs the fractional gaps that road tactics normally round.
  if (format === 'itt' && st && config.standing) {
    config.standing.placeSum = core.state.placeSum
    config.standing.gcGapS = Object.fromEntries(st.gc.map(row => [row.id, row.gap]))
  }
  const startOrder = format !== 'itt' ? undefined
    : st ? reverseGcOrder(st.gc.map((s) => s.id))
    : field ? (core.state.config.adaptive ? adaptiveStartOrder(field.riders, isHillyProfile(core.stages[i].profile ?? [])) : strengthOrder(field.riders, isHillyProfile(core.stages[i].profile ?? []))) : undefined
  return {
    n: i + 1,
    routeId: core.stages[i].routeId,
    name: core.stages[i].name,
    format,
    config: { ...config, ...stageKit(core.stages[i]), ...(jerseys ? { jerseys } : {}), ...(format === 'itt' ? { format, ...(startOrder ? { startOrder } : {}) } : {}) },
    seed: nextStageSeed(core.state),
  }
}

export interface CoreSummary {
  stagesTotal: number
  stagesDone: number
  next: { n: number; name: string; distanceM: number } | null
  /** 0 before stage 1 */
  gcPlace: number
  gcGapS: number
  jerseys: Jersey[]
  done: boolean
}

/** The user's line for Home and the race page header */
export function coreSummary(core: RaceCore): CoreSummary {
  const st = standings(core.state)
  const userId = core.state.field.riders.findIndex((r) => r.isUser)
  const gcIdx = st.gc.findIndex((s) => s.id === userId)
  const i = core.state.done
  const rode = i > 0
  return {
    stagesTotal: core.stages.length,
    stagesDone: i,
    next: i < core.stages.length ? { n: i + 1, name: core.stages[i].name, distanceM: core.stages[i].distanceM } : null,
    gcPlace: rode ? gcIdx + 1 : 0,
    gcGapS: rode && gcIdx >= 0 ? st.gc[gcIdx].gap : 0,
    jerseys: rode ? jerseysOf(st, userId) : [],
    done: i >= core.stages.length,
  }
}

/** What linesFromWire reads of a stage's results (race-local StageResultsWire fits) */
export interface StageWire {
  rows: Array<{ id: number; position: number; time: number; finished: boolean }>
  points: Record<number, number>
  kom: Record<number, number>
}

/** A stage's results as the account keeps them, as results-sheet lines */
export function linesFromWire(state: StageRaceState, wire: StageWire): ResultLine[] {
  const winner = wire.rows.find((r) => r.finished)
  return wire.rows.map((row, i) => {
    const p = state.field.riders[row.id]
    const colour = state.field.teams.find((t) => t.id === p?.team)?.kit.primary ?? '#888888'
    const gapS = winner && row.finished ? row.time - winner.time : 0
    const rosterId = p?.isUser ? USER_ROSTER_ID : p?.rosterId
    return {
      position: row.position,
      id: row.id,
      name: p?.name ?? '',
      colour,
      gap: row.finished && i > 0 ? (gapS > 0 ? `+${clockText(gapS)}` : 's.t.') : '',
      time: row.finished && i === 0 ? clockText(row.time) : '',
      points: wire.points[row.id] ?? 0,
      kom: wire.kom[row.id] ?? 0,
      isUser: !!p?.isUser,
      finished: row.finished,
      ...(rosterId ? { rosterId } : {}),
      ...(p?.nationality ? { nationality: p.nationality } : {}),
    }
  })
}

/** [distance m, elevation m] pairs every SNAPSHOT_STEP_M (race-local RaceStageRef.profile) */
export function profilePairs(points: readonly ElevationSample[]): [number, number][] {
  return snapshotProfile(points).map((p) => [p.distance, p.elevation])
}

function pairsGain(profile: ReadonlyArray<readonly [number, number]>): number {
  let g = 0
  for (let i = 1; i < profile.length; i++) g += Math.max(0, profile[i][1] - profile[i - 1][1])
  return g
}

/**
 * Has a stage's route changed since the race was made? Its length (by more than 1 % or 100 m) or
 * its climbing (by more than 5 % or 30 m) differ from the snapshot the race kept
 */
export function routeChanged(snapshot: ReadonlyArray<readonly [number, number]>, now: ReadonlyArray<readonly [number, number]>): boolean {
  if (snapshot.length < 2 || now.length < 2) return false
  const a = snapshot[snapshot.length - 1][0]
  const b = now[now.length - 1][0]
  const ga = pairsGain(snapshot)
  const gb = pairsGain(now)
  return Math.abs(a - b) > Math.max(100, a * 0.01) || Math.abs(ga - gb) > Math.max(30, ga * 0.05)
}

/** The effort each rider put in, hours at CP (the next day's fatigue, stage.ts) */
export function effortHours(race: Race): Record<number, number> {
  const out: Record<number, number> = {}
  for (const r of race.data.riders) out[r.id] = r.work / (r.cp0 * 3600)
  return out
}
