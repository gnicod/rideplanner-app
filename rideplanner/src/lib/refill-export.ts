import type { POI } from '../types'
import { haversineDistance } from './geo'
import { computeRefillGaps, findRefillPasses, isWaterRefill, REFILL_GAP_THRESHOLD_M, type RefillGap, type RefillPass } from './refill-gaps'

/** A refill this close to a POI already in the export is the same place: keep one */
export const REFILL_DEDUPE_M = 25

interface RoutePoint {
  lat: number
  lng: number
  distance: number
}

/** Food course points sit at least this far apart along the route */
export const FOOD_SPACING_M = 15000

/** Water stops this close along the route are one place (a village's fountains): keep one */
export const WATER_MERGE_M = 500

/** Kept water course points sit at least this far apart along the route */
export const WATER_SPACING_M = 2000

export interface RefillExportOptions {
  /** "Food stops too": cafés and shops go in as well, spaced FOOD_SPACING_M apart */
  food?: boolean
  /**
   * The flagged-gap threshold (refillGapThreshold: 40 km, 25 km on a hot day). With `food`,
   * the spacing prefers the café or shop that closes a stretch longer than this
   */
  threshold?: number
  /** Route length, metres: the finish ends the last stretch (refillPlan reads it off the route) */
  total?: number
}

/** What the refill search found near the route, and what of it goes in the FIT */
export interface RefillPlan {
  /** The course points, route order: clustered water, and spaced food with `food` */
  points: POI[]
  /** Distinct water places within the refill radius (what the search found) */
  waterFound: number
  /** Water course points in `points` */
  waterKept: number
  /** Distinct cafés and shops within the refill radius */
  foodFound: number
  /** Food course points in `points` (0 without `food`) */
  foodKept: number
}

/**
 * The one source for refill counts: the popover, the phone Refills list, the Export row and
 * the FIT summary all read this, so "12 water stops in the FIT (95 found)" is the same pair
 * everywhere. One course point per place at its first pass on the current route. Water is
 * clustered (see clusterWaterStops); food only with `food`, spaced (see spaceFoodStops).
 * Places already in `selected` (same id, or within REFILL_DEDUPE_M) are left out so the
 * device doesn't show the same fountain twice. The FIT type follows the category (water ->
 * water, café and shops -> food) and the backend cuts the name to the 15-byte field
 */
export function refillPlan(route: RoutePoint[], pois: POI[], selected: POI[] = [], options: RefillExportOptions = {}): RefillPlan {
  const total = options.total ?? (route.length > 0 ? route[route.length - 1].distance : 0)
  return refillPlanFromPasses(findRefillPasses(route, pois), selected, { ...options, total })
}

/** refillPlan from passes already found on the current route (findRefillPasses) */
export function refillPlanFromPasses(passes: readonly RefillPass[], selected: POI[] = [], options: RefillExportOptions = {}): RefillPlan {
  const ids = new Set(selected.map((p) => p.id))
  const seen = new Set<string>()
  const waterIds = new Set<string>()
  const foodIds = new Set<string>()
  const water: FoodCandidate[] = []
  const food: FoodCandidate[] = []
  for (const { poi, distance, offset } of passes) {
    const isWater = isWaterRefill(poi)
    if (isWater) waterIds.add(poi.id)
    else foodIds.add(poi.id)
    if (seen.has(poi.id) || ids.has(poi.id)) continue
    seen.add(poi.id)
    const near = selected.some((p) => haversineDistance([p.lng, p.lat], [poi.lng, poi.lat]) < REFILL_DEDUPE_M)
    if (near) continue
    // Placed at its pass on this line, with the straight-line metres from it at that pass
    const placed = {
      poi: { ...poi, distanceAlongRoute: distance, distanceFromRoute: offset !== undefined ? Math.round(offset) : poi.distanceFromRoute },
      offset: offset ?? Infinity,
    }
    if (isWater) water.push(placed)
    else food.push(placed)
  }
  const keptWater = clusterWaterStops(water)
  let keptFood: POI[] = []
  if (options.food) {
    // The stretches the FIT's water (and the rider's picked refills) leaves over the threshold:
    // in each spacing window, the café or shop that closes one of them wins
    const threshold = options.threshold ?? REFILL_GAP_THRESHOLD_M
    const waterAt = [...keptWater.map((p) => p.distanceAlongRoute), ...passes.filter((p) => ids.has(p.poi.id)).map((p) => p.distance)]
    const gaps = options.total ? computeRefillGaps(waterAt, options.total, threshold).gaps : []
    keptFood = spaceFoodStops(food, FOOD_SPACING_M, (c) => closesGap(c.poi.distanceAlongRoute, gaps, threshold))
  }
  return {
    points: [...keptWater, ...keptFood].sort((a, b) => a.distanceAlongRoute - b.distanceAlongRoute),
    waterFound: waterIds.size,
    waterKept: keptWater.length,
    foodFound: foodIds.size,
    foodKept: keptFood.length,
  }
}

