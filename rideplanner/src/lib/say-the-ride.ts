// "Say the ride": the loops the backend built for a rider's sentence, read for the cards.
// Pure (no React, no store), so vitest checks every honesty rule (say-the-ride.test.ts):
// - every figure comes from the backend's receipt, measured on the routed line; the client
//   never re-scores a hit, never re-words a miss as a hit, never estimates
// - a miss always shows the measured figure next to what was asked ("best found", never
//   "impossible"); anything not measured says "not checked"
// - water is never checked here: the app's refill check runs on the loop once it is the plan
// - the picked loop keeps the returned line (never re-routed); its planner points are the
//   routing vias, thinned, so a later edit routes again from points the line passes
// Wire types mirror backend/src/say-the-ride (loop-receipt.ts, loop-planner.service.ts,
// say-the-ride.service.ts): change them together.

import type { Coordinate, ElevationPoint, PlannerWaypoint, RouteData, RoutingProfile } from '../types'
import { haversineDistance } from './geo'
import { routedProfile } from './import-elevation'

// ── Wire types (backend twins)

export type ReceiptStatus = 'hit' | 'miss' | 'not_checked'
export type Terrain = 'flat' | 'hilly'

export type ColSide = { kind: 'side'; versantId: string; place: string } | { kind: 'unlisted' } | { kind: 'no_sides' }

export type ColOutcome =
  | { colId: null; reason: 'unknown_name' }
  | { colId: string; colName: string; reason: 'too_far' }
  | { colId: string; colName: string; reason: 'passed' | 'not_passed'; side: ColSide | null }

export type ReceiptLine =
  | { item: 'distance'; status: ReceiptStatus; askedKm: number; measuredKm: number; tolerancePct: number }
  | { item: 'climbing'; status: ReceiptStatus; askedM: number; measuredM: number; tolerancePct: number }
  | { item: 'terrain'; status: ReceiptStatus; asked: Terrain; measuredMPerKm: number; limitMPerKm: number }
  | { item: 'loop'; status: ReceiptStatus; startFromAskedM: number; endsFromStartM: number; riddenTwicePct: number; limitPct: number }
  | { item: 'avoid_main_roads'; status: ReceiptStatus; mainKm: number | null; mainPct: number | null; limitPct: number }
  | { item: 'avoid_unpaved'; status: ReceiptStatus; unpavedKm: number | null; unpavedPct: number | null; knownPct: number | null; limitPct: number }
  | ({ item: 'col'; status: ReceiptStatus; asked: string } & ColOutcome)
  | { item: 'water'; status: 'not_checked' }

export interface ColOnLine {
  colId: string
  colName: string
  atKm: number
  side: ColSide
}

export interface PlannedLoop {
  /** [lng, lat, ele] */
  coordinates: number[][]
  distanceKm: number
  gainM: number
  onTarget: boolean
  receipt: ReceiptLine[]
  cols: ColOnLine[]
  waypoints: Coordinate[]
  brouterProfile: string
}

export interface RideConstraints {
  distanceKm: number | null
  elevationGainM: number | null
  terrain: Terrain | null
  profile: 'road' | 'gravel' | 'mtb'
  loop: boolean
  avoid: ('main_roads' | 'unpaved')[]
  viaNames: string[]
}

export type PlanResult =
  | { status: 'needs_distance'; constraints: RideConstraints }
  | { status: 'one_way_not_supported'; constraints: RideConstraints }
  | { status: 'done'; constraints: RideConstraints; loops: PlannedLoop[] }

export type PlanState = 'queued' | 'running' | 'done' | 'failed'

/** A running job: reading the sentence, or routing (loops routed, distinct loops on every target so far) */
export type PlanProgress = { stage: 'reading' } | { stage: 'routing'; tried: number; onTarget: number }

export interface PlanStatus {
  jobId: string
  state: PlanState
  progress?: PlanProgress
  result?: PlanResult
  error?: string
}

/** The progress as the waiting line words it, or null (none sent, or not one we know) */
export function progressOf(status: Pick<PlanStatus, 'state' | 'progress'>): PlanProgress | null {
  const p = status.progress
  if (status.state !== 'running' || !p) return null
  if (p.stage === 'reading') return { stage: 'reading' }
  const count = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0
  if (p.stage === 'routing' && count(p.tried) && count(p.onTarget)) {
    return { stage: 'routing', tried: p.tried, onTarget: Math.min(p.onTarget, MAX_LOOPS) }
  }
  return null
}

