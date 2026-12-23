import type { ElevationMissing, ElevationPoint, RouteData } from '../types'

export type { ElevationMissing }

/**
 * The longest stretch (m) without a height that a file may have: a few missing points are
 * bridged in a straight line between their neighbours, a longer gap could hide a climb
 */
export const MAX_BRIDGE_M = 200

/**
 * The app's profile keeps a number per point. A line without elevation keeps its distances
 * (the chart's km axis, notes, refills) with this flat placeholder, which hasGainData reads
 * as "no data" and every figure shows as "—". It is never a height: RouteData.elevationMissing
 * says why it is there
 */
export const NO_ELEVATION_M = 0

export interface ResolvedHeights {
  /** One height per point, or null when the line has no usable elevation */
  elevations: number[] | null
  missing: Exclude<ElevationMissing, 'lookup'> | null
}

const known = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v)

/**
 * The heights of an imported line, from the file's own values (null where a point has none).
 * Short gaps (<= MAX_BRIDGE_M, at the ends too) are bridged; anything longer, or no height at
 * all, gives no elevation and says why. A file whose heights are all exactly 0 m wrote
 * placeholders, not a sea-level route
 */
export function resolveHeights(distances: readonly number[], raw: readonly (number | null | undefined)[]): ResolvedHeights {
  const n = Math.min(distances.length, raw.length)
  const idx: number[] = []
  for (let i = 0; i < n; i++) if (known(raw[i])) idx.push(i)
  if (idx.length === 0 || idx.every((i) => raw[i] === 0)) return { elevations: null, missing: 'file' }

  const first = idx[0]
  const last = idx[idx.length - 1]
  if (distances[first] - distances[0] > MAX_BRIDGE_M) return { elevations: null, missing: 'partial' }
  if (distances[n - 1] - distances[last] > MAX_BRIDGE_M) return { elevations: null, missing: 'partial' }
  for (let k = 1; k < idx.length; k++) {
    const a = idx[k - 1]
    const b = idx[k]
    if (b - a > 1 && distances[b] - distances[a] > MAX_BRIDGE_M) return { elevations: null, missing: 'partial' }
  }

  const elevations = new Array<number>(n)
  for (let i = 0; i < first; i++) elevations[i] = raw[first] as number
  for (let i = last + 1; i < n; i++) elevations[i] = raw[last] as number
  for (let k = 0; k < idx.length; k++) {
    const a = idx[k]
    elevations[a] = raw[a] as number
    const b = idx[k + 1]
    if (b === undefined || b - a <= 1) continue
    const span = distances[b] - distances[a]
    for (let i = a + 1; i < b; i++) {
      const t = span > 0 ? (distances[i] - distances[a]) / span : 0
      elevations[i] = (raw[a] as number) + t * ((raw[b] as number) - (raw[a] as number))
    }
  }
  return { elevations, missing: null }
}

/** The fields an imported file adds to its RouteData */
export interface FileElevation {
  /** Whether the file's own heights give the profile (false: a flat placeholder, see elevationMissing) */
  hasElevation: boolean
  elevationMissing?: ElevationMissing
}

/**
 * A routed answer's profile. The backend sends null heights when its elevation lookup failed
 * (never a 0 m stretch): then the whole line has no elevation, never part of it
 */
export function routedProfile(
  points: readonly { distance: number; elevation: number | null; lat: number; lng: number }[],
): Pick<RouteData, 'elevationData' | 'elevationMissing'> {
  const missing = points.some((p) => !known(p.elevation))
  if (!missing) return { elevationData: points as ElevationPoint[] }
  return {
    elevationData: points.map(({ distance, lat, lng }) => ({ distance, elevation: NO_ELEVATION_M, lat, lng })),
    elevationMissing: 'lookup',
  }
}

/**
 * The i18n keys for a profile without elevation: what is missing, and what the rider can do
 * about it (null: nothing to suggest, e.g. a saved route that was stored without heights).
 * `print`: the roadbook sheet, where the hint can't point at a button
 */
export function noElevationText(missing: ElevationMissing | undefined, { print = false }: { print?: boolean } = {}): { title: string; hint: string | null } {
  if (missing === 'file') return { title: 'elevation.noElevationFile', hint: 'elevation.noElevationFileHint' }
  if (missing === 'partial') return { title: 'elevation.noElevationPartial', hint: 'elevation.noElevationPartialHint' }
  // On paper there is no Retry button: the rider goes back to the planner first
  if (missing === 'lookup') return { title: 'elevation.noElevationLookup', hint: print ? 'elevation.noElevationLookupPrintHint' : 'elevation.noElevationLookupHint' }
  return { title: 'elevation.noElevation', hint: null }
}
