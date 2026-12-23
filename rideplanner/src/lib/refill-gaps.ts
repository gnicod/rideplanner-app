import type { POI, POICategoryKey } from '../types'

/** OSM kinds where a rider can actually get water or food */
export const REFILL_KINDS = new Set([
  'drinking_water',
  'water_point',
  'fountain',
  'cafe',
  'bakery',
  'supermarket',
  'convenience',
])

/**
 * Categories searched for food refills (cafés, then bakeries and shops). "Find water" still
 * searches them (with food off the gaps name a café that would close one), but their pins and
 * the gap count only take them with "Food stops too"
 */
export const REFILL_FOOD_CATEGORIES: POICategoryKey[] = ['rest', 'food']

/** Water points are always usable: opening hours only apply to cafés and shops */
export const ALWAYS_OPEN_KINDS = new Set(['drinking_water', 'water_point', 'fountain'])

/** Categories whose POIs can be refills. All three must be searched for a complete answer */
export const REFILL_CATEGORIES: POICategoryKey[] = ['water', 'rest', 'food']

/**
 * A refill must be within this many metres of the route. 500 m is a couple of minutes'
 * detour, and matches the default POI search radius so every fetched POI can count
 */
export const REFILL_MAX_DISTANCE_M = 500

/** Stretches longer than this without a refill are flagged */
export const REFILL_GAP_THRESHOLD_M = 40000

/** Hot day threshold: riders drink about twice as much in the heat */
export const HOT_DAY_GAP_THRESHOLD_M = 25000

/** Gap threshold for the rider's hot day setting */
export function refillGapThreshold(hotDay: boolean): number {
  return hotDay ? HOT_DAY_GAP_THRESHOLD_M : REFILL_GAP_THRESHOLD_M
}

export interface RefillGap {
  startDist: number // metres along the route
  endDist: number
  length: number
}

export interface RefillGapResult {
  /** Stretches longer than the threshold, in route order */
  gaps: RefillGap[]
  /** Longest stretch between two refills (start and finish count), whatever its length */
  longest: RefillGap | null
}

interface RoutePoint {
  lat: number
  lng: number
  distance: number
}

/**
 * Whether a POI is a place to refill. POIs from the POI search carry an OSM `kind`.
 * Custom and legacy POIs (saved before `kind` existed) fall back to the category,
 * excluding the default names given to toilets and shelters.
 */
export function isRefillPoi(poi: Pick<POI, 'category' | 'name' | 'kind'>): boolean {
  if (poi.kind) return REFILL_KINDS.has(poi.kind)
  if (poi.category === 'food') return true
  if (poi.category === 'water') return poi.name !== 'Public Toilet'
  if (poi.category === 'rest') return poi.name !== 'Shelter'
  return false
}

/** Whether a refill never closes (fountains and water points). Legacy water POIs count too */
export function isAlwaysOpen(poi: Pick<POI, 'category' | 'kind'>): boolean {
  if (poi.kind) return ALWAYS_OPEN_KINDS.has(poi.kind)
  return poi.category === 'water'
}

/** A refill where the rider gets water (fountain, drinking water, water point), not food */
export function isWaterRefill(poi: Pick<POI, 'category' | 'name' | 'kind'>): boolean {
  return isRefillPoi(poi) && isAlwaysOpen(poi)
}

/** Distinct water places within the refill radius of the route */
export function countWaterRefills(passes: RefillPass[]): number {
  return new Set(passes.filter((p) => isWaterRefill(p.poi)).map((p) => p.poi.id)).size
}

/**
 * Which "no gap over N km" line the Refills list may show, so it never claims more than the
 * pins on the map: 'all' (water, cafés or shops all the way) with food stops on; 'water'
 * (the water stops for the FIT, the only refills counted with food off) with food off and
 * water found; null (no line: the no-water note says what is missing) with food off and no water
 */
export function noGapsLine(waterCount: number, foodStops: boolean): 'all' | 'water' | null {
  if (foodStops) return 'all'
  return waterCount > 0 ? 'water' : null
}

/**
 * What to say where the refill search hasn't run for this route (never "no refill data",
 * which reads as "there is none"): water not searched (no search, too narrow a search, or one
 * without water) -> "Water not checked yet"; water searched but cafés or shops not ->
 * "Cafés and shops not checked yet". Null for any other state
 */
export function notCheckedKey(refill: { status: string; missing?: readonly string[] }): 'rideSheet.waterNotChecked' | 'rideSheet.foodNotChecked' | null {
  if (refill.status === 'unchecked') return 'rideSheet.waterNotChecked'
  if (refill.status !== 'partial') return null
  return refill.missing?.includes('water') ? 'rideSheet.waterNotChecked' : 'rideSheet.foodNotChecked'
}

/** One pass of the route near a refill POI */
export interface RefillPass {
  poi: POI
  distance: number // metres along the current route
  /** Straight-line metres from the route at that pass (not a ridden detour) */
  offset?: number
}

/**
 * Distances along the route (metres) where a refill POI is within `maxDistance`.
 * POIs are projected onto the current route geometry rather than trusting their stored
 * `distanceAlongRoute`, so edits to the route never leave stale positions behind.
 * A POI passed twice (out-and-back, loops) yields one refill per pass.
 */
