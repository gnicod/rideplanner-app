import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { Clock, Loader, RefreshCw, Wind, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../../store/route-store'
import { changeDeparture, refreshWind, useRideTimes } from '../../hooks/use-ride-times'
import { atClock, formatClock, formatDayClock } from '../../lib/ride-eta'
import { EFFORT_FTP_FRACTION, EFFORTS, POSITIONS, formatDuration } from '../../lib/ride-time'
import { presetLabel } from '../../lib/preset-label'

/** Quick departures to compare (hour of day) */
const QUICK_HOURS = [7, 8, 9]
const POPOVER_WIDTH = 280

/** Fixed position next to the badge, above it when the badge sits low on screen */
function popoverStyle(anchor: DOMRect): CSSProperties {
  const width = Math.min(POPOVER_WIDTH, window.innerWidth - 16)
  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8))
  const openUp = anchor.top > window.innerHeight / 2
  return openUp
    ? { left, width, bottom: window.innerHeight - anchor.top + 6, maxHeight: anchor.top - 14 }
    : { left, width, top: anchor.bottom + 6, maxHeight: window.innerHeight - anchor.bottom - 14 }
}

const pad = (n: number) => String(n).padStart(2, '0')

const CHIP = 'min-h-[36px] px-3 rounded-full border text-[12px] font-semibold transition-colors'
const CHIP_ON = 'bg-accent-soft text-accent border-accent'

/** Effort glyph: 1 to 3 bars in the effort ramp (a ramp of the course colour, effort is about you) */
const EFFORT_BAR: Record<string, string> = { endurance: 'bg-effort-endurance', tempo: 'bg-effort-tempo', race: 'bg-effort-race' }

export function EffortBars({ effort }: { effort: string }) {
  const level = EFFORTS.indexOf(effort as (typeof EFFORTS)[number]) + 1
  return (
    <span aria-hidden="true" className="inline-flex items-end gap-px h-3">
      {[1, 2, 3].map((i) => (
        <span key={i} className={`w-[3px] rounded-[1px] ${i <= level ? EFFORT_BAR[effort] : 'bg-border'}`} style={{ height: `${4 + i * 2.5}px` }} />
      ))}
    </span>
  )
}
const CHIP_OFF = 'border-border text-text-muted hover:text-text-main hover:border-accent/40'

/**
 * Departure chips, custom time, arrival and whether the wind is in the estimate.
 * `layerClassName` lifts it above an overlay that opens it (the roadbook sits at z-1000)
 */
export function DeparturePopover({ anchor, trigger, onClose, layerClassName = 'z-[60]' }: { anchor: DOMRect; trigger: string; onClose: () => void; layerClassName?: string }) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const { departure, isDefaultDeparture, totalSeconds, withWind, windStale, effort, position } = useRideTimes()
  const setRideEffort = useRouteStore((s) => s.setRideEffort)
  const setRidePosition = useRouteStore((s) => s.setRidePosition)
  const isLoadingWind = useRouteStore((s) => s.isLoadingWind)
  const toggleWindLayer = useRouteStore((s) => s.toggleWindLayer)
  const addToast = useRouteStore((s) => s.addToast)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    // The badge's own click toggles, so ignore pointer downs on it (it is outside `ref`)
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null
      if (ref.current?.contains(target)) return
      if (target?.closest(trigger)) return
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
  }, [onClose, trigger])

  const pick = (hour: number, minute = 0) =>
    changeDeparture(atClock(departure, hour, minute), () => addToast(t('wind.error'), 'error'))

  const onCustom = (value: string) => {
    const [h, m] = value.split(':').map(Number)
    if (Number.isFinite(h) && Number.isFinite(m)) pick(h, m)
  }

  const onTheHour = departure.getMinutes() === 0
  const arrival = new Date(departure.getTime() + totalSeconds * 1000)

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      data-testid="departure-popover"
      aria-label={t('timeline.departure')}
      style={popoverStyle(anchor)}
      className={`fixed ${layerClassName} overflow-y-auto rounded-xl border border-border bg-bg-card shadow-2xl p-3 flex flex-col gap-3 text-text-main`}
    >
      <div className="flex items-start gap-2">
        <Clock size={14} className="mt-0.5 text-accent shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="text-[13px] font-semibold">{t('timeline.departure')}</div>
          <div className="text-[11px] text-text-muted">
            {formatDayClock(departure)}{isDefaultDeparture ? ` ${t('timeline.notSet')}` : ''}
          </div>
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

      <div className="flex flex-wrap items-center gap-1.5">
        {QUICK_HOURS.map((hour) => {
          const active = onTheHour && departure.getHours() === hour
          return (
            <button
              key={hour}
              type="button"
              data-testid={`departure-chip-${hour}`}
              aria-pressed={active}
              onClick={() => pick(hour)}
              className={`${CHIP} tabular-nums ${active ? CHIP_ON : CHIP_OFF}`}
            >
              {hour}:00
            </button>
          )
        })}
        <label className="inline-flex items-center gap-1 text-[11px] text-text-muted">
          <span className="sr-only">{t('timeline.custom')}</span>
          <input
            type="time"
            data-testid="departure-custom"
            aria-label={t('timeline.custom')}
            value={`${pad(departure.getHours())}:${pad(departure.getMinutes())}`}
            onChange={(e) => onCustom(e.target.value)}
            className="min-h-[36px] px-2 rounded-lg border border-border bg-bg-main text-text-main text-[12px] tabular-nums focus:outline-none focus:ring-2 focus:ring-accent/40"
          />
        </label>
      </div>

      {/* Effort and position: the power and drag behind every ETA (time, profile, shop hours, wind) */}
      <div className="flex flex-col gap-1.5" data-testid="effort-presets">
        <div role="group" aria-label={t('timeline.effort')} className="flex flex-wrap items-center gap-1.5">
          <span className="w-full text-label font-medium text-text-muted">{t('timeline.effort')}</span>
          {EFFORTS.map((e) => (
            <button
              key={e}
              type="button"
              data-testid={`effort-chip-${e}`}
              aria-pressed={effort === e}
              title={t('timeline.effortHint', { pct: Math.round(EFFORT_FTP_FRACTION[e] * 100) })}
              onClick={() => setRideEffort(e)}
              className={`${CHIP} inline-flex items-center gap-1.5 ${effort === e ? CHIP_ON : CHIP_OFF}`}
            >
              <EffortBars effort={e} />
              {t(`timeline.efforts.${e}`)}
            </button>
          ))}
        </div>
        <div role="group" aria-label={t('timeline.position')} className="flex flex-wrap items-center gap-1.5">
          <span className="w-full text-label font-medium text-text-muted">{t('timeline.position')}</span>
          {POSITIONS.map((p) => (
            <button
              key={p}
              type="button"
              data-testid={`position-chip-${p}`}
              aria-pressed={position === p}
              onClick={() => setRidePosition(p)}
              className={`${CHIP} ${position === p ? CHIP_ON : CHIP_OFF}`}
            >
              {t(`timeline.positions.${p}`)}
            </button>
          ))}
        </div>
      </div>

      {totalSeconds > 0 && (
        <div className="text-[12px]">
          {t('timeline.arrival', { time: formatClock(arrival), duration: formatDuration(totalSeconds) })}
          <span data-testid="effort-summary" className="text-text-muted"> · {presetLabel(t, effort, position)}</span>
        </div>
      )}

      {/* Stale: the forecast was for the route before the last edit. Not used until refreshed */}
      {windStale ? (
        <div data-testid="wind-stale" className="flex items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-2.5 py-2">
          <span className="flex-1 text-[11px] font-medium text-text-main">{t('timeline.windStale')}</span>
          <button
            type="button"
            data-testid="wind-refresh"
            disabled={isLoadingWind}
            onClick={() => refreshWind(() => addToast(t('wind.error'), 'error'))}
            className="inline-flex items-center justify-center gap-1 min-h-[36px] px-3 shrink-0 rounded-lg text-[11px] font-semibold border border-warning bg-warning/10 text-text-main hover:bg-warning/20 transition-colors disabled:opacity-60"
          >
            {isLoadingWind ? <Loader size={11} className="animate-spin" /> : <RefreshCw size={11} />}
            {t('wind.refresh')}
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2 border-t border-border pt-2.5 text-[11px] text-text-muted">
          {isLoadingWind ? <Loader size={12} className="animate-spin shrink-0" /> : <Wind size={12} className="shrink-0" />}
          <span className="flex-1">{withWind ? t('timeline.withWind') : t('timeline.withoutWind')}</span>
          {!withWind && (
            <button
              type="button"
              onClick={() => { onClose(); toggleWindLayer() }}
              className="min-h-[32px] px-2 rounded-lg font-semibold text-accent hover:bg-accent/10"
            >
              {t('timeline.addWind')}
            </button>
          )}
        </div>
      )}
    </div>,
    document.body,
  )
}

