// Named cols: the /v1/cols API types, matching a detected climb to a col (and to the side
// it climbs), and where a col's pair of vias goes in the course.
// Pure functions: no React, no store, so vitest can check them (cols.test.ts).

import { haversineDistance } from './geo'

export interface ColSummary {
  id: string
  name: string
  /** Summit height from the map data; null when the col has none (never estimated) */
  ele: number | null
  lat: number
  lon: number
  hasVersants: boolean
  /** Not in the v1 contract: shown in search when the backend sends it */
  country?: string
}

/** One curated side of a col, climbed foot to summit */
export interface Versant {
  id: string
  /** "From Valloire" (English, from the backend). The UI builds its own label from startName */
  label: string
  startName: string
  /** Road ref the side climbs from its foot ("D 902"), from OSM; absent when there is none */
  startRoad?: string
  start: { lat: number; lon: number }
  lengthKm: number
  gainM: number
  /** One decimal */
  avgPct: number
  steepest500Pct: number
  /** [distKm, eleM], at most 200 points */
  profile: [number, number][]
  /** [lon, lat], at most 300 points */
  geometry: [number, number][]
  /**
   * Not in the v1 contract yet (optional, shown when the backend sends it): the side ends at
   * the road's high point, below the named summit (Teide). The sheet then says where it ends
   * (the last profile height)
   */
  endsAtRoadSummit?: boolean
}

export interface ColDetail extends ColSummary {
  versants: Versant[]
}

/** A climb's top within this many metres of a col (horizontally) is that col */
export const COL_MATCH_RADIUS_M = 150
/** ...and within this many metres of its height (when the col has one) */
export const COL_MATCH_ELE_M = 40
/**
 * A curated side ends at most this far from its col's pin: build-versants keeps a side only
 * when its measured end (the road's top) is within 250 m of the summit, and the shipped data
 * tops out at 275 m (Hautacam). Resorts are the case: the pin is a node in the village
 * (Alpe d'Huez, 158 m), not where the road tops out
 */
export const SIDE_END_REACH_M = 300
/** A versant start this close to the approach means the route climbs that side */
export const VERSANT_START_RADIUS_M = 300
/** How far before the versant's own length the approach may start (the foot moves a bit) */
const VERSANT_APPROACH_SLACK_M = 1500

/** The fields of an ElevationPoint the matcher reads */
export interface RouteSample {
  distance: number
  elevation: number
  lat: number
  lng: number
}

/** The fields of a DetectedClimb the matcher reads */
export interface ClimbRef {
  peakIdx: number
  valleyIdx: number
  /** Tops of shorter climbs merged into this one across a short dip */
  innerPeaks?: readonly number[]
}

export interface ClimbName {
  colId: string
  name: string
  ele: number | null
  /** The matched side, or null when no curated side fits the approach */
  versantId: string | null
  /** Where that side starts ("Valloire"), for "from Valloire" */
  startName: string | null
  /**
   * The col's curated sides were checked: it has none, or they were loaded. False while they
   * load (or failed to): versantId null then means "don't know", never "not a listed side"
   */
  sidesChecked: boolean
  /**
   * The matched curated side itself (set with versantId): its profile is the one input of the
   * climb's time, so the card and the col sheet show the same number (lib/climb-time)
   */
  versant?: Versant
}

/** The side a col-topped climb rides: a curated one, or none of them ("Not a listed side") */
export type ClimbSide = { kind: 'side'; versantId: string; place: string } | { kind: 'unlisted' }

const metres = (aLat: number, aLng: number, bLat: number, bLng: number) => haversineDistance([aLng, aLat], [bLng, bLat])

/**
 * Where a col tops out: its pin, and for a col with curated sides loaded (a ColDetail), the
 * end of each side, which build-versants measured to the road's top. Only curated sides add
 * points: an OSM col without sides is its pin alone
 */
export function colSummitPoints(col: ColSummary | ColDetail): { lat: number; lon: number }[] {
  const points = [{ lat: col.lat, lon: col.lon }]
  const versants = 'versants' in col ? col.versants : []
  for (const v of versants) {
    const end = v.geometry[v.geometry.length - 1]
    if (end) points.push({ lat: end[1], lon: end[0] })
  }
  return points
}

