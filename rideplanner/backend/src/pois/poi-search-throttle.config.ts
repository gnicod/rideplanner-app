import { ExecutionContext } from '@nestjs/common'

// POI search along a route is open to anonymous riders (water before a ride should not
// need an account). It reads our own osm_pois table first and only falls back to the
// public Overpass servers outside the imported area, so it gets its own limits, tighter
// than routing, on top of the throttlers registered by RoutingModule (same trackers:
// account when logged in, client IP otherwise, plus one anonymous-wide backstop).
//
// A rider searches once per route, then again after a big edit or a category change,
// and the client retries once by itself after a busy answer. So:
// - Anonymous (per IP): 10/min is 3-5x a real session and caps a script at one call every 6 s.
// - Logged in (per account): 30/min.
// - All anonymous traffic combined: 120/min, so a spoofed or missing X-Forwarded-For
//   still bounds the load we can put on Overpass.
// Each limit can be overridden with an env var, read at request time.

export const ANONYMOUS_POI_SEARCHES_PER_MINUTE = 10
export const USER_POI_SEARCHES_PER_MINUTE = 30
export const ANONYMOUS_GLOBAL_POI_SEARCHES_PER_MINUTE = 120

function envLimit(name: string, fallback: number): number {
  const value = Number(process.env[name])
  return Number.isInteger(value) && value > 0 ? value : fallback
}

function isLoggedIn(context: ExecutionContext): boolean {
  const req = context.switchToHttp().getRequest<{ user?: { auth0Id?: string } | null }>()
  return Boolean(req.user?.auth0Id)
}

/** Per-handler overrides for @Throttle(): the named throttlers come from routingThrottlerOptions */
export const POI_SEARCH_THROTTLE = {
  'per-client': {
    limit: (context: ExecutionContext) =>
      isLoggedIn(context)
        ? envLimit('POI_SEARCH_USER_LIMIT_PER_MIN', USER_POI_SEARCHES_PER_MINUTE)
        : envLimit('POI_SEARCH_ANON_LIMIT_PER_MIN', ANONYMOUS_POI_SEARCHES_PER_MINUTE),
  },
  'anonymous-global': {
    limit: () => envLimit('POI_SEARCH_ANON_GLOBAL_LIMIT_PER_MIN', ANONYMOUS_GLOBAL_POI_SEARCHES_PER_MINUTE),
  },
}
