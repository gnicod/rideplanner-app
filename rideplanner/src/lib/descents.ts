import type { POI } from '../types'
import { isDemProfile } from './dem-profile'
import {
  detectCols,
  maxGradient,
  MAX_GRAD_CAP,
  MAX_GRAD_LONG_MIN_SECTION,
  MAX_GRAD_LONG_RUN,
  smoothRange,
  type DetectedClimb,
  type ElevationSample,
  type KmBlock,
} from './climbs'

// Descents of a route: the climb detector run on the reversed profile, so a descent gets the
// same foot/top placement and the same merge rules as a climb (a short rise inside a descent
// doesn't end it). Pure: the climb card, the FIT export and the roadbook all read it.
// Figures only: never speeds, danger ratings, hairpin counts or a max over less than 500 m.

/** A median gap between samples above this: the file is too coarse to say how a descent drops */
export const SPARSE_MEDIAN_GAP_M = 100
/** Blocks are read off elevation smoothed over this window (±250 m): no DEM spikes */
export const DESCENT_SMOOTH_HALF = 250
/** A last partial block shorter than this share of a block joins the previous one */
const BLOCK_MIN_TAIL_SHARE = 0.3
/** A descent's top this close before a climb's top (or after it) is that climb's descent */
const TOP_MATCH_M = 1000

export interface Descent {
  /** Index of the top (start of the descent) and of the bottom in the profile */
  topIdx: number
  bottomIdx: number
  /** Metres from the route start */
  startDist: number
  endDist: number
  lengthM: number
  /** Height lost, metres (positive) */
  dropM: number
  /** Average gradient, % (negative) */
  avgGrad: number
  /** The steepest 500 m: negative %, km from the route start. Null on descents under 600 m */
  steepest: { grad: number; start: number; end: number } | null
  /** Km from the top to the finish */
  toGoKm: number
}

export type ProfileDensity = 'ok' | 'sparse' | 'none'

/**
 * Whether a profile can carry descent figures: 'none' with no elevation (fewer than two
 * samples, or every sample at the same height), 'sparse' when the median gap between samples
 * is over SPARSE_MEDIAN_GAP_M (a GPX with a point every few hundred metres)
 */
export function profileDensity(data: readonly ElevationSample[]): ProfileDensity {
  if (data.length < 2) return 'none'
  let lo = Infinity
  let hi = -Infinity
  for (const p of data) {
    if (!Number.isFinite(p.elevation)) return 'none'
    if (p.elevation < lo) lo = p.elevation
    if (p.elevation > hi) hi = p.elevation
  }
  if (hi - lo < 1) return 'none'
  return medianGap(data) > SPARSE_MEDIAN_GAP_M ? 'sparse' : 'ok'
}

/** Median distance between neighbouring samples, metres (0 under two samples) */
export function medianGap(data: readonly ElevationSample[]): number {
  if (data.length < 2) return 0
  const gaps: number[] = []
  for (let i = 1; i < data.length; i++) gaps.push(data[i].distance - data[i - 1].distance)
  gaps.sort((a, b) => a - b)
  const mid = gaps.length >> 1
  return gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2
}

/** The profile read backwards: distance from the finish, same elevations */
function reversed(data: readonly ElevationSample[]): ElevationSample[] {
  const n = data.length
  const total = data[n - 1].distance
  const out: ElevationSample[] = new Array(n)
  for (let i = 0; i < n; i++) {
    const p = data[n - 1 - i]
    out[i] = { distance: total - p.distance, elevation: p.elevation }
  }
  return out
}

/** Median of five neighbours: drops a one- or two-sample DEM pit (a bridge over a gorge) */
function median5(data: readonly ElevationSample[], i: number, lo: number, hi: number): number {
  const w: number[] = []
  for (let k = Math.max(lo, i - 2); k <= Math.min(hi, i + 2); k++) w.push(data[k].elevation)
  w.sort((a, b) => a - b)
  return w[w.length >> 1]
}

/**
 * Steepest drop over at least `minRun` metres of lo..hi: a positive % and where it starts
 * (km). A descent's DEM has pits where the road crosses a gorge on a bridge (a 30 m hole
 * reads as a 16% drop): a 5-sample median takes them out first. On a steady slope the
 * median is the middle sample, so real gradients are untouched
 */
