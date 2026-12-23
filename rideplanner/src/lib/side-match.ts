// Route Check side matching: which curated side of a col a line we did NOT route rides.
//
// The line is whatever the rider dropped (a GPX from a club, an organiser, a GPS head unit):
// GPS drift, sparse points, gaps, a partial climb, the side ridden down. The rule is the
// Route Check honesty ruling 1: a line gets a listed side only when it rides that side from
// its foot to its top, in the climbing direction, inside a corridor around our own side line,
// with no long stretch missing. Anything else is "Not a listed side". A sub-segment is not a
// side. Nothing is estimated: the figures shown for a matched side are the curated side's.
//
// Geometry only: the line's own elevation (if any) is never read, so a file with bad or no
// <ele> matches the same way.
//
// Interface (Build A, the Check card, consumes it):
//   matchSides(line, cols) => SideMatch[]   one entry per pass over a curated col's summit:
//                                           { kind: 'side', versantId, place, evidence } or
//                                           { kind: 'unlisted', reason, best? }
//   sideMatchAt(matches, idx, colId?)       the entry whose summit pass holds line index idx
//   climbSideFromMatch(match)               the ClimbSide the side line takes
//   sideRuleFromMatches(matches)            the side rule to hand nameClimbs (cols.ts), so the
//                                           climb card, roadbook and FIT name read the same side
// `cols` = the curated cols near the line WITH their sides (ColDetail, /cols/:id). A col whose
// sides are not loaded must not be passed as side-less: that would read "Not a listed side".
// Wording: kind 'side' -> "Listed side: from {place}"; kind 'unlisted' (any reason) -> "Not a
// listed side" (decision.md's "via Col X" for a summit reached by another road). Cost: ~0.1-0.5 s
// for a 30,000-point day in Node; run it once per dropped file.
//
// Pure: no React, no store, no network (side-match.test.ts runs the corpus).

import { colSummitPoints, COL_MATCH_RADIUS_M, type ClimbSide, type ColDetail, type SideRule, type Versant } from './cols'

/** A point of the dropped line */
export interface LinePoint {
  lat: number
  lng: number
}

/**
 * Corridor half-width, metres: a point of the curated side counts as ridden when the line
 * passes within this distance of it. 26 real public GPS ascents (OpenStreetMap traces, checked
 * by their timestamps) sit 1.5 m from our side lines at the median, 8 m at p95 and 32 m at p99;
 * 0.55 % of side points lie beyond 40 m and are absorbed by the gap rules. A parallel road is
 * what this must keep out: at 55 m a line stopping 400 m under one summit already passed
 * (Sóller's top hairpins fold inside it), and the corpus's parallel road runs 60 m off
 */
export const SIDE_CORRIDOR_M = 40
/** The side's line is checked every this many metres */
export const SIDE_STEP_M = 20
/** Share of the side's length the line must ride (inside the corridor, in order) */
export const SIDE_MIN_COVERAGE = 0.9
/**
 * Longest stretch of the side the line may miss at the foot or the top, metres. The curated
 * foot is where the flat approach was trimmed (±100 m), and a sparse file (1 point per 100 m)
 * may start or stop between points. Starting 300 m up the side is a sub-segment: not a side.
 * A file that starts or stops on the side is measured from its first or last fix
 */
export const SIDE_MAX_END_GAP_M = 150
/**
 * Longest stretch the line may miss inside the side, metres: a 300 m GPS dropout (a tunnel, a
 * gorge), or a straight chord across a hairpin in a hand-drawn line. A longer miss is another
 * road for part of the climb, so the side's figures would not be the rider's
 */
export const SIDE_MAX_GAP_M = 400
/** An up-coverage at least this large (but short of a match) reads as a partial side */
export const SIDE_PARTIAL_COVERAGE = 0.2

/** The thresholds in one object (tests and the corpus sweep vary them; the app uses the defaults) */
export interface SideMatchRules {
  corridorM: number
  minCoverage: number
  maxEndGapM: number
  maxGapM: number
}

export const SIDE_MATCH_RULES: SideMatchRules = {
  corridorM: SIDE_CORRIDOR_M,
  minCoverage: SIDE_MIN_COVERAGE,
  maxEndGapM: SIDE_MAX_END_GAP_M,
  maxGapM: SIDE_MAX_GAP_M,
}

