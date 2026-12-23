import { useMemo, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Clock, Droplet, Loader2, RefreshCw, Wind } from 'lucide-react'
import type { HoverStore } from '../../hooks/use-elevation-chart'
import type { useRefillGaps } from '../../hooks/use-refill-gaps'
import { useGeolocation } from '../../hooks/use-geolocation'
import { countedFromStart, formatRefillKm, locateOnRoute, nextRefillFrom, nextRefillText, nextStopLabel, offRouteText, refillStopAt, skippedBefore, skippedText, isWaterStop, stopKindLabel, stopPlaceName, stopStatus, stopStatusText } from '../../lib/next-refill'
import { CategoryIcon } from '../ui/CategoryIcon'
import { notCheckedKey, type RefillGap } from '../../lib/refill-gaps'
import { interpolatePoint } from '../../lib/stages'
import { useRouteStore } from '../../store/route-store'

type Refill = ReturnType<typeof useRefillGaps>['refill']

/** Centre the map on a point of the route (the caller drops the sheet to peek so it shows) */
function flyToDistance(distance: number) {
  const data = useRouteStore.getState().elevationData
  if (data.length < 2) return
  const p = interpolatePoint(data, distance)
  const bridge = window as Window & { __mapFlyTo?: (c: [number, number], z?: number) => void }
  bridge.__mapFlyTo?.([p.lng, p.lat], 15)
}

/**
 * The next refill from where the rider is looking: the scrubbed km, else their position
 * when they are on the route, else the start. From the start the whole route is scanned
 * (the first gap over the threshold is the problem to plan for); from a scrub or a
 * position, the stretch they are in and the one after the next refill (fill up there)
 */
function useNextRefill(refill: Refill, hover: HoverStore) {
  const h = useSyncExternalStore(hover.subscribe, hover.get)
  const elevationData = useRouteStore((s) => s.elevationData)
  const me = useGeolocation()
  const located = useMemo(
    () => (me ? locateOnRoute(elevationData, me.lat, me.lng) : null),
    [me, elevationData],
  )
  if (refill.status !== 'ready' || elevationData.length < 2) return null
  const total = elevationData[elevationData.length - 1].distance
  const from = h?.distance ?? located
  const next = nextRefillFrom(refill.stops, total, from ?? 0, refill.threshold, from === null ? 'route' : 'next')
  if (!next) return null
  // The café or shop the line looked past because it's closed at the ETA (refill or finish line)
  const skipped = next.kind === 'gap' ? null : skippedBefore(refill.skipped, from ?? 0, next.at)
  // Counted from a scrubbed km: the line says so ("from km 40"), else it reads as from here
  const scrubbedAt = h?.distance ?? null
  return { next, skipped, scrubbedAt }
}

/** "skipped Café X, closed at 14:20": a second, muted line inside the same 44 px row. It takes the room left (basis 0), so it gives way first at 360 px */
function SkippedLine({ text }: { text: string }) {
  return (
    <span data-testid="peek-refill-skipped" className="min-w-0 basis-0 grow truncate text-[11px] leading-tight text-text-muted">
      {text}
    </span>
  )
}

/** "0.3 km from the route, straight line": a muted part of the second line, never "+0.3". It ellipsizes at 360 px rather than clip mid-word */
function OffRoute({ text }: { text: string }) {
  return (
    <span data-testid="peek-refill-off" className="min-w-0 truncate text-[11px] leading-tight text-text-muted tabular-nums">
      {text}
    </span>
  )
}

/** "from km 40": the line counts from where the finger is on the profile, not from here */
function FromKm({ at, className = '' }: { at: number; className?: string }) {
  const { t } = useTranslation()
  return (
    <span data-testid="peek-from" className={`shrink-0 text-[11px] font-medium text-text-muted tabular-nums ${className}`}>
      {t('rideSheet.fromKm', { km: formatRefillKm(at) })}
    </span>
  )
}

/**
 * A warning you can read in sunlight: a filled chip, not coloured text. The fills carry
 * bg-card text: white on #b91c1c 6.5:1 and on #a16207 4.9:1 (light); #161a21 on #f87171
 * 6.3:1 and on #facc15 11:1 (dark)
 */
const CHIP = 'inline-flex items-center gap-1.5 min-w-0 h-7 px-2.5 rounded-full text-bg-card font-semibold'
const CHIP_DANGER = `${CHIP} bg-danger`
const CHIP_WARNING = `${CHIP} bg-warning`

/**
 * Second peek row of the phone sheet: the one thing that matters most. A gap over the
 * threshold ahead (red, taps to the gap) > a stale wind forecast > refills found before the
 * last edit > the next refill (taps to it on the map) > "Water not checked yet" with the one
 * tap that gets it > when you leave and arrive
 */
