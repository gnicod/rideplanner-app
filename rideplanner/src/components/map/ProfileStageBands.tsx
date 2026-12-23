import { useTranslation } from 'react-i18next'
import { CHART_PADDING } from '../../hooks/use-elevation-chart'
import { useStages } from '../../hooks/use-stages'
import type { StageLeg } from '../../lib/stages'

interface View { start: number; end: number }

/** Visible part of each day, as left/width percentages of the plot */
function visibleLegs(legs: StageLeg[], view: View) {
  const span = view.end - view.start
  if (span <= 0) return []
  return legs
    .filter((l) => l.endM > view.start && l.startM < view.end)
    .map((l) => {
      const from = Math.max(l.startM, view.start)
      const to = Math.min(l.endM, view.end)
      return { leg: l, left: ((from - view.start) / span) * 100, width: ((to - from) / span) * 100 }
    })
}

/**
 * The days of a multi-day route, as a row above the profile on the same x axis: "Day 1,
 * 64 km, +1 097 m". Each day is a button that zooms the profile and the map to it. Always
 * shown when the route has stages: they are the rider's own plan, not extra data
 */
export function StageDayRow({ view, inset, onZoom }: { view: View; inset: number; onZoom: (leg: StageLeg) => void }) {
  const { t } = useTranslation()
  const { legs } = useStages()
  const shown = visibleLegs(legs, view)
  if (shown.length === 0) return null

  return (
    <div
      data-testid="profile-stage-row"
      className="relative h-6 shrink-0"
      style={{ marginLeft: inset + CHART_PADDING.left, marginRight: inset + CHART_PADDING.right }}
    >
      {shown.map(({ leg, left, width }) => (
        <button
          key={leg.index}
          type="button"
          onClick={() => onZoom(leg)}
          title={t('stages.zoomDay', { n: leg.index + 1 })}
          className={`absolute inset-y-0 px-1.5 flex items-center gap-1 min-w-0 overflow-hidden border-l-2 border-stage-marker text-left text-[11.5px] leading-none whitespace-nowrap hover:text-accent transition-colors ${
            leg.index % 2 === 0 ? 'bg-stage-odd' : 'bg-stage-even'
          }`}
          style={{ left: `${left}%`, width: `${width}%` }}
        >
          <span className="font-semibold text-text-main">{t('stages.dayShort', { n: leg.index + 1 })}</span>
          <span className="text-text-muted tabular-nums truncate">
            {t('stages.dayFigures', { km: (leg.distance / 1000).toFixed(0), gain: leg.gain })}
          </span>
        </button>
      ))}
    </div>
  )
}

/**
 * Alternating neutral tints behind the profile, one per day, so a day reads as a block
 * all the way down. Tints only: the gradient line stays on top and readable
 */
export function StageTints({ view, inset }: { view: View; inset: { left: number; top: number; bottom: number } }) {
  const { legs } = useStages()
  const shown = visibleLegs(legs, view)
  if (shown.length === 0) return null
  return (
    <div
      data-testid="profile-stage-tints"
      aria-hidden="true"
      className="absolute pointer-events-none"
      style={{
        left: inset.left + CHART_PADDING.left,
        top: inset.top + CHART_PADDING.top,
        bottom: inset.bottom + CHART_PADDING.bottom,
        width: `calc(100% - ${inset.left * 2 + CHART_PADDING.left + CHART_PADDING.right}px)`,
      }}
    >
      {shown.map(({ leg, left, width }) => (
        <div
          key={leg.index}
          className={`absolute inset-y-0 ${leg.index % 2 === 0 ? 'bg-stage-odd' : 'bg-stage-even'}`}
          style={{ left: `${left}%`, width: `${width}%` }}
        />
      ))}
    </div>
  )
}
