// Climb detection and climb precision stats for the elevation profile.
// Pure functions: no React, no store, so they can be checked with a node script.

import { gainBetweenIndices } from './elevation-gain'
import { isDemProfile } from './dem-profile'

/** The fields of an ElevationPoint these functions read (distance in metres) */
export interface ElevationSample {
  distance: number
  elevation: number
}

/** A 1 km slice of a climb. start/end are km from the route start */
export interface KmBlock {
  start: number
  end: number
  grad: number // average gradient over the block, %
}

export interface SectionStats {
  peakElev: number
  gain: number
  avgGrad: number
  climbDist: number // metres
  startDist: number // metres from the route start
  endDist: number
  /**
   * Steepest stretch of at least MAX_GRAD_RUN metres, %, capped at MAX_GRAD_CAP. Internal
   * only (it caps the 500 m max): never shown, a 100 m window is DEM-noise sized
   */
  maxGrad100: number
  /** Where that stretch starts, km from the route start */
  maxGradAt: number
  /**
   * Steepest stretch of at least MAX_GRAD_LONG_RUN metres, % - a sustained drag rather
   * than a wall. Null on sections shorter than MAX_GRAD_LONG_MIN_SECTION
   */
  maxGrad500: number | null
  /** Where that stretch starts, km from the route start (null with maxGrad500) */
  maxGrad500At: number | null
  kmBlocks: KmBlock[]
}

export interface DetectedClimb extends SectionStats {
  peakIdx: number
  valleyIdx: number
  /** Tops of shorter climbs inside this one (short dips): the col matcher checks them too */
  innerPeaks: number[]
}

/** Minimum run for the max gradient. Shorter spikes are DEM noise, not a wall */
export const MAX_GRAD_RUN = 100
/** Window for the sustained max gradient (a finish drag, not a single wall) */
export const MAX_GRAD_LONG_RUN = 500
/** Sections shorter than this get no sustained max: it would just repeat the average */
export const MAX_GRAD_LONG_MIN_SECTION = 600
/** Half-width of the light smoothing used for the max gradient (a ~50 m window) */
export const MAX_GRAD_SMOOTH_HALF = 25
/** Real roads rarely pass 25%; anything above is a DEM artefact (bridge, tunnel, cliff) */
export const MAX_GRAD_CAP = 25
/** A last partial km block shorter than this is merged into the previous one */
const KM_BLOCK_MIN_TAIL = 300
/** Elevation tolerance (m) for "still on the valley floor" when placing a climb's start */
const VALLEY_PLATEAU_TOL = 1
/** A climb's foot is trimmed while the next FOOT_TRIM_RUN metres rise less than FOOT_TRIM_GRAD % */
const FOOT_TRIM_RUN = 150
const FOOT_TRIM_GRAD = 2

/**
 * Moving average of elevation over ±halfWin metres, for indices lo..hi.
 * Neighbours outside lo..hi are used too, so the ends of a climb are not biased.
 */
export function smoothRange(data: ElevationSample[], lo: number, hi: number, halfWin: number): number[] {
  const out: number[] = []
  let a = lo
  let b = lo
  let sum = 0
  // Sliding window [a, b]: both edges only move forward, so this is O(n)
  while (a > 0 && data[lo].distance - data[a - 1].distance <= halfWin) a--
  for (let j = a; j <= lo; j++) sum += data[j].elevation
  for (let i = lo; i <= hi; i++) {
    while (b < data.length - 1 && data[b + 1].distance - data[i].distance <= halfWin) {
      b++
      sum += data[b].elevation
    }
    while (data[i].distance - data[a].distance > halfWin) {
      sum -= data[a].elevation
      a++
    }
    out.push(sum / (b - a + 1))
  }
  return out
}

/**
 * Steepest gradient over at least `minRun` metres between indices lo and hi, using a
 * two-pointer sweep on lightly smoothed elevation. When the whole span is shorter than
 * minRun, it returns the span's average gradient.
 */
