import type { ColDetail } from '../cols/col.types'
import { roadStatsFromMessages, surfaceFromMessages } from '../routing/road-stats'
import type { SurfaceType } from '../surface/surface-class'
import { totalGain } from '../shared/geo/elevation-gain'
import { haversineDistance } from '../shared/geo/geo.utils'
import { matchSides, type SideMatch } from '../shared/geo/side-match'
import type { Coordinate } from '../shared/types'
import type { AvoidKey, RideConstraints, Terrain } from './ride-constraints'

/**
 * The receipt of a "Say the ride" loop: what the rider asked for, what the routed line
 * measures, and whether that is a hit. Every figure is measured on the routed line with the
 * app's own rules (the D+ dead band, the Check card's side matcher, the road-class table):
 * a target is a hit only when the line measures inside its tolerance, a miss shows the
 * measured figure, and anything we did not measure says "not checked" (never a guess)
 */

/** Distance hits within 10% of the asked km */
export const DISTANCE_TOLERANCE = 0.1
/** Climbing hits within 15% of the asked metres (elevation data is not finer than that) */
export const GAIN_TOLERANCE = 0.15
/** "Flat": at most this much climbing per km. "Hilly": at least HILLY_MIN_M_PER_KM */
export const FLAT_MAX_M_PER_KM = 8
export const HILLY_MIN_M_PER_KM = 15
/** A loop ends this close to its start */
export const LOOP_CLOSE_M = 300
/** A loop rides at most this share of its length twice (an out-and-back is not a loop) */
export const LOOP_MAX_TWICE = 0.3
/** "Avoid main roads": at most this share on trunk + primary roads */
export const MAIN_ROADS_MAX = 0.1
/** "Avoid unpaved": at most this share on unpaved surfaces... */
export const UNPAVED_MAX = 0.02
/** ...and the surface known on at least this share (otherwise it is not checked) */
export const SURFACE_KNOWN_MIN = 0.8

/** Twice-ridden test: resampled every TWICE_STEP_M, "the same road" within TWICE_NEAR_M */
const TWICE_STEP_M = 50
const TWICE_NEAR_M = 30
/** ...of a point at least this far along the line (a hairpin's other leg is not "twice") */
const TWICE_MIN_APART_M = 600

export type ReceiptStatus = 'hit' | 'miss' | 'not_checked'

export type ReceiptLine =
  | { item: 'distance'; status: ReceiptStatus; askedKm: number; measuredKm: number; tolerancePct: number }
  | { item: 'climbing'; status: ReceiptStatus; askedM: number; measuredM: number; tolerancePct: number }
  | { item: 'terrain'; status: ReceiptStatus; asked: Terrain; measuredMPerKm: number; limitMPerKm: number }
  | {
      item: 'loop'
      status: ReceiptStatus
      /** From the rider's start to where the line starts, and from there to where it ends */
      startFromAskedM: number
      endsFromStartM: number
      riddenTwicePct: number
      limitPct: number
    }
  | { item: 'avoid_main_roads'; status: ReceiptStatus; mainKm: number | null; mainPct: number | null; limitPct: number }
  | {
      item: 'avoid_unpaved'
      status: ReceiptStatus
      unpavedKm: number | null
      unpavedPct: number | null
      knownPct: number | null
      limitPct: number
    }
  | ({ item: 'col'; status: ReceiptStatus; asked: string } & ColOutcome)
  /** Water is checked by the app's refill check once the loop opens: never here */
  | { item: 'water'; status: 'not_checked' }

/** What an asked col came to */
export type ColOutcome =
  /** The name matched no col we list */
  | { colId: null; reason: 'unknown_name' }
  /** A col we list, too far from the start for this ride */
  | { colId: string; colName: string; reason: 'too_far' }
  /** The line passes (or misses) the col's summit; its side when it passes */
  | { colId: string; colName: string; reason: 'passed' | 'not_passed'; side: ColSide | null }

/**
 * The Check card's side line. 'side' only when the side matcher found the line riding a curated
 * side from foot to top, in the right direction; 'unlisted' = another road or part of a side;
 * 'no_sides' = we have not measured this col's sides yet
 */
export type ColSide = { kind: 'side'; versantId: string; place: string } | { kind: 'unlisted' } | { kind: 'no_sides' }

/** Every col the line passes (the asked ones and any other), in order, with its side line */
export interface ColOnLine {
  colId: string
  colName: string
  /** km from the start at the summit */
  atKm: number
  side: ColSide
}

