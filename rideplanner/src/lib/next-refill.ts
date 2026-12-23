import type { ClosedRefill, RefillGap, RefillStop } from './refill-gaps'
import { formatClock } from './ride-eta'

/**
 * A refill closer than this ahead is where the rider already is: the line looks past it,
 * so scrubbing onto a fountain says where the next one is, not "+0 km"
 */
export const NEXT_REFILL_MIN_AHEAD_M = 200

/** The rider's position counts as "on the route" within this distance of the line */
export const ON_ROUTE_MAX_M = 200

/**
 * What the rider needs to know about water from a point on the route:
 * - `refill`: the next refill, `ahead` metres away
 * - `finish`: no refill before the finish, which is `ahead` metres away (and within the threshold)
 * - `gap`: a stretch over the threshold, from `gap.startDist` (the point itself, or the next refill)
 */
export type NextRefill =
  | { kind: 'refill'; at: number; ahead: number }
  | { kind: 'finish'; at: number; ahead: number }
  | { kind: 'gap'; gap: RefillGap }

/**
 * The next refill after `from` (metres along the route), or the first stretch ahead that is
 * longer than `threshold`. `stops` are the refills the rider can use (open at the ETA), in
 * metres along the route or as RefillStops; the finish always counts as one. `lookAhead`:
 * - 'next': the stretch the rider is in and the one after the next refill (on the road:
 *   "fill up at km 58, then 46 km dry")
 * - 'route': every stretch to the finish (from the start: the first problem on the ride)
 * Null past the finish or on an empty route. Pure
 */
export function nextRefillFrom(
  stops: ReadonlyArray<number | Pick<RefillStop, 'at'>>,
  total: number,
  from: number,
  threshold: number,
  lookAhead: 'next' | 'route' = 'next',
): NextRefill | null {
  if (!(total > 0)) return null
  const pos = Math.max(0, Math.min(from, total))
  if (total - pos <= NEXT_REFILL_MIN_AHEAD_M) return null

  const chain = [
    ...stops.map((s) => (typeof s === 'number' ? s : s.at)).filter((d) => d > pos + NEXT_REFILL_MIN_AHEAD_M && d < total).sort((a, b) => a - b),
    total,
  ]
  const limit = lookAhead === 'route' ? chain.length : Math.min(2, chain.length)
  let start = pos
  for (let i = 0; i < limit; i++) {
    const end = chain[i]
    if (end - start > threshold) return { kind: 'gap', gap: { startDist: start, endDist: end, length: end - start } }
    start = end
  }
  const at = chain[0]
  return at >= total ? { kind: 'finish', at: total, ahead: total - pos } : { kind: 'refill', at, ahead: at - pos }
}

interface RoutePoint {
  lat: number
  lng: number
  distance: number
}

/**
 * Metres along the route of the point closest to (lat, lng), or null when the position is
 * more than `maxOff` metres from the line. Local equirectangular projection, like the
 * refill search: plenty at a few hundred metres. Pure
 */
export function locateOnRoute(route: RoutePoint[], lat: number, lng: number, maxOff = ON_ROUTE_MAX_M): number | null {
  if (route.length < 2) return null
  const kx = 111320 * Math.cos(lat * (Math.PI / 180))
  const ky = 110540
  const px = lng * kx
  const py = lat * ky
  let best = Infinity
  let along: number | null = null
  for (let i = 0; i < route.length - 1; i++) {
    const a = route[i]
    const b = route[i + 1]
    const ax = a.lng * kx, ay = a.lat * ky, bx = b.lng * kx, by = b.lat * ky
    // Cheap reject: the segment's box, grown by the best distance so far (and maxOff)
    const r = Math.min(best, maxOff)
    if (px < Math.min(ax, bx) - r || px > Math.max(ax, bx) + r || py < Math.min(ay, by) - r || py > Math.max(ay, by) + r) continue
    const dx = bx - ax
    const dy = by - ay
    const len2 = dx * dx + dy * dy
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0
    const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
    if (d < best && d <= maxOff) {
      best = d
      along = a.distance + t * (b.distance - a.distance)
    }
  }
  return along
}

