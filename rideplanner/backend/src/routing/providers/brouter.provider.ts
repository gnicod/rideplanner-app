import { Injectable, Logger } from '@nestjs/common'
import { RoutingProfile, Coordinate } from '../../shared/types'
import type { Feature, Geometry } from 'geojson'
import { USER_AGENT_HEADERS } from '../../shared/http/user-agent'
import { haversineDistance } from '../../shared/geo/geo.utils'

/**
 * Time the primary BRouter gets before we ask the fallback: 8 s plus 50 ms per km of
 * straight line through the waypoints, at most 25 s. Our instance computes a ~130 km
 * (straight line) route in ~5 s on the prod node, about 2.5x slower than brouter.de, so a
 * flat 8 s would send every long route to the fallback after a wasted wait.
 * BROUTER_TIMEOUT_MS overrides the 8 s base.
 */
export const PRIMARY_BASE_TIMEOUT_MS = 8000
export const PRIMARY_MS_PER_KM = 50
export const PRIMARY_MAX_TIMEOUT_MS = 25000
/** The fallback (public brouter.de) keeps the timeout the single provider had */
export const FALLBACK_TIMEOUT_MS = 20000

/**
 * A 400 that means "this instance can't route this now", not "this request is wrong".
 * BRouter's RouteServer answers 400 with the engine's message for: `datafile E0_N45.rd5 not
 * found` (outside its tiles), `lookup version mismatch (old rd5?) ...` (tiles and release
 * out of step), `operation killed by thread-priority-watchdog ...` (more requests than its
 * maxthreads) and `... timeout after 30 seconds` (its own maxRunningTime)
 */
const RETRYABLE_400_PATTERN =
  /datafile .* not found|lookup version mismatch|killed by thread-priority-watchdog|timeout after \d+ seconds/i

export function primaryTimeoutMs(waypoints: Coordinate[], baseMs = PRIMARY_BASE_TIMEOUT_MS): number {
  let meters = 0
  for (let i = 1; i < waypoints.length; i++) {
    meters += haversineDistance([waypoints[i - 1].lng, waypoints[i - 1].lat], [waypoints[i].lng, waypoints[i].lat])
  }
  return Math.min(PRIMARY_MAX_TIMEOUT_MS, Math.round(baseMs + (meters / 1000) * PRIMARY_MS_PER_KM))
}

/**
 * Which BRouter answered: 'self' = the primary (BROUTER_URL, our own instance in prod),
 * 'fallback' = BROUTER_FALLBACK_URL (the public brouter.de). For debugging only: the app shows
 * it in data-* attributes and the ?debug=1 readout, never to riders
 */
export type RouteSource = 'self' | 'fallback'

export interface SourcedFeature {
  feature: Feature<Geometry> | null
  source: RouteSource | null
}

type Attempt =
  | { kind: 'ok'; feature: Feature<Geometry> | null }
  /** retryable: worth asking the fallback (unreachable, timeout, 5xx, no data here, overloaded) */
  | { kind: 'failed'; retryable: boolean; reason: string }

@Injectable()
export class BRouterProvider {
  private readonly logger = new Logger(BRouterProvider.name)
  private readonly brouterUrl: string
  private readonly fallbackUrl: string | null
  private readonly baseTimeoutMs: number
  /** Since the pod started; there's no metrics endpoint, so the warning log carries it */
  private fallbacks = 0
  private requests = 0

  // Map our profile types to BRouter profile names (all in the stock profiles2 of the
  // release, see k8s/brouter.yaml). mtb: there is no `mountainbike` profile, neither on
  // brouter.de nor in the release; asking for it gave a 500 on every MTB route
  private readonly PROFILE_MAP: Record<RoutingProfile, string> = {
    cycling: 'trekking',
    road: 'fastbike',
    gravel: 'trekking',
    mtb: 'mtb',
    foot: 'trekking',
  }

