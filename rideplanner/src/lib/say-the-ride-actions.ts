import i18n from '../i18n'
import { useRouteStore } from '../store/route-store'
import { useRouteCheckStore } from '../store/route-check-store'
import { useSayTheRide } from '../store/say-the-ride-store'
import { plannedRouteName } from '../hooks/use-route-name'
import { markUnroutedLine } from './check-sides'
import { routeLineKey } from './route-line-cache'
import { appProfileOf, loopRouteData, loopWaypoints, type PlannedLoop } from './say-the-ride'

type MapBridge = Window & { __mapFitBounds?: (coords: [number, number][], padding?: number) => void }

/**
 * "Ride this loop": the loop becomes the plan. Its own line goes on the map (never re-routed:
 * the batch router's profile differs from the planner's), with planner points from its vias,
 * the planner's profile set to the closest one, and the line marked as routed for those
 * points so PlanPanel makes no call. Moving a point later routes it again, as any plan.
 *
 * The line's col sides go through the same matcher as the receipt (lib/check-sides
 * markUnroutedLine: the backend's twin of lib/side-match), so the climb cards, the roadbook
 * and the FIT names say what the receipt said.
 *
 * Returns the store state after the switch (the caller may start the water check on it)
 */
export function rideLoop(loop: PlannedLoop, index: number) {
  const store = useRouteStore.getState()
  const waypoints = loopWaypoints(loop)
  const profile = appProfileOf(loop.brouterProfile)
  const provider = 'brouter' as const
  const data = loopRouteData(loop, '')
  // "Annecy loop 71 km", as a planned route: never a router's name
  data.courseName = plannedRouteName(waypoints, data.totalDistance)
  markUnroutedLine(data.elevationData)

  // A new route, never an edit of the one on screen (nor an update of a saved route)
  store.clearRoute()
  store.setRoutingProvider(provider)
  store.setRoutingProfile(profile)
  // The line first (for these very points), then the points: PlanPanel sees a routed line
  store.setRouteFromPlanner(data, waypoints)
  store.setPlannerWaypoints(waypoints)
  useRouteCheckStore.getState().setRouted({ data, key: routeLineKey(waypoints, profile, provider, useRouteStore.getState().noGoZones) })

  useSayTheRide.getState().finish()
  if (typeof window !== 'undefined') (window as MapBridge).__mapFitBounds?.(data.coordinates, 80)
  store.addToast(i18n.t('say.picked', { n: index + 1 }), 'success')
  return useRouteStore.getState()
}