/**
 * The col at a climb's top: the nearest col within COL_MATCH_RADIUS_M horizontally and
 * COL_MATCH_ELE_M vertically. A col without a height matches on distance alone. A col given
 * with its curated sides (ColDetail) is also reached at the end of a side (colSummitPoints):
 * the same tolerances, from where our own data says the road tops out
 */
export function colAtPeak(peak: RouteSample, cols: readonly (ColSummary | ColDetail)[]): ColSummary | null {
  let best: ColSummary | null = null
  let bestD = Infinity
  for (const col of cols) {
    let d = Infinity
    for (const p of colSummitPoints(col)) d = Math.min(d, metres(peak.lat, peak.lng, p.lat, p.lon))
    if (d > COL_MATCH_RADIUS_M) continue
    if (col.ele !== null && Math.abs(peak.elevation - col.ele) > COL_MATCH_ELE_M) continue
    if (d < bestD) {
      best = col
      bestD = d
    }
  }
  return best
}

/**
 * The col a waypoint sits on, for its name in the course list: the same tolerances as a
 * climb's top (COL_MATCH_RADIUS_M, and COL_MATCH_ELE_M when both the col and the point have
 * a height). `elevation` is the route's height at the point, null when we don't have one
 * (then distance alone decides, like a col without a height). Nearest wins
 */
export function colAtPoint(lat: number, lng: number, elevation: number | null, cols: readonly ColSummary[]): ColSummary | null {
  if (elevation !== null) return colAtPeak({ lat, lng, elevation, distance: 0 }, cols)
  let best: ColSummary | null = null
  let bestD = Infinity
  for (const col of cols) {
    const d = metres(lat, lng, col.lat, col.lon)
    if (d <= COL_MATCH_RADIUS_M && d < bestD) {
      best = col
      bestD = d
    }
  }
  return best
}

/** Grid step (degrees) of the /cols boxes asked for waypoint names: nearby points share one */
export const POINT_COLS_CELL_DEG = 0.05
/** Padding (degrees) of that box: more than COL_MATCH_RADIUS_M up to about 60° of latitude */
const POINT_COLS_PAD_DEG = 0.003

/**
 * The /cols box that holds every col within COL_MATCH_RADIUS_M of a point: the grid cell the
 * point falls in, padded. Snapped to the grid so the waypoints of one area share a request
 */
export function pointColsBbox(lat: number, lng: number): [number, number, number, number] {
  const s = POINT_COLS_CELL_DEG
  const minLon = Math.floor(lng / s) * s
  const minLat = Math.floor(lat / s) * s
  const r = (x: number) => Number(x.toFixed(4))
  return [r(minLon - POINT_COLS_PAD_DEG), r(minLat - POINT_COLS_PAD_DEG), r(minLon + s + POINT_COLS_PAD_DEG), r(minLat + s + POINT_COLS_PAD_DEG)]
}

/**
 * The route's height at a point: the nearest sample within `maxM` metres (a waypoint sits
 * on its routed line), else null. Pure
 */
export function routeElevationNear(data: readonly RouteSample[], lat: number, lng: number, maxM = 50): number | null {
  let best: number | null = null
  let bestD = maxM
  for (const p of data) {
    // Cheap cut before the haversine: about 0.001° is 80-110 m
    if (Math.abs(p.lat - lat) > 0.001 || Math.abs(p.lng - lng) > 0.0015) continue
    const d = metres(lat, lng, p.lat, p.lng)
    if (d <= bestD) {
      best = p.elevation
      bestD = d
    }
  }
  return best
}

/**
 * The curated side a climb rides: the route passes within VERSANT_START_RADIUS_M of the
 * versant's start on the way up (before the summit, no further back than the versant's own
 * length plus some slack, and not in its upper half). Closest start wins
 */
