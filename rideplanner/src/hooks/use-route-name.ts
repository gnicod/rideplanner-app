import { useTranslation } from 'react-i18next'
import i18n from '../i18n'
import { selectRouteStats, useRouteStore } from '../store/route-store'
import { defaultRouteName, routeNameKm } from '../lib/route-name'
import { colFirstName } from '../lib/col-first'
import { placeNameAt } from '../services/photon'
import { usePlaceName } from './use-place-name'
import type { ElevationPoint, PlannerWaypoint, RouteData } from '../types'

type T = (key: string, options?: Record<string, unknown>) => string
interface NameState {
  routeData: RouteData | null
  routeFor: PlannerWaypoint[] | null
  plannerWaypoints: PlannerWaypoint[]
  elevationData: ElevationPoint[]
}

/** The waypoints the line on the map was routed for: its start and finish */
function ends(s: NameState) {
  const wps = s.routeFor ?? s.plannerWaypoints
  return { start: wps[0] ?? null, finish: wps.length > 1 ? wps[wps.length - 1] : null }
}

/**
 * "Col du Galibier from Valloire 62 km" ("… from Valloire" short) while the plan is a
 * "Ride it and back" on a listed side (lib/col-first), else null
 */
function colRouteName(t: T, wps: readonly PlannerWaypoint[] | null, distanceM: number, short = false): string | null {
  const c = colFirstName(wps)
  if (!c) return null
  return t(short ? 'routeName.colShort' : 'routeName.col', { col: c.col, place: c.place, km: routeNameKm(distanceM) })
}

/**
 * The route's name, outside React (exports, file names): the saved or file name as is; a
 * planned route's default name from the place names known now
 */
export function routeNameNow(s: NameState = useRouteStore.getState(), t: T = i18n.t.bind(i18n) as T): string {
  if (!s.routeData) return t('topBar.untitled')
  if (!s.routeData.autoName) return s.routeData.courseName || t('topBar.untitled')
  const col = colRouteName(t, s.routeFor ?? s.plannerWaypoints, selectRouteStats(s).distance)
  if (col) return col
  const { start, finish } = ends(s)
  return defaultRouteName(t, {
    start,
    finish,
    startName: start ? placeNameAt(start.lat, start.lng) : null,
    finishName: finish ? placeNameAt(finish.lat, finish.lng) : null,
    distanceM: selectRouteStats(s).distance,
  })
}

/**
 * The route's name on screen. A planned route ("Annecy loop 71 km") follows the place names
 * as they arrive from the geocoder, and the line as it changes. `short`: a planned route's
 * name without the km ("Annecy loop"), for titles next to the distance figure
 */
export function useRouteName({ short = false }: { short?: boolean } = {}): string {
  const { t } = useTranslation()
  const routeData = useRouteStore((s) => s.routeData)
  const routeFor = useRouteStore((s) => s.routeFor)
  const plannerWaypoints = useRouteStore((s) => s.plannerWaypoints)
  const elevationData = useRouteStore((s) => s.elevationData)
  const state = { routeData, routeFor, plannerWaypoints, elevationData }
  const { start, finish } = ends(state)
  const auto = !!routeData?.autoName
  // Asks the geocoder for the two names when they aren't known yet (cached on the device)
  const startName = usePlaceName(auto && start ? start.lat : NaN, auto && start ? start.lng : NaN)
  const finishName = usePlaceName(auto && finish ? finish.lat : NaN, auto && finish ? finish.lng : NaN)
  if (!routeData) return t('topBar.untitled')
  if (!auto) return routeData.courseName || t('topBar.untitled')
  const col = colRouteName(t as T, routeFor ?? plannerWaypoints, selectRouteStats(state).distance, short)
  if (col) return col
  return defaultRouteName(t, { start, finish, startName, finishName, distanceM: selectRouteStats(state).distance, short })
}

/** The default name of a line just routed for these waypoints, from the names known now */
export function plannedRouteName(waypoints: readonly PlannerWaypoint[], distanceM: number, t: T = i18n.t.bind(i18n) as T): string {
  const col = colRouteName(t, waypoints, distanceM)
  if (col) return col
  const start = waypoints[0] ?? null
  const finish = waypoints.length > 1 ? waypoints[waypoints.length - 1] : null
  return defaultRouteName(t, {
    start,
    finish,
    startName: start ? placeNameAt(start.lat, start.lng) : null,
    finishName: finish ? placeNameAt(finish.lat, finish.lng) : null,
    distanceM,
  })
}
