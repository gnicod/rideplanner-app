import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Target } from 'lucide-react'
import { useTargets } from '../../store/target-store'
import { formatTarget, parseTargetInput, type TargetKind, type Targets } from '../../lib/target-check'
import { formatElapsed } from '../../lib/roadbook'
import { WEEK_TARGET_MAX } from '../../lib/week-target'

const FIELD = 'w-full h-8 px-2 bg-bg-main border border-border rounded-lg text-[12.5px] text-text-main tabular-nums outline-none focus:border-accent/50 aria-[invalid=true]:border-danger'
const LINK = 'min-h-7 font-semibold text-text-main underline underline-offset-2 hover:text-accent'

/** Hours as typed: "20", "20.5" (no unit, the field label carries it) */
const hoursText = (minutes: number | null) => (minutes === null ? '' : String(Math.round((minutes / 60) * 100) / 100))

/**
 * /team's week target: km, D+ and riding hours, each optional, set once and kept on this
 * device. Print all's stage list holds each week of the pack against it. A one-line
 * summary with Set / Edit; the three fields open below it. Blank Save clears a field
 */
export function WeekTargetEditor() {
  const { t, i18n } = useTranslation()
  const targets = useTargets((s) => s.weekTargets)
  const setWeekTargets = useTargets((s) => s.setWeekTargets)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState({ distance: '', gain: '', time: '' })
  const [invalid, setInvalid] = useState<TargetKind[]>([])
  const hintId = useId()
  const any = targets.distance !== null || targets.gain !== null || targets.time !== null

  const summary = [
    targets.distance !== null ? `${formatTarget('distance', targets.distance)} km` : null,
    targets.gain !== null ? `D+ ${targets.gain.toLocaleString(i18n.language)} m` : null,
    targets.time !== null ? formatElapsed(targets.time * 60) : null,
  ].filter(Boolean).join(' · ')

  const start = () => {
    setDraft({
      distance: targets.distance === null ? '' : String(targets.distance),
      gain: targets.gain === null ? '' : String(targets.gain),
      time: hoursText(targets.time),
    })
    setInvalid([])
    setOpen(true)
  }
  const save = () => {
    const next: Targets = { distance: null, gain: null, time: null }
    const bad: TargetKind[] = []
    for (const kind of ['distance', 'gain', 'time'] as const) {
      const v = parseTargetInput(kind, draft[kind], '', WEEK_TARGET_MAX)
      if (v === 'invalid') bad.push(kind)
      else next[kind] = v
    }
    setInvalid(bad)
    if (bad.length > 0) return
    setWeekTargets(next)
    setOpen(false)
  }
  const clear = () => {
    setWeekTargets({ distance: null, gain: null, time: null })
    setOpen(false)
  }

  const field = (kind: TargetKind, label: string, max: string) => (
    <label className="flex-1 min-w-0 flex flex-col gap-0.5 text-[11px] font-semibold text-text-muted">
      {label}
      <input
        type="text"
        inputMode="decimal"
        data-testid={`week-target-${kind}`}
        value={draft[kind]}
        onChange={(e) => {
          setDraft((d) => ({ ...d, [kind]: e.target.value }))
          setInvalid((bad) => bad.filter((k) => k !== kind))
        }}
        onKeyDown={(e) => { if (e.key === 'Enter') save() }}
        aria-invalid={invalid.includes(kind)}
        aria-describedby={hintId}
        className={FIELD}
      />
      {invalid.includes(kind) && <span role="alert" className="font-normal text-danger">{t('teamPack.weekTarget.invalid', { max })}</span>}
    </label>
  )

  return (
    <div data-testid="week-target" className="mt-2 text-[11.5px] text-text-muted leading-snug">
      <p className="flex flex-wrap items-center gap-x-1">
        <Target size={13} aria-hidden="true" className="shrink-0" />
        <span className="font-semibold text-text-main">{t('teamPack.weekTarget.label')}:</span>
        <span data-testid="week-target-summary" className="font-mono-data tabular-nums">{any ? summary : t('teamPack.weekTarget.none')}</span>
        {/* The separator and the action wrap as one */}
        {!open && (
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <span aria-hidden="true">·</span>
            <button type="button" data-testid="week-target-open" onClick={start} className={LINK}>
              {any ? t('teamPack.weekTarget.edit') : t('teamPack.weekTarget.set')}
            </button>
          </span>
        )}
      </p>
      {open && (
        <div data-testid="week-target-form" className="mt-1.5 p-2 rounded-lg border border-border bg-bg-card">
          <div className="flex gap-2">
            {field('distance', t('teamPack.weekTarget.km'), String(WEEK_TARGET_MAX.distance))}
            {field('gain', t('teamPack.weekTarget.gain'), WEEK_TARGET_MAX.gain.toLocaleString(i18n.language))}
            {field('time', t('teamPack.weekTarget.hours'), String(WEEK_TARGET_MAX.time / 60))}
          </div>
          <p id={hintId} className="mt-1.5 text-[11px]">{t('teamPack.weekTarget.hint')}</p>
          <div className="mt-1.5 flex items-center justify-end gap-3">
            {any && <button type="button" data-testid="week-target-clear" onClick={clear} className={LINK}>{t('teamPack.weekTarget.clear')}</button>}
            <button type="button" data-testid="week-target-cancel" onClick={() => setOpen(false)} className={LINK}>{t('teamPack.weekTarget.cancel')}</button>
            <button type="button" data-testid="week-target-save" onClick={save} className="min-h-8 px-3 rounded-lg bg-bg-inverse text-text-inverse text-[12px] font-bold hover:bg-bg-inverse/85">
              {t('teamPack.weekTarget.save')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
