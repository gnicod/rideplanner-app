import type { ElevationPoint } from '../types'
import { computeRouteStats } from './route-stats'
import { hasGainData } from './target-check'

/**
 * The export's `totals` for a whole course: the D+ on screen (computeRouteStats, the same
 * figure the roadbook prints), so the device's total ascent reads the same number. Undefined
 * without elevation data (no profile, or a flat 0 m line from a file without altitude): the
 * writer then leaves the ascent to the coordinates, which carry no altitude either, so the
 * FIT's total ascent stays invalid rather than 0
 */
export function routeFitTotals(elevationData: ElevationPoint[]): { ascent: number } | undefined {
  return hasGainData(elevationData) ? { ascent: computeRouteStats(elevationData).gain } : undefined
}

/**
 * [lng, lat, elevation] for the FIT export, so Garmin/Wahoo get the climb profile.
 * The elevation profile wins when it lines up point for point with the coordinates
 * (GPX/FIT imports keep [lng, lat] plus a separate profile); otherwise each coordinate's
 * own third value (routed lines carry one) is used. Mirrors backend withElevation
 */
export function coordsWithElevation(
  coords: readonly number[][],
  elevationData: readonly Pick<ElevationPoint, 'elevation'>[] | null | undefined,
): number[][] {
  // A flat 0 m profile is a file without altitude: no elevation rather than a 0 m course
  const aligned = elevationData != null && elevationData.length === coords.length && hasGainData(elevationData)
  return coords.map((c, i) => {
    const fromProfile = aligned ? elevationData[i]?.elevation : undefined
    const ele = typeof fromProfile === 'number' && Number.isFinite(fromProfile) ? fromProfile : c[2]
    return typeof ele === 'number' && Number.isFinite(ele) ? [c[0], c[1], ele] : [c[0], c[1]]
  })
}
