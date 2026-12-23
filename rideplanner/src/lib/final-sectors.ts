import type { POI, POICategoryKey, SurfaceSegment } from '../types'
import type { ClimbName } from './cols'
import { climbMax500 } from './climb-time'
import { kmBlocks, maxGradient, MAX_GRAD_LONG_MIN_SECTION, MAX_GRAD_LONG_RUN, type DetectedClimb } from './climbs'
import { haversineDistance } from './geo'
import { isDemProfile } from './dem-profile'

// Final-20 km sectors as FIT course points: the finish briefing a DS gives in the car,
// on the rider's head unit. Pure: the export dialog feeds it the profile and the climbs
// (useRouteClimbs) and appends the result next to the refills.
// No corner or danger detection on purpose: the rider's own notes cover that.

/** The window the sectors cover, metres before the finish */
export const FINAL_SECTORS_WINDOW_M = 20_000
/** Routes shorter than this don't get the option: the "final 20 km" would be most of it */
export const FINAL_SECTORS_MIN_ROUTE_M = 25_000
/** Km-to-go markers, each named with the gradient of the km that follows it */
export const FINAL_SECTOR_MARKERS_KM = [20, 10, 5, 3, 2] as const
/** A sector point this close to a POI already in the export is the same spot: keep the POI */
export const FINAL_SECTOR_DEDUPE_M = 25
/** A km marker closer than this to another sector point is dropped */
const SECTOR_MERGE_M = 50
/** Name prefix of the in-window steepest 500 m (the climb's own is "Max500") */
export const WINDOW_MAX_PREFIX = 'Win500'
/** The summit point is dropped this close to the finish: the end of the course says it */
const TOP_AT_FINISH_M = 50
/** The summit point's gradient covers the last this-many metres of the climb */
const TOP_GRAD_RUN = 1000
/** A major climb is at least this long... */
export const MAJOR_CLIMB_MIN_M = 3000
/** ...or climbs at least this much (D+, metres) */
export const MAJOR_CLIMB_MIN_GAIN = 150

export interface SectorSample {
  distance: number
  elevation: number
  lat: number
  lng: number
}

type SectorKind = 'fr' | 'steepest' | 'top' | 'cobbles' | 'climb' | 'rise' | 'km'

/** Placement order: km markers go last, so they can give way to the others */
const PRIORITY: Record<SectorKind, number> = { fr: 6, steepest: 5, top: 4, cobbles: 3, climb: 2, rise: 1, km: 0 }

/** A cobbled stretch shorter than this is not worth a line (tagging noise, a crossing) */
export const COBBLES_MIN_M = 100
/** Cobbled segments closer than this are one stretch */
const COBBLES_JOIN_M = 100
/** At most this many "Cobbles" course points: the longest stretches; the others stay screen facts */
export const COBBLES_MAX_POINTS = 3
/** Name prefix of a cobbled stretch's course point ("Cobbles KM6.2") */
export const COBBLES_PREFIX = 'Cobbles'

const CATEGORY: Record<SectorKind, POICategoryKey> = {
  // FIT sprint (15): a flag on Garmin, the natural icon for the flamme rouge
  fr: 'sprint',
  // FIT generic (0): the others are information, not hazards or summits
  steepest: 'generic',
  top: 'generic',
  // A surface fact, not a danger: generic too
  cobbles: 'generic',
  climb: 'generic',
  rise: 'generic',
  km: 'generic',
}

interface Candidate {
  kind: SectorKind
  id: string
  name: string
  distance: number
}

/** A climb long or big enough to decide a finish (Léa's rule): >= 3 km or >= 150 m D+ */
export const isMajorClimb = (c: DetectedClimb) => c.climbDist >= MAJOR_CLIMB_MIN_M || c.gain >= MAJOR_CLIMB_MIN_GAIN

export interface FinalClimbs {
  /** The last major climb whose top is inside the final 20 km */
  major: DetectedClimb | null
  /** The last smaller climb ending in the window after it (a finish rise), foot in the window */
  rise: DetectedClimb | null
}

/**
 * The climbs the sectors describe: the last major climb topping out in the final 20 km
 * (its foot may be further back), and a separate finish rise after it. Both null on routes
 * too short for the option
 */
