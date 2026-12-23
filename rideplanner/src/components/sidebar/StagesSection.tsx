import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarDays, Check, Download, Loader2, Minus, MoreHorizontal, Plus, Printer, MousePointerClick, X } from 'lucide-react'
import { selectWindDaysStale, useRouteStore } from '../../store/route-store'
import { hasGainData } from '../../lib/target-check'
import { refreshWind } from '../../hooks/use-ride-times'
import { useStages } from '../../hooks/use-stages'
import { openRoadbook } from '../../hooks/use-roadbook'
import { useDayFit } from '../../hooks/use-day-fit'
import { useSplitSuggest } from '../../hooks/use-split-suggest'
import { SPLIT_SUGGEST_CHOICES } from '../../lib/split-suggest'
import { clockValue, equalTimeSplits, isClockValue, MAX_DAYS, MIN_STAGE_M, STAGE_NAME_MAX_LENGTH, type StageLeg } from '../../lib/stages'
import { formatElapsed } from '../../lib/roadbook'
import { formatClock, formatDayClock } from '../../lib/ride-eta'
import { useReconPack } from '../../hooks/use-recon-pack'
import { reconKey } from '../../lib/recon-pack'
import { ReconPackRow } from '../ui/ReconPackRow'

const km1 = (m: number) => (m / 1000).toFixed(1)

/**
 * "Split into days" in the plan panel: N days of equal riding time, or splits placed on the
 * profile, then one card per day with km, D+, riding time, its departure and arrival
 */