type T = (key: string, options?: Record<string, unknown>) => string

/**
 * The plan in words, one line per kind: "12 water stops in the FIT (95 found)" and, with food
 * stops on, "42 cafés or shops found · 2 in the FIT". `inFit`: the refills go in the file (the
 * Export toggle on), else "for the FIT". A kind the search found none of has no line (the
 * no-water note says it), and the found count never stands alone as if it were the export
 */
export function refillPlanLines(t: T, plan: RefillPlan, food: boolean, inFit: boolean): string[] {
  const suffix = inFit ? 'InFit' : 'ForFit'
  const lines: string[] = []
  if (plan.waterFound > 0) lines.push(t(`refill.water${suffix}`, { count: plan.waterKept, found: plan.waterFound }))
  if (food && plan.foodFound > 0) lines.push(t(`refill.food${suffix}`, { count: plan.foodFound, kept: plan.foodKept }))
  return lines
}

/**
 * Whether a stop at `d` metres closes one of the flagged `gaps`: it lies inside it and both
 * stretches either side of it are at most `threshold` (cafeClosingGap's rule)
 */
export function closesGap(d: number, gaps: readonly RefillGap[], threshold: number): boolean {
  return gaps.some((g) => d > g.startDist && d < g.endDist && Math.max(d - g.startDist, g.endDist - d) <= threshold)
}

/**
 * The passes the refill gaps count: only what the FIT carries, so a "6 km gap" never leans
 * on 63 fountains when the file has 5. Water: the plan's clustered water course points, plus
 * the refills the rider picked (`selected`: they go in the file as their own points, which is
 * why the plan leaves them out). Cafés and shops count only with Food stops on (`food`), and
 * then only the spaced ones the plan keeps (R37: a café that didn't make it into the file
 * never closes a gap). Off, the FIT carries none (R36; cafeClosingGap names the café
 * instead). Build `plan` with the same `food` option. Every pass of a kept place counts (an
 * out-and-back passes the fountain twice)
 */
export function fitRefillPasses(passes: readonly RefillPass[], plan: RefillPlan, selected: readonly POI[], options: { food: boolean }): RefillPass[] {
  const kept = new Set([
    ...plan.points.filter((p) => options.food || isWaterRefill(p)).map((p) => p.id),
    ...selected.map((p) => p.id),
  ])
  return passes.filter((p) => kept.has(p.poi.id))
}

/**
 * With Food stops off: the café or shop (open at the ETA) that would close the flagged
 * `longest` stretch, if one does. "Closes" = both stretches either side of it are at most
 * `threshold`; among those, the one nearest the middle. Its pass (metres along the route, and
 * whether it is a café or a shop), or null (no flagged stretch, or no single café closes it).
 * `open`: false for a place closed when the rider passes
 */
export function cafeClosingGap(
  passes: readonly RefillPass[],
  longest: { startDist: number; endDist: number; length: number } | null,
  threshold: number,
  open: (pass: RefillPass) => boolean = () => true,
): { at: number; cafe: boolean } | null {
  if (!longest || longest.length <= threshold) return null
  let best: RefillPass | null = null
  let bestSpan = Infinity
  for (const pass of passes) {
    if (isWaterRefill(pass.poi)) continue
    const d = pass.distance
    if (d <= longest.startDist || d >= longest.endDist) continue
    const span = Math.max(d - longest.startDist, longest.endDist - d)
    if (span > threshold || span >= bestSpan || !open(pass)) continue
    best = pass
    bestSpan = span
  }
  return best ? { at: best.distance, cafe: best.poi.kind === 'cafe' || (!best.poi.kind && best.poi.category === 'rest') } : null
}