export function findRefillDistances(
  route: RoutePoint[],
  pois: POI[],
  maxDistance = REFILL_MAX_DISTANCE_M,
): number[] {
  return findRefillPasses(route, pois, maxDistance).map((p) => p.distance)
}

/** Same as findRefillDistances, keeping which POI each pass belongs to */
export function findRefillPasses(
  route: RoutePoint[],
  pois: POI[],
  maxDistance = REFILL_MAX_DISTANCE_M,
): RefillPass[] {
  const refills = pois.filter(isRefillPoi)
  if (route.length < 2 || refills.length === 0) return []

  // Local equirectangular projection in metres: accurate enough at a 500 m scale and
  // much cheaper than haversine inside an O(route × POIs) loop
  const lat0 = (route.reduce((acc, p) => acc + p.lat, 0) / route.length) * (Math.PI / 180)
  const kx = 111320 * Math.cos(lat0)
  const ky = 110540
  const xs = route.map((p) => p.lng * kx)
  const ys = route.map((p) => p.lat * ky)

  // Group segments into chunks with a bounding box so each POI skips most of a long
  // route in a few comparisons (a 200 km route can have 20k points)
  const CHUNK = 64
  const segCount = route.length - 1
  const chunkBoxes: number[][] = []
  for (let c = 0; c < segCount; c += CHUNK) {
    const end = Math.min(segCount, c + CHUNK)
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
    for (let i = c; i <= end; i++) {
      if (xs[i] < minX) minX = xs[i]
      if (xs[i] > maxX) maxX = xs[i]
      if (ys[i] < minY) minY = ys[i]
      if (ys[i] > maxY) maxY = ys[i]
    }
    chunkBoxes.push([minX - maxDistance, maxX + maxDistance, minY - maxDistance, maxY + maxDistance])
  }

  const result: RefillPass[] = []
  for (const poi of refills) {
    const px = poi.lng * kx
    const py = poi.lat * ky
    // Track the closest point of the current "pass" within range
    let passBestDist = Infinity
    let passBestAlong = 0
    let inPass = false

    for (let i = 0; i < segCount; i++) {
      if (i % CHUNK === 0) {
        const box = chunkBoxes[i / CHUNK]
        if (px < box[0] || px > box[1] || py < box[2] || py > box[3]) {
          // Whole chunk is out of range: close any open pass and jump ahead
          if (inPass) {
            result.push({ poi, distance: passBestAlong, offset: passBestDist })
            inPass = false
            passBestDist = Infinity
          }
          i += CHUNK - 1
          continue
        }
      }
      const ax = xs[i], ay = ys[i], bx = xs[i + 1], by = ys[i + 1]
      let d = Infinity
      let t = 0
      // Cheap bounding-box reject before the projection
      if (
        px >= Math.min(ax, bx) - maxDistance && px <= Math.max(ax, bx) + maxDistance &&
        py >= Math.min(ay, by) - maxDistance && py <= Math.max(ay, by) + maxDistance
      ) {
        const dx = bx - ax
        const dy = by - ay
        const len2 = dx * dx + dy * dy
        t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0
        d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
      }

      if (d <= maxDistance) {
        if (!inPass || d < passBestDist) {
          passBestDist = d
          passBestAlong = route[i].distance + t * (route[i + 1].distance - route[i].distance)
        }
        inPass = true
      } else if (inPass) {
        result.push({ poi, distance: passBestAlong, offset: passBestDist })
        inPass = false
        passBestDist = Infinity
      }
    }
    if (inPass) result.push({ poi, distance: passBestAlong, offset: passBestDist })
  }

  return result.sort((a, b) => a.distance - b.distance)
}

/**
 * Split the route into stretches between refills. Start and finish always count as
 * refills. Returns the stretches longer than `threshold` and the longest one overall.
 */
export function computeRefillGaps(
  refillDistances: number[],
  totalDistance: number,
  threshold = REFILL_GAP_THRESHOLD_M,
): RefillGapResult {
  if (!(totalDistance > 0)) return { gaps: [], longest: null }

  const stops = [
    0,
    ...refillDistances.filter((d) => d > 0 && d < totalDistance),
    totalDistance,
  ].sort((a, b) => a - b)

  const gaps: RefillGap[] = []
  let longest: RefillGap | null = null
  for (let i = 0; i < stops.length - 1; i++) {
    const length = stops[i + 1] - stops[i]
    if (length <= 0) continue
    const gap = { startDist: stops[i], endDist: stops[i + 1], length }
    if (!longest || length > longest.length) longest = gap
    if (length > threshold) gaps.push(gap)
  }
  return { gaps, longest }
}

/** Convenience wrapper: refill gaps for a route profile and a POI list */
export function getRefillGaps(
  route: RoutePoint[],
  pois: POI[],
  threshold = REFILL_GAP_THRESHOLD_M,
): RefillGapResult {
  if (route.length < 2) return { gaps: [], longest: null }
  const total = route[route.length - 1].distance
  return computeRefillGaps(findRefillDistances(route, pois), total, threshold)
}

