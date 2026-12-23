import { History, MapPin } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatStaleDate } from '../../hooks/use-poi-search'

/**
 * Muted note under place search results that says how old the places are:
 * - `fetchedAt`: served from an older cache while the live search (Overpass) was down
 * - `dataDate`: from RidePlanner's own OSM import (France, Spain), made from map data of that date
 * Renders nothing when neither is set
 */
export function StaleSearchNote({ fetchedAt, dataDate, className = '' }: { fetchedAt?: string; dataDate?: string; className?: string }) {
  const { t, i18n } = useTranslation()
  const date = fetchedAt ?? dataDate
  if (!date) return null
  const formatted = formatStaleDate(date, i18n.language)
  if (!formatted) return null
  const Icon = fetchedAt ? History : MapPin
  return (
    <p
      data-testid={fetchedAt ? 'poi-stale-note' : 'poi-data-note'}
      className={`flex items-start gap-1.5 text-[11px] leading-snug text-text-muted ${className}`}
    >
      <Icon size={12} className="mt-px shrink-0" aria-hidden="true" />
      <span>{fetchedAt ? t('search.staleNote', { date: formatted }) : t('search.dataNote', { date: formatted })}</span>
    </p>
  )
}