export function finalClimbs(data: SectorSample[], climbs: DetectedClimb[]): FinalClimbs {
  if (data.length < 2) return { major: null, rise: null }
  const total = data[data.length - 1].distance
  if (total < FINAL_SECTORS_MIN_ROUTE_M) return { major: null, rise: null }
  const windowStart = total - FINAL_SECTORS_WINDOW_M
  const topInWindow = (c: DetectedClimb) => c.endDist >= windowStart && c.endDist <= total
  const reversed = [...climbs].reverse()
  const major = reversed.find((c) => topInWindow(c) && isMajorClimb(c)) ?? null
  const rise = reversed.find((c) => topInWindow(c) && !isMajorClimb(c)
    && c.startDist >= windowStart && (!major || c.startDist >= major.endDist)) ?? null
  return { major, rise }
}

/** "+6.2%" / "-3.0%" */
const signedGrad = (g: number) => `${g >= 0 ? '+' : '-'}${Math.abs(g).toFixed(1)}%`

/** "4.2k" under 10 km, "13k" above: keeps "Climb 13k 7.2%" inside the 15-byte FIT name */
const shortKm = (m: number) => (m < 10_000 ? `${(m / 1000).toFixed(1)}k` : `${Math.round(m / 1000)}k`)

/** First sample index at or after distance d (the last one if d is past the end) */
function indexAt(data: SectorSample[], d: number): number {
  let lo = 0
  let hi = data.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (data[mid].distance < d) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** Position on the line at distance d, interpolated between samples */
function pointAt(data: SectorSample[], d: number): { lat: number; lng: number } {
  const i = indexAt(data, d)
  if (i === 0) return { lat: data[0].lat, lng: data[0].lng }
  const a = data[i - 1]
  const b = data[i]
  const t = b.distance > a.distance ? Math.max(0, Math.min(1, (d - a.distance) / (b.distance - a.distance))) : 0
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t }
}

/** Average gradient (%) of the km from d, on the same light smoothing as the climb km blocks */
export function nextKmGrad(data: SectorSample[], d: number): number | null {
  const lo = indexAt(data, d)
  const hi = indexAt(data, d + 1000)
  if (hi <= lo) return null
  return kmBlocks(data, lo, hi)[0]?.grad ?? null
}

/** Climb names by peakIdx (useRouteClimbs `names`): a climb that rides a listed side takes its max */
export type ClimbNames = ReadonlyMap<number, ClimbName>

/**
 * Steepest 500 m of a climb inside the window: the climb's own (lib/climb-time climbMax500,
 * the climb card's figure: its listed side's when it rides one) when it starts in the window
 * or that 500 m does, else the steepest 500 m of the part from the window start to the top
 * (the "Win500", measured on the route). Null when that part is under
 * MAX_GRAD_LONG_MIN_SECTION: never the 100 m max (precision rule, DEM spikes)
 */
export function steepestInWindow(
  data: SectorSample[],
  c: DetectedClimb,
  windowStart: number,
  name?: ClimbName,
): { grad: number; at: number; own: boolean } | null {
  const own = climbMax500(data, c, name)
  if (c.startDist >= windowStart || (own && own.atKm * 1000 >= windowStart)) {
    return own ? { grad: own.grade, at: own.atKm * 1000, own: true } : null
  }
  const from = Math.max(c.startDist, windowStart)
  if (c.endDist - from < MAX_GRAD_LONG_MIN_SECTION) return null
  // Terrain-tile heights: never a measured 500 m max (lib/dem-profile)
  if (isDemProfile(data)) return null
  const long = maxGradient(data, indexAt(data, from), indexAt(data, c.endDist), MAX_GRAD_LONG_RUN)
  return { grad: long.grad, at: long.at * 1000, own: false }
}

/** Average gradient (%) of the last TOP_GRAD_RUN metres of a climb (all of it when shorter) */
function lastKmGrad(data: SectorSample[], c: DetectedClimb): number | null {
  const lo = indexAt(data, Math.max(c.startDist, c.endDist - TOP_GRAD_RUN))
  const hi = indexAt(data, c.endDist)
  if (hi <= lo) return null
  const blocks = kmBlocks(data, lo, hi)
  return blocks.length > 0 ? blocks[blocks.length - 1].grad : null
}

