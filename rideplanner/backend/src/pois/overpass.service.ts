import { BadGatewayException, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { OverpassCache } from './entities/overpass-cache.entity'
import { POICategoryKey, POI } from '../shared/types'
import { elementsToPois, OverpassElement } from './poi-results'
import { buildAroundQuery, OVERPASS_QUERY_TIMEOUT_S } from './overpass-query'
import {
  buildCrossingsBoxQuery,
  buildCrossingsQuery,
  CROSSING_RADIUS_M,
  CROSSINGS_CACHE_CATEGORY,
  slimCrossings,
  type CrossingsQueryPlan,
} from './crossings-query'
import type { Bbox } from '../landcover/bbox'
import {
  buildExtrasBoxQuery,
  buildExtrasQuery,
  type ExtrasQueryPlan,
  EXTRAS_CACHE_CATEGORY,
  EXTRAS_FAR_M,
  EXTRAS_TTL_S,
  slimExtras,
  type ExtraFeature,
} from './world-extras-query'
import { DEFAULT_USER_AGENT } from '../shared/http/user-agent'
import {
  buildMarksBoxQuery,
  marksOfElements,
  MARKS_CACHE_CATEGORY,
  MARKS_TTL_S,
  type MarkFeature,
} from './world-marks-query'
import { buildRoadsQuery, ROADS_CACHE_CATEGORY, ROADS_TTL_S, slimRoads, type RoadsGraph } from './world-roads-query'

interface OverpassResponse {
  elements: OverpassElement[]
  remark?: string
}

/** Error code of the 502 sent when every Overpass mirror failed. The frontend shows a retry */
export const POI_PROVIDER_UNAVAILABLE = 'POI_PROVIDER_UNAVAILABLE'

export const DEFAULT_OVERPASS_URLS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
]

/** Busy, rate-limited or down: worth trying the next mirror */
const RETRYABLE_STATUSES = new Set([406, 429, 500, 502, 503, 504])

/**
 * Time budget. nginx in front of the API cuts a request at ~60 s, so the whole search
 * (both attempts, the pause, the stale lookup) must stay under TOTAL_BUDGET_MS. Each
 * attempt is aborted a little after the query's own [timeout:25]
 */
export const REQUEST_TIMEOUT_MS = (OVERPASS_QUERY_TIMEOUT_S + 3) * 1000
export const MAX_ATTEMPTS = 3
export const TOTAL_BUDGET_MS = 55_000
/** Not worth starting an attempt with less time than this left */
const MIN_ATTEMPT_MS = 5_000

/** Client abort for an attempt started `elapsedMs` into the search, or 0 to give up */
export function attemptTimeoutMs(elapsedMs: number): number {
  const left = TOTAL_BUDGET_MS - elapsedMs
  if (left < MIN_ATTEMPT_MS) return 0
  return Math.min(REQUEST_TIMEOUT_MS, left)
}

/**
 * overpass-api.de gives one IP a couple of slots; a burst over them is answered 429 after a wait (the world's
 * road tiles of one rider arrive in bursts of 6-9, the dense Paris ones are 1-2 MB each). Our queries share this
 * many slots; the rest wait their turn inside the request's time budget instead of being refused
 */
export const DEFAULT_MAX_CONCURRENT = 2
/**
 * A mirror that timed out, could not be reached or answered 5xx is tried last for this long (kumi and
 * private.coffee hang on a dense tile, mail.ru gives 504 after a minute). An answer clears it early
 */
export const MIRROR_COOLDOWN_MS = 5 * 60 * 1000
/** Mirrors that failed before: any 5xx puts them in cooldown, busy (406, 429) does not */
const COOLDOWN_STATUSES = new Set([500, 502, 503, 504])
/**
 * An attempt on a mirror still in cooldown is a probe: it gets this much time at most, so that
 * when every mirror is down (2026-10-16: all public ones at once) a road tile fails over to the
 * stale cache or to the client's retry in ~12 s instead of burning the whole 55 s budget
 */
export const PROBE_TIMEOUT_MS = 12_000

/** Cache rows are kept this long after their fetch: expired rows still serve stale-on-error */
export const CACHE_RETENTION_DAYS = 90
const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000

/**
 * Mirrors in order: OVERPASS_URLS (comma-separated) wins; otherwise OVERPASS_URL (the
 * older single-URL setting) or the default first, then the default mirrors
 */