export function maxGradient(
  data: ElevationSample[],
  lo: number,
  hi: number,
  minRun = MAX_GRAD_RUN,
): { grad: number; at: number } {
  if (hi <= lo || lo < 0 || hi >= data.length) {
    return { grad: 0, at: data[Math.max(0, Math.min(lo, data.length - 1))]?.distance / 1000 || 0 }
  }
  const dist = (k: number) => data[lo + k].distance
  const n = hi - lo + 1
  const span = dist(n - 1) - dist(0)
  if (span <= 0) return { grad: 0, at: dist(0) / 1000 }
  if (span < minRun) {
    // Too short to smooth: the ~50 m window would flatten most of it
    const grad = ((data[hi].elevation - data[lo].elevation) / span) * 100
    return { grad: clampGrad(grad), at: dist(0) / 1000 }
  }
  const elev = smoothRange(data, lo, hi, MAX_GRAD_SMOOTH_HALF)

  let best = -Infinity
  let bestAt = dist(0)
  let j = 0
  for (let i = 0; i < n; i++) {
    if (j < i) j = i
    // First point at least minRun ahead: the shortest window that qualifies
    while (j < n - 1 && dist(j) - dist(i) < minRun) j++
    const run = dist(j) - dist(i)
    if (run < minRun) break
    const grad = ((elev[j] - elev[i]) / run) * 100
    if (grad > best) {
      best = grad
      bestAt = dist(i)
    }
  }
  return { grad: clampGrad(best === -Infinity ? 0 : best), at: bestAt / 1000 }
}

function clampGrad(grad: number): number {
  return Math.max(-MAX_GRAD_CAP, Math.min(MAX_GRAD_CAP, grad))
}

/** Elevation at a distance, linearly interpolated between samples lo..hi */
function elevationAt(data: ElevationSample[], smoothed: number[], lo: number, d: number): number {
  let k = 0
  while (k < smoothed.length - 1 && data[lo + k + 1].distance < d) k++
  if (k >= smoothed.length - 1) return smoothed[smoothed.length - 1]
  const d0 = data[lo + k].distance
  const d1 = data[lo + k + 1].distance
  const t = d1 > d0 ? Math.max(0, Math.min(1, (d - d0) / (d1 - d0))) : 0
  return smoothed[k] + (smoothed[k + 1] - smoothed[k]) * t
}

/**
 * Average gradient per kilometre from index lo to hi. A tail shorter than 300 m is
 * merged into the last full block; a section under 1 km is a single block.
 */
export function kmBlocks(data: ElevationSample[], lo: number, hi: number): KmBlock[] {
  if (hi <= lo || lo < 0 || hi >= data.length) return []
  const startD = data[lo].distance
  const endD = data[hi].distance
  const span = endD - startD
  if (span <= 0) return []
  const smoothed = smoothRange(data, lo, hi, MAX_GRAD_SMOOTH_HALF)

  const edges: number[] = [startD]
  for (let d = startD + 1000; d < endD; d += 1000) edges.push(d)
  if (edges.length > 1 && endD - edges[edges.length - 1] < KM_BLOCK_MIN_TAIL) edges.pop()
  edges.push(endD)

  const blocks: KmBlock[] = []
  for (let b = 0; b < edges.length - 1; b++) {
    const d0 = edges[b]
    const d1 = edges[b + 1]
    const rise = elevationAt(data, smoothed, lo, d1) - elevationAt(data, smoothed, lo, d0)
    blocks.push({ start: d0 / 1000, end: d1 / 1000, grad: clampGrad((rise / (d1 - d0)) * 100) })
  }
  return blocks
}

/**
 * Steepest MAX_GRAD_LONG_RUN metres of lo..hi, or nulls when the section is shorter than
 * MAX_GRAD_LONG_MIN_SECTION. Capped at the 100 m max: a 500 m stretch can't be steeper than
 * the steepest 100 m inside it (the windows' edges can make it look so by a fraction)
 */