export function versantForClimb(data: readonly RouteSample[], climb: ClimbRef, versants: readonly Versant[]): Versant | null {
  const peak = data[climb.peakIdx]
  if (!peak) return null
  let best: Versant | null = null
  let bestD = Infinity
  for (const v of versants) {
    const lengthM = v.lengthKm * 1000
    const from = peak.distance - lengthM - VERSANT_APPROACH_SLACK_M
    const to = peak.distance - lengthM / 2
    for (let i = climb.peakIdx; i >= 0; i--) {
      const p = data[i]
      if (p.distance < from) break
      if (p.distance > to) continue
      const d = metres(p.lat, p.lng, v.start.lat, v.start.lon)
      if (d <= VERSANT_START_RADIUS_M && d < bestD) {
        best = v
        bestD = d
      }
    }
  }
  return best
}

/**
 * The one side rule, shared by the climb cards (nameClimbs) and the col detour (detourSide),
 * so a card and the col sheet never disagree: the curated side the approach passes the foot
 * of (versantForClimb), else "unlisted". Only call it for a climb whose top is the col
 */
export function sideOfClimb(data: readonly RouteSample[], climb: ClimbRef, versants: readonly Versant[]): ClimbSide {
  const v = versants.length > 0 ? versantForClimb(data, climb, versants) : null
  return v ? { kind: 'side', versantId: v.id, place: v.startName } : { kind: 'unlisted' }
}

/**
 * The climb card's side line: "Listed side: Galibier from Valloire", or "Not a listed side"
 * when the climb tops out at a col by none of its curated sides (or the col has none).
 * Null when no col matched or its sides are still loading: never a guessed side
 */
export function climbSideOf(name: ClimbName | undefined): ClimbSide | null {
  if (!name || !name.sidesChecked) return null
  return name.versantId && name.startName !== null
    ? { kind: 'side', versantId: name.versantId, place: name.startName }
    : { kind: 'unlisted' }
}

/**
 * How a col-topped climb gets its side. A line we routed uses sideOfClimb; a dropped line we
 * did not route (Route Check) uses lib/side-match (sideRuleFromMatches): full foot-to-top
 * coverage, so the card, roadbook and FIT name read the same side line
 */
export type SideRule = (data: readonly RouteSample[], climb: ClimbRef, versants: readonly Versant[], colId: string) => ClimbSide

/**
 * Names for a route's climbs, keyed by peakIdx. `details` holds the full col (versants) for
 * the cols that have curated sides; a col not in it is named without a side
 */
export function nameClimbs(
  data: readonly RouteSample[],
  climbs: readonly ClimbRef[],
  cols: readonly ColSummary[],
  details: ReadonlyMap<string, ColDetail>,
  /** The side rule for this line (lib/check-sides sideRuleFor): the approach rule for a routed line */
  sideRule: SideRule = sideOfClimb,
): Map<number, ClimbName> {
  const names = new Map<number, ClimbName>()
  // A col whose sides are loaded is matched at its sides' ends too (colAtPeak)
  const pool = details.size > 0 ? cols.map((c) => details.get(c.id) ?? c) : cols
  for (const climb of climbs) {
    const peak = data[climb.peakIdx]
    if (!peak) continue
    const col = colAtPeak(peak, pool)
    if (!col) continue
    const detail = details.get(col.id)
    const versants = detail?.versants ?? []
    const side = sideRule(data, climb, versants, col.id)
    const versant = side.kind === 'side' ? versants.find((v) => v.id === side.versantId) : undefined
    names.set(climb.peakIdx, {
      colId: col.id,
      name: col.name,
      ele: col.ele,
      versantId: side.kind === 'side' ? side.versantId : null,
      startName: side.kind === 'side' ? side.place : null,
      sidesChecked: !col.hasVersants || detail !== undefined,
      ...(versant ? { versant } : {}),
    })
  }
  return names
}

/**
 * The inner tops (see ClimbRef.innerPeaks) that are named cols. Detection must not merge
 * across them: a col is where a climb ends, whatever the dip after it
 */
