import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { CHART_PADDING } from '../../hooks/use-elevation-chart'
import { useRouteStore } from '../../store/route-store'
import { surfaceBackground } from '../../lib/surface'
import { isDarkTheme } from '../../config/palette'
import type { SurfaceSegment } from '../../types'

function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  return () => observer.disconnect()
}

interface Props {
  segments: SurfaceSegment[]
  /** Visible distance window of the chart, in metres */
  view: { start: number; end: number }
  /** Horizontal padding of the chart container (px-4): the canvas starts there. The band
   *  sits in the container's bottom padding (pb-5 while it shows) */
  inset: number
  /** Accessible summary ("Hardpack gravel 12 km (18%) · Cobbles 1.2 km") */
  summary: string
}

/**
 * Surface strip under the elevation profile, lined up with the plot and following its
 * zoom. HTML over the chart container (like the note and stage markers), so the chart hook
 * doesn't change. Each stretch has a tooltip, and a tap says what it is (no hover on
 * phones). The fills are distinct in greyscale; loose gravel, cobbles and unknown also
 * carry a pattern
 */
export function ProfileSurfaceBand({ segments, view, inset, summary }: Props) {
  const { t } = useTranslation()
  const dark = useSyncExternalStore(subscribeTheme, isDarkTheme, () => false)
  const addToast = useRouteStore((s) => s.addToast)
  const span = view.end - view.start
  if (span <= 0) return null

  const shown = segments.filter((s) => s.endDistance > view.start && s.startDistance < view.end)

  return (
    <div
      data-testid="profile-surface-band"
      role="img"
      aria-label={`${t('surface.band')}: ${summary}`}
      title={`${t('surface.title')}: ${summary}`}
      // 8 px of colour in the chart's 20 px bottom padding: the whole row is the tap target.
      // Its own pointer events: a tap here must not start a profile selection or scrub
      className="absolute bottom-0 z-10 h-5 overflow-hidden pointer-events-auto"
      style={{
        left: inset + CHART_PADDING.left,
        width: `calc(100% - ${inset * 2 + CHART_PADDING.left + CHART_PADDING.right}px)`,
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
    >
      {shown.map((s) => {
        const from = Math.max(s.startDistance, view.start)
        const to = Math.min(s.endDistance, view.end)
        const label = t('surface.stretch', {
          label: t(`surface.types.${s.surface}`),
          from: (s.startDistance / 1000).toFixed(1),
          to: (s.endDistance / 1000).toFixed(1),
        })
        return (
          <div
            key={s.startDistance}
            data-surface={s.surface}
            title={label}
            onClick={() => addToast(label, 'info')}
            className="absolute inset-y-0 py-1.5 cursor-pointer"
            style={{
              left: `${((from - view.start) / span) * 100}%`,
              width: `${((to - from) / span) * 100}%`,
            }}
          >
            <div className="h-full" style={{ background: surfaceBackground(s.surface, dark) }} />
          </div>
        )
      })}
    </div>
  )
}