/**
 * Two runs of the line near a summit are one pass when it stays this close to the summit in
 * between (hairpins under the col), metres
 */
const PASS_MERGE_M = 600

/**
 * Stall guard: over STALL_WINDOW_M of side, a ridden stretch moves at least this share of it
 * along the line. A sparse line cutting a hairpin apex still moves ~1/3 (a 100 m chord)
 */
const STALL_WINDOW_M = 120
const STALL_MIN_ADVANCE = 0.25

/** How much further back (line metres) the march may look than the side distance walked */
const WINDOW_STRETCH = 2.5
/** ...plus this many metres (sparse points, a jittery file whose length inflates) */
const WINDOW_SLACK_M = 250
/** How far the march may step "the wrong way" along the line (jitter around one point) */
const BACKTRACK_M = 40

/** Evidence for one side against one summit pass of the line */
export interface SideEvidence {
  versantId: string
  /** 'up': the line rides the side foot to top; 'down': top to foot (a descent, never a match) */
  direction: 'up' | 'down'
  /** Share of the side's length ridden inside the corridor, in order, 0..1 (3 decimals) */
  coverage: number
  /** The side's length, metres (our densified line) */
  sideLengthM: number
  /** Longest missed stretch inside the side, metres */
  maxGapM: number
  /** Missed stretch at the side's foot, metres */
  footGapM: number
  /** Missed stretch at the side's top, metres */
  topGapM: number
  /** Largest distance from a ridden side point to the line, metres (whole metres) */
  maxDeviationM: number
  /** Mean of the same, metres (1 decimal) */
  meanDeviationM: number
  /** Line index (segment start) at the side's foot / top, null when that end is missed */
  footIdx: number | null
  topIdx: number | null
}

/** Why a pass got no listed side */
export type UnlistedReason =
  /** The col has no curated sides (yet) */
  | 'no-sides'
  /** The line rides part of a listed side up (a start part-way up, a long miss, a shortcut) */
  | 'partial'
  /** The line reaches the summit by no listed side (another road, or from above) */
  | 'other-road'

interface MatchBase {
  colId: string
  colName: string
  /** Line index nearest the summit in this pass */
  summitIdx: number
  /** The pass: the run of line indices within COL_MATCH_RADIUS_M of the summit */
  passStartIdx: number
  passEndIdx: number
  /** A listed side the line rides DOWN from this pass (information only, never a match) */
  descendsVersantId?: string
}

export type SideMatch =
  | (MatchBase & { kind: 'side'; versantId: string; place: string; evidence: SideEvidence })
  | (MatchBase & { kind: 'unlisted'; reason: UnlistedReason; best?: SideEvidence })

// ---------------------------------------------------------------------------------------
// Local metric frame (equirectangular around the col: < 0.5 % error over 40 km)
// ---------------------------------------------------------------------------------------

interface Frame {
  lat0: number
  lng0: number
  kx: number
  ky: number
}

function frameAt(lat0: number, lng0: number): Frame {
  return { lat0, lng0, kx: 111_320 * Math.cos((lat0 * Math.PI) / 180), ky: 110_574 }
}

function toXY(f: Frame, lat: number, lng: number): [number, number] {
  return [(lng - f.lng0) * f.kx, (lat - f.lat0) * f.ky]
}

/** A projected line: x/y per point and cumulative length per point */
interface Projected {
  x: Float64Array
  y: Float64Array
  cum: Float64Array
}

function project(f: Frame, line: readonly LinePoint[]): Projected {
  const n = line.length
  const x = new Float64Array(n)
  const y = new Float64Array(n)
  const cum = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const [px, py] = toXY(f, line[i].lat, line[i].lng)
    x[i] = px
    y[i] = py
    if (i > 0) cum[i] = cum[i - 1] + Math.hypot(px - x[i - 1], py - y[i - 1])
  }
  return { x, y, cum }
}

/** Distance from (px,py) to segment i..i+1 and the position along the line (metres) there */
function toSegment(l: Projected, i: number, px: number, py: number): { d: number; pos: number } {
  const ax = l.x[i]
  const ay = l.y[i]
  const dx = l.x[i + 1] - ax
  const dy = l.y[i + 1] - ay
  const len2 = dx * dx + dy * dy
  let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0
  t = Math.max(0, Math.min(1, t))
  const cx = ax + t * dx
  const cy = ay + t * dy
  return { d: Math.hypot(px - cx, py - cy), pos: l.cum[i] + t * (l.cum[i + 1] - l.cum[i]) }
}

