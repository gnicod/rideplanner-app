import { useState } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../../store/route-store'

/**
 * A 3D share link (`&fly=`) opened on a device that can't draw the flight: the 2D map and the
 * profile show the km, and this says why there is no 3D. Muted, and it can be closed
 */
export function FlyLinkNotice() {
  const { t } = useTranslation()
  const cursor = useRouteStore((s) => (s.linkCursor?.no3D && s.linkCursor.coords === s.routeCoords ? s.linkCursor : null))
  const [closedFor, setClosedFor] = useState<object | null>(null)
  if (!cursor || closedFor === cursor) return null
  return (
    <div className="absolute top-3 left-16 right-16 z-[15] flex justify-center pointer-events-none">
      <div
        role="status"
        data-testid="fly-link-no-3d"
        className="pointer-events-auto max-w-full flex items-center gap-1 pl-3 pr-1 py-1 min-h-9 rounded-card border border-border bg-bg-card/95 backdrop-blur-[12px] shadow text-[12.5px] text-text-muted"
      >
        <span className="leading-snug">
          {t('flyover.no3D', { km: (cursor.distance / 1000).toFixed(1) })}
        </span>
        <button
          type="button"
          onClick={() => setClosedFor(cursor)}
          aria-label={t('share.close')}
          className="w-11 h-9 shrink-0 flex items-center justify-center rounded-control hover:text-text-main"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
