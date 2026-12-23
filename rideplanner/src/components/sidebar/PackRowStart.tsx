import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Clock3, RotateCcw } from 'lucide-react'
import { useTeamPackStore, type TeamPackRow } from '../../store/team-pack-store'
import { clockOf, effectiveStart, startAtClock } from '../../lib/team-pack'
import { formatClock } from '../../lib/ride-eta'
import { stageWindow, usableStart } from '../../lib/pack-forecast'
import { useNow } from '../../hooks/use-forecast'
import { useRouteStore } from '../../store/route-store'
import { changeDeparture } from '../../hooks/use-ride-times'

/**
 * A pack row's start on /team: a "Start 11:00" chip that opens the phone's own time picker.
 * The file's time until someone types one ("from file"); a typed start reads "edited" in the
 * same slot and offers "Reset to file time". The row's ETAs, forecast, roadbook, soigneur
 * line and rider link all follow it (effectiveStart)
 */
export function PackRowStart({ row, finishAt, disabled }: {
  row: TeamPackRow
  /** The stage's finish from this start (still air), null to leave it out */
  finishAt: number | null
  disabled: boolean
}) {
  const { t } = useTranslation()
  const setStartOverride = useTeamPackStore((s) => s.setStartOverride)
  const inputRef = useRef<HTMLInputElement>(null)
  // A file time more than a day past (an organiser export time) is no start: "Set start", the
  // same rule as the roadbook ("No start set") and the Print all line (usableStart)
  const now = useNow()
  const start = usableStart(effectiveStart(row), now)
  // The row on the map follows at once: its roadbook, soigneur line and ETAs read the departure
  const setStart = (at: number | null) => {
    setStartOverride(row.id, at)
    const { shown } = useTeamPackStore.getState()
    const route = useRouteStore.getState()
    if (shown?.id !== row.id || shown.coordinates !== route.routeCoords) return
    const next = at ?? row.startTime
    if (next !== null && stageWindow(next, Date.now()) !== 'none') changeDeparture(new Date(next), () => route.addToast(t('wind.error'), 'error'))
    else route.setDepartureTime(null)
  }
  const edited = typeof row.startOverride === 'number'
  const openPicker = () => {
    const input = inputRef.current
    if (!input) return
    try {
      input.showPicker()
    } catch {
      // Older browsers: the field takes the keyboard instead
      input.focus()
    }
  }
  return (
    <div data-testid="team-pack-start" data-edited={edited || undefined} className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
      <span className="relative inline-flex">
        <button
          type="button"
          data-testid="team-pack-start-chip"
          onClick={openPicker}
          disabled={disabled}
          className={`min-h-11 px-2.5 inline-flex items-center gap-1 rounded-full border text-[12px] font-semibold tabular-nums whitespace-nowrap transition-colors disabled:opacity-50 ${
            edited ? 'border-accent/60 text-accent bg-accent/5' : 'border-border text-text-main hover:bg-bg-main'
          }`}
        >
          <Clock3 size={12} aria-hidden="true" />
          {start !== null ? t('teamPack.startChip', { time: formatClock(new Date(start)) }) : t('teamPack.setStart')}
        </button>
        {/* The native picker, under the chip: the chip opens it, a screen reader reaches it by its label */}
        <input
          ref={inputRef}
          type="time"
          tabIndex={-1}
          value={start !== null ? clockOf(start) : ''}
          disabled={disabled}
          onChange={(e) => {
            const at = startAtClock(row, e.target.value)
            if (at !== null) setStart(at)
          }}
          aria-label={t('teamPack.startLabel', { name: row.name })}
          className="absolute inset-0 w-full h-full opacity-0 pointer-events-none"
        />
      </span>
      {!edited && start !== null && (
        <span data-testid="team-pack-start-file" className="px-1.5 py-px rounded-full border border-border text-[10.5px] font-medium text-text-muted">
          {t('teamPack.fromFile')}
        </span>
      )}
      {/* Same slot as "from file": a typed start says so, here, on the print and in the link
          (a typed start more than a day past is no start: "Set start", no tag) */}
      {edited && start !== null && (
        <span data-testid="team-pack-start-edited" className="px-1.5 py-px rounded-full border border-accent/40 text-[10.5px] font-medium text-accent">
          {t('teamPack.edited')}
        </span>
      )}
      {edited && (
        <button
          type="button"
          data-testid="team-pack-start-reset"
          onClick={() => setStart(null)}
          disabled={disabled}
          className="min-h-11 pointer-fine:min-h-7 px-2 inline-flex items-center gap-1 rounded-lg text-[11.5px] font-semibold text-text-muted hover:bg-bg-main hover:text-text-main disabled:opacity-50 transition-colors"
        >
          <RotateCcw size={11} aria-hidden="true" />
          {row.startTime !== null ? t('teamPack.resetStart') : t('teamPack.clearStart')}
        </button>
      )}
      {finishAt !== null && (
        <span data-testid="team-pack-finish-eta" className="text-[11.5px] text-text-muted font-mono-data tabular-nums whitespace-nowrap">
          {t('teamPack.finishAt', { time: formatClock(new Date(finishAt)) })}
        </span>
      )}
    </div>
  )
}
