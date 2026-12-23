// The route the 3D world rides after a turn (free ride turns, leaving a planned route): the
// points ridden so far, exactly as they were, up to the junction, then the new road from it with
// terrain heights (as a free ride's), eased onto the height at the junction. The world splices its
// road at the same point (world-scene swapAhead); the recorder reads positions from these points,
// so a ride's file follows the road actually taken.

import type { ElevationPoint, SurfaceSegment } from '../../types'
import { densifyLine, DEM_STEP_M, measureLine, type TileFetcher } from '../dem-elevation'
import { markDemPoints } from '../dem-profile'
import { haversineDistance } from '../geo'
import { pathDistances } from './turns'
import type { Walk } from './walk'

/** A point of the ridden route this close to the junction is the junction */
const SNAP_M = 0.5
/** A height step at the junction (the plan's heights against the terrain's) is eased over this */
const EASE_M = 300

export interface SwapPoints {
  points: ElevationPoint[]
  /** The junction's index in `points`: everything before it is the ridden route's */
  junctionIdx: number
}

/** The route's points up to `atM` metres, the last one AT the junction (`at`, lng/lat) */
export function cutAt(points: readonly ElevationPoint[], atM: number, at: readonly [number, number]): ElevationPoint[] {
  const out: ElevationPoint[] = []
  let i = 0
  while (i < points.length && points[i].distance < atM - SNAP_M) out.push(points[i++])
  const prev = out[out.length - 1]
  const next = points[Math.min(i, points.length - 1)]
  let elevation = next.elevation
  if (prev && next.distance > prev.distance) {
    const t = Math.max(0, Math.min(1, (atM - prev.distance) / (next.distance - prev.distance)))
    elevation = prev.elevation + t * (next.elevation - prev.elevation)
  }
  out.push({ distance: atM, elevation, lng: at[0], lat: at[1] })
  return out
}

/** The walk from its point at `fromM` metres (a junction is one of its points) */
export function walkFrom(walk: Walk, fromM: number): { lng: number[]; lat: number[] } {
  const d = pathDistances(walk)
  let best = 0
  for (let i = 0; i < d.length; i++) if (Math.abs(d[i] - fromM) < Math.abs(d[best] - fromM)) best = i
  return { lng: walk.lng.slice(best), lat: walk.lat.slice(best) }
}

/**
 * The ridden route up to the junction at `atM` (route metres) and the new road `tail` (starting at
 * the junction) with terrain heights. Null when the heights did not load or the tail is empty
 */
export async function joinTail(
  ridden: readonly ElevationPoint[],
  atM: number,
  tail: { lng: number[]; lat: number[] },
  { dem, signal }: { dem: TileFetcher; signal?: AbortSignal },
): Promise<SwapPoints | null> {
  if (tail.lng.length < 2 || ridden.length < 2) return null
  const head = cutAt(ridden, atM, [tail.lng[0], tail.lat[0]])
  const line = tail.lng.map((lng, i) => [lng, tail.lat[i]] as [number, number])
  const { coords } = densifyLine(line, DEM_STEP_M)
  const h = await measureLine(coords, dem, { signal })
  if (!h.ok) return null
  const join = head[head.length - 1]
  const step = join.elevation - h.elevations[0]
  const out: ElevationPoint[] = []
  let d = 0
  for (let i = 1; i < coords.length; i++) {
    d += haversineDistance(coords[i - 1], coords[i])
    const t = Math.min(1, d / EASE_M)
    out.push({ distance: atM + d, elevation: h.elevations[i] + step * (1 - t * t * (3 - 2 * t)), lng: coords[i][0], lat: coords[i][1] })
  }
  if (!out.length) return null
  // The new road's heights are the terrain's (no steepest-500 m figure on them, lib/dem-profile)
  markDemPoints(out)
  return { points: [...head, ...out], junctionIdx: head.length - 1 }
}

/** The surface after a swap: the ridden route's up to `atM`, then the new road's (its own metres from the junction) */
export function joinSurface(ridden: readonly SurfaceSegment[] | null, atM: number, tail: readonly SurfaceSegment[]): SurfaceSegment[] {
  const out: SurfaceSegment[] = []
  for (const s of ridden ?? []) {
    if (s.startDistance >= atM) break
    out.push({ ...s, endDistance: Math.min(s.endDistance, atM) })
  }
  for (const s of tail) out.push({ ...s, startDistance: s.startDistance + atM, endDistance: s.endDistance + atM })
  return out
}
