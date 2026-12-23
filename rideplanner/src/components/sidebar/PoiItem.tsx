import type { POI } from '../../types'
import { Plus, Check, X, MapPin, Star, Pencil } from 'lucide-react'
import type { ArrivalHours } from '../../hooks/use-arrival-hours'
import { ArrivalHoursLabel } from '../ui/ArrivalHoursLabel'
import { useTranslation } from 'react-i18next'
import { CategoryIcon } from '../ui/CategoryIcon'
import { offRouteText } from '../../lib/next-refill'

interface Props {
  poi: POI
  isSelected: boolean
  isInSelectedList?: boolean
  isShared?: boolean
  onToggle: () => void
  onClick: () => void
  onShareToggle?: () => void
  /** Edit the note of a custom POI */
  onEdit?: () => void
  /** Opening hours at the rider's ETA, for refill POIs */
  arrival?: ArrivalHours | null
  departure?: Date
}

export function PoiItem({ poi, isSelected, isInSelectedList, isShared, onToggle, onClick, onShareToggle, onEdit, arrival, departure }: Props) {
  const { t } = useTranslation()
  // "0.3 km from the route, straight line" (never a detour); nothing when on the route
  const off = offRouteText(t, poi.distanceFromRoute)

  return (
    <div
      className={`group flex items-center gap-2.5 p-2.5 rounded-xl cursor-pointer transition-all border ${
        isSelected
          ? 'bg-bg-card border-accent/40'
          : 'bg-bg-card border-border hover:bg-bg-main hover:border-accent/20'
      }`}
      onClick={onClick}
    >
      <CategoryIcon category={poi.category} size="lg" />

      <div className="flex-1 min-w-0">
        <div className="text-[12.5px] font-semibold truncate text-text-main group-hover:text-accent transition-colors">{poi.name}</div>
        {poi.note && poi.note !== poi.name && (
          <div className="text-[11px] leading-snug text-text-muted line-clamp-2 break-words">{poi.note}</div>
        )}
        <div className="flex items-center gap-1.5 mt-0.5">
          <span className="font-mono-data text-[10px] text-text-muted flex items-center gap-0.5">
            <MapPin size={9} />
            {(poi.distanceAlongRoute / 1000).toFixed(1)}km
          </span>
          {off && (
            <>
              <span className="text-text-muted/30 text-[10px]">·</span>
              <span data-testid="poi-off-route" className="min-w-0 truncate font-mono-data text-[10px] text-text-muted">{off}</span>
            </>
          )}
        </div>
        {arrival && departure && (
          <div className="flex mt-0.5 min-w-0">
            <ArrivalHoursLabel verdict={arrival} eta={arrival.eta} departure={departure} raw={poi.openingHours} />
          </div>
        )}
      </div>

      {onEdit && (
        <button
          title={t('notes.editTitle')}
          aria-label={t('notes.editTitle')}
          className="w-7 h-7 pointer-coarse:w-11 pointer-coarse:h-11 rounded-lg flex items-center justify-center transition-all shrink-0 bg-bg-main border border-border text-text-muted hover:bg-accent/10 hover:text-accent hover:border-accent/30"
          onClick={(e) => { e.stopPropagation(); onEdit() }}
        >
          <Pencil size={12} />
        </button>
      )}

      {onShareToggle && (
        <button
          title={isShared ? t('pois.shareRemove') : t('pois.shareAdd')}
          aria-label={isShared ? t('pois.shareRemove') : t('pois.shareAdd')}
          aria-pressed={isShared}
          className={`w-7 h-7 pointer-coarse:w-11 pointer-coarse:h-11 rounded-lg flex items-center justify-center transition-all shrink-0 ${
            isShared
              ? 'bg-warning/15 text-warning border border-warning/40 hover:bg-warning hover:text-text-inverse'
              : 'bg-bg-main border border-border text-text-muted hover:bg-warning/15 hover:text-warning hover:border-warning/40'
          }`}
          onClick={(e) => { e.stopPropagation(); onShareToggle() }}
        >
          <Star size={12} fill={isShared ? 'currentColor' : 'none'} />
        </button>
      )}

      <button
        title={isInSelectedList || isSelected ? t('pois.removeFromRoute') : t('pois.addToRoute')}
        aria-label={isInSelectedList || isSelected ? t('pois.removeFromRoute') : t('pois.addToRoute')}
        className={`w-7 h-7 pointer-coarse:w-11 pointer-coarse:h-11 rounded-lg flex items-center justify-center transition-all shrink-0 ${
          isInSelectedList
            ? 'bg-bg-main border border-border text-text-muted hover:bg-danger hover:text-text-inverse hover:border-danger'
            : isSelected
              ? 'bg-accent text-accent-foreground border border-accent/50 shadow-md shadow-accent/20'
              : 'bg-bg-main border border-border text-text-muted hover:bg-accent/10 hover:text-accent hover:border-accent/30'
        }`}
        onClick={(e) => { e.stopPropagation(); onToggle() }}
      >
        {isInSelectedList ? <X size={13} /> : isSelected ? <Check size={13} /> : <Plus size={13} />}
      </button>
    </div>
  )
}