export function PeekLine({ refill, hover, windStale, checking, failed, onGap, onRefill, onRefreshWind, onCheck, onRetryRoute, info, onInfo }: {
  refill: Refill
  hover: HoverStore
  windStale: boolean
  checking: boolean
  failed: boolean
  onGap: (gap: RefillGap) => void
  /** After the map flew to the next refill: bring the map into view */
  onRefill: () => void
  onRefreshWind: () => void
  onCheck: () => void
  /** Route again after a failed routing call */
  onRetryRoute: () => void
  info: string
  onInfo: () => void
}) {
  const { t } = useTranslation()
  const found = useNextRefill(refill, hover)
  const next = found?.next ?? null
  const skipped = found?.skipped ? skippedText(t, found.skipped) : null
  const scrubbedAt = found?.scrubbedAt ?? null
  // How far the next refill is from the line, as the crow flies (null when on it)
  const nextStop = refill.status === 'ready' && next?.kind === 'refill' ? refillStopAt(refill.stops, next.at) : null
  const off = offRouteText(t, nextStop?.offset)
  const rowBase = 'w-full h-11 px-4 text-left text-[13px] whitespace-nowrap overflow-hidden'
  const row = `${rowBase} flex items-center gap-2`
  // Two lines in the same 44 px: the refill, then where it counts from, how far off the
  // route it is and the skipped shop
  const parts = [
    scrubbedAt !== null ? <FromKm key="from" at={scrubbedAt} /> : null,
    off ? <OffRoute key="off" text={off} /> : null,
    skipped ? <SkippedLine key="skipped" text={skipped} /> : null,
  ].filter((p) => p !== null)
  const refillRow = parts.length > 0 ? `${rowBase} flex flex-col justify-center` : row
  const second = parts.length > 0 ? (
    <span className="w-full min-w-0 flex items-center gap-1.5 leading-tight">
      {parts.flatMap((p, i) => i === 0 ? [p] : [<span key={`dot-${i}`} aria-hidden="true" className="shrink-0 text-[11px] text-text-muted">·</span>, p])}
    </span>
  ) : null

  if (refill.status === 'ready' && next?.kind === 'gap') {
    const { gap } = next
    return (
      <button type="button" data-testid="peek-warning" onClick={() => onGap(gap)} className={row}>
        <span data-testid="peek-chip" data-tone="danger" className={CHIP_DANGER}>
          <AlertTriangle size={14} strokeWidth={2.25} className="shrink-0" />
          <span className="truncate">{nextRefillText(t, next)}</span>
        </span>
        {/* Scrubbing: where the line counts from; else the gap's km range */}
        {scrubbedAt !== null
          ? <FromKm at={scrubbedAt} className="ml-auto" />
          : <span className="ml-auto shrink-0 text-[12px] text-text-muted tabular-nums">{t('refill.range', { from: Math.round(gap.startDist / 1000), to: Math.round(gap.endDist / 1000) })}</span>}
      </button>
    )
  }
  if (windStale) {
    return (
      <button type="button" data-testid="peek-warning" onClick={onRefreshWind} className={row}>
        <span data-testid="peek-chip" data-tone="warning" className={CHIP_WARNING}>
          <Wind size={14} strokeWidth={2.25} className="shrink-0" />
          <span className="truncate">{t('rideSheet.windStale')}</span>
        </span>
        <span className="ml-auto shrink-0 text-[12px] font-semibold text-accent">{t('wind.refresh')}</span>
      </button>
    )
  }
  // Route changed since the check: never the old figure. Checking, Retry the route, or Re-check
  if (refill.status === 'stale' && (refill.next === 'checking' || checking)) {
    return (
      <div role="status" data-testid="peek-refill" data-kind="checking" className={`${row} text-text-muted`}>
        <Loader2 size={14} className="animate-spin text-accent shrink-0" />
        <span className="truncate">{t('refill.checkingRefills')}</span>
      </div>
    )
  }
  if (refill.status === 'stale' && refill.next === 'route-failed') {
    return (
      <button type="button" data-testid="peek-warning" data-kind="route-failed" onClick={onRetryRoute} className={row}>
        <span data-testid="peek-chip" data-tone="warning" className={CHIP_WARNING}>
          <AlertTriangle size={14} strokeWidth={2.25} className="shrink-0" />
          <span className="truncate">{t('routeStats.routeFailed')}</span>
        </span>
        <span className="ml-auto shrink-0 text-[12px] font-semibold text-accent">{t('routeStats.retry')}</span>
      </button>
    )
  }
  if (refill.status === 'stale') {
    return (
      <button type="button" data-testid="peek-warning" data-kind="recheck" onClick={onCheck} className={row}>
        <span data-testid="peek-chip" data-tone="warning" className={CHIP_WARNING}>
          {failed ? <AlertTriangle size={14} strokeWidth={2.25} className="shrink-0" /> : <RefreshCw size={14} strokeWidth={2.25} className="shrink-0" />}
          <span className="truncate">{failed ? t('refill.failedShort') : t('refill.stale')}</span>
        </span>
        <span className="ml-auto shrink-0 text-[12px] font-semibold text-accent">{failed ? t('refill.retryShort') : t('refill.recheck')}</span>
      </button>
    )
  }
  if (refill.status === 'ready' && next) {
    const at = next.kind === 'gap' ? next.gap.startDist : next.at
    const stop = next.kind === 'refill' ? refillStopAt(refill.stops, next.at) : null
    if (next.kind === 'refill' && stop) {
      // [glyph] Next refill: Café du Pont…   open at 14:20 · till 19:00, then a muted line:
      // km 58 · 14 km ahead · 0.3 km from the route, straight line · skipped Bar X. Only the
      // name truncates. "Next water" only for water: a café is a refill
      const status = stopStatus(stop)
      const statusText = stopStatusText(t, stop)
      const isWater = isWaterStop(stop)
      const statusColour = status.kind === 'unknown'
        ? 'pl-1 text-text-muted'
        : status.soon ? 'h-6 px-2 inline-flex items-center rounded-full bg-warning text-bg-card font-semibold' : 'pl-1 font-medium text-text-main'
      return (
        <button
          type="button"
          data-testid="peek-refill"
          data-kind="refill"
          aria-label={[
            scrubbedAt !== null ? t('rideSheet.fromKm', { km: formatRefillKm(scrubbedAt) }) : null,
            nextStopLabel(t, next, stop),
            off,
            skipped,
          ].filter(Boolean).join('. ')}
          onClick={() => { flyToDistance(at); onRefill() }}
          className={`${rowBase} flex flex-col justify-center`}
        >
          <span className="w-full min-w-0 flex items-center gap-1.5 leading-tight">
            <CategoryIcon category={stop.category} size="sm" />
            <span data-testid="peek-refill-kind" data-water={isWater ? 'true' : 'false'} className="shrink-0 font-medium text-text-main">{stopKindLabel(t, stop)}</span>
            <span data-testid="peek-refill-name" className="min-w-0 truncate text-text-main">{stopPlaceName(t, stop)}</span>
            {/* Hours only when known: no "hours ?" */}
            {statusText && (
              <span
                data-testid="peek-refill-status"
                data-hours={status.kind}
                data-closing={status.soon ? 'soon' : undefined}
                className={`shrink-0 text-[12px] tabular-nums ${statusColour}`}
              >
                {statusText}
              </span>
            )}
          </span>
          <span className="w-full min-w-0 flex items-center gap-1.5 leading-tight">
            <span data-testid="peek-refill-km" className="shrink-0 text-[11px] font-medium text-text-muted tabular-nums">
              {t(countedFromStart(next) ? 'rideSheet.stopKmAt' : 'rideSheet.stopKm', { at: formatRefillKm(next.at), km: formatRefillKm(next.ahead) })}
            </span>
            {parts.map((p, i) => [<span key={`dot-${i}`} aria-hidden="true" className="shrink-0 text-[11px] text-text-muted">·</span>, p])}
          </span>
        </button>
      )
    }
    return (
      <button
        type="button"
        data-testid="peek-refill"
        data-kind={next.kind}
        onClick={() => { flyToDistance(at); onRefill() }}
        className={refillRow}
      >
        <span className="w-full min-w-0 flex items-center gap-2">
          <Droplet size={14} className="text-info shrink-0" />
          <span className="font-medium text-text-main truncate tabular-nums">{nextRefillText(t, next)}</span>
        </span>
        {second}
      </button>
    )
  }
  if (refill.status === 'unchecked' || refill.status === 'partial') {
    return (
      <button type="button" data-testid="peek-refill" data-kind="empty" onClick={onCheck} disabled={checking} className={row}>
        {checking
          ? <Loader2 size={14} className="text-text-muted animate-spin shrink-0" />
          : <Droplet size={14} className="text-text-muted shrink-0" />}
        <span data-testid="peek-not-checked" className="text-text-muted truncate">{t(notCheckedKey(refill) ?? 'rideSheet.waterNotChecked')}</span>
        <span className="ml-auto text-[12px] font-semibold text-accent">
          {checking ? t('refill.checking') : failed ? t('refill.retryShort') : t('rideSheet.findWater')}
        </span>
      </button>
    )
  }
  return (
    <button type="button" onClick={onInfo} className={`${row} text-text-muted`}>
      <Clock size={14} className="shrink-0" />
      <span className="truncate tabular-nums">{info}</span>
    </button>
  )
}