function sustainedMax(
  data: ElevationSample[],
  lo: number,
  hi: number,
  max100: number,
  floor = -Infinity,
): { grad: number | null; at: number | null } {
  if (hi <= lo || data[hi].distance - data[lo].distance < MAX_GRAD_LONG_MIN_SECTION) {
    return { grad: null, at: null }
  }
  // Terrain-tile heights (a checked file) read the hillside on hairpins: no measured max
  // (lib/dem-profile). A listed side's curated max still shows (climb-time climbMax500)
  if (isDemProfile(data)) return { grad: null, at: null }
  const long = maxGradient(data, lo, hi, MAX_GRAD_LONG_RUN)
  return { grad: Math.min(max100, Math.max(long.grad, floor)), at: long.at }
}

/** Stats for the samples lo..hi (a drag selection or a climb) */
export function sectionStats(data: ElevationSample[], lo: number, hi: number): SectionStats {
  // The headline D+ rule (5 m dead band): a selection of the whole route reads the route's D+
  const gain = gainBetweenIndices(data, lo, hi)
  let peak = -Infinity
  for (let i = lo; i <= hi; i++) {
    if (data[i].elevation > peak) peak = data[i].elevation
  }
  const climbDist = data[hi].distance - data[lo].distance
  const netRise = data[hi].elevation - data[lo].elevation
  const avgGrad = climbDist > 0 ? (netRise / climbDist) * 100 : 0
  const max = maxGradient(data, lo, hi)
  const long = sustainedMax(data, lo, hi, max.grad)
  return {
    peakElev: Math.round(peak),
    gain: Math.round(gain),
    avgGrad,
    climbDist,
    startDist: data[lo].distance,
    endDist: data[hi].distance,
    maxGrad100: max.grad,
    maxGradAt: max.at,
    maxGrad500: long.grad,
    maxGrad500At: long.at,
    kmBlocks: kmBlocks(data, lo, hi),
  }
}

/** A climb's top before the merge and the stats: indices into the profile */
interface ClimbCandidate {
  /** Highest raw point near the smoothed peak */
  peakIdx: number
  /** The smoothed local maximum the candidate was found at */
  smoothPeakIdx: number
  /** The foot on the valley floor, before the false-flat trims */
  valleyIdx: number
  /** Lowest smoothed point on the valley floor (the detection thresholds use it) */
  valleyElev: number
  /** Tops of earlier candidates merged into this one */
  innerPeaks: number[]
}

export interface DetectOptions {
  /**
   * peakIdx values that are named cols (from the col matcher): a climb never merges across
   * one of them, so the Télégraphe stays a climb of its own before the Galibier
   */
  colPeaks?: ReadonlySet<number>
}

/** Half-width of the detection smoothing (a 600 m window that kills GPS/DEM noise) */
const SMOOTH_HALF = 300
/**
 * A short descent inside a climb (a hamlet, a dam, a balcony road) doesn't end it: the
 * climb goes on to the next, higher top when the dip is at most MERGE_MAX_DIP metres,
 * at most MERGE_MAX_DIP_SHARE of the combined climb's height, and over at most
 * MERGE_MAX_DESCENT metres. The drop to Valloire after the Télégraphe (~150 m over 4 km)
 * fails the last test, the dips on the Croix de Fer from Allemond (~100 m and ~60 m over
 * 1.5 km) pass all three
 */
export const MERGE_MAX_DIP = 150
export const MERGE_MAX_DIP_SHARE = 0.25
export const MERGE_MAX_DESCENT = 3000
/**
 * The foot of a climb goes up the valley to where the climbing starts: the start s that
 * maximises rise - FOOT_KNEE_GRAD x distance to the top. Any stretch cut off below it
 * averages less than this gradient, however steep its short blips are, so a long valley
 * false flat (Saint-Jean to Saint-Michel-de-Maurienne) is not counted in the climb
 */
export const FOOT_KNEE_GRAD = 2

