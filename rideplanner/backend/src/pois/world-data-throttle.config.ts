import { ExecutionContext } from '@nestjs/common'

// The cache-backed map data of the 3D worlds (landcover, built-up, forest type, crops, world tint) answers from Redis in
// tens of milliseconds (30-day cache, in-flight de-dupe); only a first ask of a place reads a raster. One game start asks
// about 18 landcover and 20 built-up boxes inside a minute, so the POI search's 10 a minute per client gave every start 8
// answers of 429 each. These handlers get their own, looser limits; the miss path is bounded by the global backstop and by
// the services' own caps (cells, tiles per request). The POI search and the Overpass-backed handlers (extras, roads) keep
// theirs. Each limit can be overridden with an env var, read at request time.

export const ANONYMOUS_WORLD_DATA_PER_MINUTE = 120
export const USER_WORLD_DATA_PER_MINUTE = 240
export const ANONYMOUS_GLOBAL_WORLD_DATA_PER_MINUTE = 1200

function envLimit(name: string, fallback: number): number {
  const value = Number(process.env[name])
  return Number.isInteger(value) && value > 0 ? value : fallback
}

function isLoggedIn(context: ExecutionContext): boolean {
  const req = context.switchToHttp().getRequest<{ user?: { auth0Id?: string } | null }>()
  return Boolean(req.user?.auth0Id)
}

/** Per-handler overrides for @Throttle(): the named throttlers come from routingThrottlerOptions */
export const WORLD_DATA_THROTTLE = {
  'per-client': {
    limit: (context: ExecutionContext) =>
      isLoggedIn(context)
        ? envLimit('WORLD_DATA_USER_LIMIT_PER_MIN', USER_WORLD_DATA_PER_MINUTE)
        : envLimit('WORLD_DATA_ANON_LIMIT_PER_MIN', ANONYMOUS_WORLD_DATA_PER_MINUTE),
  },
  'anonymous-global': {
    limit: () => envLimit('WORLD_DATA_ANON_GLOBAL_LIMIT_PER_MIN', ANONYMOUS_GLOBAL_WORLD_DATA_PER_MINUTE),
  },
}
