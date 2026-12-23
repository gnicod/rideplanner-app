/**
 * The one ride-time model: the "Time" stat, the ETA on the profile, shop hours at the ETA
 * and the wind markers all read it, so they can't disagree.
 *
 * Power balance on each profile segment, ridden at a share of FTP (the effort preset,
 * 75% by default) with the position's CdA (hoods 0.32 m² by default):
 *   P = Crr·m·g·v + m·g·gradient·v + 0.5·ρ·CdA·va·|va|·v
 * where va = v + headwind is the air speed (a tailwind makes it smaller, even negative).
 * Descents free-roll, but never slower than pedalling on the flat.
 *
 * Pure: no store, no fetch. Checked with a node script (flat, climb, descent, wind).
 */
import type { ElevationPoint } from '../types'
import { bearingBetween } from '../utils/geo'
import { relationForFactor, type WindRelation } from './wind-class'
import { BIKE_MASS, CRR, DEFAULT_EFFORT, DEFAULT_POSITION, DEFAULT_RIDER, EFFORT_FTP_FRACTION, G, MAX_SPEED_MS, MIN_SPEED_MS, POSITION_CDA, RHO, speedAtPower, type Effort, type Position, type Rider } from '../../packages/terrae-cycling/physics'

// The power model and the rider presets live in the world engine since E8d (lib/world-engine/bike-physics.ts)
export { BIKE_MASS, CRR, DEFAULT_EFFORT, DEFAULT_POSITION, DEFAULT_RIDER, EFFORT_FTP_FRACTION, EFFORTS, G, MAX_SPEED_MS, POSITION_CDA, POSITIONS, powerAt, speedAtPower } from '../../packages/terrae-cycling/physics'
export type { Effort, Position, Rider }

const DESCENT_GRADIENT = -0.005
/** Open-Meteo gives wind at 10 m. Near the ground (rider height, hedges) it is weaker */
export const WIND_HEIGHT_FACTOR = 0.7
/** About 3 minutes of stops (lights, junctions) per 50 km, spread along the route */
/** Stop allowance in the planner ETA (cafés, lights): 3 min per 50 km. Indoor estimates leave it out */
export const STOP_SECONDS_PER_M = 180 / 50_000

/** What the model needs from a wind sample (a WindPoint fits) */
export interface WindSample {
  /** Metres along the route */
  distance: number
  /** km/h at 10 m */
  speed: number
  /** Degrees the wind blows FROM (meteorological) */
  direction: number
}

/**
 * Rider from the profile, with defaults for a missing or zero FTP/weight, at the given
 * effort and position (tempo on the hoods when not given)
 */
export function riderFrom(
  user: { ftpW?: number | null; ftpWkg?: number | null; weightKg?: number | null } | null | undefined,
  preset?: { effort?: Effort; position?: Position },
): Rider {
  const weightKg = user?.weightKg && user.weightKg > 0 ? user.weightKg : DEFAULT_RIDER.weightKg
  const ftpWkg = user?.ftpWkg && user.ftpWkg > 0
    ? user.ftpWkg
    : user?.ftpW && user.ftpW > 0
      ? user.ftpW / weightKg
      : DEFAULT_RIDER.ftpWkg
  const ftpFraction = EFFORT_FTP_FRACTION[preset?.effort ?? DEFAULT_EFFORT] ?? DEFAULT_RIDER.ftpFraction
  const cda = POSITION_CDA[preset?.position ?? DEFAULT_POSITION] ?? DEFAULT_RIDER.cda
  return { ftpWkg, weightKg, ftpFraction, cda }
}

/** Free-roll terminal speed on a descent: gravity against rolling + aero, with wind */
function freewheelSpeed(totalMass: number, gradient: number, headwind: number, cda: number): number {
  const net = Math.abs(gradient) - CRR
  if (net <= 0) return MIN_SPEED_MS
  // (v + w)·|v + w| = 2·m·g·net / (ρ·CdA), and v + w > 0 here
  return Math.max(MIN_SPEED_MS, Math.sqrt((2 * totalMass * G * net) / (RHO * cda)) - headwind)
}