export function colInnerPeaks(data: readonly RouteSample[], climbs: readonly ClimbRef[], cols: readonly ColSummary[]): Set<number> {
  const out = new Set<number>()
  for (const climb of climbs) {
    for (const idx of climb.innerPeaks ?? []) {
      const p = data[idx]
      if (p && colAtPeak(p, cols)) out.add(idx)
    }
  }
  return out
}

/**
 * A col the climb rides over on its way up, its top still higher (the Forclaz case: the road
 * climbs past the col, so the top-based match can't fire). It names the climb "via Col X,
 * km N" and implies no side: the side line is for climbs that top out at a col
 */
export interface ClimbVia {
  colId: string
  name: string
  ele: number | null
  /** The route sample nearest the col */
  idx: number
  /** Its distance from the route start, metres */
  distance: number
}

/**
 * The col a climb passes on its way up: the climb's sample nearest the col, within
 * COL_MATCH_RADIUS_M horizontally and COL_MATCH_ELE_M vertically (the top-based tolerances,
 * nothing looser), must lie strictly between the foot and the top. Several cols: the highest
 * along the climb wins (the one nearest the top). Null when none fits
 */
export function colOnClimb(data: readonly RouteSample[], climb: ClimbRef, cols: readonly ColSummary[]): ClimbVia | null {
  if (cols.length === 0 || climb.peakIdx - climb.valleyIdx < 2) return null
  // Only the cols inside the climb's own box (padded by the radius): a cheap first cut
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity
  for (let i = climb.valleyIdx; i <= climb.peakIdx; i++) {
    const p = data[i]
    if (!p) continue
    minLat = Math.min(minLat, p.lat)
    maxLat = Math.max(maxLat, p.lat)
    minLng = Math.min(minLng, p.lng)
    maxLng = Math.max(maxLng, p.lng)
  }
  if (!Number.isFinite(minLat)) return null
  const padLat = COL_MATCH_RADIUS_M / 111_000
  const padLng = padLat / Math.max(0.2, Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180))
  const near = cols.filter((c) => c.lat >= minLat - padLat && c.lat <= maxLat + padLat && c.lon >= minLng - padLng && c.lon <= maxLng + padLng)
  let best: ClimbVia | null = null
  let bestD = Infinity
  for (const col of near) {
    // Nearest sample of the climb (foot and top included) to this col, within the
    // tolerances. It must fall strictly between them: a col nearest the foot sits on the
    // approach, one nearest the top is the top-based match's business
    let idx = -1
    let d = Infinity
    for (let i = climb.valleyIdx; i <= climb.peakIdx; i++) {
      const p = data[i]
      if (!p) continue
      if (col.ele !== null && Math.abs(p.elevation - col.ele) > COL_MATCH_ELE_M) continue
      const m = metres(p.lat, p.lng, col.lat, col.lon)
      if (m <= COL_MATCH_RADIUS_M && m < d) {
        d = m
        idx = i
      }
    }
    if (idx <= climb.valleyIdx || idx >= climb.peakIdx) continue
    if (!best || idx > best.idx || (idx === best.idx && d < bestD)) {
      best = { colId: col.id, name: col.name, ele: col.ele, idx, distance: data[idx].distance }
      bestD = d
    }
  }
  return best
}

/**
 * The "via" cols of the climbs that no col names by their top (`named`, keyed by peakIdx),
 * keyed by peakIdx. A climb named by its top keeps that name: this never overrides it
 */
export function viaClimbs(
  data: readonly RouteSample[],
  climbs: readonly ClimbRef[],
  cols: readonly ColSummary[],
  named: ReadonlyMap<number, unknown>,
): Map<number, ClimbVia> {
  const out = new Map<number, ClimbVia>()
  for (const climb of climbs) {
    if (named.has(climb.peakIdx)) continue
    const via = colOnClimb(data, climb, cols)
    if (via) out.set(climb.peakIdx, via)
  }
  return out
}