/** "Top KM8.3 9.1%", or "Top KM13 9.1%" when the one-decimal form would pass 15 bytes */
function topName(toGoM: number, grad: number): string {
  const g = `${grad.toFixed(1)}%`
  const withDecimal = `Top KM${toGoKm(toGoM)} ${g}`
  return withDecimal.length <= 15 ? withDecimal : `Top KM${Math.round(toGoM / 1000)} ${g}`
}

/**
 * Course points for the last 20 km of the route, in route order:
 * - the last major climb (>= 3 km or >= 150 m D+) whose top is in the window, at its foot:
 *   "Climb 13k 7.2%" (length, average; the device shows the distance to it), and at its top
 *   "Top KM8.3 9.1%" (km to go on the KM-marker convention, gradient of its last 1000 m);
 * - a separate finish rise after it (a smaller climb ending in the window): "Rise 2.6k 3.6%";
 * - km markers at 20, 10, 5, 3 and 2 km to go, named with the next km's gradient ("KM10 +6.2%");
 * - the steepest 500 m of the major climb inside the window, never the 100 m max (DEM spikes):
 *   "Max500 9.4%" when it is the climb's own steepest 500 m (the climb card's figure, its
 *   listed side's when `names` says it rides one), "Win500 9.4%" when the climb's
 *   own lies before the window and this is the steepest 500 m of the part inside it. With no
 *   major climb, the finish rise's;
 * - the flamme rouge at 1 km to go ("FR 1km");
 * - the start of each cobbled stretch in the window ("Cobbles KM6.2", the longest
 *   COBBLES_MAX_POINTS of them): a surface fact from the surface segments, not a danger rating.
 * Points already in the export (selected POIs and route notes, refills) win over a sector
 * point on the same spot, so the device never shows the same place twice. Empty on routes
 * shorter than FINAL_SECTORS_MIN_ROUTE_M
 */
export function finalSectorPois(
  data: SectorSample[],
  climbs: DetectedClimb[],
  existing: POI[] = [],
  surface: SurfaceSegment[] | null = null,
  names?: ClimbNames,
): POI[] {
  if (data.length < 2) return []
  const total = data[data.length - 1].distance
  if (total < FINAL_SECTORS_MIN_ROUTE_M) return []
  const windowStart = total - FINAL_SECTORS_WINDOW_M
  const candidates: Candidate[] = []

  for (const km of FINAL_SECTOR_MARKERS_KM) {
    const d = total - km * 1000
    if (d <= 0) continue
    const grad = nextKmGrad(data, d)
    if (grad == null) continue
    candidates.push({ kind: 'km', id: `sector-km-${km}`, name: `KM${km} ${signedGrad(grad)}`, distance: d })
  }

  const { major, rise } = finalClimbs(data, climbs)
  const climbName = (c: DetectedClimb) => `${shortKm(c.climbDist)} ${c.avgGrad.toFixed(1)}%`
  if (major) {
    candidates.push({ kind: 'climb', id: 'sector-climb', name: `Climb ${climbName(major)}`, distance: major.startDist })
    const topGrad = lastKmGrad(data, major)
    if (topGrad != null && total - major.endDist >= TOP_AT_FINISH_M) {
      candidates.push({ kind: 'top', id: 'sector-top', name: topName(total - major.endDist, topGrad), distance: major.endDist })
    }
  }
  if (rise) {
    candidates.push({ kind: 'rise', id: 'sector-rise', name: `Rise ${climbName(rise)}`, distance: rise.startDist })
  }
  const steepFrom = major ?? rise
  const steep = steepFrom ? steepestInWindow(data, steepFrom, windowStart, names?.get(steepFrom.peakIdx)) : null
  if (steep && steep.at < total) {
    candidates.push({ kind: 'steepest', id: 'sector-steepest', name: `${steep.own ? 'Max500' : WINDOW_MAX_PREFIX} ${steep.grad.toFixed(1)}%`, distance: steep.at })
  }

  const fr = total - 1000
  candidates.push({ kind: 'fr', id: 'sector-fr', name: 'FR 1km', distance: fr })

  for (const c of finalCobbles(data, surface)) {
    if (!c.point) continue
    candidates.push({ kind: 'cobbles', id: c.id, name: cobblesName(total - c.from), distance: c.from })
  }

  // A km marker on the spot of another sector point gives way to it. The others each say
  // something different: they all stay even when close
  const kept: Candidate[] = []
  for (const c of [...candidates].sort((a, b) => PRIORITY[b.kind] - PRIORITY[a.kind])) {
    if (c.kind === 'km' && kept.some((k) => Math.abs(k.distance - c.distance) < SECTOR_MERGE_M)) continue
    kept.push(c)
  }

  const ids = new Set(existing.map((p) => p.id))
  const out: { kind: SectorKind; poi: POI }[] = []
  for (const c of kept) {
    if (ids.has(c.id)) continue
    const { lat, lng } = pointAt(data, c.distance)
    const near = existing.some((p) => haversineDistance([p.lng, p.lat], [lng, lat]) < FINAL_SECTOR_DEDUPE_M)
    if (near) continue
    out.push({ kind: c.kind, poi: {
      id: c.id,
      name: c.name,
      category: CATEGORY[c.kind],
      lat,
      lng,
      distanceFromRoute: 0,
      distanceAlongRoute: Math.round(c.distance),
    } })
  }
  // Route order; on the same spot, by PRIORITY (the climb's figures before a rise's)
  return out
    .sort((a, b) => a.poi.distanceAlongRoute - b.poi.distanceAlongRoute || PRIORITY[a.kind] - PRIORITY[b.kind])
    .map((o) => o.poi)
}