function steepestDrop(data: readonly ElevationSample[], lo: number, hi: number, minRun: number): { grad: number; at: number } {
  const neg: ElevationSample[] = []
  for (let i = lo; i <= hi; i++) neg.push({ distance: data[i].distance, elevation: -median5(data, i, lo, hi) })
  return maxGradient(neg, 0, neg.length - 1, minRun)
}

/** Forward descent from a climb found on the reversed profile */
function toDescent(data: readonly ElevationSample[], c: DetectedClimb): Descent {
  const n = data.length
  const total = data[n - 1].distance
  const topIdx = n - 1 - c.peakIdx
  const bottomIdx = n - 1 - c.valleyIdx
  const startDist = data[topIdx].distance
  const endDist = data[bottomIdx].distance
  const lengthM = endDist - startDist
  const avgDrop = Math.min(c.avgGrad, MAX_GRAD_CAP)
  let steepest: Descent['steepest'] = null
  // Terrain-tile heights: no measured steepest 500 m (lib/dem-profile)
  if (lengthM >= MAX_GRAD_LONG_MIN_SECTION && !isDemProfile(data)) {
    // Same rule as a climb's steepest 500 m: no gentler than the average, no steeper than the
    // steepest 100 m inside it (the window edges can make it look so by a fraction)
    const long = steepestDrop(data, topIdx, bottomIdx, MAX_GRAD_LONG_RUN)
    const short = steepestDrop(data, topIdx, bottomIdx, 100)
    const grad = Math.min(Math.max(short.grad, avgDrop), Math.max(long.grad, avgDrop))
    steepest = { grad: -grad, start: long.at, end: Math.min(endDist / 1000, long.at + MAX_GRAD_LONG_RUN / 1000) }
  }
  return {
    topIdx,
    bottomIdx,
    startDist,
    endDist,
    lengthM,
    dropM: c.gain,
    avgGrad: -c.avgGrad,
    steepest,
    toGoKm: (total - startDist) / 1000,
  }
}

/** Detect the descents of a route, in route order (empty when the profile can't carry them) */
export function detectDescents(data: readonly ElevationSample[]): Descent[] {
  if (data.length < 10 || profileDensity(data) !== 'ok') return []
  return detectCols(reversed(data))
    .map((c) => toDescent(data, c))
    .sort((a, b) => a.startDist - b.startDist)
}

const cache = new WeakMap<readonly ElevationSample[], Descent[]>()

/** detectDescents once per profile array: the card, the export and the roadbook share it */
export function descentsFor(data: readonly ElevationSample[]): Descent[] {
  let d = cache.get(data)
  if (!d) {
    d = detectDescents(data)
    cache.set(data, d)
  }
  return d
}

/** Smoothed elevation at distance d, from `smoothed` over the samples lo.. (binary search) */
function smoothedAt(data: readonly ElevationSample[], smoothed: number[], lo: number, d: number): number {
  let a = 0
  let b = smoothed.length - 1
  if (d <= data[lo].distance) return smoothed[0]
  if (d >= data[lo + b].distance) return smoothed[b]
  while (b - a > 1) {
    const m = (a + b) >> 1
    if (data[lo + m].distance <= d) a = m
    else b = m
  }
  const d0 = data[lo + a].distance
  const d1 = data[lo + b].distance
  const t = d1 > d0 ? (d - d0) / (d1 - d0) : 0
  return smoothed[a] + (smoothed[b] - smoothed[a]) * t
}

/**
 * Signed gradient per block of `blockM` metres (1000, or 500 for Full data) from the top down,
 * read off elevation smoothed over ±DESCENT_SMOOTH_HALF, so one DEM spike can't make a block.
 * A tail under 30% of a block joins the last one; a descent shorter than a block is one block
 */
export function descentBlocks(data: readonly ElevationSample[], d: Descent, blockM: number): KmBlock[] {
  const lo = d.topIdx
  const hi = d.bottomIdx
  if (hi <= lo) return []
  const smoothed = smoothRange(data as ElevationSample[], lo, hi, DESCENT_SMOOTH_HALF)
  const edges: number[] = [d.startDist]
  for (let x = d.startDist + blockM; x < d.endDist; x += blockM) edges.push(x)
  if (edges.length > 1 && d.endDist - edges[edges.length - 1] < blockM * BLOCK_MIN_TAIL_SHARE) edges.pop()
  edges.push(d.endDist)
  const blocks: KmBlock[] = []
  for (let b = 0; b < edges.length - 1; b++) {
    const d0 = edges[b]
    const d1 = edges[b + 1]
    const fall = smoothedAt(data, smoothed, lo, d1) - smoothedAt(data, smoothed, lo, d0)
    const grad = Math.max(-MAX_GRAD_CAP, Math.min(MAX_GRAD_CAP, (fall / (d1 - d0)) * 100))
    blocks.push({ start: d0 / 1000, end: d1 / 1000, grad })
  }
  return blocks
}

