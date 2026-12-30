import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { apiClient } from '../services/api-client'
import { useRouteStore } from '../store/route-store'
import { scenicRoute } from './scenic-routes'
import { tourCourse } from './scenic-tours'
import { savedRouteData } from '../lib/saved-route'
import { registerWorld3dStrings } from '../components/world3d/strings'
import { useAuth } from '../hooks/use-auth'
import type { ElevationPoint } from '../types'
import { results } from '../lib/race/race'
import { saveStageFinish } from '../lib/race/race-sync'
import { effortHours, nextStageRef, profilePairs, routeChanged } from '../lib/race/stage-race'
import type { RaceStageContext } from '../components/race-mode/use-race'
import { hrefFor, navigate } from './use-hash-route'
import { getScenicRide, scenicIdFromRouteId } from './scenic-rides'
import { buildScenicRouteData } from './scenic-route-data'
import { BUTTON_SECONDARY, CARD, PAGE } from './ride-ui'
import { useStoredRace } from './ride-races'

const World3dView = lazy(() => import('../components/world3d/World3dView'))

/**
 * Ride stage N (#/race/<id>/stage/<n>): the stage's planner route in the 3D world, with the race's
 * field, today's form and the jerseys worn. At the finish the result is applied on the device
 * and sent to the account (race-sync saveStageFinish); the results sheet goes back to the race page
 */
export default function RaceStageScreen({ clientId, n }: { clientId: string; n: number }) {
  registerWorld3dStrings()
  const { t } = useTranslation()
  const { getToken, isAuthenticated } = useAuth()
  const safeGetToken = useMemo(() => (isAuthenticated ? getToken : async () => null), [isAuthenticated, getToken])
  const loaded = useStoredRace(clientId, safeGetToken)
  const [points, setPoints] = useState<ElevationPoint[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const race = loaded.kind === 'ready' ? loaded.value : null
  const next = race ? nextStageRef(race) : null
  const routeId = next && next.n === n ? next.routeId : null
  // Decoding an authored tour creates a new object. Keep it stable so a
  // points update cannot restart route loading and abort the scene mount.
  const course = useMemo(() => tourCourse(routeId), [routeId])
  const scenicId = routeId ? scenicIdFromRouteId(routeId) : null
  const scenicSpec = scenicId ? (getScenicRide(scenicId) ?? null) : null
  const scenicBuilt = useMemo(
    () => (scenicSpec ? buildScenicRouteData(scenicSpec.worldId, t(scenicSpec.titleKey)) : null),
    [scenicSpec, t],
  )
  const raceRef = useRef(race)
  useEffect(() => { raceRef.current = race })

  useEffect(() => {
    if (loaded.kind === 'missing' || (race && !routeId)) navigate({ name: 'race', id: clientId })
  }, [loaded.kind, race, routeId, clientId])

  useEffect(() => {
    if (!routeId) return
    if (scenicBuilt) {
      useRouteStore.getState().loadSavedRoute(scenicBuilt.routeData, routeId)
      return
    }
    let live = true
    const request = course ? Promise.resolve(scenicRoute(course)) : apiClient.getRoute(routeId).then(savedRouteData)
    request.then((data) => {
      if (!live) return
      if (!data.elevationData || data.elevationData.length < 2) {
        setError(t('rideApp.routeNoProfile'))
        return
      }
      useRouteStore.getState().loadSavedRoute(data, course ? null : routeId)
      setPoints([...useRouteStore.getState().elevationData])
      // The route was edited after the race was made: the stage rides today's road, and says so
      const snap = raceRef.current?.stages[n - 1]?.profile
      if (snap && routeChanged(snap, profilePairs(data.elevationData))) useRouteStore.getState().addToast(t('rideApp.routeChanged'), 'info')
    }).catch(() => { if (live) setError(t('rideApp.routeError')) })
    return () => { live = false }
  }, [course, routeId, scenicBuilt, t, n])

  const [saveState, setSaveState] = useState<RaceStageContext['saveState']>()
  const retry = useRef<(() => void) | null>(null)
  const stage: RaceStageContext | null = useMemo(() => {
    if (!race || !next || next.n !== n) return null
    return {
      n,
      total: race.stages.length,
      raceName: race.name,
      config: next.config,
      standingsState: race.state,
      seed: next.seed,
      saveState,
      retrySave: () => retry.current?.(),
      onFinish: (r) => {
        const finish = results(r)
        const effort = effortHours(r)
        const save = () => {
          retry.current = null
          setSaveState('saving')
          void saveStageFinish(race, n, finish, effort, safeGetToken).catch(() => false).then(saved => {
            if (!saved) retry.current = save
            setSaveState(saved ? 'saved' : 'failed')
          })
        }
        save()
      },
      onDone: () => navigate({ name: 'race', id: clientId }),
    }
  }, [race, next, n, clientId, safeGetToken, saveState])

  if (error) {
    return (
      <main className={PAGE}>
        <p role="alert" className={`${CARD} p-4 text-[15px]`}>{error}</p>
        <a href={hrefFor({ name: 'race', id: clientId })} className={`${BUTTON_SECONDARY} mt-4`}>{t('raceMode.backToRace')}</a>
      </main>
    )
  }
  const activePoints = scenicBuilt?.points ?? points
  if (!activePoints || !stage) return <div className="fixed inset-0 bg-bg-main" aria-busy="true" data-testid="race-stage-loading" />
  return (
    <Suspense fallback={<div role="dialog" aria-modal="true" aria-label={t('world3d.title')} aria-busy="true" className="fixed inset-0 z-[60] bg-bg-main" />}>
      <World3dView
        scenic={course?.style}
        openWorld={course?.world}
        points={activePoints}
        routeName={scenicSpec ? t(scenicSpec.titleKey) : undefined}
        scenicWorld={scenicSpec ?? undefined}
        raceStage={stage}
        onClose={() => {
          if (saveState === 'saving') return
          if (saveState === 'failed') return retry.current?.()
          navigate({ name: 'race', id: clientId })
        }}
      />
    </Suspense>
  )
}
