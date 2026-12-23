import { ExecutionContext } from '@nestjs/common'
import { normalizeIp, ThrottlerModuleOptions } from '@nestjs/throttler'
import { createThrottlerStorage } from './throttler-storage'

// Route calculation is open to anonymous riders (OptionalJwtAuthGuard), and
// every call hits a shared upstream router (public brouter.de, OSRM, Valhalla)
// plus the elevation lookup, so it is rate limited per rider.
//
// The planner recalculates the whole route 1 s after each waypoint change,
// so one rider editing flat out tops out near 60 calls/min, and a normal
// planning session is 5-15 calls/min.
// - Anonymous (keyed by client IP): 30/min is 2-6x a normal session and caps
//   a scripted client at one call every 2 s.
// - Logged in (keyed by Auth0 user id): 120/min is 2x the fastest possible
//   editing, so a real rider never sees a 429. Accounts are costly to farm.
// - All anonymous traffic combined: 600/min. This backstop does not depend on
//   the client IP, so it still bounds upstream load if X-Forwarded-For is
//   spoofed or missing (see TRUST_PROXY in main.ts).
// Each limit can be overridden with an env var, so we can tune it without a code change.

export const ROUTING_THROTTLE_TTL_MS = 60_000
export const ANONYMOUS_ROUTES_PER_MINUTE = 30
export const USER_ROUTES_PER_MINUTE = 120
export const ANONYMOUS_GLOBAL_ROUTES_PER_MINUTE = 600
export const ROUTING_THROTTLE_MESSAGE = 'Too many route requests. Please wait a moment and try again.'

interface ThrottledRequest {
  ip?: string
  user?: { auth0Id?: string } | null
}

export function envLimit(name: string, fallback: number): number {
  const value = Number(process.env[name])
  return Number.isInteger(value) && value > 0 ? value : fallback
}

function getRequest(context: ExecutionContext): ThrottledRequest {
  return context.switchToHttp().getRequest<ThrottledRequest>()
}

function isLoggedIn(req: ThrottledRequest): boolean {
  return Boolean(req.user?.auth0Id)
}

/** Logged-in riders are keyed by account, anonymous ones by client IP (IPv6 grouped per /64) */
export function routingTracker(req: ThrottledRequest): string {
  if (req.user?.auth0Id) return `user:${req.user.auth0Id}`
  return `ip:${normalizeIp(req.ip ?? 'unknown')}`
}

export interface PerClientLimits {
  /** Per client IP, per minute */
  anonymous: number
  /** Per Auth0 account, per minute */
  user: number
  /** All anonymous clients together, per minute (does not trust X-Forwarded-For) */
  anonymousGlobal: number
  errorMessage: string
}

/**
 * The per-client + anonymous-backstop pair of throttlers. Shared by the anonymous
 * endpoints (routing, cols) so they key and count riders the same way. Counters are
 * per endpoint: the guard's key includes the controller and handler names
 */
export function perClientThrottlerOptions(limits: PerClientLimits): ThrottlerModuleOptions {
  return {
    errorMessage: limits.errorMessage,
    throttlers: [
      {
        name: 'per-client',
        ttl: ROUTING_THROTTLE_TTL_MS,
        limit: (context) => (isLoggedIn(getRequest(context)) ? limits.user : limits.anonymous),
        getTracker: (req) => routingTracker(req as ThrottledRequest),
      },
      {
        name: 'anonymous-global',
        ttl: ROUTING_THROTTLE_TTL_MS,
        limit: limits.anonymousGlobal,
        getTracker: () => 'anonymous',
        skipIf: (context) => isLoggedIn(getRequest(context)),
      },
    ],
  }
}

export function routingThrottlerOptions(): ThrottlerModuleOptions {
  return perClientThrottlerOptions({
    anonymous: envLimit('ROUTING_ANON_LIMIT_PER_MIN', ANONYMOUS_ROUTES_PER_MINUTE),
    user: envLimit('ROUTING_USER_LIMIT_PER_MIN', USER_ROUTES_PER_MINUTE),
    anonymousGlobal: envLimit('ROUTING_ANON_GLOBAL_LIMIT_PER_MIN', ANONYMOUS_GLOBAL_ROUTES_PER_MINUTE),
    errorMessage: ROUTING_THROTTLE_MESSAGE,
  })
}

/** The limits above plus their counters: Redis when REDIS_URL answers, memory otherwise */
export async function routingThrottlerModuleOptions(
  redisUrl = process.env.REDIS_URL,
  keyPrefix?: string,
): Promise<ThrottlerModuleOptions> {
  return { ...routingThrottlerOptions(), storage: await createThrottlerStorage(redisUrl, keyPrefix) }
}
