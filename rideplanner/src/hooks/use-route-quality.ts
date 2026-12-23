import { selectRoadStats, selectRoadStatsMissing, useRouteStore, type RoadStatsMissing } from '../store/route-store'
import { mainRoadShare } from '../lib/route-stats'
import type { MainRoadsReason, RoutingProvider } from '../types'
import { useRideTimes } from './use-ride-times'
import { useRouteCheck, type RouteCheck } from './use-route-check'

/**
 * Why the main-roads figure is missing, as the rider reads it: the store's reason for the
 * line on screen when it is the routed one; while routing, the provider when it can never
 * report road classes, else 'routing' / 'failed'. Null: there is a figure (or no route)
 */
export function mainRoadsReasonOf(
  missing: RoadStatsMissing | null,
  provider: RoutingProvider,
  check: RouteCheck,
): MainRoadsReason | null {
  if (check === 'fresh') return missing
  if (provider !== 'brouter') return provider
  return check === 'failed' ? 'failed' : 'routing'
}

/**
 * Route-quality figures for the stats: km on main roads (BRouter routes only) and km of
 * strong crosswind (only with a fresh wind forecast). Each is null when unknown, and the
 * UI says why. `mainRoadsMissing` says why the main-roads figure is absent ("not measured
 * (<reason>)"). While the line on screen isn't the one for the vias (`routeCheck` checking
 * or failed) there is no main-roads figure: the UI says "Checking…" or offers Retry
 * (`retryRoute`), and the reason is 'routing' / 'failed'
 */
export function useRouteQuality() {
  const roadStats = useRouteStore(selectRoadStats)
  const mainRoadsMissing = useRouteStore(selectRoadStatsMissing)
  const { check: routeCheck, retry: retryRoute } = useRouteCheck()
  const { crosswindKm } = useRideTimes()
  // OSRM and Valhalla never report road classes: whatever line comes back, the answer is
  // "not measured (OSRM profile)", so it holds while routing too (never hidden, never 0)
  const provider = useRouteStore((s) => s.routingProvider)
  const fresh = routeCheck === 'fresh'
  return {
    mainRoads: fresh && roadStats ? mainRoadShare(roadStats) : null,
    mainRoadsMissing: mainRoadsReasonOf(mainRoadsMissing, provider, routeCheck),
    routeCheck,
    retryRoute,
    crosswindKm: crosswindKm === null ? null : Math.round(crosswindKm),
  }
}
