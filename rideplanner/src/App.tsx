import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Sidebar } from './components/layout/Sidebar'
import { MapArea } from './components/layout/MapArea'
import { Toast } from './components/ui/Toast'
import { LoadingOverlay } from './components/ui/LoadingOverlay'
import { SaveNoGoZoneDialog } from './components/dialogs/SaveNoGoZoneDialog'

import { RouteNoteDialog } from './components/dialogs/RouteNoteDialog'
import { RaceMineSheet } from './components/race/RaceMineSheet'
import { ExportShareHost } from './components/dialogs/ExportShareDialog'
import { RoadbookView } from './components/roadbook/RoadbookView'
import { useAuth } from './hooks/use-auth'
import { useSharedPois } from './hooks/use-shared-pois'
import { applySharedSoigneur } from './hooks/use-soigneur'
import { parseSoigneurQuery } from './lib/soigneur'
import { usePlanDraft } from './hooks/use-plan-draft'
import { useTeamModeSync } from './hooks/use-team-mode'
import { useSurfaceFallback } from './hooks/use-surface'
import { usePresentMode } from './hooks/use-present-mode'
import { useAccountProfile } from './hooks/use-account-profile'
import { useRideReturn } from './hooks/use-ride-launch'
import { ROADBOOK_ONLY_PARAM, ROADBOOK_PARAM, ROADBOOK_STAGE_PARAM, ROADBOOK_VALUE, useRoadbookOpen } from './hooks/use-roadbook'
import { apiClient, isLinkExpired, SHARE_PREVIEW_PARAM } from './services/api-client'
import { useRouteStore } from './store/route-store'
import { ROUTE_IMPORTED_EVENT } from './hooks/use-route-file-import'
import { afterSavedRouteLoad } from './hooks/use-check-file'
import { savedRouteData } from './lib/saved-route'
import { countCheck } from './services/check-events'
import { parseFlyLink, supports3D } from './lib/fly-link'
import { useTranslation } from 'react-i18next'
import { usePresence } from './hooks/use-presence'
import { useTeamMode } from './hooks/use-team-mode'

/** The map centre (MapView's bridge), read at each presence beat only */
const mapCentre = () => (window as Window & { __mapGetCenter?: () => { lng: number; lat: number } | null }).__mapGetCenter?.() ?? null