/** Detect the climbs (cols) of a route: valley-to-peak sections with enough gain */
export function detectCols(data: ElevationSample[], options: DetectOptions = {}): DetectedClimb[] {
  const N = data.length
  if (N < 10) return []

  const totalDist = data[N - 1].distance

  // 1. Smooth elevation with a 600m sliding window to kill GPS noise
  const smoothed = data.map((_, i) => {
    let lo = i, hi = i
    while (lo > 0 && data[i].distance - data[lo - 1].distance < SMOOTH_HALF) lo--
    while (hi < N - 1 && data[hi + 1].distance - data[i].distance < SMOOTH_HALF) hi++
    let sum = 0, cnt = 0
    for (let j = lo; j <= hi; j++) { sum += data[j].elevation; cnt++ }
    return sum / cnt
  })

  // 2. Find local maxima: highest smoothed point within ±PEAK_WIN metres
  //    Window scales with route length (capped at 2 km so nearby peaks aren't merged)
  const PEAK_WIN = Math.max(500, Math.min(2000, totalDist * 0.05))
  const MIN_GAIN = 40      // minimum smoothed gain from preceding valley (m)
  const MIN_CLIMB = 400    // minimum climb distance (m)
  const MIN_DESCENT = 10   // minimum smoothed descent somewhere after peak (m)
  const DEDUP_GAP = 1000   // merge cols closer than this (m)

  const found: ClimbCandidate[] = []

  // The last point is a candidate too: a summit finish (Alpe d'Huez, Plateau de Beille) tops
  // out on it, and must be found exactly as if a descent followed
  for (let i = 1; i < N; i++) {
    // Quick check: must be higher than immediate smoothed neighbours
    if (smoothed[i] < smoothed[i - 1] || (i < N - 1 && smoothed[i] < smoothed[i + 1])) continue

    // Window check: must be the highest smoothed point within ±PEAK_WIN
    let lo = i, hi = i
    while (lo > 0 && data[i].distance - data[lo].distance < PEAK_WIN) lo--
    while (hi < N - 1 && data[hi].distance - data[i].distance < PEAK_WIN) hi++

    let isMax = true
    for (let j = lo; j <= hi; j++) {
      if (smoothed[j] > smoothed[i] + 0.5) { isMax = false; break }
    }
    if (!isMax) continue

    // 3. Find the preceding valley: lowest SMOOTHED point between the last col and this peak.
    //    Using smoothed prevents a GPS dip near the start from stealing the valley.
    const prevColDist = found.length > 0 ? data[found[found.length - 1].peakIdx].distance : 0
    let valleyIdx = i
    for (let j = 0; j < i; j++) {
      if (data[j].distance < prevColDist) continue
      if (smoothed[j] < smoothed[valleyIdx]) valleyIdx = j
    }
    // On a flat approach the first point of the flat is the minimum, which dilutes the
    // average and adds 0% km blocks. Start the climb at the end of the low plateau, then
    // at the lowest raw point just after it (the smoothing blurs the foot by ~300 m)
    const valleyElev = smoothed[valleyIdx]
    for (let j = valleyIdx + 1; j < i; j++) {
      if (smoothed[j] <= valleyElev + VALLEY_PLATEAU_TOL) valleyIdx = j
    }
    const plateauEnd = valleyIdx
    let rawMin = data[plateauEnd].elevation
    for (let j = plateauEnd + 1; j < i && data[j].distance - data[plateauEnd].distance <= SMOOTH_HALF; j++) {
      rawMin = Math.min(rawMin, data[j].elevation)
    }
    for (let j = plateauEnd + 1; j < i && data[j].distance - data[plateauEnd].distance <= SMOOTH_HALF; j++) {
      if (data[j].elevation <= rawMin + VALLEY_PLATEAU_TOL * 0.5) valleyIdx = j
    }

    // Detection thresholds use the gain from the plateau minimum, so moving the start to
    // the foot (or trimming a false flat below) never makes a climb disappear
    const detectGain = smoothed[i] - valleyElev
    if (detectGain < MIN_GAIN) continue
    if (data[i].distance - data[valleyIdx].distance < MIN_CLIMB) continue

    // 4. Prominence check: scan ALL remaining points (not just PEAK_WIN ahead) for descent.
    //    The saddle after a col can be many km away on long routes — 6 km wasn't enough.
    //    Use smoothed values so GPS spikes don't fake a descent.
    //    No descent after it is fine when nothing after it is higher either: the route
    //    finishes on that top (a summit finish with a flat run to the line). A top with
    //    higher ground later and no descent between is a shoulder, not a climb's end
    let minSmoothedAfter = smoothed[i]
    let maxSmoothedAfter = smoothed[i]
    for (let j = i + 1; j < N; j++) {
      if (smoothed[j] < minSmoothedAfter) minSmoothedAfter = smoothed[j]
      if (smoothed[j] > maxSmoothedAfter) maxSmoothedAfter = smoothed[j]
    }
    const descent = smoothed[i] - minSmoothedAfter
    const summitFinish = maxSmoothedAfter <= smoothed[i] + 0.5
    if (descent < MIN_DESCENT && i < N - 10 && !summitFinish) continue

    // 5. Deduplicate: skip if very close to an already-detected col
    const tooClose = found.some(c => Math.abs(data[c.peakIdx].distance - data[i].distance) < DEDUP_GAP)
    if (tooClose) continue

    // 6. The 600 m smoothing shifts the peak into the descent after a steep climb: move
    //    it to the highest raw point nearby
    let peakIdx = i
    for (let j = valleyIdx + 1; j < N && data[j].distance - data[i].distance <= SMOOTH_HALF; j++) {
      if (data[i].distance - data[j].distance > SMOOTH_HALF) continue
      if (data[j].elevation > data[peakIdx].elevation) peakIdx = j
    }

    found.push({ peakIdx, smoothPeakIdx: i, valleyIdx, valleyElev, innerPeaks: [] })
  }

  const merged = mergeCandidates(data, smoothed, found, options.colPeaks)
  return merged.map((c) => finishClimb(data, smoothed, c, MIN_CLIMB, MIN_GAIN))
}

