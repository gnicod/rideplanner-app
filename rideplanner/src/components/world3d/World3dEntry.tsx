import { useEffect } from 'react'
import { Mountain } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../../store/route-store'
import { registerWorld3dStrings } from './strings'
import { useAuth } from '../../hooks/use-auth'
import { canRideCurrentRoute } from '../../hooks/use-route-check'
import { rideCurrentRoute } from '../../hooks/use-ride-launch'

/**
 * "Ride in 3D": one 44 px map button for the current route. Since ride-app-plan.md A5 it
 * opens the route in RidePlanner Ride (/ride/, the same 3D view, indoor and races) in this tab;
 * closing the view there comes back here. Hidden without a profile or while routing
 */
export default function World3dEntry({ className }: { className: string }) {
  registerWorld3dStrings()
  const { t } = useTranslation()
  const canFly = useRouteStore(canRideCurrentRoute)
  // Indoor rides whose account upload failed go up now (spec C4: "next time you open RidePlanner")
  const { isAuthenticated, getToken } = useAuth()
  useEffect(() => {
    if (!isAuthenticated) return
    void import('../../lib/indoor/ride-sync').then((m) => m.flushQueue(getToken)).catch(() => {})
  }, [isAuthenticated, getToken])
  if (!canFly) return null
  const label = t('world3d.open')
  return (
    <button
      type="button"
      data-testid="world3d-button"
      className={className}
      title={label}
      aria-label={label}
      onClick={() => { void rideCurrentRoute() }}
    >
      <Mountain size={20} aria-hidden="true" />
    </button>
  )
}
