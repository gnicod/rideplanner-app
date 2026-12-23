import { ChevronRight, Milestone } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { CARD_LINK } from './ride-ui'
import { hrefFor } from './use-hash-route'

export function FreeRideLink() {
  const { t } = useTranslation()
  return (
    <a href={hrefFor({ name: 'free' })} className={CARD_LINK} data-testid="ride-free-link">
      <Milestone size={24} className="shrink-0 text-accent" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold">{t('rideApp.freeRide')}</span>
        <span className="mt-0.5 block text-sm text-text-muted">{t('rideApp.freeRideHint')}</span>
      </span>
      <ChevronRight size={20} className="shrink-0 text-text-muted" aria-hidden="true" />
    </a>
  )
}