/**
 * The stop the line points at (`next.at` of a 'refill'). Several places at the same spot
 * (a fountain beside a café): the one the rider can count on first, a water point, then a
 * place open at the ETA, then unknown hours
 */
export function refillStopAt(stops: readonly RefillStop[], at: number): RefillStop | null {
  const rank = (s: RefillStop) => (s.openUntil === 'always' ? 0 : s.openUntil === null ? 2 : 1)
  let best: RefillStop | null = null
  for (const s of stops) {
    if (Math.abs(s.at - at) > 1) continue
    if (!best || rank(s) < rank(best)) best = s
  }
  return best
}

export type StopStatusKind = 'allDay' | 'open' | 'until' | 'unknown'

/** A stop closing this soon after the rider's ETA gets the warning colour */
export const CLOSING_SOON_MS = 30 * 60 * 1000

export interface StopStatus {
  kind: StopStatusKind
  /** Closing time ("19:00"), for 'until' */
  time?: string
  /** The rider's ETA there ("14:20"), when the hours were checked at it */
  eta?: string
  /** Closes within CLOSING_SOON_MS of the ETA */
  soon?: boolean
}

/**
 * OSM says the place never closes: opening_hours "24/7" (spaces ignored). The only hours a
 * water point shows: we don't read any other tag as "always"
 */
export function isAllDay(hours: string | undefined): boolean {
  return !!hours && hours.replace(/\s+/g, '') === '24/7'
}

/**
 * What the status slot says: "open 24 h" (a water point OSM tags 24/7), "open at 14:20",
 * "open at 14:20 · till 19:00", or `unknown` (never "open" without data, and a water point
 * with no hours tag is unknown, not "always": we count it as a refill, we don't claim it).
 * Unknown shows nothing on screen (stopStatusText null)
 */
export function stopStatus(stop: Pick<RefillStop, 'openUntil' | 'eta' | 'hours'>): StopStatus {
  const h = stop.openUntil
  if (h === 'always') return isAllDay(stop.hours) ? { kind: 'allDay' } : { kind: 'unknown' }
  if (h === null) return { kind: 'unknown' }
  const eta = stop.eta ? formatClock(stop.eta) : undefined
  if (h === 'open') return { kind: 'open', eta }
  const soon = stop.eta ? h.getTime() - stop.eta.getTime() <= CLOSING_SOON_MS : false
  return { kind: 'until', time: formatClock(h), eta, soon }
}

type T = (k: string, o?: Record<string, unknown>) => string

/**
 * The short status for the line: "open 24 h", "open at 14:20 · till 19:00". Hours show only
 * when known (Camille's ruling, R34): unknown hours give null, the line shows no status
 */
export function stopStatusText(t: T, stop: Pick<RefillStop, 'openUntil' | 'eta' | 'hours'>): string | null {
  const s = stopStatus(stop)
  if (s.kind === 'unknown') return null
  const key = s.eta && (s.kind === 'open' || s.kind === 'until') ? `${s.kind}At` : s.kind
  return t(`rideSheet.stopStatus.${key}`, { time: s.time, eta: s.eta })
}

/**
 * The café or shop the line looked past because it's closed at the ETA: the first one
 * ahead of `from`, before the stop the line points at (`to`: the refill, or the finish).
 * Null when there's none in between
 */
export function skippedBefore(skipped: readonly ClosedRefill[], from: number, to: number): ClosedRefill | null {
  let best: ClosedRefill | null = null
  for (const c of skipped) {
    if (c.distance <= from + NEXT_REFILL_MIN_AHEAD_M || c.distance >= to) continue
    if (!best || c.distance < best.distance) best = c
  }
  return best
}

/** "skipped Café X, closed at 14:20" (the ETA there) */
export function skippedText(t: T, c: ClosedRefill): string {
  return t('rideSheet.skippedClosed', { name: c.poi.name, time: formatClock(c.eta) })
}

/**
 * A stop where the rider gets water (fountain, drinking water, water point): the water
 * places are the always-open stops (isAlwaysOpen, the same rule as isWaterRefill). A café or
 * a shop is a refill, never called "water"
 */
export function isWaterStop(stop: Pick<RefillStop, 'openUntil'>): boolean {
  return stop.openUntil === 'always'
}

