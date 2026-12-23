import type { ColDetail, Versant } from '../cols/col.types'
import type { Coordinate } from '../shared/types'
import {
  bearingBetween,
  destination,
  detourVia,
  LoopShape,
  metres,
  polylineM,
  shapePerimeterFactor,
  shapeWaypoints,
} from './loop-geometry'
import {
  AskedCol,
  DISTANCE_TOLERANCE,
  FLAT_MAX_M_PER_KM,
  GAIN_TOLERANCE,
  HILLY_MIN_M_PER_KM,
  LOOP_MAX_TWICE,
  LoopMeasure,
  MAIN_ROADS_MAX,
  measureLoop,
  missCount,
  ReceiptLine,
  receiptOf,
  lineSamples,
  LineSamples,
  RoutedLine,
  sharedShareOf,
} from './loop-receipt'
import type { RideConstraints } from './ride-constraints'
import { RouteTooSlow, SayTheRideError } from './say-the-ride-error'
import { Slots } from './slots'

/**
 * The "Say the ride" loop builder: rider constraints -> up to 3 routed loops, each with its
 * receipt (loop-receipt.ts). The geometry is BRouter's; this file only chooses waypoints and
 * learns from each routed answer:
 *
 * - No col asked: 3 vias round a circle through the start, 8 headings routed once at a first
 *   radius. Each answer gives that heading's road factor (routed km over straight km) and its
 *   climbing per km. The headings that best fit the climbing (and main roads, and the
 *   twice-ridden share) are re-routed at the radius their own road factor says, then
 *   corrected on the measured km (secant). Left-over calls try a longer, narrower shape
 *   toward the climbing (or away from it) and the headings in between.
 * - Cols asked: up a curated side (its foot, its middle, its top as vias) and down another,
 *   back to the start; a detour via on the way back adds the missing km. A col with no
 *   curated side gets its summit as a via.
 *
 * Calls run a few at a time (BuildOptions.concurrency, matched to brouter-batch's threads):
 * the first headings in waves (each wave starts from the road factor the earlier ones
 * taught), then the refine steps before the extra tries. As soon as 3 distinct loops are on
 * every target, the search stops and no longer waits for the calls still in flight.
 *
 * Every number used to steer the search stays here. What the rider sees is the receipt,
 * measured on the routed line only
 */

export interface BatchLine extends RoutedLine {
  distanceM: number
}

/**
 * The batch BRouter as the builder sees it: null = BRouter found no route; a SayTheRideError
 * ROUTER_UNAVAILABLE = the server's problem (down, overloaded, missing tiles)
 */
export interface LoopRouter {
  /**
   * The signal fires when the builder no longer needs the answer (it may reject or resolve).
   * slowAfterMs: reject with RouteTooSlow when BRouter hasn't answered this long after the
   * request was sent (time waiting for a free slot doesn't count)
   */
  route(
    waypoints: Coordinate[],
    brouterProfile: string,
    signal?: AbortSignal,
    slowAfterMs?: number,
  ): Promise<BatchLine | null>
}

export interface LoopRequest {
  start: Coordinate
  constraints: RideConstraints & { distanceKm: number }
  /** The rider's col names, resolved against our curated cols (col-resolver.ts) */
  asked: AskedCol[]
  /** Curated cols near the start, for the side lines of every col a loop passes */
  cols: readonly ColDetail[]
  /**
   * Routed km over straight km that earlier requests measured around this start (same
   * profile): the first headings start from it instead of the default guess
   */
  roadFactor?: number | null
}

/** What the search has done so far (the job's progress, for the rider's waiting line) */
export interface BuildProgress {
  /** Loops routed (each one a whole candidate) */
  tried: number
  /** Distinct loops on every target so far */
  onTarget: number
}

export interface BuildOptions {
  /** Routing calls per request (each one routes a whole loop) */
  maxCalls: number
  /** Stop starting new calls after this many ms */
  budgetMs: number
  /** Calls in flight at once (1 = one by one); the batch router caps it again across jobs */
  concurrency?: number
  /** Drop a candidate after this many ms (tests); default: adaptive, see Search.slowAfterMs */
  slowAfterMs?: number
  now?: () => number
  /** After each routed loop */
  onProgress?: (progress: BuildProgress) => void
}

/** 90 s + one call at the batch timeout (45 s) stays under the job's 150 s timeout */
export const DEFAULT_BUILD_OPTIONS: BuildOptions = { maxCalls: 18, budgetMs: 90_000, concurrency: 1 }

/** Router failures in a row that end the search (a down server shouldn't eat the whole budget) */
const MAX_FAILURES_IN_ROW = 2

