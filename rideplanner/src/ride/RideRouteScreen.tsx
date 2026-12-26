import { track } from '../lib/analytics'
import type { Heading } from '../../packages/terrae-worlds'
import { lazy, Suspense, useEffect, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiClient } from '../services/api-client'
import { useRouteStore } from '../store/route-store'
import { savedRouteData } from '../lib/saved-route'
import { registerWorld3dStrings } from '../components/world3d/strings'
import type { ElevationPoint, RouteData } from '../types'
import { PLANNER_ROUTE_ID, peekRideReturn, readHandoff, type HandoffRoute } from '../lib/ride-handoff'
import { TOURS, WORLD_TOURS, tourCourse } from './scenic-tours'
import { hrefFor, navigate } from './use-hash-route'
import { BUTTON_SECONDARY, CARD, PAGE } from './ride-ui'
import { useAuth } from '../hooks/use-auth'
import { SCENIC_ROUTES, scenicRoute } from './scenic-routes'
import { pendingWorkout, clearPendingWorkout } from '../lib/indoor/erg-selection'
import { saveOneDayRace } from './ride-races'

// The planner's 3D world, unchanged: the indoor overlay, ghosts and race mode come with it
const World3dView = lazy(() => import('../components/world3d/World3dView'))

type Screen = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; points: ElevationPoint[]; name: string; savedId: string | null }

interface Loaded {
  data: RouteData
  /** The account's route id (a saved route, or the one the planner's route was edited from) */
  savedId: string | null
  departureTime: Date | null
}

/** The planner's route (Ride indoors on a route not saved, or edited since), as handed over */
function fromHandoff(h: HandoffRoute): Loaded {
  return {
    data: {
      coordinates: h.elevationData.map((p) => [p.lng, p.lat] as [number, number]),
      elevationData: h.elevationData,
      totalDistance: h.totalDistance,
      courseName: h.name,
      existingCoursePoints: [],
      surface: h.surface,
    },
    savedId: h.savedRouteId,
    departureTime: h.departureTime ? new Date(h.departureTime) : null,
  }
}

async function loadRoute(routeId: string, start?: Heading): Promise<Loaded> {
  const scenic = (SCENIC_ROUTES.find(r => r.id === routeId) ?? tourCourse(routeId))
  if (scenic) return { data: scenicRoute(scenic, start), savedId: null, departureTime: null }
  if (routeId === PLANNER_ROUTE_ID) {
    const h = await readHandoff()
    if (!h) throw new Error('no route from the planner')
    return fromHandoff(h)
  }
  const route = await apiClient.getRoute(routeId)
  return { data: savedRouteData(route), savedId: route.id, departureTime: null }
}

/** Close: back to the planner page this tab came from, else the Ride app's Home */
function closeRide(): void {
  const back = peekRideReturn()
  if (back) window.location.assign(back.url)
  else navigate({ name: 'home' })
}

/**
 * The ride screen (#/route/<id>): the saved route, or the planner's route handed over
 * (#/route/planner, lib/ride-handoff), loaded into the shared store the way the planner's Routes
 * panel loads it (so the world reads its surface and date), then the 3D world full screen.
 * Closing it goes back to the planner when this tab came from there, else to Home
 */
export default function RideRouteScreen({ routeId, fromRace, start }: { routeId: string; fromRace?: string; start?: Heading }) {
  registerWorld3dStrings()
  const { t } = useTranslation()
  const [workout] = useState(() => pendingWorkout(routeId))
  useEffect(() => { clearPendingWorkout() }, [])
  const [screen, setScreen] = useState<Screen>({ kind: 'loading' })
  const { getToken } = useAuth()

  useEffect(() => {
    let live = true
    loadRoute(routeId, start)
      .then(({ data, savedId, departureTime }) => {
        if (!live) return
        if (!data.elevationData || data.elevationData.length < 2) {
          setScreen({ kind: 'error', message: t('rideApp.routeNoProfile') })
          return
        }
        const store = useRouteStore.getState()
        store.loadSavedRoute(data, savedId)
        // The ride date for the world's Auto season, as in the planner
        if (departureTime) useRouteStore.setState({ departureTime })
        setScreen({ kind: 'ready', points: [...useRouteStore.getState().elevationData], name: data.courseName || t('rideApp.plannerRoute'), savedId })
      })
      .catch(() => {
        if (live) setScreen({ kind: 'error', message: t('rideApp.routeError') })
      })
    return () => {
      live = false
    }
  }, [routeId, start, t])

  useEffect(() => {
    if (screen.kind === 'error') track('ride_load_error')
  }, [screen.kind])

  if (screen.kind === 'ready') {
    return (
      <Suspense fallback={<div role="dialog" aria-modal="true" aria-label={t('world3d.title')} aria-busy="true" className="fixed inset-0 z-[60] bg-bg-main" />}>
        <World3dView
          points={screen.points}
          initialWorkout={workout}
          scenic={tourCourse(routeId)?.style ?? SCENIC_ROUTES.find(r => r.id === routeId)?.landscape}
          openWorld={tourCourse(routeId)?.world}
          worldStart={start}
          routeName={screen.name}
          onClose={() => {
            if (fromRace) return navigate({ name: 'race', id: fromRace })
            const tour = [...TOURS, ...WORLD_TOURS].find(item => item.stages.some(stage => stage.id === routeId))
            if (tour && !tour.id.startsWith('world-')) return navigate({ name: 'raceNew', tour: tour.id })
            closeRide()
          }}
          // A one-day race ridden here goes to the Races list and UCR standings too (saved routes, scenic worlds, tour courses)
          onOneDayRace={(race, config, seed) => { void saveOneDayRace(race, config, seed, { id: screen.savedId ?? routeId, name: screen.name, points: screen.points }, getToken) }}
        />
      </Suspense>
    )
  }
  if (screen.kind === 'error') {
    return (
      <main className={PAGE}>
        <p role="alert" className={`${CARD} p-4 text-[15px]`}>{screen.message}</p>
        <a href={hrefFor({ name: 'home' })} className={`${BUTTON_SECONDARY} mt-4`}>
          <ArrowLeft size={18} aria-hidden="true" />
          {t('rideApp.back')}
        </a>
      </main>
    )
  }
  return <div className="fixed inset-0 bg-bg-main" aria-busy="true" data-testid="ride-route-loading" />
}