/** The side's line densified every SIDE_STEP_M, foot first: x/y and distance from the foot */
function densifySide(f: Frame, v: Versant): { x: number[]; y: number[]; d: number[] } {
  const x: number[] = []
  const y: number[] = []
  const d: number[] = []
  let acc = 0
  for (let i = 0; i < v.geometry.length; i++) {
    const [px, py] = toXY(f, v.geometry[i][1], v.geometry[i][0])
    if (i === 0) {
      x.push(px)
      y.push(py)
      d.push(0)
      continue
    }
    const [sx, sy] = toXY(f, v.geometry[i - 1][1], v.geometry[i - 1][0])
    const seg = Math.hypot(px - sx, py - sy)
    if (seg === 0) continue
    const steps = Math.max(1, Math.ceil(seg / SIDE_STEP_M))
    for (let s = 1; s <= steps; s++) {
      const t = s / steps
      x.push(sx + t * (px - sx))
      y.push(sy + t * (py - sy))
      acc += seg / steps
      d.push(acc)
    }
  }
  return { x, y, d }
}

/**
 * Line segments bucketed on a square grid (cell = the corridor), so a side point only looks
 * at the segments that can be inside its corridor, whatever the window length
 */
interface SegmentGrid {
  cell: number
  cells: Map<number, number[]>
}

const cellKey = (gx: number, gy: number) => (gx + 1_000_000) * 2_000_000 + (gy + 1_000_000)

function buildGrid(l: Projected, cell: number, box: [number, number, number, number]): SegmentGrid {
  const cells = new Map<number, number[]>()
  const add = (k: number, i: number) => {
    const list = cells.get(k)
    if (!list) cells.set(k, [i])
    else if (list[list.length - 1] !== i) list.push(i)
  }
  for (let i = 0; i < l.x.length - 1; i++) {
    const ax = l.x[i]
    const ay = l.y[i]
    const dx = l.x[i + 1] - ax
    const dy = l.y[i + 1] - ay
    if (Math.max(ax, ax + dx) < box[0] || Math.min(ax, ax + dx) > box[2] || Math.max(ay, ay + dy) < box[1] || Math.min(ay, ay + dy) > box[3]) continue
    // Walk the segment every half cell (a long straight jump fills a line of cells, not
    // its whole bounding box); queries look one cell further out to make up for the step
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (cell / 2)))
    for (let s = 0; s <= steps; s++) {
      const x = ax + (dx * s) / steps
      const y = ay + (dy * s) / steps
      if (x < box[0] || x > box[2] || y < box[1] || y > box[3]) continue
      add(cellKey(Math.floor(x / cell), Math.floor(y / cell)), i)
    }
  }
  return { cell, cells }
}

/** First segment index whose end is at or after line position pos (metres) */
function segmentAt(l: Projected, pos: number): number {
  let lo = 0
  let hi = l.cum.length - 2
  if (hi < 0) return 0
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (l.cum[mid + 1] < pos) lo = mid + 1
    else hi = mid
  }
  return lo
}

/**
 * A file's first or last fix within the end-gap budget plus twice the corridor (line metres:
 * jitter makes a file longer than the road) of where its march first or last met the side is
 * that end of the ridden stretch: the file starts (or stops) on the side there. A file that
 * starts further up and rolls down to the foot first is not concerned (its foot is reached
 * after more line than that)
 */
const fixZoneM = (rules: SideMatchRules) => rules.maxEndGapM + 2 * rules.corridorM
/** ...and the fix is placed on the side no further than this from that meeting point */
const FIX_REACH_M = 500

/**
 * Where a fix of the file lies along the side (metres from the foot): its projection on the
 * nearest side segment inside the corridor, among side positions in [from, to]; null when no
 * side segment there is inside the corridor
 */
function sidePositionOf(side: { x: number[]; y: number[]; d: number[] }, px: number, py: number, corridorM: number, from: number, to: number): number | null {
  let best = Infinity
  let at: number | null = null
  for (let k = 0; k < side.x.length - 1; k++) {
    if (side.d[k + 1] < from || side.d[k] > to) continue
    const ax = side.x[k]
    const ay = side.y[k]
    const dx = side.x[k + 1] - ax
    const dy = side.y[k + 1] - ay
    const len2 = dx * dx + dy * dy
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0
    const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
    if (d <= corridorM && d < best) {
      best = d
      at = side.d[k] + t * (side.d[k + 1] - side.d[k])
    }
  }
  return at
}

