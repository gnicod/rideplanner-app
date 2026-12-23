/**
 * Crosswind exposure: how many km of the route face a strong wind from the side, where a
 * group has to ride in echelons and a solo rider gets pushed about.
 *
 * Echelon side convention: a wind from the right makes the echelon form on the LEFT (each
 * rider shelters on the left of the wheel ahead), and a wind from the left on the right.
 *
 * Pure: no store, no fetch. Checked with a node script.
 */
import type { ElevationPoint } from '../types'
import { bearingBetween } from '../utils/geo'
import { angleDelta, windAt, type WindSample } from './ride-time'
import { isStrongCrosswind, windAngle } from './wind-class'

export { CROSSWIND_MAX_ANGLE, CROSSWIND_MIN_ANGLE, CROSSWIND_MIN_KMH, windAngle } from './wind-class'

/** The road direction is taken over chunks this long, so a zig-zag in the track doesn't count */
const CHUNK_M = 100

/** True for a wind of at least CROSSWIND_MIN_KMH at 60–120° to the road (lib/wind-class) */
export function isCrosswind(travelBearing: number, wind: { speed: number; direction: number }): boolean {
  return isStrongCrosswind(windAngle(travelBearing, wind.direction), wind.speed)
}

/** Side of the road the echelon forms on: opposite the side the wind comes from */
export type EchelonSide = 'left' | 'right'

/**
 * Where the echelon forms for a wind from `windFrom` on a road heading `travelBearing`.
 * The signed angle is positive when the wind comes from the rider's right, and then the
 * riders shelter on the left
 */
export function echelonSide(travelBearing: number, windFrom: number): EchelonSide {
  return angleDelta(travelBearing, windFrom) > 0 ? 'left' : 'right'
}

export interface CrosswindSector {
  fromKm: number
  toKm: number
  side: EchelonSide
}

export interface CrosswindExposure {
  /**
   * Metres with a strong side wind: the sectors' total length, so the figure is exactly
   * what the wind strip draws (a bridged gap of up to SECTOR_GAP_M counts with its sector)
   */
  metres: number
  /** Stretches in route order; a gap under SECTOR_GAP_M on the same side is bridged */
  sectors: CrosswindSector[]
}

/** Same-side exposed stretches this close together read as one sector */
const SECTOR_GAP_M = 300

const NONE: CrosswindExposure = { metres: 0, sectors: [] }
const cache = new WeakMap<readonly ElevationPoint[], WeakMap<readonly WindSample[], CrosswindExposure>>()

/**
 * The route's strong-crosswind stretches, with the echelon side of each. The route is cut
 * into ~100 m chunks; each chunk takes its direction from end to end and the wind at its
 * middle. Empty without wind samples. Memoised per (profile, samples) pair
 */
export function crosswindExposure(data: readonly ElevationPoint[], wind: readonly WindSample[] | null | undefined): CrosswindExposure {
  if (!wind || wind.length === 0 || data.length < 2) return NONE
  let byWind = cache.get(data)
  const cached = byWind?.get(wind)
  if (cached !== undefined) return cached

  const samples = [...wind].sort((a, b) => a.distance - b.distance)
  // Sector bounds in metres while building
  const sectors: { from: number; to: number; side: EchelonSide }[] = []
  let start = 0
  for (let i = 1; i < data.length; i++) {
    const a = data[start]
    const b = data[i]
    const length = b.distance - a.distance
    if (length < CHUNK_M && i < data.length - 1) continue
    start = i
    if (length <= 0 || (a.lat === b.lat && a.lng === b.lng)) continue
    const w = windAt(samples, (a.distance + b.distance) / 2)
    if (!w) continue
    const bearing = bearingBetween(a.lat, a.lng, b.lat, b.lng)
    if (!isCrosswind(bearing, w)) continue
    const side = echelonSide(bearing, w.direction)
    const last = sectors[sectors.length - 1]
    if (last && last.side === side && a.distance - last.to <= SECTOR_GAP_M) last.to = b.distance
    else sectors.push({ from: a.distance, to: b.distance, side })
  }

  const result: CrosswindExposure = {
    metres: sectors.reduce((sum, s) => sum + s.to - s.from, 0),
    sectors: sectors.map((s) => ({ fromKm: s.from / 1000, toKm: s.to / 1000, side: s.side })),
  }
  if (!byWind) {
    byWind = new WeakMap()
    cache.set(data, byWind)
  }
  byWind.set(wind, result)
  return result
}

/** Metres of the route exposed to a strong crosswind. 0 without wind samples */
export function crosswindMetres(data: readonly ElevationPoint[], wind: readonly WindSample[] | null | undefined): number {
  return crosswindExposure(data, wind).metres
}

/** The crosswind sector at `distance` (metres along the route), or null outside them */
export function sectorAt(sectors: readonly CrosswindSector[], distance: number): CrosswindSector | null {
  const km = distance / 1000
  for (const s of sectors) {
    if (km < s.fromKm) return null
    if (km <= s.toKm) return s
  }
  return null
}
