import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Droplet } from 'lucide-react'
import type { HoverStore } from '../../hooks/use-elevation-chart'
import { useRideTimes } from '../../hooks/use-ride-times'
import { formatClock } from '../../lib/ride-eta'
import { formatDuration, type WindRelation } from '../../lib/ride-time'
import { interpolatePoint } from '../../lib/stages'
import { nextRefillFrom, nextRefillText, nextStopLabel, nextStopText, offRouteText, refillStopAt, stopPlaceName, stopStatus, stopStatusText } from '../../lib/next-refill'
import type { RefillStop } from '../../lib/refill-gaps'
import { CategoryIcon } from '../ui/CategoryIcon'
import { useRouteStore } from '../../store/route-store'

const WIND_TONE: Record<WindRelation, string> = {
  head: 'bg-wind-head/12 border border-wind-head/60 text-text-main',
  tail: 'bg-wind-tail/12 border border-wind-tail/60 text-text-main',
  cross: 'border border-wind-cross/70 text-text-main bg-[repeating-linear-gradient(135deg,color-mix(in_srgb,var(--color-wind-cross)_22%,transparent)_0_3px,transparent_3px_6px)]',
}

/** Gap between the cursor line and the readout, and from the chart edges (px) */
const GAP = 8

/** Half the window of the cursor's gradient: the profile line's own smoothing (200 m) */
const GRAD_HALF_M = 100

/** Gradient (%) around distance d, over the line colour's 200 m window (shorter at the ends) */
function gradAt(data: { distance: number; elevation: number; lat: number; lng: number }[], d: number): number | null {
  if (data.length < 2) return null
  const total = data[data.length - 1].distance
  const lo = Math.max(0, d - GRAD_HALF_M)
  const hi = Math.min(total, d + GRAD_HALF_M)
  if (hi - lo < 1) return null
  return ((interpolatePoint(data, hi).elevation - interpolatePoint(data, lo).elevation) / (hi - lo)) * 100
}

/**
 * What the rider sees at the hovered or scrubbed km: distance, time of day (departure +
 * elapsed), elapsed time and, with a forecast, the wind they'll face there. One compact
 * line beside the cursor; the chart container's `inset` is where the canvas starts.
 * `refill` (desktop: the phone sheet's peek line says it there): the next refill from the
 * cursor, red when the stretch ahead is over the threshold, with its name and hours at the ETA
 */
