// The race course from the planner's elevation profile: a 10 m gradient grid for fast
// lookups at frame rate, the climbs (the planner's own detection, lib/climbs.ts) with a
// race category, and the lines: intermediate sprints, KOM summits and the finish.

import { climbsFor, type ElevationSample } from '../climbs'

export const CELL_M = 10
/** Gradient smoothing half-window, cells (±30 m) */
const GRADE_HALF = 3
/** Real roads rarely pass 20 %; steeper cells are DEM artefacts */
const MAX_GRADE = 0.2
/** Courses shorter than this get no intermediate sprint unless asked */
const MIN_SPRINT_COURSE_M = 20_000

export type ClimbCategory = 'HC' | '1' | '2' | '3' | '4'

export interface CourseClimb {
  id: number
  /** Foot and summit, metres from the start */
  start: number
  end: number
  length: number
  gain: number
  /** Average gradient, % */
  avgGrad: number
  /** length × gradient %: the category score */
  score: number
  /** null for a bump too small to count for the KOM */
  category: ClimbCategory | null
}

export type LineKind = 'sprint' | 'kom' | 'checkpoint' | 'finish'

export interface CourseLine {
  id: string
  kind: LineKind
  /** Metres from the start */
  at: number
  /** KOM only */
  category?: ClimbCategory
  climbId?: number
}

export interface Course {
  length: number
  /** Gradient (0.05 = 5 %) per CELL_M cell */
  grade: Float32Array
  /** Elevation (m) at each cell edge */
  elev: Float32Array
  climbs: CourseClimb[]
  /** Sorted by distance; the finish is last */
  lines: CourseLine[]
  /** Road curvature (rad/m) every CORNER_STEP_M along the course, when known */
  curvature?: number[]
}

export interface CourseOptions {
  /** A profiled calendar road, already sampled at riding resolution. */
  raceRoad?: boolean
  /** Intermediate sprint lines, metres. Default: one near half-way, off the climbs */
  sprintsAt?: number[]
  /** Climbs from the planner's climb table instead of detecting them here */
  climbs?: Array<Pick<CourseClimb, 'start' | 'end' | 'gain'>>
  /**
   * A time trial: no sprint and no KOM lines, intermediate time checks instead (ttCheckpoints:
   * about a third and two thirds in, or the top of the main climb on a hilly course)
   */
  timeTrial?: boolean
  /**
   * The direction of travel, degrees clockwise from north, every WIND_STEP_M (wind.ts) from the
   * start; one value: the same all along. The wind acts along and across the road with it
   */
  headingDeg?: number[]
  /** Road curvature (rad/m) every CORNER_STEP_M (corners.ts) from the start */
  curvature?: number[]
}

/** Shorter time trials (a prologue) get one time check, the others two */
const ONE_CHECK_UNDER_M = 8000

/**
 * Where a time trial's intermediate time checks go: at a third and two thirds of the course (one
 * at half-way under ONE_CHECK_UNDER_M), the nearer one moved to the summit of the course's
 * biggest categorised climb when that summit lies between 15 % and 90 % of the way
 */
export function ttCheckpoints(length: number, climbs: readonly CourseClimb[]): number[] {
  const at = length < ONE_CHECK_UNDER_M ? [length / 2] : [length / 3, (2 * length) / 3]
  let big: CourseClimb | null = null
  for (const c of climbs) if (c.category && c.end > length * 0.15 && c.end < length * 0.9 && (!big || c.score > big.score)) big = c
  if (big) {
    let k = 0
    for (let i = 1; i < at.length; i++) if (Math.abs(at[i] - big.end) < Math.abs(at[k] - big.end)) k = i
    at[k] = big.end
  }
  return at.map((d) => Math.round(d)).sort((a, b) => a - b)
}

/** Category by length (m) × average gradient (%): 8k cat 4, 16k cat 3, 32k cat 2, 64k cat 1, 80k HC */
export function climbCategory(lengthM: number, avgGradPct: number): ClimbCategory | null {
  const s = lengthM * avgGradPct
  if (s >= 80_000) return 'HC'
  if (s >= 64_000) return '1'
  if (s >= 32_000) return '2'
  if (s >= 16_000) return '3'
  if (s >= 8_000) return '4'
  return null
}

function elevationAt(profile: readonly ElevationSample[], d: number, hint: { i: number }): number {
  let i = hint.i
  while (i < profile.length - 2 && profile[i + 1].distance < d) i++
  hint.i = i
  const a = profile[i]
  const b = profile[Math.min(i + 1, profile.length - 1)]
  const span = b.distance - a.distance
  if (span <= 0) return a.elevation
  const f = Math.min(1, Math.max(0, (d - a.distance) / span))
  return a.elevation + (b.elevation - a.elevation) * f
}

