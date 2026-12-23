import type { ElevationPoint, RoadClassSegment, RoadStats, RouteData, SurfaceSegment } from '../types'
import { colAtPeak, colInnerPeaks, pointInsertIndex, sideOfClimb, type ClimbSide, type ColDetail, type LatLng } from './cols'
import { clipStretches, mergeRoadClasses, roadStatsFromClasses } from './road-classes'
import { climbsFor } from './climbs'
import { gainBetweenIndices, gainProfile, totalGain } from './elevation-gain'

/**
 * "Add as detour" on a col sheet: the extra km and D+ of riding over the summit, from one
 * routed segment. The summit goes in where "Route over the summit" puts it (the least
 * straight-line detour); only the legs next to it are routed (previous via > summit > next
 * via), and the stretch of the current route they replace is measured on the route itself.
 * Nothing here is estimated: no straight lines, no guessed side
 */

/** Routing calls one col sheet may make for its detour, retries included */
export const MAX_DETOUR_CALLS = 3

export interface DetourPlan {
  /** Where the summit via goes in the course (the index it is inserted at) */
  at: number
  /** The points to route: previous via, summit, next via (no next via after the finish) */
  legs: LatLng[]
  /** The replaced stretch of the current route, as sample indices (to = null: nothing replaced) */
  fromIdx: number
  toIdx: number | null
}

/** A routed detour, ready to show and to apply */
export interface ColDetour {
  plan: DetourPlan
  /** The routed legs, distances from their own start */
  segment: ElevationPoint[]
  segmentSurface: SurfaceSegment[] | null
  segmentRoadStats: RoadStats | null
  /** Road-class stretches of the legs, from their own start (null: older backend, OSRM, Valhalla) */
  segmentRoadClasses: RoadClassSegment[] | null
  /** Routed legs minus the replaced stretch */
  addedM: number
  addedGainM: number
  /** Debug only (data-route-source, ?debug=1): which BRouter served the legs, null when unknown */
  source?: 'self' | 'fallback' | null
  /** Debug only (data-route-ms, ?debug=1): the routing call's round trip, in ms */
  routeMs?: number | null
}

/** Squared distance, equirectangular: only compared, never shown */
function near2(a: LatLng, b: LatLng): number {
  const k = Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180))
  const dx = (a.lng - b.lng) * k
  const dy = a.lat - b.lat
  return dx * dx + dy * dy
}

/**
 * The route sample each via was routed through, in course order. The start is the first
 * sample and the finish the last (a loop's start and finish are the same place); the vias
 * between take the closest samples that keep the order (a route passing twice near a via
 * keeps the pass that fits the order)
 */
export function matchWaypoints(waypoints: readonly LatLng[], samples: readonly LatLng[]): number[] {
  const n = waypoints.length
  const m = samples.length
  if (n === 0 || m === 0) return []
  if (n === 1) return [0]
  const idx = new Array<number>(n).fill(0)
  idx[n - 1] = m - 1
  if (n === 2) return idx
  // cost_k(i) = d(k, i) + min over j <= i of cost_(k-1)(j); arg[k][i] = that best j for k's successor
  const args: Int32Array[] = []
  let prefix = new Float64Array(m) // best cost of the vias so far with the last one at <= i (none yet: 0)
  for (let k = 1; k < n - 1; k++) {
    const cost = new Float64Array(m)
    for (let i = 0; i < m; i++) cost[i] = near2(waypoints[k], samples[i]) + prefix[i]
    const arg = new Int32Array(m)
    const next = new Float64Array(m)
    let best = Infinity
    let bestAt = 0
    for (let i = 0; i < m; i++) {
      if (cost[i] < best) {
        best = cost[i]
        bestAt = i
      }
      next[i] = best
      arg[i] = bestAt
    }
    args.push(arg)
    prefix = next
  }
  // The last middle via at its best spot up to the finish, then back through the choices
  let at = m - 1
  for (let k = n - 2; k >= 1; k--) {
    at = args[k - 1][at]
    idx[k] = at
  }
  return idx
}

/** The detour's points and the stretch it replaces, or null without a routed line */
export function planDetour(waypoints: readonly LatLng[], summit: LatLng, samples: readonly ElevationPoint[]): DetourPlan | null {
  const n = waypoints.length
  if (n < 2 || samples.length < 2) return null
  const at = pointInsertIndex(waypoints, summit)
  if (at < 1) return null
  const idx = matchWaypoints(waypoints, samples)
  const prev = { lat: waypoints[at - 1].lat, lng: waypoints[at - 1].lng }
  const point = { lat: summit.lat, lng: summit.lng }
  if (at >= n) return { at, legs: [prev, point], fromIdx: idx[n - 1], toIdx: null }
  return { at, legs: [prev, point, { lat: waypoints[at].lat, lng: waypoints[at].lng }], fromIdx: idx[at - 1], toIdx: idx[at] }
}