export function resolveOverpassUrls(env: NodeJS.ProcessEnv = process.env): string[] {
  const list = env.OVERPASS_URLS?.split(',')
    .map((u) => u.trim())
    .filter(Boolean)
  if (list?.length) return [...new Set(list)]
  return [...new Set([env.OVERPASS_URL?.trim() || DEFAULT_OVERPASS_URLS[0], ...DEFAULT_OVERPASS_URLS])]
}

export type StaleCandidate = Pick<OverpassCache, 'cacheKey' | 'results' | 'categories' | 'createdAt'>

/**
 * Picks the cached answer to serve when Overpass is down: the most recent fetch among
 * the row with the same key (any age) and rows whose area covers the request. A row
 * with another key must hold every requested category. On a tie, the same key wins
 */
export function pickStaleEntry<T extends StaleCandidate>(
  candidates: (T | null | undefined)[],
  cacheKey: string,
  categories: POICategoryKey[],
): T | null {
  const usable = candidates.filter(
    (c): c is T => !!c && (c.cacheKey === cacheKey || categories.every((cat) => c.categories.includes(cat))),
  )
  if (usable.length === 0) return null
  return [...usable].sort(
    (a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() ||
      Number(b.cacheKey === cacheKey) - Number(a.cacheKey === cacheKey),
  )[0]
}

export interface PoiSearchResult {
  pois: POI[]
  cached: boolean
  /** Where the places come from: RidePlanner's own OSM import, or the live Overpass search */
  source?: 'local' | 'overpass'
  /** Local source: date of the OSM extract the places were imported from (ISO) */
  dataDate?: string
  /** Overpass was down: these are the last known places, fetched at `fetchedAt` */
  stale?: boolean
  fetchedAt?: string
}

export interface CrossingsResult {
  /** Overpass-shaped crossing nodes (position and crossing tags only) */
  elements: OverpassElement[]
  cached: boolean
  /** Overpass was down: the last answer for this line, however old */
  stale?: boolean
}

export interface WorldExtrasResult {
  features: ExtraFeature[]
  cached: boolean
  stale?: boolean
}

/** Corridor polygon, in SQL: the line buffered by the radius (metres, geodesic) */
export interface WorldRoadsResult {
  graph: RoadsGraph
  cached: boolean
  stale?: boolean
}

const CORRIDOR_SQL = `ST_Buffer(ST_SetSRID(ST_GeomFromGeoJSON(:line), 4326)::geography, :radius, 'quad_segs=4')::geometry`

@Injectable()
export class OverpassService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(OverpassService.name)
  private readonly overpassUrls: string[]
  private readonly userAgent: string
  private readonly cacheTTL: number // seconds
  private cleanupTimer: NodeJS.Timeout | null = null
  /** Pause before going back to a mirror that already failed. A field so tests can zero it */
  retryDelayMs = 1000
  /** Queries in flight at once, and those waiting for a slot */
  maxConcurrent = DEFAULT_MAX_CONCURRENT
  private active = 0
  private readonly waiting: Array<() => void> = []
  /** Mirror -> the time until which it is tried last */
  private readonly mirrorDownUntil = new Map<string, number>()
  /** Clock, a field so tests can move time */
  now: () => number = () => Date.now()

  constructor(
    @InjectRepository(OverpassCache)
    private readonly cacheRepository: Repository<OverpassCache>,
  ) {
    this.overpassUrls = resolveOverpassUrls()
    this.userAgent = process.env.OVERPASS_USER_AGENT?.trim() || DEFAULT_USER_AGENT
    const slots = parseInt(process.env.OVERPASS_MAX_CONCURRENT ?? '', 10)
    if (slots > 0) this.maxConcurrent = slots
    this.cacheTTL = parseInt(process.env.POI_CACHE_TTL || '86400', 10) // 24 hours default
  }

  /** Drop old rows at boot, then once a day. Never blocks the boot */
  async onApplicationBootstrap(): Promise<void> {
    await this.cleanOldCache()
    this.cleanupTimer = setInterval(() => {
      void this.cleanOldCache()
    }, CLEANUP_INTERVAL_MS)
    this.cleanupTimer.unref?.()
  }

  onModuleDestroy(): void {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer)
    this.cleanupTimer = null
  }

  /**
   * Deletes rows fetched more than CACHE_RETENTION_DAYS ago. Expired rows younger than
   * that are kept on purpose: they answer when every Overpass mirror is down
   */
  async cleanOldCache(): Promise<number> {
    try {
      const result = await this.cacheRepository
        .createQueryBuilder()
        .delete()
        .where(`created_at < NOW() - make_interval(days => :days)`, { days: CACHE_RETENTION_DAYS })
        .execute()
      const count = result.affected || 0
      if (count > 0) this.logger.log(`Cleaned ${count} Overpass cache entries older than ${CACHE_RETENTION_DAYS} days`)
      return count
    } catch (err) {
      this.logger.error(`Overpass cache cleanup failed: ${(err as Error).message}`)
      return 0
    }
  }

  /**
   * Search POIs near a route with database caching. When every mirror fails, answers
   * with the most recent cached result covering the route (`stale: true`), and only
   * throws the 502 when there is none
   */
  async searchPOIs(
    routeCoords: [number, number][],
    categories: POICategoryKey[],
    bufferMeters: number,
  ): Promise<PoiSearchResult> {
    const plan = buildAroundQuery(routeCoords, categories, bufferMeters)
    // Only placeholder categories (sprint, feed...): nothing to ask Overpass
    if (!plan.query) return { pois: [], cached: false, source: 'overpass' }
    const { cacheKey } = plan

    const cached = await this.getFreshCache(cacheKey)
    if (cached) {
      this.logger.log(`Cache hit for key: ${cacheKey}`)
      const pois = elementsToPois(cached.results as OverpassElement[], categories, bufferMeters, routeCoords)
      return { pois, cached: true, source: 'overpass' }
    }

    this.logger.log(
      `Cache miss for key: ${cacheKey}, fetching from Overpass (${plan.line.length} points, ${plan.chunkCount} chunks, ${plan.queryRadius} m)`,
    )
    let results: OverpassResponse
    try {
      results = await this.executeOverpassQuery(plan.query)
    } catch (err) {
      if (!(err instanceof BadGatewayException)) throw err
      const stale = await this.findStaleCache(cacheKey, categories, plan.line, plan.queryRadius)
      if (!stale) throw err
      this.logger.warn(
        `Overpass down, serving stale cache ${stale.cacheKey} from ${new Date(stale.createdAt).toISOString()}`,
      )
      const pois = elementsToPois(stale.results as OverpassElement[], categories, bufferMeters, routeCoords)
      return { pois, cached: true, source: 'overpass', stale: true, fetchedAt: new Date(stale.createdAt).toISOString() }
    }

    try {
      await this.storeCacheResults(cacheKey, plan.line, plan.queryRadius, categories, results.elements)
    } catch (err) {
      // A cache write failure must not cost the rider a good answer
      this.logger.error(`Overpass cache write failed: ${(err as Error).message}`)
    }

    const pois = elementsToPois(results.elements, categories, bufferMeters, routeCoords)
    return { pois, cached: false, source: 'overpass' }
  }

  /**
   * Marked pedestrian crossings along a line (the indoor 3D world's zebras), through the same
   * mirrors, budget and DB cache as the POI search. Overpass down: the same line's last answer
   * at any age, else the 502
   */
  crossingsAlong(route: [number, number][]): Promise<CrossingsResult> {
    return this.crossingsPlan(buildCrossingsQuery(route))
  }

  /** The crossings of one box (World v2), same cache and stale rules */
  crossingsBox(box: Bbox): Promise<CrossingsResult> {
    return this.crossingsPlan(buildCrossingsBoxQuery(box))
  }

  private async crossingsPlan(plan: CrossingsQueryPlan): Promise<CrossingsResult> {
    const cached = await this.getFreshCache(plan.cacheKey)
    if (cached) return { elements: cached.results as OverpassElement[], cached: true }
    let results: OverpassResponse
    try {
      results = await this.executeOverpassQuery(plan.query)
    } catch (err) {
      if (!(err instanceof BadGatewayException)) throw err
      const old = await this.cacheRepository.findOne({ where: { cacheKey: plan.cacheKey } }).catch(() => null)
      if (!old) throw err
      this.logger.warn(`Overpass down, serving stale crossings ${plan.cacheKey}`)
      return { elements: old.results as OverpassElement[], cached: true, stale: true }
    }
    const elements = slimCrossings(results.elements)
    try {
      await this.storeCacheResults(plan.cacheKey, plan.line, CROSSING_RADIUS_M, [CROSSINGS_CACHE_CATEGORY], elements)
    } catch (err) {
      this.logger.error(`Overpass cache write failed: ${(err as Error).message}`)
    }
    return { elements, cached: false }
  }

  /**
   * OSM extras for the 3D world along a route (world-extras-query.ts): one corridor query,
   * cached 30 days; when every mirror fails, the last answer for this line however old
   */
  worldExtrasAlong(route: [number, number][]): Promise<WorldExtrasResult> {
    return this.extrasPlan(buildExtrasQuery(route))
  }

  /** The extras of one box (World v2), same cache and stale rules */
  worldExtrasBox(box: Bbox): Promise<WorldExtrasResult> {
    return this.extrasPlan(buildExtrasBoxQuery(box))
  }

  /** The landmark points of one box (World v2 far rings, S9): own small query and cache entry, 30 days, stale when every mirror fails */
  async worldMarksBox(box: Bbox): Promise<{ marks: MarkFeature[]; cached: boolean; stale?: boolean }> {
    const plan = buildMarksBoxQuery(box)
    const cached = await this.getFreshCache(plan.cacheKey)
    if (cached) return { marks: cached.results as unknown as MarkFeature[], cached: true }
    let results: OverpassResponse
    try {
      results = await this.executeOverpassQuery(plan.query)
    } catch (err) {
      if (!(err instanceof BadGatewayException)) throw err
      const old = await this.cacheRepository.findOne({ where: { cacheKey: plan.cacheKey } }).catch(() => null)
      if (!old) throw err
      this.logger.warn(`Overpass down, serving stale world marks ${plan.cacheKey}`)
      return { marks: old.results as unknown as MarkFeature[], cached: true, stale: true }
    }
    const marks = marksOfElements(results.elements as Parameters<typeof marksOfElements>[0])
    try {
      await this.storeCacheResults(
        plan.cacheKey,
        plan.line,
        EXTRAS_FAR_M,
        [MARKS_CACHE_CATEGORY],
        marks as unknown as OverpassElement[],
        MARKS_TTL_S,
      )
    } catch (err) {
      this.logger.error(`Overpass cache write failed: ${(err as Error).message}`)
    }
    return { marks, cached: false }
  }

  private async extrasPlan(plan: ExtrasQueryPlan): Promise<WorldExtrasResult> {
    const cached = await this.getFreshCache(plan.cacheKey)
    if (cached) return { features: cached.results as unknown as ExtraFeature[], cached: true }
    let results: OverpassResponse
    try {
      results = await this.executeOverpassQuery(plan.query)
    } catch (err) {
      if (!(err instanceof BadGatewayException)) throw err
      const old = await this.cacheRepository.findOne({ where: { cacheKey: plan.cacheKey } }).catch(() => null)
      if (!old) throw err
      this.logger.warn(`Overpass down, serving stale world extras ${plan.cacheKey}`)
      return { features: old.results as unknown as ExtraFeature[], cached: true, stale: true }
    }
    const features = slimExtras(results.elements as Parameters<typeof slimExtras>[0])
    try {
      await this.storeCacheResults(
        plan.cacheKey,
        plan.line,
        EXTRAS_FAR_M,
        [EXTRAS_CACHE_CATEGORY],
        features as unknown as OverpassElement[],
        EXTRAS_TTL_S,
      )
    } catch (err) {
      this.logger.error(`Overpass cache write failed: ${(err as Error).message}`)
    }
    return { features, cached: false }
  }

  /**
   * The bikeable roads of one z13 tile for the free ride (world-roads-query.ts), cached 30 days;
   * when every mirror fails, the tile's last answer however old, else the 502
   */
  worldRoadsTile(x: number, y: number): Promise<WorldRoadsResult> {
    // One query per tile at a time: a second ask (the client's retry, another rider) joins the one running
    const key = `${x}/${y}`
    let p = this.roadsInFlight.get(key)
    if (!p) {
      p = this.loadRoadsTile(x, y).finally(() => this.roadsInFlight.delete(key))
      this.roadsInFlight.set(key, p)
    }
    return p
  }

  /**
   * worldRoadsTile, but null when it has not finished after waitMs: the query keeps running (and lands in the 30-day
   * cache), so the client's retry a few seconds later finds it. A failure inside the wait is thrown as before
   */
  async worldRoadsTileWithin(x: number, y: number, waitMs: number): Promise<WorldRoadsResult | null> {
    const p = this.worldRoadsTile(x, y)
    p.catch(() => undefined) // a failure after the wait has no caller: the next ask starts again
    let timer: NodeJS.Timeout | undefined
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), waitMs)
    })
    try {
      return await Promise.race([p, late])
    } finally {
      clearTimeout(timer)
    }
  }

  private readonly roadsInFlight = new Map<string, Promise<WorldRoadsResult>>()

  private async loadRoadsTile(x: number, y: number): Promise<WorldRoadsResult> {
    const plan = buildRoadsQuery(x, y)
    const cached = await this.getFreshCache(plan.cacheKey)
    if (cached) return { graph: cached.results[0] as unknown as RoadsGraph, cached: true }
    let results: OverpassResponse
    try {
      results = await this.executeOverpassQuery(plan.query)
    } catch (err) {
      if (!(err instanceof BadGatewayException)) throw err
      const old = await this.cacheRepository.findOne({ where: { cacheKey: plan.cacheKey } }).catch(() => null)
      if (!old) throw err
      this.logger.warn(`Overpass down, serving stale roads ${plan.cacheKey}`)
      return { graph: old.results[0] as unknown as RoadsGraph, cached: true, stale: true }
    }
    const graph = slimRoads(x, y, results.elements as unknown as Parameters<typeof slimRoads>[2])
    try {
      // One row per tile: the graph is the row's only element
      await this.storeCacheResults(
        plan.cacheKey,
        plan.line,
        10,
        [ROADS_CACHE_CATEGORY],
        [graph as unknown as OverpassElement],
        ROADS_TTL_S,
      )
    } catch (err) {
      this.logger.error(`Overpass cache write failed: ${(err as Error).message}`)
    }
    return { graph, cached: false }
  }

  /** Unexpired row for this key. Expired rows are left alone: they serve stale-on-error */
  private async getFreshCache(cacheKey: string): Promise<OverpassCache | null> {
    const cached = await this.cacheRepository.findOne({ where: { cacheKey } })
    if (!cached || new Date(cached.expiresAt).getTime() < this.now()) return null
    await this.cacheRepository.increment({ id: cached.id }, 'hitCount', 1)
    return cached
  }

  /**
   * Most recent cached answer usable for this request: same key at any age, or a row
   * whose area (old bbox rectangles, new corridors) covers this route's corridor with
   * a superset of the categories. Null when nothing fits or the lookup fails
   */
  private async findStaleCache(
    cacheKey: string,
    categories: POICategoryKey[],
    line: [number, number][],
    queryRadius: number,
  ): Promise<StaleCandidate | null> {
    try {
      const exact = await this.cacheRepository.findOne({ where: { cacheKey } })
      const covering = await this.cacheRepository
        .createQueryBuilder('c')
        .where('c.cache_key <> :cacheKey', { cacheKey })
        .andWhere('c.categories @> CAST(:categories AS varchar[])', { categories })
        .andWhere(`ST_Covers(c.bbox, ${CORRIDOR_SQL})`, {
          line: JSON.stringify({ type: 'LineString', coordinates: line }),
          radius: queryRadius,
        })
        .orderBy('c.createdAt', 'DESC')
        .limit(1)
        .getOne()
      return pickStaleEntry([exact, covering], cacheKey, categories)
    } catch (err) {
      this.logger.error(`Stale Overpass cache lookup failed: ${(err as Error).message}`)
      return null
    }
  }

  /**
   * Upserts the answer. `bbox` holds the area the results are complete for: the corridor
   * the query covered (older rows hold their query rectangle)
   */
  private async storeCacheResults(
    cacheKey: string,
    line: [number, number][],
    queryRadius: number,
    categories: readonly string[],
    elements: OverpassElement[],
    ttlS = this.cacheTTL,
  ): Promise<void> {
    const expiresAt = new Date(this.now() + ttlS * 1000)
    await this.cacheRepository
      .createQueryBuilder()
      .insert()
      .into(OverpassCache)
      .values({
        cacheKey,
        results: elements as unknown as OverpassCache['results'][number][],
        bbox: () => CORRIDOR_SQL,
        categories: [...categories].sort(),
        hitCount: 0,
        expiresAt,
        createdAt: () => 'NOW()',
      })
      .setParameters({ line: JSON.stringify({ type: 'LineString', coordinates: line }), radius: queryRadius })
      .orUpdate(['results', 'bbox', 'categories', 'hit_count', 'expires_at', 'created_at'], ['cache_key'])
      .execute()
    this.logger.log(`Cached ${elements.length} elements for key: ${cacheKey}`)
  }

  /**
   * Run the query on the first mirror that answers, MAX_ATTEMPTS attempts at most, all
   * within TOTAL_BUDGET_MS. Busy (406, 429, 5xx), timed out or unreachable mirrors hand
   * over to the next one. Throws a 502 with code POI_PROVIDER_UNAVAILABLE when nothing
   * answered, so the caller never caches a failure
   */
  private async executeOverpassQuery(query: string): Promise<OverpassResponse> {
    // The budget counts from the request, the wait for a slot included
    const started = this.now()
    await this.takeSlot()
    try {
      return await this.runOverpassQuery(query, started)
    } finally {
      this.freeSlot()
    }
  }

  private takeSlot(): Promise<void> {
    if (this.active < this.maxConcurrent) {
      this.active++
      return Promise.resolve()
    }
    return new Promise((resolve) => this.waiting.push(resolve))
  }

  private freeSlot(): void {
    const next = this.waiting.shift()
    // The slot passes to the next in line; `active` stays
    if (next) next()
    else this.active--
  }

  /** The mirrors in the order to try them: the ones not cooling down first */
  private mirrorOrder(): string[] {
    const up = this.overpassUrls.filter((u) => !this.isCooling(u))
    const down = this.overpassUrls.filter((u) => !up.includes(u))
    return [...up, ...down]
  }

  private isCooling(url: string): boolean {
    return (this.mirrorDownUntil.get(url) ?? 0) > this.now()
  }

  private coolDown(url: string): void {
    if (!this.isCooling(url)) {
      this.logger.warn(
        `Overpass ${url} tried last for the next ${MIRROR_COOLDOWN_MS / 60_000} min, probes of ${PROBE_TIMEOUT_MS / 1000} s`,
      )
    }
    this.mirrorDownUntil.set(url, this.now() + MIRROR_COOLDOWN_MS)
  }

  private async runOverpassQuery(query: string, started: number): Promise<OverpassResponse> {
    const urls = this.mirrorOrder()

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const url = urls[attempt % urls.length]
      // Back to a mirror that already failed: give it a moment
      if (attempt >= urls.length) await new Promise((r) => setTimeout(r, this.retryDelayMs))
      const budgetMs = attemptTimeoutMs(this.now() - started)
      if (budgetMs === 0) {
        this.logger.warn(`Overpass time budget spent after ${attempt} attempt(s)`)
        break
      }
      const cooling = this.isCooling(url)
      const timeoutMs = cooling ? Math.min(budgetMs, PROBE_TIMEOUT_MS) : budgetMs
      const tag = `(attempt ${attempt + 1}/${MAX_ATTEMPTS}${cooling ? ', probe' : ''})`

      let response: Response
      try {
        response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
            'User-Agent': this.userAgent,
          },
          body: `data=${encodeURIComponent(query)}`,
          signal: AbortSignal.timeout(timeoutMs),
        })
      } catch (networkError) {
        this.logger.warn(`Overpass ${url} unreachable ${tag}: ${(networkError as Error).message}`)
        // A hang (our timeout) or a refused connection: the mirror goes last for a while
        this.coolDown(url)
        continue
      }

      if (response.ok) {
        let data: OverpassResponse
        try {
          data = (await response.json()) as OverpassResponse
        } catch (parseError) {
          this.logger.warn(`Overpass ${url} sent invalid JSON ${tag}: ${(parseError as Error).message}`)
          continue
        }
        // A query timeout comes back as 200 with a "runtime error" remark and partial results
        if (!Array.isArray(data?.elements) || /runtime error/i.test(data.remark ?? '')) {
          this.logger.warn(`Overpass ${url} failed the query ${tag}: ${data?.remark ?? 'no elements'}`)
          continue
        }
        if (cooling) {
          this.mirrorDownUntil.delete(url)
          this.logger.log(`Overpass ${url} answers again, back in the rotation`)
        }
        return data
      }

      this.logger.warn(`Overpass ${url} returned ${response.status} ${tag}`)
      // A 5xx is the mirror itself failing: tried last until it answers again
      if (COOLDOWN_STATUSES.has(response.status)) this.coolDown(url)
      // Busy, not broken: let a slot free up before the next try
      if (response.status === 429) await new Promise((r) => setTimeout(r, this.retryDelayMs * 3))
      // 400 and the like: our query is wrong, another mirror won't do better
      if (!RETRYABLE_STATUSES.has(response.status)) break
    }

    this.logger.error('Overpass query failed on every mirror, nothing cached')
    throw new BadGatewayException({
      statusCode: 502,
      code: POI_PROVIDER_UNAVAILABLE,
      message: 'The place search service is unavailable, try again in a minute',
    })
  }
}