export function StagesSection() {
  const { t } = useTranslation()
  const setStages = useRouteStore((s) => s.setStages)
  const isEditing = useRouteStore((s) => s.isEditingStages)
  const setEditing = useRouteStore((s) => s.setEditingStages)
  const { splits, legs, totalM, secondsAt, withWind } = useStages()
  const windDaysStale = useRouteStore(selectWindDaysStale)
  const addToast = useRouteStore((s) => s.addToast)
  const suggest = useSplitSuggest(totalM)
  const dayFit = useDayFit(legs, secondsAt(totalM) ?? 0)
  const recon = useReconPack('days', reconKey(dayFit.stems))

  if (totalM < 2 * MIN_STAGE_M) return null

  const days = splits.length + 1
  const setDays = (n: number) => {
    if (n < 2) {
      setStages([])
      setEditing(false)
      return
    }
    setStages(equalTimeSplits(n, totalM, secondsAt, splits))
  }
  const patchSplit = (index: number, patch: { name?: string; departure?: string }) => {
    setStages(splits.map((s, i) => {
      if (i !== index) return s
      const next = { ...s, ...patch }
      if (!next.name) delete next.name
      if (!next.departure) delete next.departure
      return next
    }))
  }

  if (splits.length === 0) {
    // Over the rider's threshold (150 km by default): "Split into days?" with the distance
    // and riding time that make it a question. ⋯ sets the threshold or dismisses it here
    const long = suggest.ask
    const riding = long ? secondsAt(totalM) : null
    const dismiss = () => {
      suggest.dismiss()
      addToast(t('stages.suggestDismissed'), 'info', { label: t('stages.undo'), onClick: suggest.undismiss })
    }
    return (
      <div className="mt-2 flex items-stretch gap-1">
        <button
          type="button"
          data-testid="stages-split"
          onClick={() => setDays(2)}
          className="flex-1 min-w-0 min-h-11 sm:min-h-9 px-3 py-1.5 flex items-center gap-2 rounded-lg border border-dashed border-border text-left text-[12px] font-semibold text-text-muted hover:text-text-main hover:border-accent/50 transition-colors"
        >
          <CalendarDays size={13} className="shrink-0 text-accent" />
          <span className="min-w-0 flex flex-col">
            <span>{long ? t('stages.splitAsk') : t('stages.split')}</span>
            {long && (
              <span data-testid="stages-hint" className="font-normal leading-snug tabular-nums">
                {riding !== null
                  ? t('stages.splitHint', { km: Math.round(totalM / 1000), time: formatElapsed(riding) })
                  : t('stages.splitHintKm', { km: Math.round(totalM / 1000) })}
              </span>
            )}
          </span>
        </button>
        <SplitSuggestMenu thresholdKm={suggest.thresholdKm} onThreshold={suggest.setThresholdKm} onDismiss={dismiss} />
      </div>
    )
  }

  return (
    <section data-testid="stages-section" aria-label={t('stages.title')} className="mt-2 rounded-xl border border-border bg-bg-card p-2.5 space-y-2">
      <div className="flex items-center gap-2">
        <CalendarDays size={12} className="text-accent" />
        <span className="text-label font-medium text-text-muted">{t('stages.title')}</span>
        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => setDays(days - 1)}
            aria-label={t('stages.fewer')}
            title={t('stages.fewer')}
            className="w-11 h-11 sm:w-7 sm:h-7 flex items-center justify-center rounded-md border border-border text-text-muted hover:text-text-main"
          >
            <Minus size={12} />
          </button>
          <span data-testid="stages-count" className="min-w-14 text-center font-mono-data text-[12px] font-semibold text-text-main">
            {t('stages.dayCount', { count: days })}
          </span>
          <button
            type="button"
            onClick={() => setDays(days + 1)}
            disabled={days >= MAX_DAYS || totalM / (days + 1) < MIN_STAGE_M}
            aria-label={t('stages.more')}
            title={t('stages.more')}
            className="w-11 h-11 sm:w-7 sm:h-7 flex items-center justify-center rounded-md border border-border text-text-muted hover:text-text-main disabled:opacity-40"
          >
            <Plus size={12} />
          </button>
          <button
            type="button"
            onClick={() => setDays(1)}
            aria-label={t('stages.remove')}
            title={t('stages.remove')}
            className="w-11 h-11 sm:w-7 sm:h-7 flex items-center justify-center rounded-md text-text-muted hover:text-danger"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      <p className="text-[11px] leading-snug text-text-muted">{t('stages.evenHint')}</p>
      {/* Which wind the days' times use: each day's own hours, or an older day plan */}
      {withWind && (
        <p data-testid="stages-wind-note" className="text-[11px] leading-snug text-text-muted">
          {windDaysStale ? t('stages.windDaysStale') : t('stages.windByDay')}
          {windDaysStale && (
            <>
              {' '}
              <button
                type="button"
                onClick={() => refreshWind(() => addToast(t('wind.error'), 'error'))}
                className="font-semibold text-accent hover:underline"
              >
                {t('wind.refresh')}
              </button>
            </>
          )}
        </p>
      )}

      <button
        type="button"
        onClick={() => setEditing(!isEditing)}
        aria-pressed={isEditing}
        className={`w-full min-h-11 sm:min-h-8 px-2.5 flex items-center justify-center gap-1.5 rounded-lg border text-[11.5px] font-semibold transition-colors ${
          isEditing ? 'bg-accent/10 text-accent border-accent/40' : 'border-border text-text-muted hover:text-text-main hover:border-accent/50'
        }`}
      >
        <MousePointerClick size={12} />
        {isEditing ? t('stages.done') : t('stages.edit')}
      </button>
      {isEditing && <p className="text-[11px] leading-snug text-accent">{t('stages.editHint')}</p>}

      <ol className="space-y-1.5">
        {legs.map((leg) => (
          <DayCard
            key={leg.index}
            leg={leg}
            total={legs.length}
            overnight={leg.index < splits.length ? splits[leg.index].name ?? '' : null}
            onOvernight={(name) => patchSplit(leg.index, { name })}
            onDeparture={(departure) => leg.startSplitIndex !== null && patchSplit(leg.startSplitIndex, { departure })}
            fitBusy={dayFit.busy === leg.index + 1}
            onFit={() => { void dayFit.downloadDay(leg.index + 1) }}
          />
        ))}
      </ol>

      {/* Every day's course for the bike computer, in one zip: km restart at each day's start */}
      <button
        type="button"
        data-testid="stages-fit-zip"
        disabled={dayFit.busy !== null}
        onClick={() => { void dayFit.downloadAll() }}
        className="w-full min-h-11 sm:min-h-8 px-2.5 flex items-center justify-center gap-1.5 rounded-lg border border-border text-[11.5px] font-semibold text-text-main hover:border-accent/50 hover:text-accent transition-colors disabled:opacity-60"
      >
        {dayFit.busy === 'all' ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
        {t('stages.fitZip')}
      </button>
      <p className="text-[11px] leading-snug text-text-muted">{t('stages.fitHint')}</p>
      {/* Every day's FIT and roadbook, one after the other, under one name per day */}
      <ReconPackRow unit="days" stems={dayFit.stems} run={recon.run} disabled={dayFit.busy !== null} onStart={() => { void recon.start(dayFit.reconStages()) }} onRetry={() => { void recon.retry(dayFit.reconStages()) }} />

      <label className="flex items-center gap-1.5 text-[11px] text-text-muted">
        {t('stages.suggestFrom')}
        <select
          data-testid="stages-suggest-from"
          value={suggest.thresholdKm === null ? 'never' : String(suggest.thresholdKm)}
          onChange={(e) => suggest.setThresholdKm(e.target.value === 'never' ? null : Number(e.target.value))}
          className="min-h-9 sm:min-h-7 px-1 rounded-md border border-border bg-bg-card text-[11px] text-text-main"
        >
          {SPLIT_SUGGEST_CHOICES.map((km) => (
            <option key={km ?? 'never'} value={km === null ? 'never' : String(km)}>
              {km === null ? t('stages.suggestNever') : t('stages.suggestKm', { km })}
            </option>
          ))}
        </select>
      </label>
    </section>
  )
}