/** Same progress (a poll that changes nothing doesn't re-render the panel) */
export function sameProgress(a: PlanProgress | null, b: PlanProgress | null): boolean {
  if (!a || !b) return a === b
  if (a.stage === 'reading' || b.stage === 'reading') return a.stage === b.stage
  return a.tried === b.tried && a.onTarget === b.onTarget
}

/** POST /say-the-ride answer */
export interface PlanSubmitted {
  jobId: string
  usedToday: number
  dailyLimit: number
}

// ── Limits of the client

/** The backend's sentence limit (dto MAX_SENTENCE_LENGTH) */
export const MAX_SENTENCE_LENGTH = 300
export const MIN_SENTENCE_LENGTH = 3
/** One look at the job every 1.5 s */
export const POLL_INTERVAL_MS = 1500
/** The job times out at 150 s on the server; past this, the client stops waiting and says so */
export const POLL_MAX_MS = 200_000
/** The loops the card shows, best first (the backend sends at most 3) */
export const MAX_LOOPS = 3

// ── Problems: every way it can't give loops, each with its own wording and next step

export type SayProblem =
  /** The backend answered 404: the feature is switched off */
  | 'off'
  | 'user_limit'
  | 'global_limit'
  /** The counters or the throttle said "not now" */
  | 'busy'
  | 'router'
  | 'model'
  | 'unreadable'
  | 'failed'
  /** The job is gone (an hour old, or the server restarted) */
  | 'expired'
  | 'network'
  | 'login'
  | 'timeout'
  | 'needs_distance'
  | 'one_way'
  | 'no_loop'

/** A failed POST or GET (status + the backend's machine code) -> the problem the rider reads */
export function problemOfError(status: number | null, code: string | null, phase: 'submit' | 'poll'): SayProblem {
  if (status === null) return 'network'
  if (status === 401) return 'login'
  if (status === 404) return phase === 'submit' ? 'off' : 'expired'
  if (status === 429) {
    if (code === 'USER_DAILY_LIMIT') return 'user_limit'
    if (code === 'GLOBAL_DAILY_LIMIT') return 'global_limit'
    return 'busy'
  }
  if (status === 503 && code === 'CAPS_UNAVAILABLE') return 'busy'
  return 'failed'
}

/** A failed job's code -> the problem */
export function problemOfJob(error: string | undefined): SayProblem {
  if (error === 'ROUTER_UNAVAILABLE') return 'router'
  if (error === 'MODEL_UNAVAILABLE') return 'model'
  if (error === 'MODEL_UNREADABLE') return 'unreadable'
  return 'failed'
}

/** A finished job -> its loops, or the problem that says why there are none */
export function outcomeOf(result: PlanResult | undefined): { loops: PlannedLoop[] } | { problem: SayProblem } {
  if (!result) return { problem: 'failed' }
  if (result.status === 'needs_distance') return { problem: 'needs_distance' }
  if (result.status === 'one_way_not_supported') return { problem: 'one_way' }
  const loops = (result.loops ?? []).filter((l) => l.coordinates.length >= 2).slice(0, MAX_LOOPS)
  return loops.length > 0 ? { loops } : { problem: 'no_loop' }
}

/** Problems after which the rider edits the sentence (the box comes back with it) */
export function problemEditsSentence(p: SayProblem): boolean {
  return p === 'needs_distance' || p === 'one_way' || p === 'unreadable' || p === 'no_loop'
}

// ── Receipt lines

export type Mark = 'hit' | 'miss' | 'not_checked'

export interface ReceiptText {
  key: string
  mark: Mark
  /** i18n key + params */
  text: string
  params: Record<string, string>
  /** A second, muted line (the start moved onto a road) */
  note?: { text: string; params: Record<string, string> }
}

/** Below this the start's nudge onto a road is not worth a line */
const START_MOVED_NOTE_M = 30
/** The receipt's loop tolerance (LOOP_CLOSE_M): which part of a loop miss to name */
const LOOP_CLOSE_M = 300

