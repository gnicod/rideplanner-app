import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, ChevronDown, Droplet, Loader, Maximize2, RefreshCw, Sun, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { HOT_DAY_GAP_THRESHOLD_M, REFILL_GAP_THRESHOLD_M, type RefillGap } from '../../lib/refill-gaps'
import type { RefillStatus } from '../../hooks/use-refill-gaps'
import { formatDayClock } from '../../lib/ride-eta'
import { useRouteStore } from '../../store/route-store'
import { ArrivalHoursLabel } from '../ui/ArrivalHoursLabel'
import { CategoryIcon } from '../ui/CategoryIcon'
import { StaleSearchNote } from '../ui/StaleSearchNote'
import { FoodStopsChip, NoWaterNote } from './FoodStopsChip'
import { useRefillPlan } from '../../hooks/use-refill-plan'
import { refillPlanLines } from '../../lib/refill-export'
import { useRefillPrefs } from '../../store/refill-prefs-store'

interface RefillStatProps {
  refill: RefillStatus
  checking: boolean
  /** The last check failed: say so, and offer Retry */
  failed?: boolean
  /** The place search was busy: waiting to retry once by itself */
  retrying?: boolean
  /** Refills come from places fetched on this date (ISO): the live search was down */
  staleFrom?: string
  /** Refills come from our own map data, of this date (ISO) */
  dataDate?: string
  isHotDay: boolean
  onToggleHotDay: () => void
  onCheck: () => void
  /** Route again: the stale state after a failed routing call */
  onRetryRoute: () => void
  onZoom: (gap: RefillGap) => void
}

type Detailed = Extract<RefillStatus, { status: 'ready' }>
type Stale = Extract<RefillStatus, { status: 'stale' }>

const toKm = (m: number) => Math.round(m / 1000)

/**
 * The Check button of a partial search: water missing reads the one empty state for water,
 * "Water not checked yet" (R37 ruling); cafés or shops alone keep "Partial (no café searched)"
 */
function partialLabel(t: (key: string, options?: Record<string, unknown>) => string, missing: readonly string[]): string {
  if (missing.includes('water')) return t('rideSheet.waterNotChecked')
  return t('refill.partial', { missing: missing.map((c) => t(`refill.missing.${c}`)).join(', ') })
}

/**
 * Food stops off, the flagged stretch has a café (open when the rider passes) that would close
 * it: say where, and what puts it in the FIT. The gap itself counts only what the FIT carries
 */
export function CafeClosesLine({ refill, className }: { refill: Detailed; className?: string }) {
  const { t } = useTranslation()
  if (!refill.cafeCloses) return null
  const { at, cafe } = refill.cafeCloses
  return (
    <p data-testid="refill-cafe-closes" className={className}>
      {t(cafe ? 'refill.cafeCloses' : 'refill.shopCloses', { at: toKm(at) })}
    </p>
  )
}

/** The figure's tooltip: what the gap counts, which depends on Food stops */
function useGapTooltip(km: number): string {
  const { t } = useTranslation()
  const food = useRefillPrefs((s) => s.foodStops)
  return t(food ? 'refill.tooltip' : 'refill.tooltipWater', { km })
}

const RED_TEXT = 'text-danger'
const POPOVER_WIDTH = 320

/** Fixed position next to the badge, above it when the badge sits low on screen */
function popoverStyle(anchor: DOMRect): CSSProperties {
  const width = Math.min(POPOVER_WIDTH, window.innerWidth - 16)
  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8))
  const openUp = anchor.top > window.innerHeight / 2
  return openUp
    ? { left, width, bottom: window.innerHeight - anchor.top + 6, maxHeight: anchor.top - 14 }
    : { left, width, top: anchor.bottom + 6, maxHeight: window.innerHeight - anchor.bottom - 14 }
}

