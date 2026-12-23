import type { PlannerWaypoint } from '../types'

// Why a /routing/calculate call was made, sent as the X-Route-Reason header. The backend
// logs it with the server that answered and the time it took, so repeated calls (a reload
// that routes the same points again) show up in the logs as numbers, not guesses.
// - restore: the first call for a plan put back from the device draft (no saved line)
// - edit: the planner's points, profile or zones changed
// - reload: the rider asked for the same points again (Recalculate, Retry)
// - detour: the col sheet's summit detour legs
// - loop: Finish at start added the closing point
// Same list as backend/src/routing/route-reason.ts

export const ROUTE_REASONS = ['restore', 'edit', 'reload', 'detour', 'loop'] as const
export type RouteReason = typeof ROUTE_REASONS[number]

export const ROUTE_REASON_HEADER = 'X-Route-Reason'

// Tagged by list identity: any later edit makes a new list, so a tag never leaks into the
// call for another plan
const tags = new WeakMap<readonly PlannerWaypoint[], RouteReason>()

/** The call PlanPanel makes for exactly this list has this reason */
export function tagRouteReason(waypoints: readonly PlannerWaypoint[], reason: RouteReason) {
  tags.set(waypoints, reason)
}

/** The reason of an automatic call for this list: its tag, else an edit */
export function autoRouteReason(waypoints: readonly PlannerWaypoint[]): RouteReason {
  return tags.get(waypoints) ?? 'edit'
}
