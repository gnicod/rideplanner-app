import { currentOwner } from '../access'
// Ride recording (spec B8, C1, C2): a 1 Hz track while a REAL power source is connected
// (a trainer or a power meter), never from the simulated slider, never backwards. Pauses
// stop the moving clock and leave a gap, never interpolated. Pure: the session feeds it
// one tick a second and saves `ride` to IndexedDB (ride-store.ts) at least every 10 s.

import type { RideSample } from '../../../backend/src/shared/ride-sample'
export { coveredClimbs, movingTimeAt, type ClimbRange, type RideSample } from '../../../backend/src/shared/ride-sample'

export interface RideRecord {
  owner?: string
  trainer?: boolean
  /** The owner stays on the device. Only the workout review and race flag sync. */
  coach?: { owner: string; race: boolean; workout?: import('./adaptive-coach').WorkoutReview }
  id: string
  activityTitle?: string
  /** The route geometry this ride follows (routeKey) */
  routeKey: string
  /** Local map for single-world rides. */
  worldId?: string
  startedAt: number
  updatedAt: number
  status: 'active' | 'done'
  /** Difficulty (0..1) the ride was ridden at; below 1 it never counts as Best or Last (B3) */
  difficulty: number
  /** Set when "Hold watts" was used */
  erg: boolean
  samples: RideSample[]
  /** Account upload (C4): queued until it goes through, done with the account's id */
  upload?: 'queued' | 'done'
  accountId?: string
  /** The saved route this ride followed, when there is one */
  routeId?: string | null
  /** Route distances where the rider marked a lap (a controller button): laps in the FIT file */
  marks?: number[]
}

export interface TickInput {
  now: number
  dist: number
  lat: number
  lon: number
  ele: number
  speed: number
  /** null: no real reading right now (lost) */
  w: number | null
  rpm?: number
  bpm?: number
  /** World paused (manual or auto) */
  paused: boolean
}

/** Two manual laps closer than this are one press too many */
export const LAP_MIN_M = 20

export function activityTitle(workoutName?: string, routeName?: string) {
  const title = workoutName?.trim() || routeName?.trim()
  return title ? Array.from(title).slice(0, 128).join('') : undefined
}

export class Recorder {
  ride: RideRecord
  private lastTickAt: number | null = null
  private dirty = false

  constructor(ride: RideRecord) {
    this.ride = ride
  }

  static start(routeKey: string, now: number, difficulty: number): Recorder {
    return new Recorder({ owner: currentOwner(), id: `ride-${now}-${Math.random().toString(36).slice(2, 7)}`, routeKey, startedAt: now, updatedAt: now, status: 'active', difficulty, erg: false, samples: [] })
  }

  get movingS(): number {
    const s = this.ride.samples
    return s.length ? s[s.length - 1].mt : 0
  }

  /** One tick (about 1 Hz). Paused ticks record nothing and add no moving time */
  tick(i: TickInput): RideSample | null {
    const prevAt = this.lastTickAt
    this.lastTickAt = i.now
    if (i.paused) return null
    const s = this.ride.samples
    // Moving time grows by the real gap between ticks, at most 2 s (a frozen tab is a gap, not riding)
    const dt = prevAt === null || s.length === 0 ? 0 : Math.min(2, Math.max(0, (i.now - prevAt) / 1000))
    const sample: RideSample = { ts: i.now, mt: Math.round(((s.length ? s[s.length - 1].mt : 0) + dt) * 1000) / 1000, dist: i.dist, lat: i.lat, lon: i.lon, ele: i.ele, speed: i.speed }
    if (i.w !== null) sample.w = Math.round(i.w)
    if (i.rpm !== undefined) sample.rpm = Math.round(i.rpm)
    if (i.bpm !== undefined) sample.bpm = Math.round(i.bpm)
    s.push(sample)
    this.ride.updatedAt = i.now
    this.dirty = true
    return sample
  }

  /** A manual lap here; none before the first sample or within LAP_MIN_M of the last one */
  mark(): number | null {
    const s = this.ride.samples
    if (!s.length) return null
    const dist = s[s.length - 1].dist
    const marks = this.ride.marks ?? []
    const prev = marks.length ? marks[marks.length - 1] : s[0].dist
    if (dist - prev < LAP_MIN_M) return null
    this.ride.marks = [...marks, dist]
    this.dirty = true
    return dist
  }

  /** A pause or reload ended: the next tick starts a new run without counting the gap */
  breakRun(): void {
    this.lastTickAt = null
  }

  takeDirty(): boolean {
    const d = this.dirty
    this.dirty = false
    return d
  }
}

/** Auto-pause rule (spec C2, Léa must-fix 1) */
export const AUTO_PAUSE_S = 10
export const AUTO_PAUSE_MAX_KMH = 1
export const COAST_GRADE_PCT = -2

/**
 * Counts the seconds of "stopped": speed about 0 AND 0 W, and never on a descent steeper than
 * −2 % where coasting at 0 W is normal (B6). Returns true when the ride should pause itself
 */
export class AutoPause {
  private since: number | null = null
  push(speedKmh: number, watts: number | null, gradePct: number, now: number): boolean {
    const stopped = speedKmh <= AUTO_PAUSE_MAX_KMH && (watts ?? 0) <= 0 && gradePct >= COAST_GRADE_PCT
    if (!stopped) {
      this.since = null
      return false
    }
    if (this.since === null) this.since = now
    return now - this.since >= AUTO_PAUSE_S * 1000
  }
  reset(): void {
    this.since = null
  }
}

/** A stable key for the route geometry (no account route id needed) */
export function routeKey(points: ReadonlyArray<{ lat: number; lng: number; distance: number }>): string {
  if (points.length === 0) return 'empty'
  let h = 2166136261
  const step = Math.max(1, Math.floor(points.length / 64))
  for (let i = 0; i < points.length; i += step) {
    const s = `${points[i].lat.toFixed(5)},${points[i].lng.toFixed(5)}`
    for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 16777619)
  }
  const last = points[points.length - 1]
  return `${points.length}:${Math.round(last.distance)}:${(h >>> 0).toString(36)}`
}

/** Position on the route at a distance (linear between points) */
export function positionAt(points: ReadonlyArray<{ lat: number; lng: number; distance: number; elevation: number }>, d: number): { lat: number; lon: number; ele: number } {
  if (points.length === 0) return { lat: 0, lon: 0, ele: 0 }
  if (d <= points[0].distance) return { lat: points[0].lat, lon: points[0].lng, ele: points[0].elevation }
  let lo = 0
  let hi = points.length - 1
  if (d >= points[hi].distance) return { lat: points[hi].lat, lon: points[hi].lng, ele: points[hi].elevation }
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (points[mid].distance <= d) lo = mid
    else hi = mid
  }
  const a = points[lo]
  const b = points[hi]
  const t = b.distance > a.distance ? (d - a.distance) / (b.distance - a.distance) : 0
  return { lat: a.lat + (b.lat - a.lat) * t, lon: a.lng + (b.lng - a.lng) * t, ele: a.elevation + (b.elevation - a.elevation) * t }
}