// ── Opening hours at the rider's ETA ─────────────────────────────────────────

export type HoursState = 'open' | 'closed' | 'unknown'

export interface HoursVerdict {
  state: HoursState
  /** Next opening when closed, null if none within a week */
  opensAt?: Date | null
  /** Closing time when open, null if it stays open for the next 24 h */
  closesAt?: Date | null
  /** The raw OSM tag couldn't be checked (parse error or parser not loaded) */
  unverified?: boolean
  /** The hours parser is still loading: the verdict comes in a moment */
  pending?: boolean
}

/** A café or shop the rider passes while it's closed */
export interface ClosedRefill {
  poi: POI
  distance: number
  eta: Date
  opensAt: Date | null
}

/**
 * Whether a stop can be used when the rider gets there:
 * - a Date: open, closes then ("till 19:00", within 24 h)
 * - 'open': open, no closing in the next 24 h
 * - 'always': a water point, no hours apply
 * - null: hours unknown (no tag, unparsable, parser loading, or no ETA). Never shown as open
 */
export type StopHours = Date | 'open' | 'always' | null

/** A place the rider can refill: open at the ETA or with unknown hours */
export interface RefillStop {
  at: number // metres along the route
  name: string
  category: POICategoryKey
  /** Straight-line metres from the route at that pass (not a detour: the way there isn't routed) */
  offset?: number
  openUntil: StopHours
  /** The raw OSM opening_hours tag, when the place has one ("24/7" on a fountain) */
  hours?: string
  /** The rider's ETA there, when the hours were checked at it ("open at 14:20") */
  eta?: Date | null
}

export interface RefillHoursResult extends RefillGapResult {
  /** Closed shops inside a flagged gap or the longest stretch: they would have split it */
  closed: ClosedRefill[]
  /** Refills counted as open although their hours are unknown (distinct POIs) */
  unknownCount: number
  /** Where the rider can refill (route order): open or unknown hours */
  stops: RefillStop[]
  /** Every café or shop closed at the ETA (route order), for "skipped Café X, closed at 14:20" */
  skipped: ClosedRefill[]
}

/**
 * Refill gaps once opening hours are applied. A café or shop that is closed at the
 * rider's ETA does not count as a refill. Unknown hours count as open (most small
 * shops have no hours in OSM) but are counted so the UI can flag them. Water points
 * are always open. Pure: the ETA and the hours check are injected.
 * `passedBy`: the cafés and shops the rider rides past, for the closed ones ("Closed when you
 * pass", "skipped Boulangerie du Pont, closed at 14:20"). Defaults to `passes`. With Food stops
 * on, the gaps count only the cafés the FIT keeps (`passes`, R37), but a closed shop the rider
 * passes is still named, kept in the file or not
 */
export function computeRefillGapsAtEta(
  passes: RefillPass[],
  totalDistance: number,
  threshold: number,
  etaAt: (distance: number) => Date | null,
  hoursAt: (poi: POI, at: Date) => HoursVerdict,
  passedBy: readonly RefillPass[] = passes,
): RefillHoursResult {
  const stops: RefillStop[] = []
  const closed: ClosedRefill[] = []
  const unknown = new Set<string>()
  const stop = (pass: RefillPass, openUntil: StopHours, eta: Date | null = null): RefillStop =>
    ({ at: pass.distance, name: pass.poi.name, category: pass.poi.category, offset: pass.offset, openUntil, eta, hours: pass.poi.openingHours })

  const counted = new Set(passes)
  for (const pass of passedBy) {
    if (counted.has(pass) || isAlwaysOpen(pass.poi)) continue
    const eta = etaAt(pass.distance)
    const verdict: HoursVerdict = eta ? hoursAt(pass.poi, eta) : { state: 'unknown' }
    if (eta && verdict.state === 'closed') closed.push({ poi: pass.poi, distance: pass.distance, eta, opensAt: verdict.opensAt ?? null })
  }
  for (const pass of passes) {
    if (isAlwaysOpen(pass.poi)) {
      stops.push(stop(pass, 'always'))
      continue
    }
    const eta = etaAt(pass.distance)
    const verdict: HoursVerdict = eta ? hoursAt(pass.poi, eta) : { state: 'unknown' }
    if (eta && verdict.state === 'closed') {
      closed.push({ poi: pass.poi, distance: pass.distance, eta, opensAt: verdict.opensAt ?? null })
      continue
    }
    if (verdict.state === 'unknown') {
      unknown.add(pass.poi.id)
      stops.push(stop(pass, null, eta))
    } else {
      stops.push(stop(pass, verdict.closesAt ?? 'open', eta))
    }
  }

  const result = computeRefillGaps(stops.map((s) => s.at), totalDistance, threshold)
  const stretches = result.longest ? [...result.gaps, result.longest] : result.gaps
  closed.sort((a, b) => a.distance - b.distance)
  const inStretch = closed.filter((c) => stretches.some((g) => c.distance > g.startDist && c.distance < g.endDist))
  return { ...result, closed: inStretch, unknownCount: unknown.size, stops, skipped: closed }
}