/**
 * Walk the side from its top down to its foot, following the line from the summit pass:
 * backwards for 'up' (the line climbed it), forwards for 'down'. Each side point takes the
 * nearest line position inside a window that only moves one way (the order rule), and counts
 * as ridden when that position is inside the corridor
 */
function march(l: Projected, grid: SegmentGrid, side: { x: number[]; y: number[]; d: number[] }, startPos: number, direction: 'up' | 'down', limit: number, versantId: string, rules: SideMatchRules): SideEvidence {
  const K = side.x.length - 1
  const sign = direction === 'up' ? -1 : 1
  const lineEnd = l.cum[l.cum.length - 1]
  const covered: boolean[] = new Array(K + 1).fill(false)
  const posAt: number[] = new Array(K + 1).fill(NaN)
  const devAt: number[] = new Array(K + 1).fill(NaN)
  let cursor = startPos
  let lastMatchedD = side.d[K]
  for (let k = K; k >= 0; k--) {
    const walked = Math.abs(lastMatchedD - side.d[k])
    const reach = walked * WINDOW_STRETCH + WINDOW_SLACK_M
    // Window along the line (metres): mostly in the march direction, a little the other way
    const lo = sign < 0 ? Math.max(limit, cursor - reach) : Math.max(0, cursor - BACKTRACK_M)
    const hi = sign < 0 ? Math.min(lineEnd, cursor + BACKTRACK_M) : Math.min(limit, cursor + reach)
    let bestD = Infinity
    let bestPos = NaN
    const c = rules.corridorM
    const px = side.x[k]
    const py = side.y[k]
    for (let gx = Math.floor((px - c) / grid.cell) - 1; gx <= Math.floor((px + c) / grid.cell) + 1; gx++) {
      for (let gy = Math.floor((py - c) / grid.cell) - 1; gy <= Math.floor((py + c) / grid.cell) + 1; gy++) {
        const list = grid.cells.get(cellKey(gx, gy))
        if (!list) continue
        for (const i of list) {
          // A cheap cut on the segment's own span along the line
          if (l.cum[i + 1] < lo - 1e-6 || l.cum[i] > hi + 1e-6) continue
          const r = toSegment(l, i, px, py)
          if (r.pos < lo - 1e-6 || r.pos > hi + 1e-6) continue
          // Prefer the nearest; on a tie the one closest to the cursor (stay on this pass)
          if (r.d < bestD - 1e-9 || (Math.abs(r.d - bestD) <= 1e-9 && Math.abs(r.pos - cursor) < Math.abs(bestPos - cursor))) {
            bestD = r.d
            bestPos = r.pos
          }
        }
      }
    }
    if (bestD <= rules.corridorM) {
      covered[k] = true
      posAt[k] = bestPos
      devAt[k] = bestD
      // The cursor never steps back past where it was (the order rule)
      cursor = sign < 0 ? Math.min(cursor, bestPos) : Math.max(cursor, bestPos)
      lastMatchedD = side.d[k]
    }
  }

  // Stall guard: side points the line only "covers" by being near them, not by riding past
  // them. Where the side folds inside the corridor (zigzags at Sa Calobra's port: 300 m of
  // road in a 60 m box) a line starting at the top of the zigzags is near all of them. A
  // ridden stretch moves along the line as it moves along the side
  const along = -sign
  const near = covered.slice()
  for (let k = 0; k <= K; k++) {
    if (!near[k]) continue
    let j = k + 1
    while (j <= K && (!near[j] || side.d[j] - side.d[k] < STALL_WINDOW_M)) j++
    let ref = j <= K ? j : -1
    if (ref < 0) {
      // Near the top: look back instead
      let b = k - 1
      while (b >= 0 && (!near[b] || side.d[k] - side.d[b] < STALL_WINDOW_M)) b--
      ref = b
    }
    if (ref < 0) continue
    const advance = (along * (posAt[Math.max(k, ref)] - posAt[Math.min(k, ref)])) / Math.abs(side.d[ref] - side.d[k])
    if (advance < STALL_MIN_ADVANCE) covered[k] = false
  }

  // Coverage: side steps with both ends ridden. Gaps: runs of missed steps
  const total = side.d[K]
  let ridden = 0
  let maxGap = 0
  let run = 0
  let footGap = 0
  let firstCovered = -1
  let lastCovered = -1
  for (let k = 0; k <= K; k++) {
    if (covered[k]) {
      if (firstCovered < 0) firstCovered = k
      lastCovered = k
    }
  }
  if (firstCovered < 0) {
    return { versantId, direction, coverage: 0, sideLengthM: Math.round(total), maxGapM: Math.round(total), footGapM: Math.round(total), topGapM: Math.round(total), maxDeviationM: 0, meanDeviationM: 0, footIdx: null, topIdx: null }
  }
  footGap = side.d[firstCovered]
  let topGap = total - side.d[lastCovered]
  // The file's own ends: a file that starts (or stops) ON the side starts there. Around its
  // first fix the corridor and a curve of the road can lend it the 40-120 m of side before
  // it, and a file starting 160 m up would read a 120 m foot gap and pass
  const lastFix = l.x.length - 1
  const footFix = sign < 0 ? 0 : lastFix
  const topFix = sign < 0 ? lastFix : 0
  if (Math.abs(posAt[firstCovered] - l.cum[footFix]) <= fixZoneM(rules)) {
    const s = sidePositionOf(side, l.x[footFix], l.y[footFix], rules.corridorM, 0, side.d[firstCovered] + FIX_REACH_M)
    if (s !== null) footGap = Math.max(footGap, s)
  }
  if (Math.abs(posAt[lastCovered] - l.cum[topFix]) <= fixZoneM(rules)) {
    const s = sidePositionOf(side, l.x[topFix], l.y[topFix], rules.corridorM, side.d[lastCovered] - FIX_REACH_M, total)
    if (s !== null) topGap = Math.max(topGap, total - s)
  }
  for (let k = firstCovered; k < lastCovered; k++) {
    const step = side.d[k + 1] - side.d[k]
    if (covered[k] && covered[k + 1]) {
      ridden += step
      run = 0
    } else {
      run += step
      maxGap = Math.max(maxGap, run)
    }
  }
  let devMax = 0
  let devSum = 0
  let devN = 0
  for (let k = 0; k <= K; k++) {
    if (!covered[k]) continue
    devMax = Math.max(devMax, devAt[k])
    devSum += devAt[k]
    devN++
  }
  const idxAt = (pos: number) => segmentAt(l, pos)
  return {
    versantId,
    direction,
    coverage: total > 0 ? Math.round((ridden / total) * 1000) / 1000 : 0,
    sideLengthM: Math.round(total),
    maxGapM: Math.round(maxGap),
    footGapM: Math.round(footGap),
    topGapM: Math.round(topGap),
    maxDeviationM: Math.round(devMax),
    meanDeviationM: Math.round((devSum / devN) * 10) / 10,
    footIdx: footGap <= rules.maxEndGapM ? idxAt(posAt[firstCovered]) : null,
    topIdx: topGap <= rules.maxEndGapM ? idxAt(posAt[lastCovered]) : null,
  }
}