/** The course points of refillPlan alone */
export function refillCoursePois(route: RoutePoint[], pois: POI[], selected: POI[] = [], options: RefillExportOptions = {}): POI[] {
  return refillPlan(route, pois, selected, options).points
}

/**
 * Water course points a rider can use, not every fountain in OSM. Sorted by km along the
 * route: stops within `merge` metres of the first stop of a group are one place (a village
 * with six fountains), and the one nearest the route is kept (the earlier one on a tie).
 * Then the kept places are spaced `spacing` metres apart with the same window as the food
 * stops (spaceFoodStops), again keeping the one nearest the route in each window
 */
export function clusterWaterStops(candidates: FoodCandidate[], merge = WATER_MERGE_M, spacing = WATER_SPACING_M): POI[] {
  const sorted = [...candidates].sort((a, b) => a.poi.distanceAlongRoute - b.poi.distanceAlongRoute)
  const groups: FoodCandidate[] = []
  let i = 0
  while (i < sorted.length) {
    const start = sorted[i].poi.distanceAlongRoute
    let best = sorted[i]
    let j = i + 1
    for (; j < sorted.length && sorted[j].poi.distanceAlongRoute - start <= merge; j++) {
      if (sorted[j].offset < best.offset) best = sorted[j]
    }
    groups.push(best)
    i = j
  }
  return spaceFoodStops(groups, spacing)
}

export interface FoodCandidate {
  /** With `distanceAlongRoute` set to its pass on the current route */
  poi: POI
  /** Straight-line metres from the route */
  offset: number
}

/**
 * At most one food stop per stretch, each at least `spacing` metres after the previous one.
 * Walking along the route: the first stop still allowed opens a window of `spacing` metres,
 * and in that window the stop `preferred` says (refillPlan: one that closes a flagged water
 * gap) wins, then the one nearest to the route, then the earlier one. The next window opens
 * at the first stop `spacing` after the kept one. So two kept stops are never closer than
 * `spacing`, and every `spacing` window with a café or shop past that point gives one
 */
export function spaceFoodStops(candidates: FoodCandidate[], spacing = FOOD_SPACING_M, preferred: (c: FoodCandidate) => boolean = () => false): POI[] {
  const sorted = [...candidates].sort((a, b) => a.poi.distanceAlongRoute - b.poi.distanceAlongRoute)
  const out: POI[] = []
  let last = -Infinity
  let i = 0
  while (i < sorted.length) {
    // First stop far enough from the last kept one
    while (i < sorted.length && sorted[i].poi.distanceAlongRoute < last + spacing) i++
    if (i >= sorted.length) break
    const windowEnd = sorted[i].poi.distanceAlongRoute + spacing
    let best = sorted[i]
    let bestPreferred = preferred(best)
    for (let j = i + 1; j < sorted.length && sorted[j].poi.distanceAlongRoute < windowEnd; j++) {
      const p = preferred(sorted[j])
      if ((p && !bestPreferred) || (p === bestPreferred && sorted[j].offset < best.offset)) {
        best = sorted[j]
        bestPreferred = p
      }
    }
    out.push(best.poi)
    last = best.poi.distanceAlongRoute
  }
  return out
}

/** What a list of refill course points holds: water places, and the rest (food) */
export function refillCounts(points: POI[]): { water: number; food: number } {
  const water = points.filter((p) => isWaterRefill(p)).length
  return { water, food: points.length - water }
}

/** Rides longer than this (seconds) take their refills to the device by default */
export const REFILLS_ON_AFTER_S = 4 * 3600

/** Routes longer than this (metres) look for refills as soon as Export opens */
export const AUTO_CHECK_OVER_M = 80000

/** "Include refills" before the rider touches it: on for rides over four hours */
export function includeRefillsByDefault(ridingSeconds: number): boolean {
  return ridingSeconds > REFILLS_ON_AFTER_S
}

/**
 * Whether opening Export should run the refill search itself: a long route never checked
 * (or only partly). The caller runs it once per open, so a failed search is never retried
 * in a loop (anonymous place searches are throttled)
 */
export function shouldAutoCheckRefills(distanceM: number, status: string, checking: boolean): boolean {
  return !checking && distanceM > AUTO_CHECK_OVER_M && (status === 'unchecked' || status === 'partial')
}