/** "21.3": km to go, one decimal */
function toGoKm(m: number): string {
  return (m / 1000).toFixed(1)
}

/** "Cobbles KM6.2": km to go at the start of the stretch (14 bytes at most inside 20 km) */
function cobblesName(toGoM: number): string {
  const withDecimal = `${COBBLES_PREFIX} KM${toGoKm(toGoM)}`
  return withDecimal.length <= 15 ? withDecimal : `${COBBLES_PREFIX} KM${Math.round(toGoM / 1000)}`
}

export interface CobbleStretch {
  id: string
  /** Metres from the start, clipped to the window */
  from: number
  to: number
  /** One of the longest COBBLES_MAX_POINTS: it gets a course point */
  point: boolean
}

/** Cobbles segments in route order, joined across gaps under COBBLES_JOIN_M (no length floor) */
function joinCobbles(surface: SurfaceSegment[]): { from: number; to: number }[] {
  const joined: { from: number; to: number }[] = []
  const cobbled = surface.filter((x) => x.surface === 'cobbles').sort((a, b) => a.startDistance - b.startDistance)
  for (const s of cobbled) {
    const last = joined[joined.length - 1]
    if (last && s.startDistance - last.to < COBBLES_JOIN_M) last.to = Math.max(last.to, s.endDistance)
    else joined.push({ from: s.startDistance, to: s.endDistance })
  }
  return joined
}

/**
 * Every cobbled sector of the route, in route order, on the same rule as the final-20 km
 * ones (joined across gaps under 100 m, at least 100 m long): the map pill's screen list.
 * The FIT keeps only the COBBLES_MAX_POINTS longest in the final 20 km
 */
export function cobbleSectors(surface: SurfaceSegment[] | null): { from: number; to: number }[] {
  if (!surface) return []
  return joinCobbles(surface).filter((j) => j.to - j.from >= COBBLES_MIN_M)
}

/**
 * Cobbled stretches in the final 20 km (or `windowM`), in route order: cobbles segments of
 * the surface, joined across gaps under COBBLES_JOIN_M, clipped to the window, at least
 * COBBLES_MIN_M long. Only what the surface tags say: no width, no danger rating
 */
export function finalCobbles(data: SectorSample[], surface: SurfaceSegment[] | null, windowM = FINAL_SECTORS_WINDOW_M): CobbleStretch[] {
  if (!surface || data.length < 2) return []
  const total = data[data.length - 1].distance
  if (total < FINAL_SECTORS_MIN_ROUTE_M) return []
  const windowStart = total - windowM
  const inWindow = joinCobbles(surface)
    .map((j) => ({ from: Math.max(j.from, windowStart), to: Math.min(j.to, total) }))
    .filter((j) => j.to - j.from >= COBBLES_MIN_M)
  const longest = new Set([...inWindow].sort((a, b) => (b.to - b.from) - (a.to - a.from)).slice(0, COBBLES_MAX_POINTS))
  return inWindow.map((j, i) => ({ id: `sector-cobbles-${i + 1}`, from: j.from, to: j.to, point: longest.has(j) }))
}