/** The evidence clears every rule: foot to top, in the climbing direction, near-full */
export function evidencePasses(e: SideEvidence, rules: SideMatchRules = SIDE_MATCH_RULES): boolean {
  return (
    e.direction === 'up' &&
    e.coverage >= rules.minCoverage &&
    e.footGapM <= rules.maxEndGapM &&
    e.topGapM <= rules.maxEndGapM &&
    e.maxGapM <= rules.maxGapM
  )
}

/**
 * The line's passes over a summit: runs of consecutive segments within `radius` of any of the
 * points. Two runs are one pass when the line stays within PASS_MERGE_M of the summit in
 * between (the last hairpins under a col go in and out of the radius on one ascent); a line
 * that goes further away and comes back makes a second pass
 */
function passesNear(l: Projected, points: [number, number][], radius: number): { start: number; end: number; best: number }[] {
  const n = l.x.length
  const segs = n - 1
  const dist = new Float64Array(segs)
  const nearAt = new Int32Array(segs)
  for (let i = 0; i < segs; i++) {
    let d = Infinity
    let nearIdx = i
    for (const [px, py] of points) {
      const r = toSegment(l, i, px, py)
      if (r.d < d) {
        d = r.d
        // The nearer end of the segment stands for the summit
        nearIdx = r.pos - l.cum[i] <= l.cum[i + 1] - r.pos ? i : i + 1
      }
    }
    dist[i] = d
    nearAt[i] = nearIdx
  }
  const runs: { start: number; end: number; best: number; bestD: number }[] = []
  for (let i = 0; i < segs; i++) {
    if (dist[i] > radius) continue
    const last = runs[runs.length - 1]
    let joined = false
    if (last) {
      // One pass with the previous run when the line never left PASS_MERGE_M in between
      let away = 0
      for (let j = last.end; j < i; j++) away = Math.max(away, dist[j])
      if (away <= PASS_MERGE_M) {
        last.end = i + 1
        if (dist[i] < last.bestD) {
          last.bestD = dist[i]
          last.best = nearAt[i]
        }
        joined = true
      }
    }
    if (!joined) runs.push({ start: i, end: i + 1, best: nearAt[i], bestD: dist[i] })
  }
  return runs.map(({ start, end, best }) => ({ start, end, best }))
}

