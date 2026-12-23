import { track } from '../lib/analytics'
import { useEffect, useRef, useState } from 'react'
import i18n from '../i18n'
import { selectSurface, useRouteStore } from '../store/route-store'
import { apiClient } from '../services/api-client'
import { savedRouteData } from '../lib/saved-route'
import { PLANNER_ROUTE_ID, peekRideReturn, rideRouteUrl, setRideReturn, takeRideReturn, writeHandoff } from '../lib/ride-handoff'
import { flushPlanDraft } from './use-plan-draft'
import { canRideCurrentRoute } from './use-route-check'
import { useAuth } from './use-auth'
import { afterSavedRouteLoad } from './use-check-file'

/** The clean saved route on screen (saved and not edited since), else null */
function cleanSavedId(): string | null {
  const s = useRouteStore.getState()
  return s.savedRouteId && !s.isRouteModified ? s.savedRouteId : null
}

/** Leave for the Ride app in this tab, with the way back to this planner page */
function leaveFor(routeId: string): void {
  setRideReturn({ url: window.location.pathname + window.location.search, savedRouteId: cleanSavedId() })
  // An unsaved plan comes back through the plan draft: write it now, not in 500 ms
  flushPlanDraft()
  track('planner_launch_ride')
  window.location.assign(rideRouteUrl(routeId, window.location.search))
}

/**
 * "Ride indoors" for the route on screen (the map's 3D button, ride-app-plan.md A4/A5): a saved,
 * unchanged route opens by id; any other one is handed over through IndexedDB
 */
export async function rideCurrentRoute(): Promise<void> {
  const s = useRouteStore.getState()
  if (!canRideCurrentRoute(s)) return
  const saved = cleanSavedId()
  if (saved) return leaveFor(saved)
  const ok = await writeHandoff({
    name: s.routeData?.courseName ?? '',
    elevationData: s.elevationData,
    totalDistance: s.elevationData[s.elevationData.length - 1].distance,
    surface: selectSurface(s),
    departureTime: s.departureTime ? s.departureTime.toISOString() : null,
    savedRouteId: s.savedRouteId,
    at: Date.now(),
  })
  if (!ok) {
    s.addToast(i18n.t('routes.rideIndoorsBlocked'), 'error')
    return
  }
  const current = useRouteStore.getState()
  if (current.elevationData !== s.elevationData || !canRideCurrentRoute(current)) return
  leaveFor(PLANNER_ROUTE_ID)
}

/** "Ride indoors" on a saved route of the Routes list */
export function rideSavedRoute(routeId: string): void {
  leaveFor(routeId)
}

/**
 * Back from the Ride app: the clean saved route that was on screen opens again (once logged
 * in: it is read from the account). An unsaved plan comes back through the plan draft
 */
export function useRideReturn(): void {
  const { isAuthenticated } = useAuth()
  const [savedId] = useState(() => {
    const params = new URLSearchParams(window.location.search)
    const back = peekRideReturn()
    return back?.savedRouteId && !params.get('r') && !params.get('s') ? back.savedRouteId : null
  })
  const done = useRef(false)
  // Taken once: a later reload of the planner is a plain load
  useEffect(() => { takeRideReturn() }, [])
  useEffect(() => {
    if (!savedId || !isAuthenticated || done.current) return
    done.current = true
    if (useRouteStore.getState().savedRouteId === savedId) return
    apiClient.getRoute(savedId)
      .then((route) => {
        const data = savedRouteData(route)
        const st = useRouteStore.getState()
        st.loadSavedRoute(data, route.id)
        afterSavedRouteLoad(route, { shared: false, open: false })
        st.loadPoisForRoute(route.id)
        ;(window as unknown as { __mapFitBounds?: (c: unknown, p: number) => void }).__mapFitBounds?.(data.coordinates, 80)
      })
      .catch(() => useRouteStore.getState().addToast(i18n.t('routes.loadError'), 'error'))
  }, [savedId, isAuthenticated])
}