export function App() {
  // Indoor rides whose account upload failed go up now (spec C4: "next time you open RidePlanner")
  const { isAuthenticated, getToken } = useAuth()
  useEffect(() => {
    if (!isAuthenticated) return
    void import('./lib/indoor/ride-sync').then((m) => m.flushQueue(getToken)).catch(() => {})
  }, [isAuthenticated, getToken])
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { loadSavedRoute, loadPoisForRoute, addToast } = useRouteStore()
  const { t } = useTranslation()
  const roadbookOpen = useRoadbookOpen()
  useSharedPois()
  usePlanDraft()
  // After the draft: opened on /team, race week takes the sidebar
  useTeamModeSync()
  useSurfaceFallback()
  usePresentMode()
  // The rider's FTP and weight from the account (set in the Ride app's Garage)
  useAccountProfile()
  // Back from the Ride app (its 3D view closed): the saved route that was open comes back
  useRideReturn()
  const isPresenting = useRouteStore((s) => s.isPresenting)
  // Live presence (team Grafana board): the top-level view as a string, so App only re-renders
  // when it changes; the map centre's ~20 km cell is read at each beat
  const teamMode = useTeamMode()
  const view = useRouteStore((s) => (s.isFlyoverActive ? 'flyover' : s.isPresenting ? 'present' : s.routeCoords.length > 1 ? 'route' : 'map'))
  const planMode = useRouteStore((s) => (s.isFlyoverActive ? 'fly' : s.savedRouteId ? (s.isRouteModified ? 'edit' : 'view') : s.routeCoords.length > 1 ? 'plan' : undefined))
  const screen = roadbookOpen ? 'roadbook' : view
  usePresence({ app: 'planner', screen: teamMode ? `team-${screen}` : screen, mode: planMode, position: mapCentre })

  // Layout effect: it runs before every passive effect of the same commit, children
  // included (ZonesPanel, useSharedPois). Those load as soon as isAuthenticated flips, and
  // must see the auth-aware getToken, not the previous render's logged-out one, otherwise
  // an expired session goes out tokenless and never shows the "session expired" toast
  useLayoutEffect(() => {
    apiClient.setTokenProvider(getToken)
  }, [getToken])

  // A file opened from the phone menu: close it, the course and its ride card are the point
  useEffect(() => {
    const close = () => setSidebarOpen(false)
    window.addEventListener(ROUTE_IMPORTED_EVENT, close)
    return () => window.removeEventListener(ROUTE_IMPORTED_EVENT, close)
  }, [])

  // Opening a link may count an authenticated visit. Reuse an in-flight read
  // when React replays the effect or the display language changes.
  const opening = useRef<{ url: string; request: ReturnType<typeof apiClient.getSharedRoute> } | null>(null)
  // Auto-load a shared route: ?r=:id (public route) or ?s=:token (unlisted link, read only)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const sharedId = params.get('r')
    const shareToken = params.get('s')
    if (!sharedId && !shareToken) return

    // The owner's "Open as rider" from /team: same view as the rider's, open not counted
    const preview = !!shareToken && params.get(SHARE_PREVIEW_PARAM) === '1'
    const url = window.location.search
    if (opening.current?.url !== url) {
      const request = shareToken ? apiClient.getSharedRoute(shareToken, { preview }) : apiClient.getPublicRoute(sharedId as string)
      opening.current = { url, request }
    }
    let active = true
    opening.current.request
      .then((route) => {
        if (!active) return
        const routeData = savedRouteData(route)
        // Someone else's route opens unlinked: Save makes the rider their own copy
        // A preview shows what the rider gets: unlinked and read only, even for the owner
        const asOwner = route.isOwner && !preview
        loadSavedRoute(routeData, asOwner ? route.id : null)
        // A route saved from a Route Check opens with its Check card on top (R40 C), counted
        // once per open by a rider (never the owner's own look)
        if (afterSavedRouteLoad(route, { shared: !asOwner, open: true }) && !asOwner && !preview) countCheck('check_opened')
        loadPoisForRoute(route.id, shareToken ?? undefined)
        // The owner's start, effort and soigneur margin (`&t=&e=&m=`) for the feed windows
        applySharedSoigneur(parseSoigneurQuery(params), asOwner)
        // `&fly=<km>&x=<1|1.5|2>`: the sender's 3D view, paused at the km (never playing on
        // load). Its relief is for that view only; the rider's stored factor is never touched
        const fly = shareToken && params.get(ROADBOOK_PARAM) !== ROADBOOK_VALUE ? parseFlyLink(params) : null
        if (fly) useRouteStore.getState().openFlyLink(fly, supports3D())
        addToast(t('app.sharedRouteLoaded', { name: route.name }), 'success')
        // Clean URL without reloading. Keep `print=roadbook`: a team manager can send
        // riders a link that opens straight into the printable roadbook
        // (and its `stage`, so a link can open one day of a multi-day trip)
        const stage = params.get(ROADBOOK_STAGE_PARAM)
        // (and `only=final10`, the final-10 km card alone)
        const only = params.get(ROADBOOK_ONLY_PARAM)
        const keep = params.get(ROADBOOK_PARAM) === ROADBOOK_VALUE
          ? `?${ROADBOOK_PARAM}=${ROADBOOK_VALUE}${stage ? `&${ROADBOOK_STAGE_PARAM}=${encodeURIComponent(stage)}` : ''}${only ? `&${ROADBOOK_ONLY_PARAM}=${encodeURIComponent(only)}` : ''}`
          : ''
        window.history.replaceState({}, '', window.location.pathname + keep)
      })
      .catch((err) => {
        if (!active) return
        if (shareToken && isLinkExpired(err)) addToast(t('app.shareLinkExpired'), 'error')
        else addToast(t(shareToken ? 'app.shareLinkError' : 'app.sharedRouteError'), 'error')
      })
    return () => { active = false }
  }, [addToast, loadPoisForRoute, loadSavedRoute, t])

  return (
    <>
      {/* The roadbook prints alone: hide the app behind it */}
      <div className={`flex h-full w-full relative ${roadbookOpen ? 'print:hidden' : ''}`}>
        {/* Mobile backdrop */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 bg-scrim/50 z-40 sm:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}
        {/* Present mode hides the sidebar and its rail, without unmounting the panels */}
        <div className={isPresenting ? 'hidden' : 'contents'}>
          <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        </div>
        <MapArea onMenuOpen={() => setSidebarOpen(true)} />
        <Toast />
        <LoadingOverlay />
        <SaveNoGoZoneDialog />
        <RouteNoteDialog />
        <RaceMineSheet />
        <ExportShareHost />
      </div>
      <RoadbookView />
    </>
  )
}