/** Evidence a beats evidence b: it passes and b doesn't, else more coverage */
function better(a: SideEvidence, b: SideEvidence, rules: SideMatchRules): boolean {
  const pa = evidencePasses(a, rules)
  const pb = evidencePasses(b, rules)
  if (pa !== pb) return pa
  return a.coverage > b.coverage
}

/** Most anchors tried per side and pass */
const MAX_ANCHORS = 6

/**
 * Line positions (metres) where the line comes nearest to a side's top inside a pass: the
 * local minima of the distance, nearest first
 */
function topAnchors(l: Projected, pass: { start: number; end: number }, tx: number, ty: number): number[] {
  const lastSeg = Math.min(pass.end, l.x.length - 2)
  const found: { d: number; pos: number }[] = []
  let prev = Infinity
  let falling: { d: number; pos: number } | null = null
  for (let i = pass.start; i <= lastSeg; i++) {
    const r = toSegment(l, i, tx, ty)
    if (r.d <= prev) falling = r
    else if (falling) {
      found.push(falling)
      falling = null
    }
    prev = r.d
  }
  if (falling) found.push(falling)
  found.sort((a, b) => a.d - b.d)
  return found.slice(0, MAX_ANCHORS).map((f) => f.pos)
}

/**
 * For each pass of the line over a curated col's summit (its pin or the top of one of its
 * sides, within COL_MATCH_RADIUS_M), the listed side the line climbs to it, or "unlisted".
 * `cols` are the cols with their sides loaded (ColDetail); a col with no sides gives
 * 'no-sides'. Two sides both ridden in full (one is the upper part of the other): the longer
 * one, the climb the rider actually did. Ordered by summitIdx
 */