/**
 * One col topped by more than one climb of the route (a "Ride it and back" whose way out or
 * back goes over the same col): a climb that rides one of its listed sides keeps its name
 * and side. The others are named the via way, "Col X 1147 m · km N", with no side line:
 * "Not a listed side" there would read as a second, different ascent of the rider's side.
 * When none rides a listed side, the last one keeps the name (the one the plan ends its
 * climb on). Names and vias of other cols are untouched. Pure: returns new maps
 */
export function repeatPasses(
  data: readonly RouteSample[],
  names: ReadonlyMap<number, ClimbName>,
  via: ReadonlyMap<number, ClimbVia>,
): { names: ReadonlyMap<number, ClimbName>; via: ReadonlyMap<number, ClimbVia> } {
  const byCol = new Map<string, number[]>()
  for (const [peakIdx, n] of names) byCol.set(n.colId, [...(byCol.get(n.colId) ?? []), peakIdx])
  const demote: number[] = []
  for (const peaks of byCol.values()) {
    if (peaks.length < 2) continue
    const sorted = [...peaks].sort((a, b) => a - b)
    const listed = sorted.filter((p) => names.get(p)?.versantId)
    const keep = new Set(listed.length > 0 ? listed : [sorted[sorted.length - 1]])
    for (const p of sorted) if (!keep.has(p)) demote.push(p)
  }
  if (demote.length === 0) return { names, via }
  const outNames = new Map(names)
  const outVia = new Map(via)
  for (const p of demote) {
    const n = names.get(p)!
    outNames.delete(p)
    outVia.set(p, { colId: n.colId, name: n.name, ele: n.ele, idx: p, distance: data[p]?.distance ?? 0 })
  }
  return { names: outNames, via: outVia }
}

/** Largest side (degrees) of one /cols box around climb spans: a box stays local and small */
export const SPAN_BOX_MAX_DEG = 0.2
/** At most this many span boxes per route (the climbs with the most gain win) */
export const SPAN_BOX_MAX = 4

/**
 * Boxes around the given climbs' whole spans (foot to top), padded by about twice the match
 * radius, for the "via" cols. Neighbouring climbs share a box while it stays within
 * SPAN_BOX_MAX_DEG; at most SPAN_BOX_MAX boxes, the ones holding the most climbing first.
 * `gain` reads a climb's gain (metres) for that ranking
 */
export function climbSpanBboxes<C extends ClimbRef>(
  data: readonly RouteSample[],
  climbs: readonly C[],
  gain: (c: C) => number,
): [number, number, number, number][] {
  type Box = { minLon: number; minLat: number; maxLon: number; maxLat: number; gain: number }
  const boxes: Box[] = []
  const sorted = [...climbs].sort((a, b) => a.valleyIdx - b.valleyIdx)
  for (const c of sorted) {
    const b: Box = { minLon: Infinity, minLat: Infinity, maxLon: -Infinity, maxLat: -Infinity, gain: gain(c) }
    for (let i = c.valleyIdx; i <= c.peakIdx; i++) {
      const p = data[i]
      if (!p) continue
      b.minLon = Math.min(b.minLon, p.lng)
      b.maxLon = Math.max(b.maxLon, p.lng)
      b.minLat = Math.min(b.minLat, p.lat)
      b.maxLat = Math.max(b.maxLat, p.lat)
    }
    if (!Number.isFinite(b.minLon)) continue
    const last = boxes[boxes.length - 1]
    if (last) {
      const merged = {
        minLon: Math.min(last.minLon, b.minLon), minLat: Math.min(last.minLat, b.minLat),
        maxLon: Math.max(last.maxLon, b.maxLon), maxLat: Math.max(last.maxLat, b.maxLat),
      }
      if (merged.maxLon - merged.minLon <= SPAN_BOX_MAX_DEG && merged.maxLat - merged.minLat <= SPAN_BOX_MAX_DEG) {
        Object.assign(last, merged, { gain: last.gain + b.gain })
        continue
      }
    }
    boxes.push(b)
  }
  const kept = boxes.length > SPAN_BOX_MAX ? [...boxes].sort((a, b) => b.gain - a.gain).slice(0, SPAN_BOX_MAX) : boxes
  const r = (x: number) => Math.round(x * 1000) / 1000
  return kept.map((b) => {
    const padLat = (COL_MATCH_RADIUS_M * 2) / 111_320
    const padLon = padLat / Math.max(0.2, Math.cos((((b.minLat + b.maxLat) / 2) * Math.PI) / 180))
    return [r(b.minLon - padLon), r(b.minLat - padLat), r(b.maxLon + padLon), r(b.maxLat + padLat)]
  })
}