export function ProfileTimeline({ hover, inset, top, refill }: {
  hover: HoverStore
  inset: number
  top: number
  refill?: { stops: RefillStop[]; threshold: number } | null
}) {
  const { t } = useTranslation()
  const h = useSyncExternalStore(hover.subscribe, hover.get)
  const { etaAt, secondsAt, windFeel, withWind, crosswindAt } = useRideTimes()
  const ref = useRef<HTMLDivElement>(null)
  const elevationData = useRouteStore((s) => s.elevationData)

  // Beside the cursor, on whichever side it fits; pinned inside the chart on narrow screens.
  // Measured after render, so the width follows the content and the language
  useLayoutEffect(() => {
    const el = ref.current
    const box = el?.parentElement
    if (!el || !box || !h) return
    const width = el.offsetWidth
    const cursor = inset + h.x
    let left = cursor + GAP
    if (left + width > box.clientWidth - GAP) left = cursor - GAP - width
    left = Math.max(GAP, Math.min(left, box.clientWidth - GAP - width))
    el.style.left = `${left}px`
  })

  if (!h) return null
  const eta = etaAt(h.distance)
  const seconds = secondsAt(h.distance)
  const grad = gradAt(elevationData, h.distance)
  if (!eta || seconds === null) return null
  const feel = windFeel(h.distance)
  // In a strong-crosswind sector: which side the echelon forms on (opposite the wind)
  const sector = crosswindAt(h.distance)
  const total = elevationData.length > 1 ? elevationData[elevationData.length - 1].distance : 0
  const next = refill ? nextRefillFrom(refill.stops, total, h.distance, refill.threshold) : null
  const stop = refill && next?.kind === 'refill' ? refillStopAt(refill.stops, next.at) : null
  const status = stop ? stopStatus(stop) : null
  // "0.3 km from the route, straight line": how far off the line the stop is, never a detour
  const off = stop ? offRouteText(t, stop.offset) : null

  return (
    <div
      ref={ref}
      data-testid="profile-timeline"
      role="status"
      className="absolute z-30 pointer-events-none flex flex-wrap items-center gap-x-1.5 gap-y-1 max-w-[calc(100%-1rem)] [&>*]:whitespace-nowrap rounded-lg border border-border bg-bg-card/95 shadow-md px-2 py-1 text-[11px] leading-none tabular-nums"
      style={{ left: inset + h.x + GAP, top }}
    >
      <span className="font-mono-data text-text-muted">{t('timeline.km', { km: (h.distance / 1000).toFixed(1) })}</span>
      {/* Height here: in Summary the summit is not a stat, the cursor says it */}
      {elevationData.length > 1 && (
        <span data-testid="profile-timeline-elevation" className="text-text-muted">{Math.round(interpolatePoint(elevationData, h.distance).elevation)} m</span>
      )}
      {/* The gradient the line colour shows under the cursor, in words too */}
      {grad !== null && (
        <span data-testid="profile-timeline-grade" className="font-semibold text-text-main">{`${grad > 0.05 ? '+' : grad < -0.05 ? '−' : ''}${Math.abs(grad).toFixed(1)}%`}</span>
      )}
      <span data-testid="profile-timeline-eta" className="font-display font-bold text-[13px] text-text-main">{formatClock(eta)}</span>
      <span className="text-text-muted">{seconds >= 60 ? `+${formatDuration(seconds)}` : '+0m'}</span>
      {feel ? (
        <span
          data-testid="profile-timeline-wind"
          className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold ${WIND_TONE[feel.relation]}`}
        >
          {t(`wind.${feel.relation}`)} {Math.round(feel.speed)}
          <span className="font-normal opacity-80">km/h</span>
        </span>
      ) : (
        !withWind && <span className="hidden @md:inline text-text-muted/80 italic">{t('timeline.withoutWind')}</span>
      )}
      {next && (
        <span
          data-testid="profile-timeline-refill"
          data-kind={next.kind}
          className={`inline-flex items-center gap-0.5 ${next.kind === 'gap' ? 'font-semibold text-danger' : 'text-text-muted'}`}
        >
          {next.kind === 'gap'
            ? <AlertTriangle size={11} aria-hidden="true" />
            : stop ? <CategoryIcon category={stop.category} size="xs" /> : <Droplet size={11} className="text-info" aria-hidden="true" />}
          {stop && next.kind === 'refill' && <span className="sr-only">{nextStopLabel(t, next, stop)}</span>}
          {/* "Next water" for water only: a café or a shop reads "Next refill" */}
          <span aria-hidden={stop ? true : undefined}>{stop && next.kind === 'refill' ? nextStopText(t, next, stop) : nextRefillText(t, next)}</span>
          {stop && status && (
            <>
              {/* The name where the chart is wide enough; the hours always */}
              <span aria-hidden="true" data-testid="profile-timeline-refill-name" className="hidden @2xl:inline-block max-w-[18ch] truncate align-bottom text-text-main">· {stopPlaceName(t, stop)}</span>
              {off && <span data-testid="profile-timeline-refill-off" className="hidden @2xl:inline">· {off}</span>}
              {/* Hours only when known: no "hours ?" */}
              {status.kind !== 'unknown' && <span aria-hidden="true" data-testid="profile-timeline-refill-status" data-hours={status.kind} className="font-medium text-text-main">· {stopStatusText(t, stop)}</span>}
            </>
          )}
        </span>
      )}
      {sector && (
        <span
          data-testid="profile-timeline-echelon"
          title={t(`routeStats.echelonHint.${sector.side}`)}
          className="inline-flex items-center rounded-full px-1.5 py-0.5 font-semibold border border-wind-cross/70 text-text-main bg-wind-cross/12"
        >
          {t(`routeStats.echelon.${sector.side}`)}
        </span>
      )}
    </div>
  )
}
