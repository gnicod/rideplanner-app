import { lazy, Suspense, useEffect, useMemo } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../hooks/use-auth'
import { registerWorld3dStrings } from '../components/world3d/strings'
import { useRouteStore } from '../store/route-store'
import { getScenicRide, scenicRouteId } from './scenic-rides'
import { buildScenicRouteData } from './scenic-route-data'
import { saveOneDayRace } from './ride-races'
import { hrefFor, navigate } from './use-hash-route'
import { BUTTON_SECONDARY, CARD, PAGE } from './ride-ui'

const World3dView = lazy(() => import('../components/world3d/World3dView'))

/** Full-screen handcrafted scenic ride (#/scenic/<id>) loading directly without backend route/tile queries */
export default function ScenicRideScreen({ scenicId, initialRace }: { scenicId: string; initialRace?: boolean }) {
  registerWorld3dStrings()
  const { t } = useTranslation()
  const { getToken, isAuthenticated } = useAuth()
  const safeGetToken = useMemo(() => (isAuthenticated ? getToken : async () => null), [isAuthenticated, getToken])
  const spec = getScenicRide(scenicId)
  const routeName = spec ? t(spec.titleKey) : ''

  const built = useMemo(() => {
    if (!spec) return null
    return buildScenicRouteData(spec.worldId, routeName)
  }, [spec, routeName])

  useEffect(() => {
    if (!built) return
    const store = useRouteStore.getState()
    store.loadSavedRoute(built.routeData, null)
  }, [built])

  if (!spec || !built) {
    return (
      <main className={PAGE}>
        <p role="alert" className={`${CARD} p-4 text-[15px]`}>{t('rideApp.scenicNotFound')}</p>
        <a href={hrefFor({ name: 'home' })} className={`${BUTTON_SECONDARY} mt-4`}>
          <ArrowLeft size={18} aria-hidden="true" />
          {t('rideApp.backHome')}
        </a>
      </main>
    )
  }

  return (
    <Suspense fallback={<div role="dialog" aria-modal="true" aria-label={t('world3d.title')} aria-busy="true" className="fixed inset-0 z-[60] bg-bg-main" />}>
      <World3dView
        initialRace={initialRace}
        points={built.points}
        routeName={routeName}
        scenicWorld={spec}
        onClose={() => navigate({ name: 'home' })}
        onOneDayRace={(race, config, seed) => {
          void saveOneDayRace(race, config, seed, { id: scenicRouteId(spec.id), name: routeName, points: built.points }, safeGetToken)
        }}
      />
    </Suspense>
  )
}