export function matchSides(line: readonly LinePoint[], cols: readonly ColDetail[], rules: SideMatchRules = SIDE_MATCH_RULES): SideMatch[] {
  const out: SideMatch[] = []
  if (line.length < 2) return out
  // A cheap first cut: cols whose summit is nowhere near the line's box
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity
  for (const p of line) {
    minLat = Math.min(minLat, p.lat)
    maxLat = Math.max(maxLat, p.lat)
    minLng = Math.min(minLng, p.lng)
    maxLng = Math.max(maxLng, p.lng)
  }
  const pad = 0.01
  for (const col of cols) {
    const near = colSummitPoints(col).some((p) => p.lat >= minLat - pad && p.lat <= maxLat + pad && p.lon >= minLng - pad && p.lon <= maxLng + pad)
    if (!near) continue
    const f = frameAt(col.lat, col.lon)
    const l = project(f, line)
    const summits = colSummitPoints(col).map((p) => toXY(f, p.lat, p.lon))
    const passes = passesNear(l, summits, COL_MATCH_RADIUS_M)
    if (passes.length === 0) continue
    const sides = col.versants.map((v) => ({ v, dense: densifySide(f, v) }))
    // The grid covers the col's sides (plus the corridor): no side point looks further out
    const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity]
    for (const { dense } of sides) {
      for (let k = 0; k < dense.x.length; k++) {
        box[0] = Math.min(box[0], dense.x[k])
        box[1] = Math.min(box[1], dense.y[k])
        box[2] = Math.max(box[2], dense.x[k])
        box[3] = Math.max(box[3], dense.y[k])
      }
    }
    const cell = Math.max(10, rules.corridorM)
    const margin = rules.corridorM + cell + 1
    const grid = buildGrid(l, cell, [box[0] - margin, box[1] - margin, box[2] + margin, box[3] + margin])
    for (let p = 0; p < passes.length; p++) {
      const pass = passes[p]
      // A side climbed to this pass lies after the previous pass (and one ridden down from it
      // before the next): the march never borrows another pass's road
      const upLimit = p > 0 ? l.cum[passes[p - 1].end] : 0
      const downLimit = p < passes.length - 1 ? l.cum[passes[p + 1].start] : l.cum[l.cum.length - 1]
      const base: MatchBase = { colId: col.id, colName: col.name, summitIdx: pass.best, passStartIdx: pass.start, passEndIdx: pass.end }
      if (sides.length === 0) {
        out.push({ ...base, kind: 'unlisted', reason: 'no-sides' })
        continue
      }
      const ups: { v: Versant; e: SideEvidence }[] = []
      let descends: { v: Versant; e: SideEvidence } | null = null
      for (const { v, dense } of sides) {
        const K = dense.x.length - 1
        // Where this side's top meets the pass: each time the line comes nearest to it (an
        // out-and-back or a summit loop touches it more than once), the best march wins
        let up: SideEvidence | null = null
        let down: SideEvidence | null = null
        for (const startPos of topAnchors(l, pass, dense.x[K], dense.y[K])) {
          const u = march(l, grid, dense, startPos, 'up', upLimit, v.id, rules)
          if (!up || better(u, up, rules)) up = u
          const d = march(l, grid, dense, startPos, 'down', downLimit, v.id, rules)
          if (!down || better({ ...d, direction: 'up' }, { ...down, direction: 'up' }, rules)) down = d
        }
        if (!up || !down) continue
        ups.push({ v, e: up })
        if (evidencePasses({ ...down, direction: 'up' }, rules) && (!descends || down.sideLengthM > descends.e.sideLengthM)) descends = { v, e: down }
      }
      const listed = ups.filter((u) => evidencePasses(u.e, rules)).sort((a, b) => b.e.sideLengthM - a.e.sideLengthM || b.e.coverage - a.e.coverage)
      const withDescent = descends ? { descendsVersantId: descends.v.id } : {}
      if (listed.length > 0) {
        const { v, e } = listed[0]
        out.push({ ...base, ...withDescent, kind: 'side', versantId: v.id, place: v.startName, evidence: e })
        continue
      }
      const best = [...ups].sort((a, b) => b.e.coverage - a.e.coverage)[0]
      const reason: UnlistedReason = best && best.e.coverage >= SIDE_PARTIAL_COVERAGE ? 'partial' : 'other-road'
      out.push({ ...base, ...withDescent, kind: 'unlisted', reason, ...(best ? { best: best.e } : {}) })
    }
  }
  return out.sort((a, b) => a.summitIdx - b.summitIdx)
}

/**
 * The match whose summit pass holds line index `idx` (a detected climb's top on the same
 * line, so the elevation samples must be the points given to matchSides), for col `colId`
 * when given. Null when the climb tops out at no curated col
 */
export function sideMatchAt(matches: readonly SideMatch[], idx: number, colId?: string): SideMatch | null {
  let best: SideMatch | null = null
  for (const m of matches) {
    if (colId !== undefined && m.colId !== colId) continue
    if (idx < m.passStartIdx || idx > m.passEndIdx) continue
    if (!best || Math.abs(m.summitIdx - idx) < Math.abs(best.summitIdx - idx)) best = m
  }
  return best
}

/** The ClimbSide (climb card side line, roadbook, FIT name) a match stands for */
export function climbSideFromMatch(m: SideMatch): ClimbSide {
  return m.kind === 'side' ? { kind: 'side', versantId: m.versantId, place: m.place } : { kind: 'unlisted' }
}

/**
 * The side rule for nameClimbs on a dropped line: the climb's top pass decides; a top with no
 * pass found reads "Not a listed side", never a guessed one. Pass the same points (indices)
 * the elevation data uses
 */
export function sideRuleFromMatches(matches: readonly SideMatch[]): SideRule {
  return (_data, climb, _versants, colId) => {
    const m = sideMatchAt(matches, climb.peakIdx, colId)
    return m ? climbSideFromMatch(m) : { kind: 'unlisted' }
  }
}
