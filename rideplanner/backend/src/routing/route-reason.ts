// Why the app asked for a route (X-Route-Reason header), logged with the server that
// answered and the time it took, so repeated calls can be counted from the logs. Only for
// the log: never part of the answer, the cache key or the throttle. Same list as
// src/lib/route-reason.ts in the app.

export const ROUTE_REASONS = ['restore', 'edit', 'reload', 'detour', 'loop'] as const
export type RouteReason = (typeof ROUTE_REASONS)[number]

export const ROUTE_REASON_HEADER = 'x-route-reason'

/** The header's value when it is on the list, else null (unknown values are dropped, never logged) */
export function parseRouteReason(value: unknown): RouteReason | null {
  const raw: unknown = Array.isArray(value) ? (value as unknown[])[0] : value
  if (typeof raw !== 'string' || raw.length > 16) return null
  const reason = raw.trim().toLowerCase()
  return (ROUTE_REASONS as readonly string[]).includes(reason) ? (reason as RouteReason) : null
}

/** "route reason=edit server=self ms=741": one line per call */
export function routeLogLine(reason: RouteReason | null, server: string, ms: number): string {
  return `route reason=${reason ?? 'none'} server=${server} ms=${Math.round(ms)}`
}
