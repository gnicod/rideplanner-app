import { sameWaypoints, useRouteStore } from '../store/route-store'
import { useRouteCheckStore } from '../store/route-check-store'
import type { PlannerWaypoint } from '../types'

/**
 * Is the line on screen the one for the planner's vias?
 * - fresh: yes (or no planner course: a file, a saved route)
 * - checking: a via moved, was added or removed, and the new line isn't in yet (the 1 s
 *   debounce or the routing call)
 * - failed: routing for these vias gave up; the old line is still on screen
 * Figures that depend on the line (main roads, D+, refills) say "Checking…" or offer Retry
 * instead of showing the old line's value
 */
export type RouteCheck = 'fresh' | 'checking' | 'failed'

export function routeCheckOf(
  s: { plannerWaypoints: PlannerWaypoint[]; routeFor: PlannerWaypoint[] | null; routeCoords: readonly unknown[]; isRouting: boolean },
  failedFor: PlannerWaypoint[] | null,
): RouteCheck {
  if (s.plannerWaypoints.length < 2 || s.routeCoords.length === 0) return 'fresh'
  if (s.isRouting) return 'checking'
  if (sameWaypoints(s.routeFor, s.plannerWaypoints)) return 'fresh'
  return failedFor === s.plannerWaypoints ? 'failed' : 'checking'
}

/** A planner edit can leave the old profile on screen during the routing
 * debounce or after a failed calculation. Never send that profile to Ride. */
export function canRideCurrentRoute(s: {
  plannerWaypoints: PlannerWaypoint[]
  routeFor: PlannerWaypoint[] | null
  routeCoords: readonly unknown[]
  elevationData: readonly unknown[]
  isRouting: boolean
}): boolean {
  if (s.isRouting || s.elevationData.length < 2 || s.routeCoords.length < 2) return false
  return !s.plannerWaypoints.length || sameWaypoints(s.routeFor, s.plannerWaypoints)
}

export function useRouteCheck(): { check: RouteCheck; retry: () => void } {
  const failedFor = useRouteCheckStore((s) => s.failedFor)
  const retry = useRouteCheckStore((s) => s.retry)
  const check = useRouteStore((s) => routeCheckOf(s, failedFor))
  return { check, retry }
}
