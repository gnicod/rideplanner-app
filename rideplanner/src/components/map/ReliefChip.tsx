import { Mountain } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../../store/route-store'
import { useReliefStore } from '../../store/relief-store'
import { isExaggerated } from '../../lib/map-camera-state'

/**
 * "Relief ×2 · exaggerated" on the map whenever the terrain is drawn above true relief: in 3D
 * and in the flight (a share link's flight: the link's factor). Never hidden (relief honesty ruling, council 2026-10-01-20). Phones: under
 * the menu button, clear of the sheet; desktop: the map's bottom left
 */
export function ReliefChip() {
  const { t, i18n } = useTranslation()
  const stored = useReliefStore((s) => s.relief)
  const flying = useRouteStore((s) => s.isFlyoverActive)
  const shown = useRouteStore((s) => s.is3DEnabled) || flying
  // A share link's flight shows the sender's factor (`&x=`), for that view only
  const linkRelief = useRouteStore((s) => (s.isFlyoverActive ? s.flyoverLink?.relief : undefined))
  const relief = linkRelief ?? stored
  if (!shown || !isExaggerated(relief)) return null
  return (
    <div
      data-testid="relief-chip"
      role="status"
      // Desktop: the map's bottom left, or its top left during a flight (the bar takes the bottom)
      className={`absolute left-3 top-[5rem] ${flying ? 'sm:top-3' : 'sm:top-auto sm:bottom-3'} z-10 pointer-events-none flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-warning bg-bg-card/95 backdrop-blur-[12px] shadow-lg text-[12.5px] font-semibold text-text-main tabular-nums`}
    >
      <Mountain size={14} className="text-warning shrink-0" aria-hidden="true" />
      {t('layers.reliefChip', { factor: relief.toLocaleString(i18n.language) })}
    </div>
  )
}
