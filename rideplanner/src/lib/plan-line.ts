import { currentOwner, DEVICE } from './access'
import { haversineDistance } from './geo'
// The planner's line for a list of points: one routing call, plus the race slice a rider's
// version keeps (RL2). PlanPanel's auto-routing and "Plan my version" both come through here,
// so a locked slice is never sent to the router, whatever edit asked for the line.

import { apiClient } from '../services/api-client'
import { plannedRouteName } from '../hooks/use-route-name'
import { routedProfile } from './import-elevation'
import { roadStatsFromClasses } from './road-classes'
import { mineRouteData, planLock, sliceFrom } from './race-mine'
import { raceSamples } from './race-samples'
import type { RouteReason } from './route-reason'
import type { PlannerWaypoint, RouteData, RoutingProfile, RoutingProvider } from '../types'

export interface PlanLineOptions {
  provider: RoutingProvider
  profile: RoutingProfile
  sessionNoGoZones?: Array<{ coordinates: [number, number][] }>
  signal?: AbortSignal
  reason?: RouteReason
  /** A rider's version keeps its name ("Il Lombardia 2026, the finale from Como") across edits */
  keepName?: string | null
}

/**
 * The line for `waypoints`. With a race lock (always on the last point), only the points up to
 * the join are routed, and the race slice follows as published. A plan that is the locked point
 * alone makes no call
 */
export async function fetchPlanLine(waypoints: readonly PlannerWaypoint[], opts: PlanLineOptions): Promise<RouteData> {
  const lock = planLock(waypoints)
  if (currentOwner() === DEVICE && waypoints.length >= 2) {
    const coordinates = waypoints.map(({ lng, lat }): [number, number] => [lng, lat])
    let totalDistance = 0
    const points = coordinates.map(([lng, lat], index) => {
      if (index) totalDistance += haversineDistance(coordinates[index - 1], [lng, lat])
      return { distance: totalDistance, lng, lat, elevation: null }
    })
    if (lock) {
      const slice = sliceFrom(await raceSamples(lock.lineKey), lock.fromM)
      return mineRouteData(routedProfile(points), slice, lock, opts.keepName ?? plannedRouteName(waypoints, totalDistance))
    }
    return { coordinates, ...routedProfile(points), totalDistance, existingCoursePoints: [],
      courseName: plannedRouteName(waypoints, totalDistance), autoName: true }
  }
  const slicePromise = lock ? raceSamples(lock.lineKey).then((s) => sliceFrom(s, lock.fromM)) : null
  const result = waypoints.length >= 2
    ? await apiClient.calculateRoute([...waypoints], opts.provider, opts.profile, opts.sessionNoGoZones, opts.signal, opts.reason)
    : null
  if (lock && slicePromise) {
    const slice = await slicePromise
    const leadIn = result ? routedProfile(result.elevationData) : null
    const total = (result?.totalDistance ?? 0) + (slice[slice.length - 1]?.distance ?? 0)
    return mineRouteData(leadIn, slice, lock, opts.keepName ?? plannedRouteName(waypoints, total))
  }
  if (!result) throw new Error('Nothing to route')
  return {
    coordinates: result.coordinates.map((c) => [c[0], c[1]]),
    // A failed elevation lookup gives no elevation for the whole line, with the reason
    ...routedProfile(result.elevationData),
    totalDistance: result.totalDistance,
    // "Annecy loop 71 km": never a router name. The screen follows the place names (useRouteName)
    courseName: plannedRouteName(waypoints, result.totalDistance),
    autoName: true,
    existingCoursePoints: [],
    // From the stretches when the backend sends them: the same sum a detour's splice makes
    roadStats: roadStatsFromClasses(result.roadClasses) ?? result.roadStats ?? null,
    roadClasses: result.roadClasses ?? null,
    surface: result.surface ?? null,
  }
}