function fmt(lang: string, value: number, digits = 0): string {
  return new Intl.NumberFormat(lang, { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(value)
}

/** A share in %: one decimal under 10 % ("3.5%"), whole above ("38%") */
function fmtPct(lang: string, pct: number): string {
  return fmt(lang, pct, pct < 10 ? 1 : 0)
}

/** "71" km: one decimal under 10 km */
function fmtKm(lang: string, km: number): string {
  return fmt(lang, km, km < 10 ? 1 : 0)
}

const markOf = (s: ReceiptStatus): Mark => s

/**
 * The receipt's lines in the card's order, as i18n keys with formatted figures. Water is
 * left out (the card's water row says "not checked yet" with its button). Nothing here
 * decides a hit: the status is the backend's, measured on the line
 */
export function receiptTexts(receipt: readonly ReceiptLine[], lang: string): ReceiptText[] {
  const out: ReceiptText[] = []
  receipt.forEach((line, i) => {
    const key = `${line.item}-${i}`
    const mark = markOf(line.status)
    switch (line.item) {
      case 'distance':
        out.push(line.status === 'hit'
          ? { key, mark, text: 'say.r.distanceHit', params: { km: fmtKm(lang, line.measuredKm) } }
          : { key, mark, text: 'say.r.distanceMiss', params: { km: fmtKm(lang, line.measuredKm), asked: fmtKm(lang, line.askedKm) } })
        break
      case 'climbing':
        out.push(line.status === 'hit'
          ? { key, mark, text: 'say.r.climbHit', params: { m: fmt(lang, line.measuredM) } }
          : { key, mark, text: 'say.r.climbMiss', params: { m: fmt(lang, line.measuredM), asked: fmt(lang, line.askedM) } })
        break
      case 'terrain': {
        const params = { v: fmt(lang, line.measuredMPerKm, 1), limit: fmt(lang, line.limitMPerKm) }
        const word = line.asked === 'flat' ? 'flat' : 'hilly'
        out.push({ key, mark, text: `say.r.${word}${line.status === 'hit' ? 'Hit' : 'Miss'}`, params })
        break
      }
      case 'loop': {
        const twice = fmtPct(lang, line.riddenTwicePct)
        const moved = line.startFromAskedM >= START_MOVED_NOTE_M && line.startFromAskedM <= LOOP_CLOSE_M
          ? { text: 'say.r.startMoved', params: { m: fmt(lang, Math.round(line.startFromAskedM)) } }
          : undefined
        if (line.status === 'hit') {
          out.push({ key, mark, text: 'say.r.loopHit', params: { pct: twice }, note: moved })
        } else if (line.endsFromStartM > LOOP_CLOSE_M) {
          out.push({ key, mark, text: 'say.r.loopMissEnds', params: { km: fmtKm(lang, line.endsFromStartM / 1000) } })
        } else if (line.startFromAskedM > LOOP_CLOSE_M) {
          out.push({ key, mark, text: 'say.r.loopMissStart', params: { m: fmt(lang, Math.round(line.startFromAskedM)) } })
        } else {
          out.push({ key, mark, text: 'say.r.loopMissTwice', params: { pct: twice, limit: fmt(lang, line.limitPct) }, note: moved })
        }
        break
      }
      case 'avoid_main_roads':
        if (line.status === 'not_checked' || line.mainPct === null) out.push({ key, mark: 'not_checked', text: 'say.r.mainNot', params: {} })
        else out.push({ key, mark, text: line.status === 'hit' ? 'say.r.mainHit' : 'say.r.mainMiss', params: { pct: fmtPct(lang, line.mainPct), limit: fmt(lang, line.limitPct) } })
        break
      case 'avoid_unpaved':
        if (line.status === 'not_checked' || line.unpavedPct === null) out.push({ key, mark: 'not_checked', text: 'say.r.unpavedNot', params: {} })
        else out.push({ key, mark, text: line.status === 'hit' ? 'say.r.unpavedHit' : 'say.r.unpavedMiss', params: { pct: fmtPct(lang, line.unpavedPct), limit: fmt(lang, line.limitPct) } })
        break
      case 'col':
        if (line.colId === null) out.push({ key, mark: 'not_checked', text: 'say.r.colUnknown', params: { asked: line.asked } })
        else if (line.reason === 'too_far') out.push({ key, mark, text: 'say.r.colTooFar', params: { name: line.colName } })
        else if (line.reason === 'not_passed' || line.status !== 'hit') out.push({ key, mark: line.status === 'hit' ? 'miss' : mark, text: 'say.r.colNotPassed', params: { name: line.colName } })
        else out.push({ key, mark, text: 'say.r.colHit', params: { name: line.colName } })
        break
      case 'water':
        break
    }
  })
  return out
}

/** Misses on the receipt (the backend's onTarget is "none") */
export function missCount(receipt: readonly ReceiptLine[]): number {
  return receipt.filter((l) => l.status === 'miss').length
}

export type ReceiptItem = 'distance' | 'gain' | 'cols' | 'mainRoads' | 'surface' | 'water' | 'wind'

/**
 * "Checked on this line: distance, D+, cols · Not checked: water, surface, wind". Main roads
 * and surface count as checked only when the rider asked and the line carried the data
 */
export function loopReceiptItems(receipt: readonly ReceiptLine[]): { checked: ReceiptItem[]; notChecked: ReceiptItem[] } {
  const checked: ReceiptItem[] = ['distance', 'gain', 'cols']
  const notChecked: ReceiptItem[] = ['water']
  const main = receipt.find((l) => l.item === 'avoid_main_roads')
  if (main && main.status !== 'not_checked') checked.push('mainRoads')
  const unpaved = receipt.find((l) => l.item === 'avoid_unpaved')
  if (unpaved && unpaved.status !== 'not_checked') checked.push('surface')
  else notChecked.push('surface')
  notChecked.push('wind')
  return { checked, notChecked }
}

// ── The picked loop becomes the plan

/** The planner's profile for the BRouter profile the loop was routed with */
export function appProfileOf(brouterProfile: string): RoutingProfile {
  if (brouterProfile === 'trekking') return 'gravel'
  if (brouterProfile === 'mtb') return 'mtb'
  return 'road'
}

/** Planner points at least this far apart (side vias come every 400 m: a list of 40 points) */
export const PLAN_POINT_SPACING_M = 2000
/** ...and at most this many, start and finish included */
export const MAX_PLAN_POINTS = 12

const metres = (a: Coordinate, b: Coordinate) => haversineDistance([a.lng, a.lat], [b.lng, b.lat])

/**
 * The loop's routing vias as planner points: the first and the last always, the vias between
 * at least PLAN_POINT_SPACING_M from the last kept one, then evenly cut to MAX_PLAN_POINTS.
 * Every kept point is one the line was routed through
 */
export function thinWaypoints(points: readonly Coordinate[]): Coordinate[] {
  if (points.length <= 2) return points.map((p) => ({ lat: p.lat, lng: p.lng }))
  const first = points[0]
  const last = points[points.length - 1]
  const mid: Coordinate[] = []
  let prev = first
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]
    if (metres(prev, p) >= PLAN_POINT_SPACING_M && metres(p, last) >= PLAN_POINT_SPACING_M / 2) {
      mid.push(p)
      prev = p
    }
  }
  const room = MAX_PLAN_POINTS - 2
  const kept = mid.length <= room ? mid : Array.from({ length: room }, (_, k) => mid[Math.floor(((k + 0.5) * mid.length) / room)])
  return [first, ...kept, last].map((p) => ({ lat: p.lat, lng: p.lng }))
}