/**
 * ⋯ next to "Split into days": from which distance the plan panel suggests it (per device),
 * or not for this route at all
 */
function SplitSuggestMenu({ thresholdKm, onThreshold, onDismiss }: {
  thresholdKm: number | null
  onThreshold: (km: number | null) => void
  onDismiss: () => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  const item = 'w-full min-h-11 sm:min-h-9 flex items-center gap-2 px-3 rounded-lg text-left text-[12.5px] font-medium text-text-main hover:bg-bg-main'
  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        data-testid="stages-suggest-menu"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('stages.suggestMenu')}
        title={t('stages.suggestMenu')}
        onClick={() => setOpen((v) => !v)}
        className="w-11 h-full min-h-11 sm:min-h-9 sm:w-9 flex items-center justify-center rounded-lg border border-dashed border-border text-text-muted hover:text-text-main hover:border-accent/50 transition-colors"
      >
        <MoreHorizontal size={15} />
      </button>
      {open && (
        <div role="menu" aria-label={t('stages.suggestMenu')} className="absolute right-0 top-full mt-1 z-40 min-w-56 p-1 rounded-card border border-border bg-bg-card shadow-2xl">
          <p className="px-3 pt-1.5 pb-1 text-label font-medium text-text-muted">{t('stages.suggestFrom')}</p>
          {SPLIT_SUGGEST_CHOICES.map((km) => {
            const checked = km === thresholdKm
            return (
              <button
                key={km ?? 'never'}
                type="button"
                role="menuitemradio"
                aria-checked={checked}
                className={item}
                onClick={() => { setOpen(false); onThreshold(km) }}
              >
                <Check size={14} className={checked ? 'text-accent' : 'invisible'} />
                {km === null ? t('stages.suggestNever') : t('stages.suggestKm', { km })}
              </button>
            )
          })}
          <div className="my-1 border-t border-border" role="separator" />
          <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); onDismiss() }}>
            <X size={14} className="text-text-muted" />
            {t('stages.suggestDismiss')}
          </button>
        </div>
      )}
    </div>
  )
}