export function buildCourse(profile: ElevationSample[], options: CourseOptions = {}): Course {
  if (profile.length < 2) throw new Error('race course needs an elevation profile')
  const start = profile[0].distance
  const length = profile[profile.length - 1].distance - start
  const cells = Math.max(1, Math.ceil(length / CELL_M))
  const elev = new Float32Array(cells + 1)
  const hint = { i: 0 }
  for (let c = 0; c <= cells; c++) elev[c] = elevationAt(profile, start + Math.min(length, c * CELL_M), hint)
  const grade = new Float32Array(cells)
  const left = { i: 0 }, right = { i: 0 }
  for (let c = 0; c < cells; c++) {
    if (options.raceRoad) {
      // Use the rider's centred 25 m window. Averaging over 70 m and
      // clipping at 20% hides real short ramps such as the Koppenberg.
      const at = Math.min(length, (c + .5) * CELL_M)
      const a = Math.max(0, at - 12.5), b = Math.min(length, at + 12.5)
      const rise = elevationAt(profile, start + b, right) - elevationAt(profile, start + a, left)
      grade[c] = b > a ? Math.max(-.25, Math.min(.25, rise / (b - a))) : 0
      continue
    }
    const lo = Math.max(0, c - GRADE_HALF)
    const hi = Math.min(cells, c + 1 + GRADE_HALF)
    const g = (elev[hi] - elev[lo]) / ((hi - lo) * CELL_M)
    grade[c] = Math.max(-MAX_GRADE, Math.min(MAX_GRADE, g))
  }

  const raw = options.climbs ?? climbsFor(profile).map((c) => ({ start: c.startDist - start, end: c.endDist - start, gain: c.gain }))
  const climbs: CourseClimb[] = raw
    .map((c, id) => {
      const len = Math.max(1, c.end - c.start)
      const avgGrad = (c.gain / len) * 100
      return { id, start: c.start, end: c.end, length: len, gain: c.gain, avgGrad, score: len * avgGrad, category: climbCategory(len, avgGrad) }
    })
    .sort((a, b) => a.start - b.start)

  const lines: CourseLine[] = []
  if (options.timeTrial) {
    ttCheckpoints(length, climbs).forEach((at, i) => lines.push({ id: `check-${i + 1}`, kind: 'checkpoint', at }))
    lines.push({ id: 'finish', kind: 'finish', at: length })
    return { length, grade, elev, climbs, lines, ...(options.curvature ? { curvature: options.curvature } : {}) }
  }
  for (const c of climbs) {
    if (c.category) lines.push({ id: `kom-${c.id}`, kind: 'kom', at: Math.min(length, c.end), category: c.category, climbId: c.id })
  }
  const sprints = options.sprintsAt ?? (length >= MIN_SPRINT_COURSE_M ? [flattestNear(grade, length, 0.5)] : [])
  sprints.forEach((at, i) => {
    if (at > 0 && at < length - 1000) lines.push({ id: `sprint-${i}`, kind: 'sprint', at })
  })
  lines.sort((a, b) => a.at - b.at)
  lines.push({ id: 'finish', kind: 'finish', at: length })
  return { length, grade, elev, climbs, lines, ...(options.curvature ? { curvature: options.curvature } : {}) }
}

/** The flattest 1 km within ±10 % of the course around `share` of it: where the sprint banner goes */
function flattestNear(grade: Float32Array, length: number, share: number): number {
  const win = Math.round(1000 / CELL_M)
  const from = Math.max(0, Math.round((length * (share - 0.1)) / CELL_M))
  const to = Math.min(grade.length - win, Math.round((length * (share + 0.1)) / CELL_M))
  let best = Math.round((length * share) / CELL_M)
  let bestScore = Infinity
  for (let c = from; c <= to; c += 10) {
    let s = 0
    for (let k = 0; k < win; k++) s += Math.abs(grade[c + k])
    if (s < bestScore) {
      bestScore = s
      best = c + win
    }
  }
  return best * CELL_M
}

/** Gradient at `d` metres */
export function gradeAt(course: Course, d: number): number {
  const c = Math.floor(d / CELL_M)
  return course.grade[c < 0 ? 0 : c >= course.grade.length ? course.grade.length - 1 : c]
}

/** Elevation at `d` metres */
export function elevAt(course: Course, d: number): number {
  const x = Math.min(course.length, Math.max(0, d)) / CELL_M
  const c = Math.min(course.elev.length - 2, Math.floor(x))
  const f = x - c
  return course.elev[c] + (course.elev[c + 1] - course.elev[c]) * f
}

/** Average gradient over the next `ahead` metres */
export function gradeAhead(course: Course, d: number, ahead: number): number {
  const b = Math.min(course.length, d + ahead)
  if (b - d < 1) return gradeAt(course, d)
  return (elevAt(course, b) - elevAt(course, d)) / (b - d)
}

/** The climb under `d`, or the next one starting within `lookAhead` metres */
export function climbNear(course: Course, d: number, lookAhead = 0): CourseClimb | null {
  for (const c of course.climbs) {
    if (c.end < d) continue
    if (c.start <= d + lookAhead) return c
    return null
  }
  return null
}

/** The last categorised climb of the course */
export function lastClimb(course: Course): CourseClimb | null {
  for (let i = course.climbs.length - 1; i >= 0; i--) if (course.climbs[i].category) return course.climbs[i]
  return null
}

/** What kind of day a road course makes: a sprinters' day, a hilly day, or a summit finish */
export type DayKind = 'flat' | 'hilly' | 'summit'

/**
 * The day's kind: a summit finish when a cat 3 or harder climb ends within 1.5 km of the line;
 * hilly with a cat 2 or harder climb, or categorised climbs adding up to three cat 4s; flat else
 */
export function dayKindOf(course: Course): DayKind {
  const last = lastClimb(course)
  if (last && last.score >= 16_000 && last.end >= course.length - 1500) return 'summit'
  let sum = 0
  for (const c of course.climbs) {
    if (!c.category) continue
    if (c.score >= 32_000) return 'hilly'
    sum += c.score
  }
  return sum >= 24_000 ? 'hilly' : 'flat'
}