/**
 * The cols with curated sides whose sides must be loaded to name these climbs: the ones whose
 * pin is within COL_MATCH_RADIUS_M + SIDE_END_REACH_M of a climb's top (inner tops included),
 * so a top that misses the pin but sits on a side's end is still checked. Ids, nearest first
 */
export function curatedColsNearTops(data: readonly RouteSample[], climbs: readonly ClimbRef[], cols: readonly ColSummary[]): string[] {
  const tops = climbs.flatMap((c) => [c.peakIdx, ...(c.innerPeaks ?? [])]).map((i) => data[i]).filter(Boolean)
  const reach = COL_MATCH_RADIUS_M + SIDE_END_REACH_M
  const out: { id: string; d: number }[] = []
  for (const col of cols) {
    if (!col.hasVersants) continue
    let d = Infinity
    for (const p of tops) d = Math.min(d, metres(p.lat, p.lng, col.lat, col.lon))
    if (d <= reach) out.push({ id: col.id, d })
  }
  return out.sort((a, b) => a.d - b.d).map((c) => c.id)
}

/**
 * The bbox around the climbs' tops (inner tops included), padded so it holds every col a top
 * can match: twice the match radius plus how far a curated side may end from its pin
 * (SIDE_END_REACH_M, a top on a side's end). One small /cols request
 */
export function climbTopsBbox(data: readonly RouteSample[], climbs: readonly ClimbRef[]): [number, number, number, number] | null {
  const tops = climbs.flatMap((c) => [c.peakIdx, ...(c.innerPeaks ?? [])]).map((i) => data[i]).filter(Boolean)
  if (tops.length === 0) return null
  let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity
  for (const p of tops) {
    minLon = Math.min(minLon, p.lng)
    maxLon = Math.max(maxLon, p.lng)
    minLat = Math.min(minLat, p.lat)
    maxLat = Math.max(maxLat, p.lat)
  }
  const padLat = (COL_MATCH_RADIUS_M * 2 + SIDE_END_REACH_M) / 111_320
  const padLon = padLat / Math.max(0.2, Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180))
  const r = (x: number) => Math.round(x * 1000) / 1000
  return [r(minLon - padLon), r(minLat - padLat), r(maxLon + padLon), r(maxLat + padLat)]
}

// ── Adding a col to the course ──────────────────────────────────────────────

export interface LatLng {
  lat: number
  lng: number
}

const dist = (a: LatLng, b: LatLng) => metres(a.lat, a.lng, b.lat, b.lng)

/**
 * Where a foot + summit pair goes in the course: the gap that adds the least straight-line
 * detour. The start never moves (the pair goes after it); the pair may go after the finish.
 * Returns the index the foot is inserted at (the summit follows it)
 */
export function pairInsertIndex(waypoints: readonly LatLng[], foot: LatLng, summit: LatLng): number {
  const n = waypoints.length
  if (n === 0) return 0
  const climb = dist(foot, summit)
  let best = n
  let bestCost = dist(waypoints[n - 1], foot) + climb
  for (let k = 1; k < n; k++) {
    const prev = waypoints[k - 1]
    const next = waypoints[k]
    const cost = dist(prev, foot) + climb + dist(summit, next) - dist(prev, next)
    if (cost < bestCost) {
      best = k
      bestCost = cost
    }
  }
  return best
}

/** The one via of "Route over the summit": same least-detour rule for a single point */
export function pointInsertIndex(waypoints: readonly LatLng[], point: LatLng): number {
  return pairInsertIndex(waypoints, point, point)
}

// ── Search ranking ─────────────────────────────────────────────────────────