/**
 * 7. Join a climb to the next one across a short dip (see MERGE_MAX_DIP): one climb from
 *    the first foot to the higher top. Never across a named col, and never onto a lower top
 */
function mergeCandidates(
  data: ElevationSample[],
  smoothed: number[],
  found: ClimbCandidate[],
  colPeaks: ReadonlySet<number> | undefined,
): ClimbCandidate[] {
  const out: ClimbCandidate[] = []
  for (const next of found) {
    const cur = out[out.length - 1]
    if (cur && !colPeaks?.has(cur.peakIdx) && data[next.peakIdx].elevation > data[cur.peakIdx].elevation) {
      // The dip: lowest smoothed point between the two tops
      let lowIdx = cur.smoothPeakIdx
      for (let j = cur.smoothPeakIdx; j <= next.smoothPeakIdx; j++) {
        if (smoothed[j] < smoothed[lowIdx]) lowIdx = j
      }
      const dip = smoothed[cur.smoothPeakIdx] - smoothed[lowIdx]
      const rise = smoothed[next.smoothPeakIdx] - cur.valleyElev
      const descentLen = data[lowIdx].distance - data[cur.peakIdx].distance
      if (dip <= MERGE_MAX_DIP && dip <= rise * MERGE_MAX_DIP_SHARE && descentLen <= MERGE_MAX_DESCENT) {
        out[out.length - 1] = {
          peakIdx: next.peakIdx,
          smoothPeakIdx: next.smoothPeakIdx,
          valleyIdx: cur.valleyIdx,
          valleyElev: cur.valleyElev,
          innerPeaks: [...cur.innerPeaks, cur.peakIdx],
        }
        continue
      }
    }
    out.push(next)
  }
  return out
}