export interface LoopMeasure {
  distanceKm: number
  gainM: number
  endsFromStartM: number
  /** From the rider's start to where the line starts (0 unless the start was nudged) */
  startFromAskedM: number
  riddenTwice: number
  /** null = the routed line carried no road-class table */
  mainShare: number | null
  mainKm: number | null
  unpavedShare: number | null
  unpavedKm: number | null
  surfaceKnownShare: number | null
  cols: ColOnLine[]
  /** All matcher passes (the builder reads them for the asked cols) */
  matches: SideMatch[]
}

/** What the builder hands the measure: the routed line and BRouter's message table */
export interface RoutedLine {
  /** [lng, lat, ele] */
  coordinates: number[][]
  messages?: unknown
}

const round1 = (v: number) => Math.round(v * 10) / 10

function lineMetres(coords: readonly number[][]): Float64Array {
  const cum = new Float64Array(coords.length)
  for (let i = 1; i < coords.length; i++) {
    cum[i] = cum[i - 1] + haversineDistance([coords[i - 1][0], coords[i - 1][1]], [coords[i][0], coords[i][1]])
  }
  return cum
}

/**
 * The line resampled every `step` metres as x/y metres around `origin` ([lng, lat], the line's
 * first point by default): equirectangular, fine over 100 km
 */
export function resample(
  coords: readonly number[][],
  step: number,
  origin: readonly number[] | undefined = coords[0],
): { x: number[]; y: number[] } {
  const x: number[] = []
  const y: number[] = []
  if (coords.length === 0 || !origin) return { x, y }
  const lat0 = origin[1]
  const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180)
  const ky = 110_574
  const cum = lineMetres(coords)
  const total = cum[cum.length - 1]
  let i = 0
  for (let at = 0; at <= total; at += step) {
    while (i < coords.length - 2 && cum[i + 1] < at) i++
    const seg = cum[i + 1] - cum[i]
    const t = seg > 0 ? (at - cum[i]) / seg : 0
    const lng = coords[i][0] + t * ((coords[i + 1]?.[0] ?? coords[i][0]) - coords[i][0])
    const lat = coords[i][1] + t * ((coords[i + 1]?.[1] ?? coords[i][1]) - coords[i][1])
    x.push((lng - origin[0]) * kx)
    y.push((lat - lat0) * ky)
  }
  return { x, y }
}

function grid(x: number[], y: number[], cell: number): Map<string, number[]> {
  const cells = new Map<string, number[]>()
  for (let i = 0; i < x.length; i++) {
    const k = `${Math.floor(x[i] / cell)},${Math.floor(y[i] / cell)}`
    const list = cells.get(k)
    if (list) list.push(i)
    else cells.set(k, [i])
  }
  return cells
}

/**
 * Share of the line ridden twice: a sample within TWICE_NEAR_M of another part of the line at
 * least TWICE_MIN_APART_M away along it (an out-and-back, a lollipop's stick, a road taken
 * out and home)
 */
export function riddenTwiceShare(coords: readonly number[][]): number {
  const { x, y } = resample(coords, TWICE_STEP_M)
  if (x.length < 3) return 0
  const cell = TWICE_NEAR_M
  const cells = grid(x, y, cell)
  const apart = TWICE_MIN_APART_M / TWICE_STEP_M
  let twice = 0
  for (let i = 0; i < x.length; i++) {
    const gx = Math.floor(x[i] / cell)
    const gy = Math.floor(y[i] / cell)
    let found = false
    for (let dx = -1; dx <= 1 && !found; dx++) {
      for (let dy = -1; dy <= 1 && !found; dy++) {
        for (const j of cells.get(`${gx + dx},${gy + dy}`) ?? []) {
          if (Math.abs(i - j) < apart) continue
          if (Math.hypot(x[i] - x[j], y[i] - y[j]) <= TWICE_NEAR_M) {
            found = true
            break
          }
        }
      }
    }
    if (found) twice++
  }
  return twice / x.length
}

/** A line resampled every 100 m around a shared origin, bucketed for the "same option" test */
export interface LineSamples {
  x: number[]
  y: number[]
  cells: Map<string, number[]>
}

const SAME_NEAR_M = 100

export function lineSamples(coords: readonly number[][], origin: readonly number[]): LineSamples {
  const { x, y } = resample(coords, 100, origin)
  return { x, y, cells: grid(x, y, SAME_NEAR_M) }
}