/** Speed (m/s) on one segment of `gradient` with a headwind component (m/s) */
export function segmentSpeed(rider: Rider, gradient: number, headwind = 0): number {
  const totalMass = rider.weightKg + BIKE_MASS
  const power = rider.ftpWkg * rider.weightKg * rider.ftpFraction
  if (gradient < DESCENT_GRADIENT) {
    const flat = speedAtPower(power, totalMass * G * CRR, headwind, rider.cda)
    return Math.min(MAX_SPEED_MS, Math.max(flat, freewheelSpeed(totalMass, gradient, headwind, rider.cda)))
  }
  return Math.min(MAX_SPEED_MS, speedAtPower(power, totalMass * G * (gradient + CRR), headwind, rider.cda))
}

/** Shortest signed turn from a to b, in degrees (-180..180) */
export function angleDelta(a: number, b: number): number {
  return ((b - a + 540) % 360) - 180
}

/**
 * Wind at `distance` (metres along the route), interpolated between the samples. Speed is
 * linear and direction takes the shorter way round. Before the first or after the last
 * sample it holds the nearest one. Null without samples
 */
export function windAt(samples: readonly WindSample[] | null | undefined, distance: number): { speed: number; direction: number } | null {
  if (!samples || samples.length === 0) return null
  const first = samples[0]
  const last = samples[samples.length - 1]
  if (distance <= first.distance) return { speed: first.speed, direction: first.direction }
  if (distance >= last.distance) return { speed: last.speed, direction: last.direction }
  let i = 1
  while (i < samples.length - 1 && samples[i].distance < distance) i++
  const a = samples[i - 1]
  const b = samples[i]
  const span = b.distance - a.distance
  const t = span > 0 ? (distance - a.distance) / span : 0
  return {
    speed: a.speed + (b.speed - a.speed) * t,
    direction: (a.direction + angleDelta(a.direction, b.direction) * t + 360) % 360,
  }
}

/** +1 = straight into the wind, -1 = wind straight behind. `windFrom` is meteorological */
export function headwindFactor(travelBearing: number, windFrom: number): number {
  return Math.cos((angleDelta(windFrom, travelBearing) * Math.PI) / 180)
}

export type { WindRelation }

/** Head / tail / cross from a headwind factor: the shared 60–120° rule (lib/wind-class) */
export function windRelation(factor: number): WindRelation {
  return relationForFactor(factor)
}

/** Sorted copy of the samples, or null when there are none */
function sortedSamples(wind: readonly WindSample[] | null | undefined): WindSample[] | null {
  if (!wind || wind.length === 0) return null
  return [...wind].sort((a, b) => a.distance - b.distance)
}

/**
 * Cumulative seconds from the start at each profile point (same indexes as `data`),
 * including the stop allowance. Without wind samples the air is still
 */
export function rideTimes(
  data: readonly ElevationPoint[],
  rider: Rider,
  wind?: readonly WindSample[] | null,
): number[] {
  const times = new Array<number>(data.length).fill(0)
  const samples = sortedSamples(wind)
  for (let i = 1; i < data.length; i++) {
    const prev = data[i - 1]
    const curr = data[i]
    const distM = curr.distance - prev.distance
    if (distM <= 0) { times[i] = times[i - 1]; continue }

    let headwind = 0
    if (samples) {
      const w = windAt(samples, (prev.distance + curr.distance) / 2)
      if (w && w.speed > 0) {
        const bearing = bearingBetween(prev.lat, prev.lng, curr.lat, curr.lng)
        headwind = (w.speed / 3.6) * WIND_HEIGHT_FACTOR * headwindFactor(bearing, w.direction)
      }
    }
    const gradient = (curr.elevation - prev.elevation) / distM
    times[i] = times[i - 1] + distM / segmentSpeed(rider, gradient, headwind) + distM * STOP_SECONDS_PER_M
  }
  return times
}