export interface BuiltLoop {
  waypoints: Coordinate[]
  line: BatchLine
  measure: LoopMeasure
  receipt: ReceiptLine[]
  misses: number
  /** Lower is better (misses first, then how far each target is off, in tolerances) */
  score: number
  /** How the builder made it (logs and the spike notes; never shown) */
  how: string
}

export interface BuildResult {
  loops: BuiltLoop[]
  calls: number
  /** Calls that BRouter answered with no route (a via at sea, a missing tile) */
  empty: number
  /** Calls dropped as too slow (an unreachable via: BRouter searches until its timeout) */
  slow: number
  /** The last router failure, when there was one (the planner fails the job if no loop came back) */
  routerError: SayTheRideError | null
  /** Where the loops start: the rider's point, or up to 250 m off when BRouter can't route from it */
  start: Coordinate | null
  /** Short routes that checked the start */
  probes: number
  /** Every routed loop, in order (logs and the spike notes; never shown) */
  tried: { how: string; distanceKm: number; gainM: number; riddenTwice: number; misses: number }[]
  brouterProfile: string
  ms: number
  /** Median routed km over straight km of the first headings (null: none routed); the next request's roadFactor */
  roadFactor: number | null
}

/** First guess of routed km over straight km for a loop through vias */
const ROAD_FACTOR = 1.35
/** A remembered road factor outside this is a bad measure, not a region */
const ROAD_FACTOR_HINT_RANGE: [number, number] = [1, 3]
/** Opposite headings first, so the road factor is learnt from both sides of the start early */
const EXPLORE_HEADINGS = [0, 180, 90, 270, 45, 225, 135, 315]
/** Headings re-routed after the first pass */
const REFINE_HEADINGS = 3
/** Rescales per heading (secant on the measured km) */
const MAX_RESCALES = 2
/** Two options sharing more than this share of their line are one option */
const DISTINCT_MAX_SHARED = 0.6
const MAX_LOOPS = 3
/** Ways round the asked cols routed per request, and detour placements tried per way round */
const MAX_SKELETONS = 7
/** A curated col this close to an asked one can carry the loop on over the top */
const NEIGHBOUR_COL_M = 12_000
/** "Over the top": a via this far past the summit, straight on from the side's foot */
const OVER_TOP_M = 6000
/** Start nudges (m) when BRouter can't route from the rider's point (a pedestrian square) */
const START_NUDGES_M = [0, 150, 250]
const DETOURS_PER_SKELETON = 3

const CIRCLE: Pick<LoopShape, 'aspect' | 'vias'> = { aspect: 1, vias: 3 }
const LONG: Pick<LoopShape, 'aspect' | 'vias'> = { aspect: 0.5, vias: 3 }
/** Four vias on a slightly narrow ellipse: other roads than the circle on the same heading */
const FOUR: Pick<LoopShape, 'aspect' | 'vias'> = { aspect: 0.75, vias: 4 }

/** The BRouter profile for the constraints (stock profiles2 of BRouter 1.7.10) */
export function brouterProfileFor(c: Pick<RideConstraints, 'profile' | 'avoid'>): string {
  if (c.profile === 'mtb') return 'mtb'
  if (c.profile === 'gravel') return c.avoid.includes('unpaved') ? 'fastbike-lowtraffic' : 'trekking'
  return c.avoid.includes('main_roads') ? 'fastbike-lowtraffic' : 'fastbike'
}

/** Climbing per km the search aims at (null = no climbing asked) */
function gainAim(c: RideConstraints): number | null {
  if (c.elevationGainM !== null) return c.elevationGainM / c.distanceKm!
  if (c.terrain === 'flat') return FLAT_MAX_M_PER_KM / 2
  if (c.terrain === 'hilly') return HILLY_MIN_M_PER_KM * 1.4
  return null
}

/** How far a measured loop is off, in tolerances (0 = dead on); misses dominate */
export function scoreOf(m: LoopMeasure, c: RideConstraints & { distanceKm: number }, misses: number): number {
  let s = misses * 10
  s += Math.abs(m.distanceKm - c.distanceKm) / (c.distanceKm * DISTANCE_TOLERANCE)
  if (c.elevationGainM !== null) {
    s += Math.abs(m.gainM - c.elevationGainM) / Math.max(1, c.elevationGainM * GAIN_TOLERANCE)
  } else if (c.terrain && m.distanceKm > 0) {
    const perKm = m.gainM / m.distanceKm
    s += c.terrain === 'flat' ? Math.max(0, perKm - FLAT_MAX_M_PER_KM) / 2 : Math.max(0, HILLY_MIN_M_PER_KM - perKm) / 3
  }
  s += Math.max(0, m.riddenTwice - 0.1) * 5
  if (c.avoid.includes('main_roads') && m.mainShare !== null) s += Math.max(0, m.mainShare - MAIN_ROADS_MAX / 2) * 10
  return s
}