/** Share of b's samples within 100 m of line a (two options too alike to show both) */
export function sharedShareOf(a: LineSamples, b: LineSamples): number {
  if (a.x.length === 0 || b.x.length === 0) return 0
  let shared = 0
  for (let i = 0; i < b.x.length; i++) {
    const gx = Math.floor(b.x[i] / SAME_NEAR_M)
    const gy = Math.floor(b.y[i] / SAME_NEAR_M)
    let found = false
    for (let dx = -1; dx <= 1 && !found; dx++) {
      for (let dy = -1; dy <= 1 && !found; dy++) {
        for (const j of a.cells.get(`${gx + dx},${gy + dy}`) ?? []) {
          if (Math.hypot(b.x[i] - a.x[j], b.y[i] - a.y[j]) <= SAME_NEAR_M) {
            found = true
            break
          }
        }
      }
    }
    if (found) shared++
  }
  return shared / b.x.length
}

/** sharedShareOf for two raw lines (around a's first point) */
export function sharedShare(a: readonly number[][], b: readonly number[][]): number {
  if (a.length === 0 || b.length === 0) return 0
  return sharedShareOf(lineSamples(a, a[0]), lineSamples(b, a[0]))
}

/** Cobbles are paved (rough, but not what "no gravel" means) */
const UNPAVED = new Set<SurfaceType>(['compacted-gravel', 'loose-gravel', 'unpaved-dirt'])

/**
 * Measure a routed line: km (haversine, like the app's stats), D+ (the app's dead band), how
 * it closes, how much is ridden twice, main roads and unpaved km from BRouter's table, and
 * the curated cols it passes with the Check card's side line
 */
export function measureLoop(line: RoutedLine, cols: readonly ColDetail[], askedStart?: Coordinate): LoopMeasure {
  const coords = line.coordinates
  const cum = lineMetres(coords)
  const totalM = cum[cum.length - 1] ?? 0
  const first = coords[0]
  const last = coords[coords.length - 1]
  const roads = roadStatsFromMessages(line.messages)
  const surface = surfaceFromMessages(line.messages, totalM)

  let unpavedM: number | null = null
  let knownM: number | null = null
  if (surface) {
    unpavedM = 0
    knownM = 0
    for (const s of surface) {
      const m = s.endDistance - s.startDistance
      if (s.surface !== 'unknown') knownM += m
      if (UNPAVED.has(s.surface)) unpavedM += m
    }
  }

  const points = coords.map(([lng, lat]) => ({ lat, lng }))
  const matches = cols.length > 0 ? matchSides(points, cols) : []
  const colOnLine: ColOnLine[] = matches.map((m) => ({
    colId: m.colId,
    colName: m.colName,
    atKm: round1((cum[m.summitIdx] ?? 0) / 1000),
    side: sideOf(m),
  }))

  return {
    distanceKm: round1(totalM / 1000),
    gainM: Math.round(totalGain(coords.map((c) => c[2]))),
    endsFromStartM: first && last ? Math.round(haversineDistance([first[0], first[1]], [last[0], last[1]])) : 0,
    startFromAskedM:
      first && askedStart ? Math.round(haversineDistance([askedStart.lng, askedStart.lat], [first[0], first[1]])) : 0,
    riddenTwice: Math.round(riddenTwiceShare(coords) * 1000) / 1000,
    mainShare: roads && roads.totalKm > 0 ? roads.mainKm / roads.totalKm : null,
    mainKm: roads ? roads.mainKm : null,
    unpavedShare: unpavedM !== null && totalM > 0 ? unpavedM / totalM : null,
    unpavedKm: unpavedM !== null ? round1(unpavedM / 1000) : null,
    surfaceKnownShare: knownM !== null && totalM > 0 ? knownM / totalM : null,
    cols: colOnLine,
    matches,
  }
}

export function sideOf(m: SideMatch): ColSide {
  if (m.kind === 'side') return { kind: 'side', versantId: m.versantId, place: m.place }
  return m.reason === 'no-sides' ? { kind: 'no_sides' } : { kind: 'unlisted' }
}

/** An asked col the builder resolved (or not), for the receipt */
export type AskedCol = { asked: string; col: null } | { asked: string; col: ColDetail; tooFar: boolean }

const pct = (share: number) => Math.round(share * 1000) / 10