/**
 * Seconds to reach `distance` (metres along the route), interpolated between profile
 * points. Null when the profile is empty or `times` doesn't match it
 */
export function secondsAtDistance(data: readonly ElevationPoint[], times: readonly number[], distance: number): number | null {
  if (data.length < 2 || times.length !== data.length) return null
  if (distance <= data[0].distance) return 0
  const last = data.length - 1
  if (distance >= data[last].distance) return times[last]
  let lo = 0
  let hi = last
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (data[mid].distance <= distance) lo = mid
    else hi = mid
  }
  const span = data[hi].distance - data[lo].distance
  const t = span > 0 ? (distance - data[lo].distance) / span : 0
  return times[lo] + t * (times[hi] - times[lo])
}

/**
 * Direction of travel at `distance`, over about ±`halfWindow` metres so a zig-zag in the
 * track doesn't flip the head/tail label. Null without a profile
 */
export function bearingAtDistance(data: readonly ElevationPoint[], distance: number, halfWindow = 150): number | null {
  if (data.length < 2) return null
  let a = 0
  while (a < data.length - 1 && data[a + 1].distance <= distance - halfWindow) a++
  let b = a
  while (b < data.length - 1 && data[b].distance < distance + halfWindow) b++
  if (a === b) a = Math.max(0, b - 1)
  const p = data[a]
  const q = data[b]
  if (p.lat === q.lat && p.lng === q.lng) return null
  return bearingBetween(p.lat, p.lng, q.lat, q.lng)
}

export interface WindFeel {
  relation: WindRelation
  /** Wind speed at 10 m, km/h, as the forecast gives it */
  speed: number
  /** +1 head, -1 tail */
  factor: number
}

/** The wind the rider faces at `distance`, or null without wind samples */
export function windFeelAt(
  data: readonly ElevationPoint[],
  wind: readonly WindSample[] | null | undefined,
  distance: number,
): WindFeel | null {
  const w = windAt(sortedSamples(wind), distance)
  const bearing = bearingAtDistance(data, distance)
  if (!w || bearing === null) return null
  const factor = headwindFactor(bearing, w.direction)
  return { relation: windRelation(factor), speed: w.speed, factor }
}

export interface RideEstimate {
  /** Total time in seconds, stops included */
  seconds: number
  /** Sustained power in watts */
  avgPowerW: number
}

/** Whole-route estimate, the last value of rideTimes */
export function estimateRideTime(
  data: readonly ElevationPoint[],
  rider: Rider,
  wind?: readonly WindSample[] | null,
): RideEstimate {
  if (data.length < 2) return { seconds: 0, avgPowerW: 0 }
  const times = rideTimes(data, rider, wind)
  return {
    seconds: Math.round(times[times.length - 1]),
    avgPowerW: Math.round(rider.ftpWkg * rider.weightKg * rider.ftpFraction),
  }
}

/**
 * Riding seconds from profile point `from` to `to` (indexes into `data`), still air and no
 * stop allowance: the climb strip's "est." time. Same speed model as rideTimes (segmentSpeed),
 * nothing else. 0 for an empty or reversed range
 */
export function stretchSeconds(data: readonly ElevationPoint[], from: number, to: number, rider: Rider): number {
  let seconds = 0
  const end = Math.min(to, data.length - 1)
  for (let i = Math.max(1, from + 1); i <= end; i++) {
    const distM = data[i].distance - data[i - 1].distance
    if (distM <= 0) continue
    seconds += distM / segmentSpeed(rider, (data[i].elevation - data[i - 1].elevation) / distM)
  }
  return Math.round(seconds)
}

/** "5h 04m", or "42m" under an hour. Empty for zero */
export function formatDuration(seconds: number): string {
  if (seconds <= 0) return ''
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  if (h > 0) return `${h}h ${m.toString().padStart(2, '0')}m`
  return `${m}m`
}