let seq = 0

/** Planner waypoints for the loop (fresh ids) */
export function loopWaypoints(loop: Pick<PlannedLoop, 'waypoints'>): PlannerWaypoint[] {
  const stamp = Date.now()
  return thinWaypoints(loop.waypoints).map((p) => ({ id: `say-${stamp}-${++seq}`, lat: p.lat, lng: p.lng }))
}

/**
 * The loop's own line as the route: the returned geometry and heights (BRouter's, through the
 * same gain rule as the receipt), distances summed as the app does. Heights missing anywhere
 * = none for the whole line, with the reason (routedProfile), never a 0 m stretch
 */
export function loopRouteData(loop: Pick<PlannedLoop, 'coordinates'>, courseName: string): RouteData {
  const coordinates = loop.coordinates.map((c) => [c[0], c[1]] as [number, number])
  const points: { distance: number; elevation: number | null; lat: number; lng: number }[] = []
  let d = 0
  for (let i = 0; i < loop.coordinates.length; i++) {
    if (i > 0) d += haversineDistance(coordinates[i - 1], coordinates[i])
    const ele = loop.coordinates[i][2]
    points.push({ distance: d, elevation: typeof ele === 'number' && Number.isFinite(ele) ? ele : null, lat: coordinates[i][1], lng: coordinates[i][0] })
  }
  const profile = routedProfile(points)
  return {
    coordinates,
    elevationData: profile.elevationData as ElevationPoint[],
    ...(profile.elevationMissing ? { elevationMissing: profile.elevationMissing } : {}),
    totalDistance: d,
    courseName,
    autoName: true,
    existingCoursePoints: [],
    // No road-class table comes with a loop: main roads read "not measured", never a guess
    roadStats: null,
    roadClasses: null,
    surface: null,
  }
}

/** [w, s, e, n] around every loop, for the map fit */
export function loopsBounds(loops: readonly Pick<PlannedLoop, 'coordinates'>[]): [number, number][] {
  let w = Infinity
  let s = Infinity
  let e = -Infinity
  let n = -Infinity
  for (const l of loops) {
    for (const c of l.coordinates) {
      if (c[0] < w) w = c[0]
      if (c[0] > e) e = c[0]
      if (c[1] < s) s = c[1]
      if (c[1] > n) n = c[1]
    }
  }
  return Number.isFinite(w) ? [[w, s], [e, n]] : []
}