/** "−8": a block's signed figure, with a true minus sign (0 has none) */
export function signedGrade(grad: number, digits = 0): string {
  const v = Number(grad.toFixed(digits))
  if (v === 0) return (0).toFixed(digits)
  return v < 0 ? `−${Math.abs(v).toFixed(digits)}` : `+${v.toFixed(digits)}`
}

/** Width of a bold figure in the strip's SVG units, per unit of font size (wide side) */
const STRIP_CHAR_EM = 0.62

/**
 * Whether a block's figure ("−13") fits inside the block at this font size, with a unit
 * of air each side. A narrow block (the tail of a descent) drops its figure: printed
 * centred it would run past the strip's end and be cut
 */
export function blockLabelFits(label: string, blockWidth: number, fontSize: number): boolean {
  return label.length * STRIP_CHAR_EM * fontSize + 2 <= blockWidth
}

/** A descent whose bottom is this close to the finish (or closer) can be the last descent */
export const LAST_DESCENT_M = 20_000

/**
 * The final descent before the finish: the last descent of the route, when its bottom is
 * within LAST_DESCENT_M of the finish (a descent then 40 km of valley isn't "the last
 * descent" a rider plans a finale around). Null otherwise
 */
export function lastDescent(descents: readonly Descent[], totalM: number): Descent | null {
  const last = descents[descents.length - 1]
  if (!last || totalM - last.endDist > LAST_DESCENT_M) return null
  return last
}

/**
 * The descent that follows each climb, keyed by the climb's peakIdx: the first descent whose
 * top is at that climb's top (within TOP_MATCH_M) or after it, before the next climb's top
 */
export function descentsAfterClimbs(climbs: readonly DetectedClimb[], descents: readonly Descent[]): Map<number, Descent> {
  const out = new Map<number, Descent>()
  const ordered = [...climbs].sort((a, b) => a.endDist - b.endDist)
  const used = new Set<Descent>()
  ordered.forEach((c, i) => {
    const next = ordered[i + 1]
    const d = descents.find((x) =>
      !used.has(x) && x.startDist >= c.endDist - TOP_MATCH_M && (!next || x.startDist < next.endDist - TOP_MATCH_M),
    )
    if (d) {
      used.add(d)
      out.set(c.peakIdx, d)
    }
  })
  return out
}

// ── FIT course points ───────────────────────────────────────────────────────

const FIT_NAME_MAX_BYTES = 15
/** Name prefix of a descent top course point ("Desc 12k -7.1%") */
export const DESCENT_PREFIX = 'Desc'

/** "Desc 12k -7.1%": whole km from 10 km, one decimal below; ASCII, at most 15 bytes */
export function descentPointName(d: Descent): string {
  const km = d.lengthM / 1000
  const grad = `${d.avgGrad.toFixed(1)}%`
  const long = `${DESCENT_PREFIX} ${km >= 10 ? Math.round(km) : km.toFixed(1)}k ${grad}`
  if (long.length <= FIT_NAME_MAX_BYTES) return long
  return `${DESCENT_PREFIX} ${Math.round(km)}k ${grad}`.slice(0, FIT_NAME_MAX_BYTES)
}

/** One generic course point per descent top, for the export's extraPois (ids "descent-top-<km>") */
export function descentTopPois(
  data: readonly (ElevationSample & { lat: number; lng: number })[],
  descents: readonly Descent[],
  existing: readonly Pick<POI, 'id'>[] = [],
): POI[] {
  const ids = new Set(existing.map((p) => p.id))
  const out: POI[] = []
  for (const d of descents) {
    const id = `descent-top-${Math.round(d.startDist)}`
    if (ids.has(id)) continue
    const p = data[d.topIdx]
    out.push({
      id,
      name: descentPointName(d),
      category: 'generic',
      lat: p.lat,
      lng: p.lng,
      distanceFromRoute: 0,
      distanceAlongRoute: Math.round(d.startDist),
    })
  }
  return out
}