/** A heading's predicted badness once its km are right: climbing, twice-ridden, main roads */
function headingBadness(m: LoopMeasure, c: RideConstraints, aim: number | null): number {
  let s = 0
  if (aim !== null && m.distanceKm > 0) {
    const perKm = m.gainM / m.distanceKm
    if (c.elevationGainM !== null) s += Math.abs(perKm - aim) / Math.max(0.5, aim * GAIN_TOLERANCE)
    else if (c.terrain === 'flat') s += Math.max(0, perKm - FLAT_MAX_M_PER_KM) / 2
    else if (c.terrain === 'hilly') s += Math.max(0, HILLY_MIN_M_PER_KM - perKm) / 3
  }
  // Close to the limit counts; well under it doesn't (a town's exit road ridden out and home)
  s += Math.max(0, m.riddenTwice - LOOP_MAX_TWICE * 0.8) * 8
  if (c.avoid.includes('main_roads') && m.mainShare !== null) s += Math.max(0, m.mainShare - MAIN_ROADS_MAX / 2) * 10
  return s
}

/** Next radius from the (radius, km) pairs so far: secant through the last two, else proportional */
export function nextRadius(tries: readonly { r: number; km: number }[], targetKm: number): number {
  const last = tries[tries.length - 1]
  let r = (last.r * targetKm) / Math.max(1, last.km)
  if (tries.length >= 2) {
    const prev = tries[tries.length - 2]
    const slope = (last.km - prev.km) / (last.r - prev.r)
    if (Number.isFinite(slope) && slope > 0) r = last.r + (targetKm - last.km) / slope
  }
  return Math.min(last.r * 2, Math.max(last.r * 0.5, r))
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

const within = (km: number, target: number, tol = DISTANCE_TOLERANCE) => Math.abs(km - target) <= target * tol

/** A candidate slower than this is dropped (see Search.slowAfterMs) */
const SLOW_FIRST_MS = 25_000
/** ...or, before any answer, this per asked km (a 300 km loop takes longer to route) */
const SLOW_FIRST_MS_PER_KM = 150
const SLOW_MIN_MS = 10_000
const SLOW_MAX_MS = 40_000
const SLOW_FACTOR = 4

/** Priorities in the call queue (lower goes first) */
const PRIORITY_REFINE = 0
const PRIORITY_EXTRA = 1

/** Same waypoints (to ~1 m) = same candidate: routed once */
function waypointsKey(waypoints: readonly Coordinate[]): string {
  return waypoints.map((w) => `${w.lng.toFixed(5)},${w.lat.toFixed(5)}`).join('|')
}

class Search {
  readonly found: BuiltLoop[] = []
  /** Per loop, its samples for the "same option" test (computed once) */
  private readonly samples = new Map<BuiltLoop, LineSamples>()
  private readonly sameMemo = new Map<string, boolean>()
  /** Candidates asked for so far (in flight or answered), by waypoints */
  private readonly asked = new Map<string, Promise<BuiltLoop | null>>()
  calls = 0
  empty = 0
  probes = 0
  routerError: SayTheRideError | null = null
  private failuresInRow = 0
  private readonly started: number
  private readonly now: () => number
  private readonly slots: Slots
  /** Fires once 3 distinct loops are on target: calls in flight are no longer waited for */
  private readonly stop = new AbortController()
  private hits = 0
  /** Answer times of the calls BRouter answered (ms, wall clock) */
  private readonly latencies: number[] = []
  /** Calls dropped as too slow (see slowAfterMs) */
  slow = 0
  /** Median road factor of the first headings (no-col search only) */
  roadFactor: number | null = null

  constructor(
    private readonly req: LoopRequest,
    private readonly router: LoopRouter,
    private readonly opts: BuildOptions,
    readonly profile: string,
    /** The rider's own start point (req.start may be nudged off it) */
    private readonly askedStart: Coordinate,
    /** The probe search's clock start, so the budget counts from the request's start */
    started?: number,
  ) {
    this.now = opts.now ?? Date.now
    this.started = started ?? this.now()
    this.slots = new Slots(Math.max(1, Math.floor(opts.concurrency ?? 1)))
  }

  get concurrency(): number {
    return this.slots.size
  }

  get startedAt(): number {
    return this.started
  }

  get stopped(): boolean {
    return this.stop.signal.aborted
  }

  get target(): number {
    return this.req.constraints.distanceKm
  }

  get elapsed(): number {
    return this.now() - this.started
  }

  canCall(): boolean {
    return (
      !this.stopped &&
      this.calls < this.opts.maxCalls &&
      this.elapsed < this.opts.budgetMs &&
      this.failuresInRow < MAX_FAILURES_IN_ROW &&
      this.hits < MAX_LOOPS
    )
  }

  /** Distinct loops with no miss so far */
  fullHits(): number {
    return this.distinct(this.found.filter((l) => l.misses === 0)).length
  }

  /**
   * Route one candidate when a slot frees up (lower priority first). The same waypoints asked
   * twice share one call. null: no route, a router failure, or the search is over
   */
  route(waypoints: Coordinate[], how: string, priority = PRIORITY_REFINE): Promise<BuiltLoop | null> {
    const key = waypointsKey(waypoints)
    const earlier = this.asked.get(key)
    if (earlier) return earlier
    if (!this.canCall()) return Promise.resolve(null)
    const pending = this.routeWhenFree(waypoints, how, priority)
    this.asked.set(key, pending)
    return pending
  }

  private async routeWhenFree(waypoints: Coordinate[], how: string, priority: number): Promise<BuiltLoop | null> {
    let release: () => void
    try {
      release = await this.slots.acquire(priority, this.stop.signal)
    } catch {
      return null
    }
    try {
      // The search may have moved on while this call waited for its slot
      if (!this.canCall()) return null
      this.calls++
      const t0 = Date.now()
      let line: BatchLine | null
      try {
        line = await this.router.route(waypoints, this.profile, this.stop.signal, this.slowAfterMs())
      } catch (err) {
        if (this.stopped) return null
        if (err instanceof RouteTooSlow) {
          // Most often a via BRouter can't reach (an island off the coast): not the server's
          // fault, the next candidate goes on
          this.slow++
          return null
        }
        if (!(err instanceof SayTheRideError)) throw err
        this.routerError = err
        this.failuresInRow++
        return null
      }
      if (this.stopped) return null
      // Includes any wait for a slot behind another job's calls: a little generous, never short
      this.latencies.push(Date.now() - t0)
      this.failuresInRow = 0
      if (!line || line.coordinates.length < 2) {
        this.empty++
        return null
      }
      const c = this.req.constraints
      const measure = measureLoop(line, this.req.cols, this.askedStart)
      const receipt = receiptOf(measure, c, this.req.asked)
      const misses = missCount(receipt)
      const loop: BuiltLoop = { waypoints, line, measure, receipt, misses, score: scoreOf(measure, c, misses), how }
      this.found.push(loop)
      if (misses === 0) this.hits = this.fullHits()
      this.opts.onProgress?.({ tried: this.found.length, onTarget: this.hits })
      // Three distinct loops on every target: done, whatever is still in flight
      if (this.hits >= MAX_LOOPS) this.stop.abort()
      return loop
    } finally {
      release()
    }
  }

  /**
   * How long one candidate may take before the search stops waiting for it: 4x the median
   * answer so far (10 s at least); before any answer, 25 s or 150 ms per asked km; never
   * more than 40 s (BRouter's own limit on brouter-batch).
   * BRouter keeps working on a dropped call (its slot in BatchRouterService stays taken
   * until it answers), so this only spares the rider the wait
   */
  private slowAfterMs(): number {
    if (this.opts.slowAfterMs) return this.opts.slowAfterMs
    if (this.latencies.length === 0) {
      return Math.min(SLOW_MAX_MS, Math.max(SLOW_FIRST_MS, this.target * SLOW_FIRST_MS_PER_KM))
    }
    return Math.min(SLOW_MAX_MS, Math.max(SLOW_MIN_MS, median(this.latencies) * SLOW_FACTOR))
  }

  /** A short route: true when BRouter answers it (a router failure counts as in route()) */
  async probe(waypoints: Coordinate[]): Promise<boolean> {
    if (this.failuresInRow >= MAX_FAILURES_IN_ROW || this.elapsed >= this.opts.budgetMs) return false
    this.probes++
    try {
      const line = await this.router.route(waypoints, this.profile, this.stop.signal)
      this.failuresInRow = 0
      return !!line && line.coordinates.length >= 2
    } catch (err) {
      if (!(err instanceof SayTheRideError)) throw err
      this.routerError = err
      this.failuresInRow++
      return false
    }
  }

  /** The best distinct loops, best first */
  pick(): BuiltLoop[] {
    return this.distinct(this.found)
  }

  /** Best first, skipping a loop too like one already kept, at most MAX_LOOPS */
  private distinct(loops: BuiltLoop[]): BuiltLoop[] {
    const sorted = [...loops].sort((a, b) => a.score - b.score)
    const out: BuiltLoop[] = []
    for (const l of sorted) {
      if (out.some((o) => this.same(o, l))) continue
      out.push(l)
      if (out.length === MAX_LOOPS) break
    }
    return out
  }

  private same(a: BuiltLoop, b: BuiltLoop): boolean {
    const ia = this.found.indexOf(a)
    const ib = this.found.indexOf(b)
    const key = `${ia}:${ib}`
    let v = this.sameMemo.get(key)
    if (v === undefined) {
      v = sharedShareOf(this.samplesOf(a), this.samplesOf(b)) > DISTINCT_MAX_SHARED
      this.sameMemo.set(key, v)
    }
    return v
  }

  private samplesOf(l: BuiltLoop): LineSamples {
    let s = this.samples.get(l)
    if (!s) {
      s = lineSamples(l.line.coordinates, [this.req.start.lng, this.req.start.lat])
      this.samples.set(l, s)
    }
    return s
  }
}

/** Route one shape, then rescale it on the measured km until it lands inside the tolerance */
async function routeShape(
  s: Search,
  start: Coordinate,
  shape: LoopShape,
  how: string,
  tries: { r: number; km: number }[] = [],
  priority = PRIORITY_REFINE,
): Promise<void> {
  let current = shape
  for (let i = 0; i <= MAX_RESCALES; i++) {
    if (tries.length > 0) {
      const last = tries[tries.length - 1]
      if (within(last.km, s.target, DISTANCE_TOLERANCE * 0.8)) return
      current = { ...current, radiusM: nextRadius(tries, s.target) }
    }
    const loop = await s.route(shapeWaypoints(start, current), `${how} r=${Math.round(current.radiusM)}`, priority)
    if (!loop) return
    tries.push({ r: current.radiusM, km: loop.measure.distanceKm })
  }
}

async function searchNoCols(s: Search, req: LoopRequest): Promise<void> {
  const { start, constraints: c } = req
  const aim = gainAim(c)
  const perimeter = shapePerimeterFactor(CIRCLE)

  // 1. One loop per heading, opposite headings first. Each answer teaches the road factor
  //    (routed km over straight km: ~1.3 in the plains, 2 and more in the mountains), so the
  //    next heading starts at a radius near the asked km.
  //    Routed in waves of `concurrency` headings, each starting from what the earlier waves
  //    taught. With no factor remembered around this start, the first wave is the two
  //    opposite headings only: the default guess is often far off (mountains), and 8 headings
  //    take as many waves of 3 either way (2 + 3 + 3)
  const explored: Explored[] = []
  const factors: number[] = []
  const hint = req.roadFactor
  const known = !!hint && hint >= ROAD_FACTOR_HINT_RANGE[0] && hint <= ROAD_FACTOR_HINT_RANGE[1]
  const firstFactor = known ? hint : ROAD_FACTOR
  for (let i = 0; i < EXPLORE_HEADINGS.length; ) {
    if (!s.canCall()) break
    const factor = factors.length > 0 ? median(factors) : firstFactor
    const r = (c.distanceKm * 1000) / (perimeter * factor)
    const size = i === 0 && !known ? Math.min(2, s.concurrency) : s.concurrency
    const headings = EXPLORE_HEADINGS.slice(i, i + size)
    i += size
    const wave = await Promise.all(
      headings.map(async (heading) => {
        const waypoints = shapeWaypoints(start, { bearingDeg: heading, radiusM: r, ...CIRCLE })
        const loop = await s.route(waypoints, `circle h=${heading} r=${Math.round(r)}`)
        return loop ? { heading, r, loop, straightM: polylineM(waypoints) } : null
      }),
    )
    // In heading order, whatever order the answers came in
    for (const e of wave) {
      if (!e) continue
      explored.push(e)
      factors.push(e.loop.line.distanceM / Math.max(1, e.straightM))
    }
  }
  s.roadFactor = factors.length > 0 ? median(factors) : null
  if (explored.length === 0 || !s.canCall()) return

  // 2. The best headings, corrected on their own measured km (secant), and 3. the extra tries,
  //    all queued at once: a refine step always takes the next free slot before an extra try
  const ranked = [...explored].sort(
    (a, b) => headingBadness(a.loop.measure, c, aim) - headingBadness(b.loop.measure, c, aim),
  )
  const refine = ranked
    .slice(0, REFINE_HEADINGS)
    .filter((e) => e.loop.misses > 0)
    .map((e) =>
      routeShape(s, start, { bearingDeg: e.heading, radiusM: e.r, ...CIRCLE }, `circle h=${e.heading}`, [
        { r: e.r, km: e.loop.measure.distanceKm },
      ]),
    )
  await Promise.all([...refine, extraTries(s, req, explored, ranked, aim)])
}

interface Explored {
  heading: number
  r: number
  loop: BuiltLoop
  straightM: number
}

/** Left-over calls: a longer shape toward the climbing aim, then the headings in between */
async function extraTries(
  s: Search,
  req: LoopRequest,
  explored: Explored[],
  ranked: Explored[],
  aim: number | null,
): Promise<void> {
  const { start, constraints: c } = req
  // 3. Left-over calls: a longer shape toward the climbing aim, then the headings in between
  const extra: { heading: number; shape: Pick<LoopShape, 'aspect' | 'vias'> }[] = []
  if (aim !== null) {
    const perKm = (e: (typeof explored)[number]) => e.loop.measure.gainM / Math.max(1, e.loop.measure.distanceKm)
    const steep = [...explored].sort((a, b) => perKm(b) - perKm(a))[0]
    const flat = [...explored].sort((a, b) => perKm(a) - perKm(b))[0]
    const best = ranked[0]
    // Not enough climbing anywhere: reach further toward the hills; too much: stay low
    const toward = perKm(best) < aim ? steep : flat
    extra.push({ heading: toward.heading, shape: LONG })
  }
  extra.push({ heading: ranked[0].heading, shape: FOUR }, { heading: ranked[0].heading, shape: LONG })
  for (const e of ranked.slice(0, 2)) {
    extra.push(
      { heading: (e.heading + 22.5) % 360, shape: CIRCLE },
      { heading: (e.heading + 337.5) % 360, shape: CIRCLE },
    )
  }
  const seen = new Set<string>()
  const tries: Promise<void>[] = []
  for (const x of extra) {
    const key = `${x.heading}:${x.shape.aspect}:${x.shape.vias}`
    if (seen.has(key)) continue
    seen.add(key)
    const ref = explored.find((e) => e.heading === (Math.round(x.heading / 45) * 45) % 360) ?? ranked[0]
    // Start from what the nearest explored heading's road factor says
    const factor = ref.loop.line.distanceM / Math.max(1, ref.straightM)
    const r = (c.distanceKm * 1000) / (shapePerimeterFactor(x.shape) * Math.max(1.05, factor))
    tries.push(
      routeShape(
        s,
        start,
        { bearingDeg: x.heading, radiusM: r, ...x.shape },
        `${x.shape === CIRCLE ? 'circle' : x.shape === FOUR ? 'four' : 'long'} h=${x.heading}`,
        [],
        // In list order after every refine step
        PRIORITY_EXTRA + tries.length,
      ),
    )
  }
  await Promise.all(tries)
}

/**
 * A side's line as waypoints: its foot, a point about every SIDE_VIA_SPACING_M and its top
 * (up), or the reverse (down). With only foot, middle and top, BRouter took a shortcut off
 * the curated road on 4 of 12 sides in the spike; with a via every km it still left 500-700 m
 * stretches off it (Izoard from Briançon, Ventoux from Malaucène), over the side matcher's
 * 400 m gap rule. A via every 400 m keeps the loop on the side; the matcher still checks it
 */
const SIDE_VIA_SPACING_M = 400
const MAX_SIDE_VIAS = 50

export function sideVias(v: Versant, dir: 'up' | 'down'): Coordinate[] {
  const g = v.geometry
  const pts: Coordinate[] = [{ lng: g[0][0], lat: g[0][1] }]
  const spacing = Math.max(SIDE_VIA_SPACING_M, (v.lengthKm * 1000) / MAX_SIDE_VIAS)
  let since = 0
  for (let i = 1; i < g.length - 1; i++) {
    since += metres({ lng: g[i - 1][0], lat: g[i - 1][1] }, { lng: g[i][0], lat: g[i][1] })
    if (since >= spacing) {
      pts.push({ lng: g[i][0], lat: g[i][1] })
      since = 0
    }
  }
  pts.push({ lng: g[g.length - 1][0], lat: g[g.length - 1][1] })
  return dir === 'up' ? pts : pts.reverse()
}

interface Skeleton {
  /** Waypoints between the start and the start (the cols' sides) */
  anchors: Coordinate[]
  /** Straight-ish estimate of the loop, km (sides at their own length, the rest x road factor) */
  estKm: number
  how: string
}

/** Curated cols whose summit is near this one's, nearest first (the asked cols left out by the caller) */
function nearbyCols(col: ColDetail, neighbours: readonly ColDetail[]): ColDetail[] {
  const here = { lat: col.lat, lng: col.lon }
  return neighbours
    .filter((n) => n.id !== col.id)
    .map((n) => ({ n, d: metres(here, { lat: n.lat, lng: n.lon }) }))
    .filter((x) => x.d <= NEIGHBOUR_COL_M)
    .sort((a, b) => a.d - b.d)
    .slice(0, 2)
    .map((x) => x.n)
}

/** Ways round the asked cols: up one curated side, down another (or the same way when it has one side) */
export function colSkeletons(
  start: Coordinate,
  cols: readonly ColDetail[],
  neighbours: readonly ColDetail[] = [],
): Skeleton[] {
  if (cols.length === 0) return []
  const orders =
    cols.length === 1
      ? [[cols[0]]]
      : [
          [cols[0], cols[1]],
          [cols[1], cols[0]],
        ]
  const out: Skeleton[] = []
  for (const order of orders) {
    // Per col, its (up, down) choices: every pair of different sides, then up-only
    const choices = order.map((col) => {
      const summit = { lat: col.lat, lng: col.lon }
      if (col.versants.length === 0) return [{ vias: [summit], km: 0, how: `${col.id}:summit` }]
      const list: { vias: Coordinate[]; km: number; how: string }[] = []
      for (const up of col.versants) {
        for (const down of col.versants) {
          if (down.id === up.id) continue
          list.push({
            vias: [...sideVias(up, 'up'), ...sideVias(down, 'down').slice(1)],
            km: up.lengthKm + down.lengthKm,
            how: `${col.id}:${up.id}>${down.id}`,
          })
        }
        // Up, then on over the top away from the foot (a road off the far side we don't list)
        const upVias = sideVias(up, 'up')
        const top = upVias[upVias.length - 1]
        const over = destination(top, bearingBetween(upVias[0], top), OVER_TOP_M)
        list.push({ vias: [...upVias, over], km: up.lengthKm + OVER_TOP_M / 1000, how: `${col.id}:${up.id}>over` })
        // ...or on over a curated col next door (Alpe d'Huez -> Sarenne): a road that goes somewhere
        for (const n of nearbyCols(col, neighbours)) {
          const summit = { lat: n.lat, lng: n.lon }
          list.push({
            vias: [...upVias, summit],
            km: up.lengthKm + (metres(top, summit) / 1000) * ROAD_FACTOR,
            how: `${col.id}:${up.id}>over:${n.id}`,
          })
        }
        list.push({ vias: upVias, km: up.lengthKm, how: `${col.id}:${up.id}>` })
      }
      return list
    })
    // Every combination (a col has at most a handful of sides; two cols at most)
    const combos: { vias: Coordinate[]; km: number; how: string }[][] =
      choices.length === 1 ? choices[0].map((a) => [a]) : choices[0].flatMap((a) => choices[1].map((b) => [a, b]))
    for (const combo of combos) {
      const anchors = combo.flatMap((x) => x.vias)
      // Legs between the parts (start -> first foot, between cols, last foot -> start) at road factor
      let legsM = 0
      let prev = start
      for (const part of combo) {
        legsM += metres(prev, part.vias[0])
        prev = part.vias[part.vias.length - 1]
      }
      legsM += metres(prev, start)
      const estKm = combo.reduce((sum, x) => sum + x.km, 0) + (legsM / 1000) * ROAD_FACTOR
      out.push({ anchors, estKm, how: combo.map((x) => x.how).join('+') })
    }
  }
  return out
}

async function searchWithCols(s: Search, req: LoopRequest, cols: ColDetail[]): Promise<void> {
  const { start, constraints: c } = req
  const target = c.distanceKm
  // Skeletons that fit (or can be lengthened to fit) first; up-and-down-the-same-way last
  const askedIds = new Set(cols.map((col) => col.id))
  const neighbours = req.cols.filter((col) => !askedIds.has(col.id))
  const skeletons = colSkeletons(start, cols, neighbours).sort((a, b) => {
    const cost = (k: Skeleton) => (k.estKm <= target ? (target - k.estKm) / target : ((k.estKm - target) / target) * 3)
    const oneWay = (k: Skeleton) =>
      k.how.includes('>+') || k.how.endsWith('>') ? 0.5 : k.how.includes('>over') ? 0.2 : 0
    return cost(a) + oneWay(a) - (cost(b) + oneWay(b))
  })

  // Every way round queued at once, in rank order: a better-ranked way's detours take the next
  // free slot before a worse-ranked way's first call
  await Promise.all(skeletons.slice(0, MAX_SKELETONS).map((sk, rank) => routeSkeleton(s, start, target, sk, rank)))
}

async function routeSkeleton(s: Search, start: Coordinate, target: number, sk: Skeleton, rank: number): Promise<void> {
  if (!s.canCall()) return
  const base = [start, ...sk.anchors, start]
  const loop = await s.route(base, `cols ${sk.how}`, rank)
  if (!loop) return
  if (within(loop.measure.distanceKm, target, DISTANCE_TOLERANCE * 0.8)) return
  if (loop.measure.distanceKm > target) return
  // Too short: a detour via on the way home or the way out (the longer leg first, each side
  // of it), corrected on the measured km; the next way round once one lands on every target
  const first = sk.anchors[0]
  const last = sk.anchors[sk.anchors.length - 1]
  const legs: ('home' | 'out')[] = metres(last, start) >= metres(start, first) ? ['home', 'out'] : ['out', 'home']
  const tries = legs
    .flatMap((leg) => [1, -1].map((side) => ({ leg, side: side as 1 | -1 })))
    .slice(0, DETOURS_PER_SKELETON)
  for (const { leg, side } of tries) {
    const measured: { r: number; km: number }[] = [{ r: 0, km: loop.measure.distanceKm }]
    let extraM = ((target - loop.measure.distanceKm) * 1000) / ROAD_FACTOR
    let landed: BuiltLoop | null = null
    for (let i = 0; i <= MAX_RESCALES; i++) {
      if (!s.canCall()) return
      const via = leg === 'home' ? detourVia(last, start, extraM, side) : detourVia(start, first, extraM, side)
      const waypoints = leg === 'home' ? [start, ...sk.anchors, via, start] : [start, via, ...sk.anchors, start]
      const l = await s.route(waypoints, `cols ${sk.how} ${leg} ${side} +${Math.round(extraM)}`, rank)
      if (!l) break
      measured.push({ r: extraM, km: l.measure.distanceKm })
      if (within(l.measure.distanceKm, target, DISTANCE_TOLERANCE * 0.8)) {
        landed = l
        break
      }
      extraM = Math.max(0, nextRadius(measured, target))
    }
    if (landed && landed.misses === 0) break
  }
}

/**
 * The rider's point if BRouter routes from it, else the nearest of a few points up to 250 m
 * off (a start in a pedestrian square or on a private road is an "island" for the profile).
 * Null: nothing routable here
 */
async function usableStart(s: Search, start: Coordinate): Promise<Coordinate | null> {
  for (const nudge of START_NUDGES_M) {
    const candidates = nudge === 0 ? [start] : [0, 90, 180, 270].map((b) => destination(start, b, nudge))
    for (const c of candidates) {
      // Two directions: one may end at sea
      if (await s.probe([c, destination(c, 45, 2000)])) return c
      if (await s.probe([c, destination(c, 225, 2000)])) return c
    }
  }
  return null
}

/** Build up to 3 loops for the request, best first, each with its receipt */
export async function buildLoops(
  req: LoopRequest,
  router: LoopRouter,
  opts: BuildOptions = DEFAULT_BUILD_OPTIONS,
): Promise<BuildResult> {
  const profile = brouterProfileFor(req.constraints)
  const probe = new Search(req, router, opts, profile, req.start)
  const start = await usableStart(probe, req.start)
  const s = new Search({ ...req, start: start ?? req.start }, router, opts, profile, req.start, probe.startedAt)
  if (start) {
    const reachable = req.asked.flatMap((a) => (a.col && !a.tooFar ? [a.col] : []))
    // Two cols at most (the parser keeps three names; a third is reported, not routed)
    const cols = reachable.slice(0, 2)
    if (cols.length > 0) await searchWithCols(s, { ...req, start }, cols)
    else await searchNoCols(s, { ...req, start })
  }
  return {
    loops: s.pick(),
    calls: s.calls,
    empty: s.empty,
    slow: s.slow,
    // Every call too slow and no other failure: still the router's problem, not "no loop here"
    routerError:
      s.routerError ??
      probe.routerError ??
      (s.found.length === 0 && s.slow > 0
        ? new SayTheRideError('ROUTER_UNAVAILABLE', `${s.slow} routes too slow`)
        : null),
    start,
    probes: probe.probes,
    tried: s.found.map((l) => ({
      how: l.how,
      distanceKm: l.measure.distanceKm,
      gainM: l.measure.gainM,
      riddenTwice: l.measure.riddenTwice,
      misses: l.misses,
    })),
    brouterProfile: profile,
    ms: probe.elapsed,
    roadFactor: s.roadFactor,
  }
}
