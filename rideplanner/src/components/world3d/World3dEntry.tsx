import { Bike } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../../store/route-store'
import { registerWorld3dStrings } from './strings'
import { canRideCurrentRoute } from '../../hooks/use-route-check'
import { rideCurrentRoute } from '../../hooks/use-ride-launch'

/** The single Planner handoff to Ride, available once the profile is ready. */
export default function World3dEntry({ className }: { className: string }) {
  registerWorld3dStrings()
  const { t } = useTranslation()
  const canFly = useRouteStore(canRideCurrentRoute)
  if (!canFly) return null
  const label = t('routes.rideIndoors')
  return (
    <button
      type="button"
      data-testid="world3d-button"
      className={className}
      title={label}
      aria-label={label}
      onClick={() => { void rideCurrentRoute() }}
    >
      <Bike size={18} aria-hidden="true" /><span className="truncate">{label}</span>
    </button>
  )
}