/** Generic words in col names ("Col du", "Passo dello", "Puerto de") that don't identify one */
const GENERIC = new Set([
  'col', 'cols', 'colle', 'collet', 'pas', 'passo', 'pass', 'puerto', 'port', 'portillon', 'alto', 'cime', 'cima',
  'du', 'de', 'des', 'la', 'le', 'les', 'del', 'della', 'dello', 'di', 'da', 'el', 'l', 'd', 'of', 'the',
])

/** Lowercase, no accents, no punctuation, generic words dropped */
export function colNameCore(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w && !GENERIC.has(w))
    .join(' ')
}

/** "Galibier" for "Col du Galibier", "Iseran" for "Col de l'Iseran": the leading generic words go */
export function shortColName(name: string): string {
  const words = name.trim().split(/\s+/)
  let i = 0
  while (i < words.length) {
    const w = words[i].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    if (/^(l|d)['’].+$/.test(w)) {
      words[i] = words[i].slice(2)
      break
    }
    if (!GENERIC.has(w) || i === words.length - 1) break
    i++
  }
  return words.slice(i).join(' ')
}

/** "galibier" or "col du gal" names Col du Galibier: the core of the name starts with the query's */
export function isStrongColMatch(name: string, query: string): boolean {
  const q = colNameCore(query)
  if (q.length < 3) return false
  const core = colNameCore(name)
  return core.startsWith(q) || core.includes(` ${q}`)
}

// ── Col pins on the map (Layers > Col pins) ────────────────────────────────

/** Auto (default): only where cols matter. On: every col from zoom 9. Off: none */
export type ColPinsMode = 'auto' | 'on' | 'off'
export const COL_PINS_MODES: readonly ColPinsMode[] = ['auto', 'on', 'off']

/** On: pins from this zoom (below it a viewport holds hundreds) */
export const COLS_MIN_ZOOM = 9
/** Auto: pins from this zoom */
export const AUTO_MIN_ZOOM = 10
/** Auto: the view needs this much relief (highest known height minus lowest) */
export const AUTO_RELIEF_M = 600
/** Auto: at most this many cols, the highest in view */
export const AUTO_MAX_PINS = 12
/** Auto: a col this close to the route always gets its pin */
export const NEAR_ROUTE_M = 2000
/** Names next to the pins from this zoom */
export const COL_LABEL_ZOOM = 12
/** On: HTML markers stay cheap up to about this many */
export const MAX_PINS = 150

const M_PER_DEG = 111_320

/**
 * Straight-line distance in metres from a point to a route line ([lng, lat] coordinates),
 * on a local flat projection (good to a few metres over the tens of km that matter here).
 * Infinity without a route
 */
export function distanceToRouteM(point: { lat: number; lon: number }, coords: readonly [number, number][]): number {
  if (coords.length === 0) return Infinity
  const kx = M_PER_DEG * Math.cos((point.lat * Math.PI) / 180)
  const px = (lng: number) => (lng - point.lon) * kx
  const py = (lat: number) => (lat - point.lat) * M_PER_DEG
  let ax = px(coords[0][0])
  let ay = py(coords[0][1])
  let best = Math.hypot(ax, ay)
  for (let i = 1; i < coords.length; i++) {
    const bx = px(coords[i][0])
    const by = py(coords[i][1])
    const dx = bx - ax
    const dy = by - ay
    const len2 = dx * dx + dy * dy
    // The point is the origin: project it on the segment a..b
    const t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0
    const d = Math.hypot(ax + t * dx, ay + t * dy)
    if (d < best) best = d
    ax = bx
    ay = by
  }
  return best
}

/**
 * The view's relief: highest known height minus lowest. Heights are the cols in view plus
 * the basemap's summits and passes when the map has them (vector maps). Null with fewer
 * than two heights: not enough to judge, and one col can't clutter the map anyway
 */
export function viewRelief(heights: readonly (number | null | undefined)[]): number | null {
  let min = Infinity
  let max = -Infinity
  let n = 0
  for (const h of heights) {
    if (typeof h !== 'number' || !Number.isFinite(h)) continue
    n++
    if (h < min) min = h
    if (h > max) max = h
  }
  return n < 2 ? null : max - min
}

/**
 * The cols that get a pin, highest first (the order their names are placed in).
 * - off: none
 * - on: every col from zoom 9 (up to MAX_PINS)
 * - auto: from zoom 10, the AUTO_MAX_PINS highest cols when the view's relief passes
 *   AUTO_RELIEF_M (or can't be judged), plus every col within NEAR_ROUTE_M of the route
 *   whatever the relief: a col on your ride is always worth a pin
 */
export function pickColPins(
  cols: readonly ColSummary[],
  opts: { mode: ColPinsMode; zoom: number; relief: number | null; route: readonly [number, number][] },
): ColSummary[] {
  if (opts.mode === 'off') return []
  const byHeight = [...cols].sort((a, b) => (b.ele ?? -Infinity) - (a.ele ?? -Infinity))
  if (opts.mode === 'on') return opts.zoom >= COLS_MIN_ZOOM ? byHeight.slice(0, MAX_PINS) : []
  if (opts.zoom < AUTO_MIN_ZOOM) return []
  const mountains = opts.relief === null || opts.relief > AUTO_RELIEF_M
  const top = new Set(mountains ? byHeight.slice(0, AUTO_MAX_PINS).map((c) => c.id) : [])
  return byHeight.filter((c) => top.has(c.id) || (opts.route.length > 0 && distanceToRouteM(c, opts.route) <= NEAR_ROUTE_M))
}

/** Metres per screen pixel at a zoom and latitude (MapLibre's 512 px tiles) */
export function metresPerPixel(zoom: number, lat: number): number {
  return (40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom)
}

/**
 * Cols whose pin would sit on a water/refill pin: the refill wins and the col pin steps
 * aside (`px` = how close on screen counts as on top)
 */
export function colsUnderRefills(
  cols: readonly ColSummary[],
  refills: readonly { lat: number; lng: number }[],
  zoom: number,
  px = 24,
): Set<string> {
  const hidden = new Set<string>()
  if (refills.length === 0) return hidden
  for (const c of cols) {
    const limit = px * metresPerPixel(zoom, c.lat)
    const kx = M_PER_DEG * Math.cos((c.lat * Math.PI) / 180)
    if (refills.some((r) => Math.hypot((r.lng - c.lon) * kx, (r.lat - c.lat) * M_PER_DEG) <= limit)) hidden.add(c.id)
  }
  return hidden
}

export type LabelSide = 'right' | 'left'

/**
 * Where each pin's name goes: right of the pin, else left, else nowhere (a name that would
 * cover another pin or name is dropped, never stacked). Pins come highest first, so the big
 * cols keep their names. x, y = the pin's centre on screen, w = the name's width in px
 */
export function placeColLabels(
  pins: readonly { id: string; x: number; y: number; w: number }[],
  opts: { pinR?: number; h?: number; gap?: number } = {},
): Map<string, LabelSide> {
  const pinR = opts.pinR ?? 12
  const h = opts.h ?? 20
  const gap = opts.gap ?? 4
  type Box = { x0: number; y0: number; x1: number; y1: number }
  const hit = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
  const dots: Box[] = pins.map((p) => ({ x0: p.x - pinR, y0: p.y - pinR, x1: p.x + pinR, y1: p.y + pinR }))
  const names: Box[] = []
  const out = new Map<string, LabelSide>()
  pins.forEach((p, i) => {
    const y0 = p.y - h / 2
    const right: Box = { x0: p.x + pinR + gap, y0, x1: p.x + pinR + gap + p.w, y1: y0 + h }
    const left: Box = { x0: p.x - pinR - gap - p.w, y0, x1: p.x - pinR - gap, y1: y0 + h }
    for (const [side, box] of [['right', right], ['left', left]] as const) {
      if (dots.some((b, k) => k !== i && hit(box, b)) || names.some((b) => hit(box, b))) continue
      out.set(p.id, side)
      names.push(box)
      break
    }
  })
  return out
}