/** Screen-only explanation of a sector row: what the 15-byte FIT name can't carry */
export type SectorNote =
  /** "last 1000 m 7.7%": the run the Top point's gradient covers */
  | { kind: 'top'; runM: number; grad: number }
  /**
   * The steepest 500 m: the climb it is in, and the km marker sector [km, km - 1] to go it
   * meets most (they measure different lengths: never merged). `inside` when it lies wholly in it
   */
  | { kind: 'steepest'; window: boolean; climb: string | null; km: number | null; inside: boolean }
  /** The Climb point is the flat-to-climb transition */
  | { kind: 'foot'; climb: string | null }
  /** "Cobbles 1.2 km, km 6.2–5.0 to go" */
  | { kind: 'cobbles'; lengthKm: string; fromKm: string; toKm: string }
  | { kind: 'none' }

export interface SectorRow {
  id: string
  /** The course point name as the device shows it; null for a fact with no point */
  name: string | null
  /** Km to go, one decimal */
  toGoKm: string
  note: SectorNote
}

/**
 * The export dialog's screen list: every sector point in `pois` (finalSectorPois output),
 * with what the 15-byte name can't say, plus the cobbled stretches that got no point, in
 * route order. `climbName` is the major climb's name (a col) when it has one
 */
export function finalSectorRows(
  data: SectorSample[],
  climbs: DetectedClimb[],
  pois: POI[],
  surface: SurfaceSegment[] | null = null,
  climbName: string | null = null,
): SectorRow[] {
  if (data.length < 2) return []
  const total = data[data.length - 1].distance
  const { major } = finalClimbs(data, climbs)
  const cobbles = finalCobbles(data, surface)
  const cobbleNote = (c: CobbleStretch): SectorNote => ({
    kind: 'cobbles',
    lengthKm: toGoKm(c.to - c.from),
    fromKm: toGoKm(total - c.from),
    toKm: toGoKm(total - c.to),
  })
  const rows: { d: number; row: SectorRow }[] = []
  for (const p of pois) {
    const d = p.distanceAlongRoute
    let note: SectorNote = { kind: 'none' }
    if (p.id === 'sector-top' && major) {
      const grad = lastKmGrad(data, major)
      const runM = Math.round(Math.min(TOP_GRAD_RUN, major.endDist - major.startDist) / 100) * 100
      if (grad != null) note = { kind: 'top', runM, grad }
    } else if (p.id === 'sector-steepest') {
      note = { kind: 'steepest', window: p.name.startsWith(WINDOW_MAX_PREFIX), climb: major ? climbName : null, ...markerSector(pois, total - d) }
    } else if (p.id === 'sector-climb') {
      note = { kind: 'foot', climb: climbName }
    } else if (p.id.startsWith('sector-cobbles-')) {
      const c = cobbles.find((x) => x.id === p.id)
      if (c) note = cobbleNote(c)
    }
    rows.push({ d, row: { id: p.id, name: p.name, toGoKm: toGoKm(total - d), note } })
  }
  // Stretches with no point (past the cap, or a POI already on the spot) stay a screen fact
  for (const c of cobbles) {
    if (pois.some((p) => p.id === c.id)) continue
    rows.push({ d: c.from, row: { id: c.id, name: null, toGoKm: toGoKm(total - c.from), note: cobbleNote(c) } })
  }
  return rows.sort((a, b) => a.d - b.d).map((r) => r.row)
}

/** The km marker sector [k, k - 1] km to go that a 500 m run starting `fromM` to go meets most */
function markerSector(pois: POI[], fromM: number): { km: number | null; inside: boolean } {
  const toM = fromM - MAX_GRAD_LONG_RUN
  let km: number | null = null
  let inside = false
  let best = 0
  for (const k of FINAL_SECTOR_MARKERS_KM) {
    if (!pois.some((q) => q.id === `sector-km-${k}`)) continue
    const overlap = Math.min(fromM, k * 1000) - Math.max(toM, (k - 1) * 1000)
    if (overlap > best) {
      best = overlap
      km = k
      inside = fromM <= k * 1000 && toM >= (k - 1) * 1000
    }
  }
  return { km, inside }
}