/** Refill details: gap ranges, closed shops, departure, hot day and recheck */
function RefillPopover({
  refill, anchor, onClose, checking, retrying, staleFrom, dataDate, isHotDay, onToggleHotDay, onCheck, onZoom,
}: Omit<RefillStatProps, 'refill'> & { refill: Detailed; anchor: DOMRect; onClose: () => void }) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const setShowWindDepartureDialog = useRouteStore((s) => s.setShowWindDepartureDialog)
  const { longest, gaps, closed, unknownCount, departure, isDefaultDeparture, threshold, waterCount } = refill
  const checkingLabel = retrying ? t('refill.retrying') : t('refill.checking')
  // The same plan as Export: what was found, and what of it goes in the FIT
  const plan = useRefillPlan(true)
  const planLines = refillPlanLines(t, plan, plan.food, false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    // The badge's own click toggles, so ignore pointer downs on it (it is outside `ref`)
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null
      if (ref.current?.contains(target)) return
      if (target?.closest('[data-refill-badge]')) return
      onClose()
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('resize', onClose)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('resize', onClose)
    }
  }, [onClose])

  const zoom = (gap: RefillGap) => { onZoom(gap); onClose() }

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      data-testid="refill-popover"
      aria-label={t('refill.details')}
      style={popoverStyle(anchor)}
      className="fixed z-[60] overflow-y-auto rounded-xl border border-border bg-bg-card shadow-2xl p-3 flex flex-col gap-3 text-text-main"
    >
      {/* Longest stretch */}
      <div className="flex items-start gap-2">
        <Droplet size={14} className="mt-0.5 text-accent shrink-0" />
        <div className="flex-1 min-w-0">
          <div className={`text-[13px] font-semibold ${longest.length > threshold ? RED_TEXT : ''}`}>
            {t('refill.line', { km: toKm(longest.length) })}
          </div>
          <button
            type="button"
            onClick={() => zoom(longest)}
            className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-mono-data text-text-muted hover:text-accent"
          >
            {t('refill.range', { from: toKm(longest.startDist), to: toKm(longest.endDist) })}
            <span className="text-text-muted/40">·</span>
            <Maximize2 size={10} /> {t('refill.showOnMap')}
          </button>
          <CafeClosesLine refill={refill} className="mt-1 text-[11.5px] leading-snug text-text-muted" />
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('wind.cancel')}
          className="w-7 h-7 -mt-1 -mr-1 inline-flex items-center justify-center rounded-lg text-text-muted hover:text-text-main hover:bg-bg-main"
        >
          <X size={14} />
        </button>
      </div>

      {/* Water on the map, food behind the chip (the gaps above count food only with it on) */}
      <div className="flex flex-wrap items-center gap-2">
        {waterCount === 0 && <NoWaterNote className="flex-1 min-w-40" />}
        <FoodStopsChip className="ml-auto" />
      </div>
      {planLines.length > 0 && (
        <div data-testid="refill-plan" className="-mt-1.5 flex flex-col gap-0.5 text-[11.5px] text-text-muted">
          {planLines.map((line) => <span key={line}>{line}</span>)}
        </div>
      )}

      {/* How old the places are: an older search (live search down) or our own map data */}
      <StaleSearchNote fetchedAt={staleFrom} dataDate={dataDate} />

      {/* Flagged gaps */}
      {gaps.length > 0 && (
        <div className="flex flex-col gap-1">
          <div className="text-label font-medium text-text-muted">
            {t('refill.flagged', { km: toKm(threshold) })}
          </div>
          {gaps.map((gap) => (
            <button
              key={`${gap.startDist}-${gap.endDist}`}
              type="button"
              onClick={() => zoom(gap)}
              className="flex items-center justify-between gap-2 min-h-[36px] px-2 rounded-lg text-[12px] hover:bg-bg-main text-left"
            >
              <span className="font-mono-data text-text-muted">
                {t('refill.range', { from: toKm(gap.startDist), to: toKm(gap.endDist) })}
              </span>
              <span className={`font-semibold tabular-nums whitespace-nowrap ${RED_TEXT}`}>{toKm(gap.length)} km</span>
            </button>
          ))}
        </div>
      )}

      {/* Shops closed at the ETA that would have split a gap */}
      {closed.length > 0 && (
        <div className="flex flex-col gap-1">
          <div className="text-label font-medium text-text-muted">{t('refill.closedTitle')}</div>
          {closed.map((c) => (
            <div key={`${c.poi.id}-${Math.round(c.distance)}`} className="flex items-start gap-2 px-2 py-1">
              <CategoryIcon category={c.poi.category} size="sm" className="mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="text-[12px] font-medium truncate">
                  {c.poi.name} <span className="font-mono-data text-[10.5px] text-text-muted">km {toKm(c.distance)}</span>
                </div>
                <ArrivalHoursLabel verdict={{ state: 'closed', opensAt: c.opensAt }} eta={c.eta} departure={departure} />
              </div>
            </div>
          ))}
        </div>
      )}

      {unknownCount > 0 && (
        <div className="text-[11px] text-text-muted">{t('refill.unknownHours', { count: unknownCount })}</div>
      )}

      {/* Departure used for the ETA */}
      <div className="flex items-center gap-2 text-[11px] text-text-muted">
        <span className="flex-1">
          {t(isDefaultDeparture ? 'refill.etaDefault' : 'refill.eta', { time: formatDayClock(departure) })}
        </span>
        <button
          type="button"
          onClick={() => { onClose(); setShowWindDepartureDialog(true) }}
          className="min-h-[32px] px-2 rounded-lg font-semibold text-accent hover:bg-accent/10"
        >
          {t('refill.changeDeparture')}
        </button>
      </div>

      {/* Hot day + recheck */}
      <div className="flex items-center gap-2 border-t border-border pt-2.5">
        <button
          type="button"
          onClick={onToggleHotDay}
          aria-pressed={isHotDay}
          title={t('refill.hotDayTooltip', { hot: toKm(HOT_DAY_GAP_THRESHOLD_M), normal: toKm(REFILL_GAP_THRESHOLD_M) })}
          className={`flex-1 inline-flex items-center gap-2 min-h-[36px] px-2.5 rounded-lg text-[11.5px] font-medium border transition-colors ${
            isHotDay ? 'text-text-main border-warning/50 bg-warning/10' : 'text-text-muted border-border hover:text-text-main'
          }`}
        >
          <Sun size={13} />
          {t('refill.hotDayLabel', { km: toKm(HOT_DAY_GAP_THRESHOLD_M) })}
        </button>
        <button
          type="button"
          onClick={onCheck}
          disabled={checking}
          className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg text-[11.5px] font-semibold border border-border text-text-muted hover:text-text-main disabled:opacity-60"
        >
          {checking ? <Loader size={11} className="animate-spin" /> : <RefreshCw size={11} />}
          {checking ? checkingLabel : t('refill.recheck')}
        </button>
      </div>
    </div>,
    document.body,
  )
}