/** 8. Trim the foot, then the climb's stats */
function finishClimb(
  data: ElevationSample[],
  smoothed: number[],
  c: ClimbCandidate,
  minClimb: number,
  minGain: number,
): DetectedClimb {
  const { peakIdx, smoothPeakIdx } = c
  let valleyIdx = c.valleyIdx

  // Valley false flat: the start that maximises rise - FOOT_KNEE_GRAD x distance, i.e. the
  // lowest smoothed[j] - k x d(j). Kept only if what's left is still a climb
  const k = FOOT_KNEE_GRAD / 100
  let knee = valleyIdx
  for (let j = valleyIdx + 1; j < peakIdx; j++) {
    if (smoothed[j] - k * data[j].distance < smoothed[knee] - k * data[knee].distance) knee = j
  }
  if (
    knee > valleyIdx &&
    data[peakIdx].distance - data[knee].distance >= minClimb &&
    smoothed[smoothPeakIdx] - smoothed[knee] >= minGain
  ) {
    // The smoothed knee sits ~one window before the raw foot: take the lowest raw point
    // within SMOOTH_HALF after it
    let foot = knee
    for (let j = knee + 1; j < peakIdx && data[j].distance - data[knee].distance <= SMOOTH_HALF; j++) {
      if (data[j].elevation < data[foot].elevation) foot = j
    }
    valleyIdx = foot
  }

  // Trim a false flat off the foot: a climb starts where it starts to bite, so a 0.3% drag
  // before an 800 m wall doesn't turn it into "2 km at 3%"
  while (data[peakIdx].distance - data[valleyIdx + 1].distance >= minClimb) {
    let k = valleyIdx
    while (k < peakIdx && data[k].distance - data[valleyIdx].distance < FOOT_TRIM_RUN) k++
    const run = data[k].distance - data[valleyIdx].distance
    if (run <= 0 || ((data[k].elevation - data[valleyIdx].elevation) / run) * 100 >= FOOT_TRIM_GRAD) break
    valleyIdx++
  }

  const climbDist = data[peakIdx].distance - data[valleyIdx].distance
  // The 600 m smoothing flattens the summit, so take the larger of the smoothed and the
  // raw rise
  const rawRise = data[peakIdx].elevation - data[valleyIdx].elevation
  const gain = Math.max(smoothed[smoothPeakIdx] - smoothed[valleyIdx], rawRise)
  const avgGrad = climbDist > 0 ? (gain / climbDist) * 100 : 0
  const max = maxGradient(data, valleyIdx, peakIdx)
  // The steepest 100 m / 500 m can't be gentler than the climb's average
  const avgFloor = Math.min(avgGrad, MAX_GRAD_CAP)
  const maxGrad100 = Math.max(max.grad, avgFloor)
  const long = sustainedMax(data, valleyIdx, peakIdx, maxGrad100, avgFloor)
  return {
    peakIdx,
    valleyIdx,
    innerPeaks: c.innerPeaks,
    peakElev: Math.round(data[peakIdx].elevation),
    gain: Math.round(gain),
    avgGrad,
    climbDist,
    startDist: data[valleyIdx].distance,
    endDist: data[peakIdx].distance,
    maxGrad100,
    maxGradAt: max.at,
    maxGrad500: long.grad,
    maxGrad500At: long.at,
    kmBlocks: kmBlocks(data, valleyIdx, peakIdx),
  }
}

const detected = new WeakMap<readonly ElevationSample[], Map<string, DetectedClimb[]>>()

/**
 * detectCols once per profile array (and set of col peaks): the chart, the climb names and
 * the roadbook all ask for the same route's climbs, and detection is the costly part
 * (O(n x window))
 */
export function climbsFor(data: ElevationSample[], colPeaks?: ReadonlySet<number>): DetectedClimb[] {
  const key = colPeaks && colPeaks.size > 0 ? [...colPeaks].sort((a, b) => a - b).join(',') : ''
  let byKey = detected.get(data)
  if (!byKey) {
    byKey = new Map()
    detected.set(data, byKey)
  }
  let climbs = byKey.get(key)
  if (!climbs) {
    climbs = detectCols(data, key ? { colPeaks } : {})
    byKey.set(key, climbs)
  }
  return climbs
}