/**
 * Opens the departure picker (departure, effort, position, wind). `departure` shows the
 * start ("Sat 08:00") and carries data-departure-badge; `effort` is the preset chip with
 * its 1 to 3 bars. Both sit in the ride card header, or the phone sheet's controls row
 */
export function DepartureStat({ variant }: { variant: 'departure' | 'effort' }) {
  const { t } = useTranslation()
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const { totalSeconds, withWind, windStale, departure, isDefaultDeparture, effort, position } = useRideTimes()
  if (totalSeconds <= 0) return null
  const windNote = windStale ? t('timeline.windStale') : withWind ? t('timeline.withWind') : t('timeline.withoutWind')
  const preset = presetLabel(t, effort, position)
  const title = `${t('timeline.departure')} ${formatDayClock(departure)} · ${preset} · ${windNote}`
  const trigger = variant === 'departure' ? '[data-departure-badge]' : '[data-effort-chip]'
  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => setAnchor(anchor ? null : e.currentTarget.getBoundingClientRect())
  const base = 'inline-flex items-center gap-1.5 h-9 pointer-coarse:h-11 px-2.5 rounded-control border text-[12.5px] font-semibold whitespace-nowrap transition-colors'

  return (
    <>
      {variant === 'departure' ? (
        <button
          type="button"
          data-departure-badge
          data-testid="departure-stat"
          aria-haspopup="dialog"
          aria-expanded={!!anchor}
          title={title}
          aria-label={`${t('timeline.departure')} ${formatDayClock(departure)}`}
          onClick={toggle}
          className={`${base} tabular-nums border-border text-text-main hover:border-accent/50 ${isDefaultDeparture ? 'border-dashed' : ''}`}
        >
          <Clock size={14} className="hidden sm:block text-text-muted" />
          {/* Phones: the clock alone keeps the controls row short; the label has the day */}
          <span className="hidden sm:inline">{departure.toLocaleDateString([], { weekday: 'short' })}</span>
          {formatClock(departure)}
        </button>
      ) : (
        <button
          type="button"
          data-effort-chip
          data-testid="effort-chip"
          aria-haspopup="dialog"
          aria-expanded={!!anchor}
          title={`${t('timeline.effort')}: ${preset}`}
          onClick={toggle}
          className={`${base} border-border text-text-main hover:border-accent/50`}
        >
          <EffortBars effort={effort} />
          {t(`timeline.efforts.${effort}`)}
        </button>
      )}
      {anchor && <DeparturePopover anchor={anchor} trigger={trigger} onClose={() => setAnchor(null)} />}
    </>
  )
}
