import { Inject, Injectable, Logger } from '@nestjs/common'
import type { ColDetail } from '../cols/col.types'
import { haversineDistance } from '../shared/geo/geo.utils'
import type { Coordinate } from '../shared/types'
import { BatchRouterService } from './batch-router.service'
import { resolveAskedCols } from './col-resolver'
import { RoadFactorMemory } from './road-factor-memory'
import { IntentParserService } from './intent-parser.service'
import { brouterProfileFor, buildLoops, BuildOptions, BuildProgress, DEFAULT_BUILD_OPTIONS } from './loop-builder'
import type { ColOnLine, ReceiptLine } from './loop-receipt'
import type { RideConstraints } from './ride-constraints'

/** Injection token of the curated cols with their sides (curatedDetail of loadCuratedCols) */
export const SAY_THE_RIDE_COLS = Symbol('SAY_THE_RIDE_COLS')
/** Injection token of the builder's budget (tests shrink it) */
export const SAY_THE_RIDE_BUILD_OPTIONS = Symbol('SAY_THE_RIDE_BUILD_OPTIONS')

/** Cols this far from the start (as a share of the asked km) can't be on the loop */
const COL_SEARCH_SHARE = 0.6

/** Where the job is, for the rider's waiting line (Bull job progress) */
export type PlanProgress = { stage: 'reading' } | ({ stage: 'routing' } & BuildProgress)

export interface PlannedLoop {
  /** [lng, lat, ele] */
  coordinates: number[][]
  /** Measured on the routed line (the app's own rules) */
  distanceKm: number
  gainM: number
  /** No miss on the receipt */
  onTarget: boolean
  /** What was asked, what the line measures, hit / miss / not checked (loop-receipt.ts) */
  receipt: ReceiptLine[]
  /** Every curated col the line passes, with the Check card's side line */
  cols: ColOnLine[]
  /** The waypoints the line was routed through ("Make it mine" starts from these) */
  waypoints: Coordinate[]
  /** BRouter profile the line was routed with (re-routing it with another one changes it) */
  brouterProfile: string
}

export type PlanResult =
  /** The sentence gave no distance: the client asks for one, we never guess it */
  | { status: 'needs_distance'; constraints: RideConstraints }
  /** The beta builds loops only */
  | { status: 'one_way_not_supported'; constraints: RideConstraints }
  /** Best first (on target first). Empty = BRouter found no loop from this start */
  | { status: 'done'; constraints: RideConstraints; loops: PlannedLoop[] }

function round(value: number, decimals: number): number {
  const f = 10 ** decimals
  return Math.round(value * f) / f
}

/** Smaller job results in Redis: ~1 m and 0.1 m precision is plenty for a candidate */
function compact(coordinates: number[][]): number[][] {
  return coordinates.map(([lng, lat, ele]) =>
    ele === undefined ? [round(lng, 5), round(lat, 5)] : [round(lng, 5), round(lat, 5), round(ele, 1)],
  )
}

/**
 * One queued sentence: the model reads it into constraints, then the loop builder routes
 * loops on the batch BRouter and measures each one. The model's output never reaches the
 * rider as text; every number in the result is measured on the routed line
 */
@Injectable()
export class LoopPlannerService {
  private readonly logger = new Logger('SayTheRide')
  private readonly roadFactors = new RoadFactorMemory()

  constructor(
    private readonly parser: IntentParserService,
    private readonly router: BatchRouterService,
    @Inject(SAY_THE_RIDE_COLS) private readonly cols: ColDetail[],
    @Inject(SAY_THE_RIDE_BUILD_OPTIONS) private readonly buildOptions: BuildOptions = DEFAULT_BUILD_OPTIONS,
  ) {}

  /**
   * onParsed runs once the sentence is no longer needed (the processor drops it from Redis);
   * onProgress after the parse and after each routed loop (never awaited: a lost progress
   * write must not fail the plan)
   */
  async plan(
    sentence: string,
    start: Coordinate,
    onParsed?: () => Promise<unknown>,
    onProgress?: (progress: PlanProgress) => unknown,
  ): Promise<PlanResult> {
    const report = (progress: PlanProgress) => {
      try {
        void Promise.resolve(onProgress?.(progress)).catch(() => undefined)
      } catch {
        // Progress is a nicety
      }
    }
    report({ stage: 'reading' })
    const constraints = await this.parser.parse(sentence)
    await onParsed?.()
    if (!constraints.loop) return { status: 'one_way_not_supported', constraints }
    const distanceKm = constraints.distanceKm
    if (distanceKm === null) return { status: 'needs_distance', constraints }

    const reach = distanceKm * 1000 * COL_SEARCH_SHARE
    const near = this.cols.filter((c) => haversineDistance([start.lng, start.lat], [c.lon, c.lat]) <= reach)
    const asked = resolveAskedCols(constraints.viaNames, this.cols, start, distanceKm)
    const profile = brouterProfileFor(constraints)
    report({ stage: 'routing', tried: 0, onTarget: 0 })
    const result = await buildLoops(
      {
        start,
        constraints: { ...constraints, distanceKm },
        asked,
        cols: near,
        roadFactor: this.roadFactors.get(start, profile),
      },
      this.router,
      { ...this.buildOptions, onProgress: (p) => report({ stage: 'routing', ...p }) },
    )
    if (result.roadFactor !== null) this.roadFactors.set(start, result.brouterProfile, result.roadFactor)
    // Every call hit a router failure: say so rather than "no loop from here"
    if (result.loops.length === 0 && result.routerError) throw result.routerError

    const loops: PlannedLoop[] = result.loops.map((l) => ({
      coordinates: compact(l.line.coordinates),
      distanceKm: l.measure.distanceKm,
      gainM: l.measure.gainM,
      onTarget: l.misses === 0,
      receipt: l.receipt,
      cols: l.measure.cols,
      waypoints: l.waypoints,
      brouterProfile: result.brouterProfile,
    }))
    this.logger.log(
      `Planned ${loops.length} loops (${loops.filter((l) => l.onTarget).length} on target, ${distanceKm} km asked) ` +
        `with ${result.calls} routing calls (${result.probes} probes, ${result.slow} too slow, ` +
        `${this.buildOptions.concurrency ?? 1} at a time) in ${result.ms} ms`,
    )
    return { status: 'done', constraints, loops }
  }
}
