import type { ElevationPoint } from '../types'
import { gainProfile } from './elevation-gain'

export interface RouteStats {
  /** Route length in metres */
  distance: number
  /** Total climbing (D+) in metres, rounded */
  gain: number
}

const EMPTY: RouteStats = { distance: 0, gain: 0 }
const cache = new WeakMap<ElevationPoint[], RouteStats>()

/**
 * Single source of truth for the headline route numbers (distance and D+).
 * Distance is the last profile point; D+ is the climbing with the 5 m dead band
 * (lib/elevation-gain), so noise in the elevation data doesn't add metres. Memoised per
 * array so it is safe as a Zustand selector.
 */
export function computeRouteStats(elevationData: ElevationPoint[]): RouteStats {
  if (elevationData.length === 0) return EMPTY
  const cached = cache.get(elevationData)
  if (cached) return cached

  const cum = gainProfile(elevationData)
  const gain = cum[cum.length - 1]
  const stats = {
    distance: elevationData[elevationData.length - 1].distance,
    gain: Math.round(gain),
  }
  cache.set(elevationData, stats)
  return stats
}

/** "Main roads" figures for display: whole km and share of the route in % */
export function mainRoadShare(stats: { mainKm: number; totalKm: number }): { km: number; pct: number } {
  const pct = stats.totalKm > 0 ? Math.round((stats.mainKm / stats.totalKm) * 100) : 0
  return { km: Math.round(stats.mainKm), pct }
}