function DayCard({ leg, total, overnight, onOvernight, onDeparture, fitBusy, onFit }: {
  leg: StageLeg
  total: number
  /** Name of the stop this day ends at; null on the last day */
  overnight: string | null
  onOvernight: (name: string) => void
  onDeparture: (clock: string) => void
  fitBusy: boolean
  onFit: () => void
}) {
  const { t } = useTranslation()
  const n = leg.index + 1
  const route = [leg.fromName, leg.toName].filter(Boolean).join(' → ')
  // A file without altitude: "+—", never "+0 m"
  const hasGain = useRouteStore((s) => hasGainData(s.elevationData))

  return (
    <li data-testid="stage-day" className="rounded-lg bg-bg-main border border-border px-2.5 py-2">
      <div className="flex items-center gap-2">
        <span className="text-[12px] font-bold text-text-main">{t('stages.dayOf', { n, total })}</span>
        {route && <span className="min-w-0 truncate text-[11px] text-text-muted">{route}</span>}
        <button
          type="button"
          onClick={onFit}
          disabled={fitBusy}
          title={t('stages.fitDay', { n })}
          aria-label={t('stages.fitDay', { n })}
          className="ml-auto shrink-0 h-11 sm:h-7 px-2 flex items-center justify-center gap-1 rounded-md text-[11px] font-semibold text-text-muted hover:text-accent disabled:opacity-60"
        >
          {fitBusy ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
          {t('export.fit')}
        </button>
        <button
          type="button"
          onClick={() => openRoadbook(n)}
          title={t('stages.roadbook', { n })}
          aria-label={t('stages.roadbook', { n })}
          className="shrink-0 w-11 h-11 sm:w-7 sm:h-7 flex items-center justify-center rounded-md text-text-muted hover:text-accent"
        >
          <Printer size={13} />
        </button>
      </div>
      <div data-testid="stage-stats" className="font-mono-data text-[12px] text-text-main flex flex-wrap gap-x-2.5">
        <span className="whitespace-nowrap">{km1(leg.distance)} km</span>
        <span data-testid="stage-gain" className="text-accent whitespace-nowrap">{hasGain ? `+${leg.gain} m` : 'D+ —'}</span>
        {leg.ridingSeconds !== null && <span>{formatElapsed(leg.ridingSeconds)}</span>}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-text-muted">
        {leg.startSplitIndex === null
          ? <span title={t('stages.departureDay1')}>{t('stages.start')} {formatDayClock(leg.departure)}</span>
          : (
            <label className="flex items-center gap-1">
              {t('stages.start')} {leg.departure.toLocaleDateString([], { weekday: 'short' })}
              <input
                type="time"
                value={clockValue(leg.departure)}
                onChange={(e) => { if (isClockValue(e.target.value)) onDeparture(e.target.value) }}
                aria-label={t('stages.departureOf', { n })}
                className={`min-h-9 sm:min-h-7 px-1 rounded-md border bg-bg-card text-[11px] text-text-main ${leg.hasOwnDeparture ? 'border-accent/60' : 'border-border'}`}
              />
            </label>
          )}
        {leg.arrival && <span>→ {t('stages.arrival', { time: formatClock(leg.arrival) })}</span>}
      </div>
      {overnight !== null && (
        <input
          type="text"
          value={overnight}
          maxLength={STAGE_NAME_MAX_LENGTH}
          onChange={(e) => onOvernight(e.target.value)}
          placeholder={t('stages.overnightPlaceholder')}
          aria-label={t('stages.overnight', { n })}
          className="mt-1.5 w-full min-h-9 sm:min-h-7 px-2 rounded-md border border-border bg-bg-card text-[11.5px] text-text-main outline-none focus:border-accent/60"
        />
      )}
    </li>
  )
}