/** Length and D+ of samples[from..to] (the difference of the line's cumulative climbing) */
export function spanStats(samples: readonly ElevationPoint[], from: number, to: number): { m: number; gainM: number } {
  if (to <= from) return { m: 0, gainM: 0 }
  return { m: samples[to].distance - samples[from].distance, gainM: gainBetweenIndices(samples, from, to) }
}

/**
 * The D+ a detour adds: the headline D+ (lib/elevation-gain) of the course with the legs
 * spliced in, minus today's. Built from the same elevations spliceDetour puts together, so
 * after Apply the route's D+ moves by exactly this figure
 */
function addedGainM(plan: DetourPlan, samples: readonly ElevationPoint[], segment: readonly ElevationPoint[]): number {
  const head = samples.slice(0, plan.fromIdx).map((p) => p.elevation)
  const tail = plan.toIdx === null ? [] : samples.slice(plan.toIdx + 1).map((p) => p.elevation)
  const next = totalGain([...head, ...segment.map((p) => p.elevation), ...tail])
  const cum = gainProfile(samples)
  return Math.round(next) - Math.round(cum[cum.length - 1])
}

/** The routed legs against the stretch they replace */
export function measureDetour(
  plan: DetourPlan,
  samples: readonly ElevationPoint[],
  routed: {
    elevationData: ElevationPoint[]
    surface?: SurfaceSegment[] | null
    roadStats?: RoadStats | null
    roadClasses?: RoadClassSegment[] | null
    source?: 'self' | 'fallback'
  },
  routeMs: number | null = null,
): ColDetour | null {
  const seg = routed.elevationData
  if (seg.length < 2) return null
  const legsM = seg[seg.length - 1].distance - seg[0].distance
  const replacedM = plan.toIdx === null ? 0 : spanStats(samples, plan.fromIdx, plan.toIdx).m
  return {
    plan,
    segment: seg,
    segmentSurface: routed.surface ?? null,
    segmentRoadStats: routed.roadStats ?? null,
    segmentRoadClasses: routed.roadClasses ?? null,
    addedM: legsM - replacedM,
    addedGainM: addedGainM(plan, samples, seg),
    source: routed.source ?? null,
    routeMs,
  }
}

const clipSurface = clipStretches<SurfaceSegment>

/**
 * The current route with the replaced stretch swapped for the routed legs: the line the
 * detour preview showed, without routing again. Surface and road-class stretches are spliced
 * by distance, and the main-roads km recomputed from the spliced stretches (the figure a
 * fresh route of the same vias shows). Without stretches on both sides, road-class km only
 * add up when nothing was replaced (a detour after the finish), else they're unknown (null)
 */
export function spliceDetour(
  samples: readonly ElevationPoint[],
  detour: ColDetour,
  surface: readonly SurfaceSegment[] | null | undefined,
  roadStats: RoadStats | null | undefined,
  roadClasses?: readonly RoadClassSegment[] | null,
): {
  elevationData: ElevationPoint[]
  coordinates: [number, number][]
  totalDistance: number
  surface: SurfaceSegment[] | null
  roadStats: RoadStats | null
  roadClasses: RoadClassSegment[] | null
} {
  const { plan, segment } = detour
  const from = plan.fromIdx
  const fromM = samples[from].distance
  const seg0 = segment[0].distance
  const segM = segment[segment.length - 1].distance - seg0
  const head = samples.slice(0, from)
  const mid = segment.map((p) => ({ ...p, distance: p.distance - seg0 + fromM }))
  let tail: ElevationPoint[] = []
  let shift = segM
  if (plan.toIdx !== null) {
    const toM = samples[plan.toIdx].distance
    shift = segM - (toM - fromM)
    tail = samples.slice(plan.toIdx + 1).map((p) => ({ ...p, distance: p.distance + shift }))
  }
  const elevationData = [...head, ...mid, ...tail]
  const endM = elevationData[elevationData.length - 1].distance

  const toM = plan.toIdx === null ? samples[samples.length - 1].distance : samples[plan.toIdx].distance
  let nextSurface: SurfaceSegment[] | null = null
  if (surface && surface.length > 0 && detour.segmentSurface && detour.segmentSurface.length > 0) {
    nextSurface = [
      ...clipSurface(surface, 0, fromM, 0),
      ...clipSurface(detour.segmentSurface, seg0, seg0 + segM, fromM - seg0),
      ...(plan.toIdx === null ? [] : clipSurface(surface, toM, Infinity, shift)),
    ]
  }

  let nextClasses: RoadClassSegment[] | null = null
  if (roadClasses && roadClasses.length > 0 && detour.segmentRoadClasses && detour.segmentRoadClasses.length > 0) {
    nextClasses = mergeRoadClasses([
      ...clipStretches(roadClasses, 0, fromM, 0),
      ...clipStretches(detour.segmentRoadClasses, seg0, seg0 + segM, fromM - seg0),
      ...(plan.toIdx === null ? [] : clipStretches(roadClasses, toM, Infinity, shift)),
    ])
  }

  let nextStats: RoadStats | null = roadStatsFromClasses(nextClasses)
  if (!nextStats && plan.toIdx === null && roadStats && detour.segmentRoadStats) {
    const a = roadStats.byClass
    const b = detour.segmentRoadStats.byClass
    nextStats = {
      mainKm: roadStats.mainKm + detour.segmentRoadStats.mainKm,
      totalKm: roadStats.totalKm + detour.segmentRoadStats.totalKm,
      byClass: { trunk: a.trunk + b.trunk, primary: a.primary + b.primary, secondary: a.secondary + b.secondary, other: a.other + b.other },
    }
  }

  return {
    elevationData,
    coordinates: elevationData.map((p) => [p.lng, p.lat]),
    totalDistance: endM,
    surface: nextSurface,
    roadStats: nextStats,
    roadClasses: nextClasses,
  }
}

