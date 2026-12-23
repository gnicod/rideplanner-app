import { Inject, Injectable } from '@nestjs/common'
import type { Coordinate } from '../shared/types'
import { USER_AGENT_HEADERS } from '../shared/http/user-agent'
import { SAY_THE_RIDE_CONFIG, SayTheRideConfig } from './say-the-ride.config'
import { batchRouteQuery } from './batch-query'
import { RouteTooSlow, SayTheRideError } from './say-the-ride-error'
import { Slots } from './slots'

/** Just above brouter-batch's -DmaxRunningTime=40 (k8s/brouter-batch.yaml) */
export const BATCH_TIMEOUT_MS = 45_000

/**
 * The stock profiles2 of the release the loop builder may ask for (brouterProfileFor in
 * loop-builder.ts): road, road on quiet roads, gravel, MTB
 */
export const BATCH_PROFILES = ['fastbike', 'fastbike-lowtraffic', 'trekking', 'mtb'] as const

export interface BatchRoute {
  /** [lng, lat, ele] as BRouter returns them */
  coordinates: number[][]
  distanceM: number
  /** BRouter's filtered ascend (the receipt measures its own D+ on the points) */
  ascentM: number | null
  /** BRouter's per-stretch table (way tags, distances): main roads and surface on the receipt */
  messages?: unknown
}

function numberProp(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) ? n : null
}

/** A caller's signal fired: it no longer wants this route (the loop builder has its 3 loops) */
export class RouteCancelled extends Error {
  constructor() {
    super('route cancelled')
    this.name = 'RouteCancelled'
  }
}

/**
 * The request's answer, unless the signal fires first (RouteCancelled) or `slowAfterMs`
 * passes (RouteTooSlow). The request itself goes on either way
 */
export function stopWaiting<T>(request: Promise<T>, signal?: AbortSignal, slowAfterMs?: number): Promise<T> {
  request.catch(() => undefined)
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new RouteCancelled())
    if (signal?.aborted) return onAbort()
    signal?.addEventListener('abort', onAbort, { once: true })
    const timer = slowAfterMs ? setTimeout(() => reject(new RouteTooSlow(slowAfterMs)), slowAfterMs) : null
    request.then(resolve, reject).finally(() => {
      if (timer) clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    })
  })
}

/**
 * The batch BRouter (BROUTER_BATCH_URL) and nothing else: no fallback to the interactive
 * instance or to brouter.de, so a burst of loop requests can never slow riders' routes or
 * spend a public server's goodwill. null = BRouter found no route for these waypoints.
 *
 * At most config.batchConcurrency requests are on brouter-batch at once, across every job in
 * this pod. A caller's signal cancels a request still waiting for a slot; one already sent is
 * left to finish (RouteServer never notices a closed connection, so its thread would keep
 * working while a new request took the slot) and only the caller stops waiting for it
 */
@Injectable()
export class BatchRouterService {
  private readonly slots: Slots

  constructor(@Inject(SAY_THE_RIDE_CONFIG) private readonly config: SayTheRideConfig) {
    this.slots = new Slots(config.batchConcurrency)
  }

  /**
   * signal: the caller no longer wants the answer. slowAfterMs: RouteTooSlow when BRouter
   * hasn't answered this long after the request was sent (the slot wait doesn't count)
   */
  async route(
    waypoints: Coordinate[],
    profile: string,
    signal?: AbortSignal,
    slowAfterMs?: number,
  ): Promise<BatchRoute | null> {
    if (!(BATCH_PROFILES as readonly string[]).includes(profile)) throw new Error(`Unknown batch profile ${profile}`)
    let release: () => void
    try {
      release = await this.slots.acquire(0, signal)
    } catch {
      throw new RouteCancelled()
    }
    const request = this.request(waypoints, profile).finally(release)
    if (!signal && !slowAfterMs) return request
    // The request keeps its slot until BRouter answers; the caller may stop waiting earlier
    return stopWaiting(request, signal, slowAfterMs)
  }

  private async request(waypoints: Coordinate[], profile: string): Promise<BatchRoute | null> {
    const url = `${this.config.batchUrl}?${batchRouteQuery(waypoints, profile)}`
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), BATCH_TIMEOUT_MS)
    let response: Response
    let text: string
    try {
      response = await fetch(url, { signal: controller.signal, headers: USER_AGENT_HEADERS })
      text = await response.text()
    } catch (err) {
      const reason = controller.signal.aborted ? `no answer after ${BATCH_TIMEOUT_MS} ms` : (err as Error).message
      throw new SayTheRideError('ROUTER_UNAVAILABLE', reason)
    } finally {
      clearTimeout(timer)
    }

    if (response.status >= 500) throw new SayTheRideError('ROUTER_UNAVAILABLE', `HTTP ${response.status}`)
    if (!response.ok) {
      // RouteServer answers every engine error as a 400. Overload, missing tiles and its own
      // timeout are the server's problem; anything else ("no track found") means no route
      if (/killed by thread-priority-watchdog|timeout after \d+ seconds|datafile .* not found/i.test(text)) {
        throw new SayTheRideError('ROUTER_UNAVAILABLE', `HTTP ${response.status} ${text.slice(0, 120).trim()}`)
      }
      return null
    }

    let feature: { geometry?: { coordinates?: unknown }; properties?: Record<string, unknown> } | undefined
    try {
      feature = (JSON.parse(text) as { features?: (typeof feature)[] }).features?.[0]
    } catch {
      throw new SayTheRideError('ROUTER_UNAVAILABLE', 'answer is not JSON')
    }
    const coordinates = feature?.geometry?.coordinates
    const distanceM = numberProp(feature?.properties?.['track-length'])
    if (!Array.isArray(coordinates) || coordinates.length < 2 || distanceM === null) return null
    return {
      coordinates: coordinates as number[][],
      distanceM,
      ascentM: numberProp(feature?.properties?.['filtered ascend']),
      messages: feature?.properties?.messages,
    }
  }
}