/** The receipt lines of one measured loop, in the order the card shows them */
export function receiptOf(m: LoopMeasure, c: RideConstraints, asked: readonly AskedCol[]): ReceiptLine[] {
  const lines: ReceiptLine[] = []
  if (c.distanceKm !== null) {
    const ok = Math.abs(m.distanceKm - c.distanceKm) <= c.distanceKm * DISTANCE_TOLERANCE
    lines.push({
      item: 'distance',
      status: ok ? 'hit' : 'miss',
      askedKm: c.distanceKm,
      measuredKm: m.distanceKm,
      tolerancePct: DISTANCE_TOLERANCE * 100,
    })
  }
  if (c.elevationGainM !== null) {
    const ok = Math.abs(m.gainM - c.elevationGainM) <= c.elevationGainM * GAIN_TOLERANCE
    lines.push({
      item: 'climbing',
      status: ok ? 'hit' : 'miss',
      askedM: c.elevationGainM,
      measuredM: m.gainM,
      tolerancePct: GAIN_TOLERANCE * 100,
    })
  } else if (c.terrain) {
    const perKm = m.distanceKm > 0 ? m.gainM / m.distanceKm : 0
    const limit = c.terrain === 'flat' ? FLAT_MAX_M_PER_KM : HILLY_MIN_M_PER_KM
    const ok = c.terrain === 'flat' ? perKm <= limit : perKm >= limit
    lines.push({
      item: 'terrain',
      status: ok ? 'hit' : 'miss',
      asked: c.terrain,
      measuredMPerKm: round1(perKm),
      limitMPerKm: limit,
    })
  }
  if (c.loop) {
    const ok = m.startFromAskedM <= LOOP_CLOSE_M && m.endsFromStartM <= LOOP_CLOSE_M && m.riddenTwice <= LOOP_MAX_TWICE
    lines.push({
      item: 'loop',
      status: ok ? 'hit' : 'miss',
      startFromAskedM: m.startFromAskedM,
      endsFromStartM: m.endsFromStartM,
      riddenTwicePct: pct(m.riddenTwice),
      limitPct: LOOP_MAX_TWICE * 100,
    })
  }
  for (const key of c.avoid) lines.push(avoidLine(key, m))
  for (const a of asked) lines.push(colLine(a, m))
  lines.push({ item: 'water', status: 'not_checked' })
  return lines
}

function avoidLine(key: AvoidKey, m: LoopMeasure): ReceiptLine {
  if (key === 'main_roads') {
    if (m.mainShare === null) {
      return {
        item: 'avoid_main_roads',
        status: 'not_checked',
        mainKm: null,
        mainPct: null,
        limitPct: MAIN_ROADS_MAX * 100,
      }
    }
    return {
      item: 'avoid_main_roads',
      status: m.mainShare <= MAIN_ROADS_MAX ? 'hit' : 'miss',
      mainKm: round1(m.mainKm ?? 0),
      mainPct: pct(m.mainShare),
      limitPct: MAIN_ROADS_MAX * 100,
    }
  }
  if (m.unpavedShare === null || m.surfaceKnownShare === null) {
    return {
      item: 'avoid_unpaved',
      status: 'not_checked',
      unpavedKm: null,
      unpavedPct: null,
      knownPct: null,
      limitPct: UNPAVED_MAX * 100,
    }
  }
  // Too much untagged road to say "paved": a measured miss still shows, a hit needs the data
  const status: ReceiptStatus =
    m.unpavedShare > UNPAVED_MAX ? 'miss' : m.surfaceKnownShare >= SURFACE_KNOWN_MIN ? 'hit' : 'not_checked'
  return {
    item: 'avoid_unpaved',
    status,
    unpavedKm: m.unpavedKm,
    unpavedPct: pct(m.unpavedShare),
    knownPct: pct(m.surfaceKnownShare),
    limitPct: UNPAVED_MAX * 100,
  }
}

function colLine(a: AskedCol, m: LoopMeasure): ReceiptLine {
  if (!a.col) return { item: 'col', status: 'not_checked', asked: a.asked, colId: null, reason: 'unknown_name' }
  const { id, name } = a.col
  const passes = m.matches.filter((p) => p.colId === id)
  if (passes.length === 0) {
    if (a.tooFar) return { item: 'col', status: 'miss', asked: a.asked, colId: id, colName: name, reason: 'too_far' }
    return { item: 'col', status: 'miss', asked: a.asked, colId: id, colName: name, reason: 'not_passed', side: null }
  }
  // A listed side wins over another pass of the same col (over it and back)
  const best = passes.find((p) => p.kind === 'side') ?? passes[0]
  return { item: 'col', status: 'hit', asked: a.asked, colId: id, colName: name, reason: 'passed', side: sideOf(best) }
}

/** The receipt's misses (the builder ranks loops on them) */
export function missCount(lines: readonly ReceiptLine[]): number {
  return lines.filter((l) => l.status === 'miss').length
}