/**
 * The route changed since the check: no figure (it was for the old line). "Checking…" while
 * the new line or the automatic re-check comes, Re-check when nothing will run by itself,
 * Retry when the new line couldn't be routed. Same 28 px pill as the Check action
 */
function StaleAction({ refill, checking, retrying, onCheck, onRetryRoute, compact = false }: {
  refill: Stale
  checking: boolean
  retrying?: boolean
  onCheck: () => void
  onRetryRoute: () => void
  compact?: boolean
}) {
  const { t } = useTranslation()
  // 28 px pill; on touch its hit area reaches 44 px (the padding overlaps the row around it)
  const pill = `relative inline-flex items-center gap-1 h-7 px-2.5 rounded-full border ${compact ? 'text-[11.5px]' : 'text-[12px]'} font-semibold whitespace-nowrap min-w-0 pointer-coarse:before:absolute pointer-coarse:before:-inset-y-2 pointer-coarse:before:inset-x-0`
  if (refill.next === 'checking' || checking) {
    const label = retrying ? (compact ? t('refill.retryingShort') : t('refill.retrying')) : t('refill.checking')
    return (
      <span data-testid="refill-checking" role="status" className={`${pill} border-border text-text-muted`}>
        <Loader size={compact ? 11 : 12} className="animate-spin text-accent shrink-0" />
        <span className="truncate">{label}</span>
      </span>
    )
  }
  if (refill.next === 'route-failed') {
    return (
      <button
        type="button"
        data-testid="refill-route-failed"
        onClick={onRetryRoute}
        title={t('routeStats.routeFailedTitle')}
        aria-label={`${t('routeStats.routeFailed')}. ${t('routeStats.retry')}`}
        className={`${pill} border-danger/50 text-text-main hover:bg-danger/10 transition-colors`}
      >
        <AlertTriangle size={compact ? 11 : 12} className="text-danger shrink-0" />
        <span className="truncate">{compact ? t('routeStats.retry') : `${t('routeStats.routeFailed')} · ${t('routeStats.retry')}`}</span>
      </button>
    )
  }
  return (
    <button
      type="button"
      data-testid="refill-recheck"
      onClick={onCheck}
      title={t('refill.stale')}
      className={`${pill} border-warning bg-warning/10 text-text-main hover:bg-warning/20 transition-colors`}
    >
      <RefreshCw size={compact ? 11 : 12} className="shrink-0" />
      <span className="truncate">{t('refill.recheck')}</span>
    </button>
  )
}