/**
 * Apply: the line the course becomes with the summit via in, the routed legs spliced into
 * the current line (no second routing call), or null when the caller must route the new
 * course instead (routeOverSummit without a line):
 * - no route, or the line under the detour was redrawn since it was routed
 * - the legs came without road classes while the line has a main-roads figure: the splice
 *   can't carry it, and a fresh route shows "Checking…" then the new value rather than the
 *   figure going missing
 * `samples` is the line the detour was measured on; `elevationData` the store's current one
 */
export function detourApplyLine(
  samples: readonly ElevationPoint[],
  detour: ColDetour,
  route: RouteData | null,
  elevationData: readonly ElevationPoint[],
): RouteData | null {
  if (!route || elevationData !== samples) return null
  // Same course, same line: surface, road stats and classes go along
  const routed = route.elevationData === elevationData
  const spliced = spliceDetour(samples, detour, routed ? route.surface : null, routed ? route.roadStats : null, routed ? route.roadClasses : null)
  if (detourLosesMainRoads(route, spliced, routed)) return null
  return { ...route, ...spliced }
}

/** Whether splicing would drop a main-roads figure the routed line has */
export function detourLosesMainRoads(route: Pick<RouteData, 'roadStats'>, spliced: { roadStats: RoadStats | null }, routed: boolean): boolean {
  return routed && !!route.roadStats && !spliced.roadStats
}

/** "+12.4" / "−0.3" (a true minus sign): km with one decimal, never "-0.0" */
export function signedKm(metres: number): string {
  const v = Math.round(metres / 100) / 10
  return `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)}`
}

/** "+840" / "−15": whole metres, never "-0" */
export function signedM(metres: number): string {
  const v = Math.round(metres)
  return `${v < 0 ? '−' : '+'}${Math.abs(v)}`
}

/**
 * The key a routed detour is cached under: the course (every via, in order), how it's
 * routed, and the col. A moved via, another profile or a new zone is another detour
 */
export function detourKey(
  waypoints: readonly LatLng[],
  routing: { provider: string; profile: string; zones?: string },
  colId: string,
): string {
  const course = waypoints.map((w) => `${w.lat.toFixed(6)},${w.lng.toFixed(6)}`).join(';')
  return `${routing.provider}/${routing.profile}/${routing.zones ?? ''}|${course}|${colId}`
}

/** The side a routed detour climbs: a curated one, or none of them ("Not a listed side") */
export type DetourSide = ClimbSide

/**
 * Which curated side of the col the line climbs, read off the line itself: the climb whose top
 * is the col (the same 150 m / 40 m match as the climb names) and inside [fromIdx, toIdx] (the
 * routed legs), then sideOfClimb, the rule the climb cards use too. 'unlisted' only when that
 * climb matched the col and no curated side fits; null when the col has no curated sides or
 * no climb of the line tops out at it. Never a guess
 */
export function detourSide(line: readonly ElevationPoint[], col: ColDetail, fromIdx: number, toIdx: number): DetourSide | null {
  if (col.versants.length === 0 || line.length < 2) return null
  const data = line as ElevationPoint[]
  const base = climbsFor(data)
  const inner = colInnerPeaks(data, base, [col])
  const climbs = inner.size > 0 ? climbsFor(data, inner) : base
  for (const climb of climbs) {
    if (climb.peakIdx < fromIdx || climb.peakIdx > toIdx) continue
    const peak = data[climb.peakIdx]
    if (!peak || !colAtPeak(peak, [col])) continue
    return sideOfClimb(data, climb, col.versants)
  }
  return null
}