  constructor() {
    this.brouterUrl = process.env.BROUTER_URL || 'https://brouter.de/brouter'
    const fallback = process.env.BROUTER_FALLBACK_URL?.trim()
    this.fallbackUrl = fallback && fallback !== this.brouterUrl ? fallback : null
    const base = Number(process.env.BROUTER_TIMEOUT_MS)
    this.baseTimeoutMs = Number.isFinite(base) && base > 0 ? base : PRIMARY_BASE_TIMEOUT_MS
  }

  /** Fallbacks and requests since start, for tests and logs */
  get stats(): { requests: number; fallbacks: number } {
    return { requests: this.requests, fallbacks: this.fallbacks }
  }

  async calculateRoute(
    waypoints: Coordinate[],
    profile: RoutingProfile,
    nogos?: string,
  ): Promise<Feature<Geometry> | null> {
    return (await this.calculateRouteWithSource(waypoints, profile, nogos)).feature
  }

  /** calculateRoute plus which instance served it (null when neither did) */
  async calculateRouteWithSource(
    waypoints: Coordinate[],
    profile: RoutingProfile,
    nogos?: string,
  ): Promise<SourcedFeature> {
    const bProfile = this.PROFILE_MAP[profile] || 'trekking'
    const lonlats = waypoints.map((wp) => `${wp.lng},${wp.lat}`).join('|')
    const nogosParam = nogos ? `&nogos=${encodeURIComponent(nogos)}` : ''
    const query = `?lonlats=${lonlats}&profile=${bProfile}&alternativeidx=0&format=geojson${nogosParam}`
    this.requests++

    const timeoutMs = this.fallbackUrl ? primaryTimeoutMs(waypoints, this.baseTimeoutMs) : FALLBACK_TIMEOUT_MS
    const primary = await this.attempt(this.brouterUrl, query, timeoutMs)
    if (primary.kind === 'ok') return { feature: primary.feature, source: 'self' }
    if (!primary.retryable || !this.fallbackUrl) {
      this.logger.warn(`BRouter ${hostOf(this.brouterUrl)}: ${primary.reason}`)
      return { feature: null, source: null }
    }

    this.fallbacks++
    this.logger.warn(
      `BRouter ${hostOf(this.brouterUrl)}: ${primary.reason}; falling back to ${hostOf(this.fallbackUrl)} ` +
        `(${this.fallbacks} of ${this.requests} requests since start)`,
    )
    const fallback = await this.attempt(this.fallbackUrl, query, FALLBACK_TIMEOUT_MS)
    if (fallback.kind === 'ok') return { feature: fallback.feature, source: 'fallback' }
    this.logger.warn(`BRouter fallback ${hostOf(this.fallbackUrl)}: ${fallback.reason}`)
    return { feature: null, source: null }
  }

  private async attempt(baseUrl: string, query: string, timeoutMs: number): Promise<Attempt> {
    const url = `${baseUrl}${query}`
    this.logger.debug(`BRouter URL: ${url}`)
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), timeoutMs)
    const started = Date.now()

    try {
      const response = await fetch(url, { signal: controller.signal, headers: USER_AGENT_HEADERS })
      if (!response.ok) {
        const body = (await response.text()).slice(0, 300)
        const retryable = response.status >= 500 || RETRYABLE_400_PATTERN.test(body)
        return { kind: 'failed', retryable, reason: `HTTP ${response.status} ${body.trim()}`.trim() }
      }
      const data = (await response.json()) as { features?: Feature<Geometry>[] }
      this.logger.log(`BRouter served by ${hostOf(baseUrl)} in ${Date.now() - started} ms`)
      return { kind: 'ok', feature: data.features?.[0] ?? null }
    } catch (caught) {
      const error = caught as Error | undefined
      if (error?.name === 'AbortError') {
        return { kind: 'failed', retryable: true, reason: `timed out after ${timeoutMs} ms` }
      }
      // Connection refused / DNS / reset, or a 200 that isn't JSON
      return { kind: 'failed', retryable: true, reason: `error: ${error?.message ?? String(error)}` }
    } finally {
      clearTimeout(timeout)
    }
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}
