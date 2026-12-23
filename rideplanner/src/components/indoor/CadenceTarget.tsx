import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cadenceCue, cadenceLabel, validCadence, type CadenceRange } from '../../lib/indoor/cadence-target'
import type { WorkoutPick } from '../../lib/indoor/erg-selection'

export function CadenceEditor({ pick, onPick }: { pick: WorkoutPick; onPick(pick: WorkoutPick): void }) {
  const { t } = useTranslation()
  const details = useRef<HTMLDetailsElement>(null)
  const prescribed = pick.workout.steps.map(step => step.cadence).filter(validCadence)
  const labels = [...new Set(prescribed.map(cadenceLabel))]
  const initial = pick.cadence ?? prescribed[0] ?? { low: 80, high: 90 }
  const [low, setLow] = useState(String(initial.low))
  const [high, setHigh] = useState(String(initial.high))
  const range = { low: Number(low), high: Number(high) }
  const valid = validCadence(range)
  function apply(cadence?: CadenceRange) {
    onPick({ ...pick, cadence })
    if (details.current) details.current.open = false
  }
  return (
    <details ref={details} className="mt-2 border-y border-white/10 text-sm" data-testid="cadence-editor">
      <summary className="cursor-pointer py-3 font-semibold">{t('indoor.rpmGoal.title')}
        <span className="float-right text-accent">{pick.cadence ? cadenceLabel(pick.cadence)
          : labels.length ? t('indoor.rpmGoal.byStep') : t('indoor.rpmGoal.optional')}</span>
      </summary>
      {labels.length > 0 && <p className="mb-2">{t('indoor.rpmGoal.byStep')} · {labels.join(' / ')}</p>}
      <p className="text-text-muted">{t('indoor.rpmGoal.hint')}</p>
      <div className="my-3 grid grid-cols-2 gap-3">
        {(['low', 'high'] as const).map(field => (
          <label key={field}>{t('indoor.rpmGoal.' + field)}
            <input type="number" inputMode="numeric" min={1} max={250} step={1}
              className="mt-1 block min-h-11 w-full rounded-lg border border-white/20 bg-black/20 px-3 text-base"
              value={field === 'low' ? low : high}
              onChange={event => (field === 'low' ? setLow : setHigh)(event.target.value)} />
          </label>
        ))}
      </div>
      {!valid && <p role="alert" className="mb-2 text-amber-300">{t('indoor.rpmGoal.invalid')}</p>}
      <button type="button" disabled={!valid} className="mb-2 min-h-11 w-full rounded-lg bg-accent font-bold text-accent-foreground disabled:opacity-40"
        onClick={() => apply(range)}>{t('indoor.rpmGoal.apply')}</button>
      {pick.cadence && <button type="button" className="min-h-11 w-full underline" onClick={() => apply()}>{t('indoor.rpmGoal.reset')}</button>}
    </details>
  )
}

// Remount on each direction change so brief excursions never trigger coaching.
function CadenceHint({ cue }: { cue: NonNullable<ReturnType<typeof cadenceCue>> }) {
  const { t } = useTranslation()
  const [visible, setVisible] = useState(cue === 'onTarget')
  useEffect(() => {
    if (cue === 'onTarget') return
    const id = window.setTimeout(() => setVisible(true), 2000)
    return () => window.clearTimeout(id)
  }, [cue])
  return visible ? <span role="status" data-testid="cadence-cue" className={cue === 'onTarget' ? 'text-[#d9ff67]' : 'text-amber-300'}>
    {t('indoor.rpmGoal.' + cue)}
  </span> : null
}

export function CadenceGuide({ range, rpm, showReading = true }: { range: CadenceRange; rpm?: number; showReading?: boolean }) {
  const { t } = useTranslation()
  const cue = cadenceCue(range, rpm)
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 rounded-xl border border-[#d9ff67]/40 bg-[#1f3a34] px-3 py-1.5 font-bold tabular-nums">
      <div>
        <span className="block text-xs font-medium text-white/80">{t('indoor.rpmGoal.title')}</span>
        <strong className="block text-2xl leading-tight text-[#d9ff67]">{cadenceLabel(range)}</strong>
      </div>
      {cue && rpm != null && <div className="text-right leading-tight">
        {showReading && <span className="block text-lg leading-tight">{Math.round(rpm)} rpm</span>}
        <CadenceHint key={cue} cue={cue} />
      </div>}
    </div>
  )
}