/** The phone chip's stale state: the same action in the controls row's 44 px hit area */
function StaleChip(props: RefillStatProps & { refill: Stale; compact: boolean }) {
  return (
    <span className={`flex items-center min-h-[44px] min-w-0 ${props.compact ? '-my-2' : '-my-1.5'}`}>
      <StaleAction {...props} />
    </span>
  )
}

/**
 * Refill badge. One line ("Longest gap 42 km"), 44px tall, that opens the details
 * popover. Before the first check it is the "Check refills" action itself
 */
function RefillBadge(props: RefillStatProps & { compact: boolean }) {
  const { refill, checking, retrying, onCheck, compact } = props
  const { t } = useTranslation()
  const checkingLabel = retrying ? t('refill.retrying') : t('refill.checking')
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const tip = useGapTooltip(toKm(refill.status === 'ready' ? refill.threshold : REFILL_GAP_THRESHOLD_M))

  if (refill.status === 'none') return null

  if (refill.status === 'ready') {
    const { longest, threshold } = refill
    const isLong = longest.length > threshold
    const km = toKm(longest.length)
    const text = compact ? t('refill.chip', { km }) : t('refill.line', { km })
    const tone = isLong ? `${RED_TEXT} border-danger/30 bg-danger/10` : 'text-text-main border-border bg-bg-card'
    return (
      <>
        <button
          type="button"
          data-refill-badge
          data-testid="refill-badge"
          data-flagged={isLong}
          aria-haspopup="dialog"
          aria-expanded={!!anchor}
          title={tip}
          onClick={(e) => setAnchor(anchor ? null : e.currentTarget.getBoundingClientRect())}
          className={`flex items-center min-h-[44px] ${compact ? '-my-2' : '-my-1.5'}`}
        >
          <span className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-full border text-[11.5px] font-semibold whitespace-nowrap tabular-nums ${tone}`}>
            <Droplet size={11} />
            {text}
            {props.isHotDay && <Sun size={10} className="text-warning" />}
          </span>
        </button>
        {anchor && <RefillPopover {...props} refill={refill} anchor={anchor} onClose={() => setAnchor(null)} />}
      </>
    )
  }

  if (props.failed && !checking) {
    return (
      <button type="button" data-testid="refill-failed" onClick={onCheck} aria-label={t('refill.failed')} className={`flex items-center min-h-[44px] min-w-0 ${compact ? '-my-2' : '-my-1.5'}`}>
        <span className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full border border-danger/50 text-[11.5px] font-semibold text-text-main whitespace-nowrap">
          <AlertTriangle size={11} className="text-danger" />
          <span className="truncate">{compact ? t('refill.retryShort') : t('refill.failed')}</span>
        </span>
      </button>
    )
  }

  if (refill.status === 'stale') return <StaleChip {...props} refill={refill} />

  const text = refill.status === 'partial' ? partialLabel(t, refill.missing) : t('refill.check')
  // The phone controls row has ~90 px for this chip: a short word, the full name for AT
  const shown = compact ? t('refill.checkShort') : text

  return (
    <button
      type="button"
      onClick={onCheck}
      disabled={checking}
      title={tip}
      aria-label={checking ? checkingLabel : text}
      data-testid={retrying ? 'refill-retrying' : undefined}
      className={`flex items-center min-h-[44px] min-w-0 disabled:opacity-60 ${compact ? '-my-2' : '-my-1.5'}`}
    >
      <span className={`min-w-0 inline-flex items-center gap-1 h-7 px-2.5 rounded-full border border-dashed text-[11.5px] font-semibold whitespace-nowrap ${
        refill.status === 'partial' ? 'border-border text-text-muted' : 'border-accent/50 text-accent'
      }`}>
        {checking ? <Loader size={11} className="animate-spin" /> : <Droplet size={11} />}
        <span className="truncate">{checking ? (compact && retrying ? t('refill.retryingShort') : checkingLabel) : shown}</span>
      </span>
    </button>
  )
}

const STAT_LABEL = 'text-label font-medium text-text-muted'

/**
 * Ride card stat "Longest refill gap". The figure is a button that zooms the profile and
 * the map to the gap (a stat naming a problem is one tap from it); the label opens the
 * details (gaps list, closed shops, hot day, recheck). Before the first check the figure
 * slot is the "Check refills" action itself
 */
export function RefillStat(props: RefillStatProps & { size?: 'stat' | 'stat-sm' | 'stat-xl' }) {
  const { refill, checking, retrying, onCheck, onZoom, size = 'stat' } = props
  const { t } = useTranslation()
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const tip = useGapTooltip(toKm(refill.status === 'ready' ? refill.threshold : REFILL_GAP_THRESHOLD_M))
  if (refill.status === 'none') return null
  const figure = size === 'stat-xl' ? 'text-stat-xl' : size === 'stat' ? 'text-stat' : 'text-stat-sm'
  const label = size === 'stat-xl' ? 'text-[15px] leading-5 font-medium text-text-muted' : STAT_LABEL

  if (refill.status === 'ready') {
    const { longest, threshold } = refill
    const isLong = longest.length > threshold
    const km = toKm(longest.length)
    const tone = isLong ? RED_TEXT : 'text-text-main'
    return (
      <div data-testid="refill-stat" data-flagged={isLong} className="flex flex-col gap-1 shrink-0">
        <button
          type="button"
          data-refill-badge
          data-testid="refill-badge"
          data-flagged={isLong}
          aria-haspopup="dialog"
          aria-expanded={!!anchor}
          title={tip}
          onClick={(e) => setAnchor(anchor ? null : e.currentTarget.getBoundingClientRect())}
          className={`${label} inline-flex items-center gap-1 -mx-1 px-1 rounded hover:text-text-main hover:bg-bg-sunken transition-colors`}
        >
          <Droplet size={12} strokeWidth={1.75} />
          {t('refill.statLabel')}
          {props.isHotDay && <Sun size={11} className="text-warning" />}
          <ChevronDown size={12} className={`transition-transform ${anchor ? 'rotate-180' : ''}`} />
        </button>
        <div className="flex items-baseline gap-2">
          <button
            type="button"
            data-testid="refill-zoom"
            title={`${t('refill.range', { from: toKm(longest.startDist), to: toKm(longest.endDist) })} · ${t('refill.showOnMap')}`}
            aria-label={`${t('refill.statLabel')} ${km} km, ${t('refill.range', { from: toKm(longest.startDist), to: toKm(longest.endDist) })}. ${t('refill.showOnMap')}`}
            onClick={() => onZoom(longest)}
            className={`group inline-flex items-baseline gap-1 font-display font-semibold ${figure} tabular-nums text-left ${tone}`}
          >
            {km}
            <span className="font-sans text-[11px] font-medium text-text-muted">km</span>
            <Maximize2 size={12} className="self-center text-text-muted group-hover:text-accent transition-colors" aria-hidden="true" />
          </button>
        </div>
        {anchor && <RefillPopover {...props} refill={refill} anchor={anchor} onClose={() => setAnchor(null)} />}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-1 shrink-0">
      <span className={`${label} inline-flex items-center gap-1`}>
        <Droplet size={12} strokeWidth={1.75} /> {t('refill.statLabel')}
      </span>
      {props.failed && !checking ? (
        <button
          type="button"
          data-testid="refill-failed"
          onClick={onCheck}
          className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border border-danger/50 text-text-main text-[12px] font-semibold whitespace-nowrap hover:bg-danger/10 transition-colors"
        >
          <AlertTriangle size={12} className="text-danger" /> {t('refill.failed')}
        </button>
      ) : refill.status === 'stale' ? (
        <StaleAction refill={refill} checking={checking} retrying={retrying} onCheck={onCheck} onRetryRoute={props.onRetryRoute} />
      ) : (
        <button
          type="button"
          onClick={onCheck}
          disabled={checking}
          data-testid={retrying ? 'refill-retrying' : undefined}
          title={tip}
          className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full border border-dashed border-accent/60 text-accent text-[12px] font-semibold whitespace-nowrap disabled:opacity-60 hover:bg-accent-soft transition-colors"
        >
          {checking ? <Loader size={12} className="animate-spin" /> : <Droplet size={12} />}
          {checking
            ? (retrying ? t('refill.retrying') : t('refill.checking'))
            : refill.status === 'partial'
              ? partialLabel(t, refill.missing)
              : t('refill.check')}
        </button>
      )}
    </div>
  )
}

/** Phone chip: same popover, shorter label */
export function RefillChip(props: RefillStatProps) {
  const flagged = props.refill.status === 'ready' && props.refill.longest.length > props.refill.threshold
  return (
    <span data-testid="refill-stat" data-flagged={flagged} className="inline-flex min-w-0 overflow-hidden">
      <RefillBadge {...props} compact />
    </span>
  )
}
