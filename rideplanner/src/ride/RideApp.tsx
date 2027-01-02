import { reportRideScreen } from '../lib/analytics'
import { useProgressSync } from './use-progress-sync'
import { TAB_TITLE } from './ride-ui'
import { accountsEnabled } from '../lib/access'
import { SCENIC_ROUTES } from './scenic-routes'
import { tourCourse } from './scenic-tours'
import { lazy, Suspense, useEffect, useLayoutEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { flagOn } from '../config/flags'
import { useAuth } from '../hooks/use-auth'
import { useAccountProfile } from '../hooks/use-account-profile'
import { apiClient } from '../services/api-client'
import { Toast } from '../components/ui/Toast'
import { registerRideAppStrings } from './strings'
import { hrefFor, useHashRoute, type RideRoute } from './use-hash-route'
import { usePresence } from '../hooks/use-presence'
import { RideHome } from './RideHome'
import { ComingSoon } from './ComingSoon'
// What's new is text only: in the main chunk with Home, which needs its newest id for the dot
import RideWhatsNew from './RideWhatsNew'

// The ride screen brings three.js (through World3dView): its own chunk, loaded when a route opens
const RemoteMcp = lazy(() => import('./RemoteMcp'))
const RaceLauncher = lazy(() => import('../companion/RaceLauncher'))
const RideMcp = lazy(() => import('./RideMcp'))
const AroundScreen = lazy(() => import('./AroundScreen'))
const RideRouteScreen = lazy(() => import('./RideRouteScreen'))
// Scenic pregenerated 3D worlds (#/scenic/<id>): instant launch, zero backend lookups
const ScenicRideScreen = lazy(() => import('./ScenicRideScreen'))
// Races (A3): the New race screen and the race page in their own chunks, the stage ride brings three.js
const RaceNewScreen = lazy(() => import('./RaceNewScreen'))
const RacePage = lazy(() => import('./RacePage'))
const SeasonStage = lazy(() => import('./SeasonStage'))
const RaceStageScreen = lazy(() => import('./RaceStageScreen'))
const RiderFichePage = lazy(() => import('./RiderFichePage'))
// Explore real roads in World v2; brings three.js when the ride starts
const FreeRideScreen = lazy(() => import('./FreeRideScreen'))
const StravaLanding = lazy(() => import('../components/indoor/StravaLanding'))

/** Presence screen per hash route; the 3D world (route, stage) replaces it with get-ready / riding / results */
const PRESENCE_SCREENS: Record<RideRoute['name'], string> = {
  home: 'home',
  route: 'route',
  scenic: 'scenic-ride',
  raceNew: 'new-race',
  race: 'race-page',
  stage: 'stage',
  seasonStage: 'stage',
  ucrRider: 'ucr-rider',
  garage: 'garage',
  whatsNew: 'whats-new',
  free: 'free-ride',
  strava: 'home',
  around: 'around',
}

/** RidePlanner Ride: Home (#/), the ride screen (#/route/<id>) and races (#/race/...); a coming soon page without ?ff=rideapp */
export function RideApp() {
  registerRideAppStrings()
  const { t } = useTranslation()
  const { getToken, isAuthenticated, login, user } = useAuth()
  const route = useHashRoute()
  useAccountProfile()
  const enabled = flagOn('rideapp')
  // Live presence (team Grafana board): the 3D world adds its phase, mode, tier and place
  const { restoring, waiting } = useProgressSync(enabled && isAuthenticated ? user?.sub : undefined, getToken)
  usePresence({ app: 'ride', screen: enabled ? PRESENCE_SCREENS[route.name] : 'coming-soon' })

  // As in the planner's App: before any child's effect asks the API
  useLayoutEffect(() => {
    apiClient.setTokenProvider(getToken)
  }, [getToken])

  // Indoor rides whose account upload failed go up now (as the planner's 3D button does)
  useEffect(() => {
    if (!enabled || !isAuthenticated) return
    const flush = () => {
      void import('../lib/indoor/ride-sync').then((m) => m.flushQueue(getToken)).catch(() => {})
      void import('../lib/race/race-sync').then((m) => m.flushRaceQueue(getToken))
        .catch(() => {}).then(refresh)
    }
    const refresh = () => {
      if (!document.hidden) void import('./ride-races').then(m => m.restoreChampionships(getToken)).catch(() => {})
    }
    flush()
    window.addEventListener('online', flush)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('online', flush)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [enabled, isAuthenticated, getToken])

  useEffect(() => {
    document.title = t('rideApp.appName')
  }, [t])

  const gated = !isAuthenticated && (route.name === 'free' || (route.name === 'route' &&
    !tourCourse(route.id) && !SCENIC_ROUTES.some(item => item.id === route.id)))
  const screen = !enabled ? 'comingSoon' : gated ? 'accountRequired' :
    route.name === 'home' ? route.page ?? 'home' : route.name
  useLayoutEffect(() => reportRideScreen(screen), [screen])

  if (restoring) return <progress aria-label={t('rideApp.loading')} />
  if (!enabled) return <ComingSoon />
  const consent = new URLSearchParams(location.search).get('mcpConsent')
  if (consent) return <Suspense fallback={null}><RemoteMcp key={consent} consent={consent} /></Suspense>
  if (new URLSearchParams(location.search).get('mcp') === '1') return <Suspense fallback={null}><RideMcp /></Suspense>
  if (gated) {
    return <main className="mx-auto max-w-lg space-y-5 p-6">
      <h1 className={TAB_TITLE}>Real roads need a connected account</h1>
      <p>Ride built-in worlds, train and race on this device.</p>
      <a className="block underline" href="#/worlds">Explore worlds</a>
      {accountsEnabled && <button className="min-h-11 underline" onClick={login}>Sign in</button>}
    </main>
  }
  const isTab = route.name === 'home' || route.name === 'garage'
  return (
    // The scroll container: index.css locks html, body and #root (overflow hidden, for the planner's map)
    <div data-testid="ride-scroll" className={`h-full overflow-y-auto overscroll-contain bg-bg-main text-text-main ${isTab ? 'bg-[#10181b]! scroll-pb-24 lg:scroll-pb-0 [scrollbar-gutter:stable] sm:[scrollbar-gutter:stable_both-edges]' : ''}`}>
      {isAuthenticated && ((route.name === 'home' && route.page) || route.name === 'race') && (
        <Suspense fallback={null}><RaceLauncher key={hrefFor(route)} raceId={route.name === 'race' ? route.id : undefined} /></Suspense>
      )}
      {isTab ? (
        <RideHome syncWaiting={waiting} page={route.name === 'garage' ? 'garage' : route.page} />
      ) : route.name === 'whatsNew' ? (
        <RideWhatsNew />
      ) : (
        <Suspense fallback={<div className="app-loading" role="status" aria-label={t('rideApp.loading')} />}>
          {route.name === 'strava' && <StravaLanding key={route.id} rideId={route.id} />}
          {route.name === 'route' && <RideRouteScreen key={hrefFor(route)} start={route.start} routeId={route.id} fromRace={route.fromRace} />}
          {route.name === 'scenic' && <ScenicRideScreen key={hrefFor(route)} initialRace={route.race} scenicId={route.id} />}
          {route.name === 'raceNew' && <RaceNewScreen tourId={route.tour} initialMinutes={route.minutes} key={route.tour ? `${route.tour}-${route.minutes}` : route.calendar ?? `${route.preset ?? ''}-${route.scenic ?? ''}`} preset={route.preset} scenic={route.scenic} calendar={route.calendar} calendarYear={route.calendarYear} />}
          {route.name === 'race' && <RacePage key={route.id} clientId={route.id} />}
          {route.name === 'seasonStage' && <SeasonStage />}
          {route.name === 'stage' && <RaceStageScreen key={`${route.id}-${route.n}`} clientId={route.id} n={route.n} />}
          {route.name === 'ucrRider' && <RiderFichePage key={route.id} rosterId={route.id} />}
          {route.name === 'around' && <AroundScreen start={route.start} />}
          {route.name === 'free' && <FreeRideScreen />}
        </Suspense>
      )}
      <Toast />
    </div>
  )
}