/**
 * "Next water km 5.7" or "Next refill km 9.1, 3 km ahead": the word follows what the stop is.
 * The km ahead is along the route, and left out when counted from the start (the same km)
 */
export function nextStopText(t: T, next: { at: number; ahead: number }, stop: Pick<RefillStop, 'openUntil'>): string {
  const what = isWaterStop(stop) ? 'nextWater' : 'nextRefill'
  return t(`rideSheet.${what}${countedFromStart(next) ? 'At' : ''}`, { at: formatRefillKm(next.at), km: formatRefillKm(next.ahead) })
}

/**
 * The names the backend gives a water place with no name tag (poi-classifier DEFAULT_NAMES:
 * drinking_water, water_point and fountain all read "Water Point"). Keep in sync
 */
const UNNAMED_WATER = new Set(['Water Point'])

/**
 * The place's name for the line: its OSM name, or plain "Water" for a water place OSM
 * doesn't name (never the backend's "Water Point" filler)
 */
export function stopPlaceName(t: T, stop: Pick<RefillStop, 'openUntil' | 'name'>): string {
  const name = stop.name?.trim() ?? ''
  if (isWaterStop(stop) && (name === '' || UNNAMED_WATER.has(name))) return t('rideSheet.waterPlace')
  return name
}

/** "Next water:" or "Next refill:", before the stop's name on the peek line */
export function stopKindLabel(t: T, stop: Pick<RefillStop, 'openUntil'>): string {
  return t(isWaterStop(stop) ? 'rideSheet.nextWaterLabel' : 'rideSheet.nextRefillLabel')
}

/** The whole line as a sentence, for screen readers: "Next refill km 58, 14 km ahead: Café du Pont, open until 19:00" */
export function nextStopLabel(t: T, next: { at: number; ahead: number }, stop: RefillStop): string {
  const s = stopStatus(stop)
  const what = nextStopText(t, next, stop)
  const name = stopPlaceName(t, stop)
  // Unknown hours: no status clause, as on screen
  if (s.kind === 'unknown') return t('rideSheet.stopLabelNoStatus', { what, name })
  return t('rideSheet.stopLabel', { what, name, status: t(`rideSheet.stopStatusLong.${s.kind}`, { time: s.time }) })
}

/** Km for the peek line: one decimal under 10 km ("5.7"), whole km above ("58") */
export function formatRefillKm(metres: number): string {
  const km = metres / 1000
  return km < 9.95 ? km.toFixed(1) : String(Math.round(km))
}

/**
 * Counted from the start, the km ahead is the km itself: say it once ("km 12", not
 * "km 12, 12 km ahead")
 */
export function countedFromStart(next: { at: number; ahead: number }): boolean {
  return Math.abs(next.at - next.ahead) < 1
}

/**
 * "Next water km 58, 14 km ahead", "No water for 46 km after km 58", or the finish. The km
 * ahead is along the route, never written "+14" (that reads as a detour)
 */
export function nextRefillText(t: (k: string, o?: Record<string, unknown>) => string, next: NextRefill) {
  if (next.kind === 'gap') {
    return t('rideSheet.noWaterFor', { km: Math.round(next.gap.length / 1000), at: formatRefillKm(next.gap.startDist) })
  }
  const vars = { at: formatRefillKm(next.at), km: formatRefillKm(next.ahead) }
  const fromStart = countedFromStart(next)
  if (next.kind === 'finish') return t(fromStart ? 'rideSheet.noWaterToFinishAt' : 'rideSheet.noWaterToFinish', vars)
  return t(fromStart ? 'rideSheet.nextWaterAt' : 'rideSheet.nextWater', vars)
}

/** Closer than this, the refill is on the route: no distance shown */
export const OFF_ROUTE_SHOWN_M = 100

/**
 * "0.3 km from the route, straight line": how far the refill is from the line, measured as
 * the crow flies (the way there isn't routed, so never a detour). Null when on the route
 */
export function offRouteText(t: T, off: number | undefined): string | null {
  if (off === undefined || !Number.isFinite(off) || off < OFF_ROUTE_SHOWN_M) return null
  return t('rideSheet.offRoute', { km: (off / 1000).toFixed(1) })
}
