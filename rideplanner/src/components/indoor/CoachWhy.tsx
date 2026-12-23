import { useMemo, useState } from 'react'
import { ChevronDown, CircleHelp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Recommendation } from '../../lib/indoor/adaptive-coach'
import { formBand, formOf, workoutStats, ZONES } from '../../lib/indoor/coach-explain'
import type { Readiness, TrainingLoad } from '../../lib/indoor/intervals'
import type { CoachContext, IndoorWorkout } from '../../lib/indoor/workout'

const ZONE_COLOUR = { z1: 'bg-slate-400', z2: 'bg-sky-400', z3: 'bg-emerald-400', z4: 'bg-amber-400', z5: 'bg-rose-500' } as const
const IMPACT = { good: 'text-emerald-400', neutral: 'text-text-muted', bad: 'text-rose-400' } as const

export type CoachReadiness = (NonNullable<CoachContext['readiness']> & Partial<Pick<Readiness, 'ctl' | 'atl' | 'signals'>>) | null

/**
 * "Why this workout?": the rule that decided, the rider's numbers against it, and what the
 * session trains. Plain words first, the numbers beside them, so a rider learns to read them
 */
export function CoachWhy({ workout, advice, readiness, load, daily }: {
  workout: IndoorWorkout | null
  advice: Recommendation
  readiness?: CoachReadiness
  load?: TrainingLoad | null
  /** The daily pick's own sentence (the session chosen for the time you have), when there is one */
  daily?: string
}) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const stats = useMemo(() => (workout ? workoutStats(workout) : null), [workout])
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 0, signDisplay: 'exceptZero' })
  const plain = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 0 })
  const ctl = load?.ctl ?? readiness?.ctl ?? null
  const atl = load?.atl ?? readiness?.atl ?? null
  const form = formOf(ctl, atl, load?.form)
  const facts = advice.facts
  const score = readiness?.score ?? advice.score
  return (
    <div className="text-sm" data-testid="coach-why">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        className="inline-flex min-h-11 items-center gap-2 font-semibold text-accent">
        <CircleHelp size={17} aria-hidden="true" />
        {t(open ? 'indoor.coachWhy.close' : 'indoor.coachWhy.open')}
        <ChevronDown size={15} aria-hidden="true" className={open ? 'rotate-180' : ''} />
      </button>
      {open && <div className="mt-1 grid gap-4 rounded-xl border border-border bg-bg-sunken p-3 leading-relaxed" data-testid="coach-why-panel">
        <section>
          <h3 className="mb-1 font-semibold">{t('indoor.coachWhy.decision')}</h3>
          {daily && <p className="mb-1">{daily}</p>}
          <p>{t('indoor.coachWhy.rule.' + advice.reason, { min: facts?.hardMinutes ?? 10 })}</p>
        </section>

        <section>
          <h3 className="mb-2 font-semibold">{t('indoor.coachWhy.numbers')}</h3>
          {form !== null ? <div className="mb-2 rounded-lg bg-bg-card p-2">
            <p className="font-semibold tabular-nums">{t('indoor.coachWhy.form', { value: number.format(form) })}
              <span className="ml-1 font-normal text-text-muted">{t('indoor.coachWhy.formHelp')}</span></p>
            <p>{t('indoor.coachWhy.band.' + formBand(form))}</p>
            <FormScale form={form} />
            {ctl !== null && <p className="mt-1 text-text-muted tabular-nums">{t('indoor.coachWhy.ctl', { value: plain.format(ctl) })}</p>}
            {atl !== null && <p className="text-text-muted tabular-nums">{t('indoor.coachWhy.atl', { value: plain.format(atl) })}</p>}
          </div> : <p className="mb-2 text-text-muted">{t('indoor.coachWhy.noLoad')}</p>}
          <ul className="grid gap-1">
            {score != null && readiness?.verdict && <li className="tabular-nums">
              {t('indoor.coachWhy.readiness', { score, verdict: t('indoor.coachWhy.verdict.' + readiness.verdict) })}
            </li>}
            {readiness?.signals?.map(signal => <li key={signal.key} className="flex justify-between gap-2">
              <span>{t('indoor.coachWhy.signals.' + signal.key)}</span>
              <span className={IMPACT[signal.impact]}>{t('indoor.coachWhy.signal.' + signal.impact)}</span>
            </li>)}
            {facts && <li className="tabular-nums">{t('indoor.coachWhy.hardMinutes', { min: facts.hardMinutes })}</li>}
            {facts?.struggled && <li>{t('indoor.coachWhy.struggled')}</li>}
          </ul>
        </section>

        {stats && <section>
          <h3 className="mb-1 font-semibold">{t('indoor.coachWhy.workout')}</h3>
          <p className="tabular-nums">{t('indoor.coachWhy.stats', { min: stats.minutes, avg: stats.avgPct, peak: stats.peakPct })}</p>
          <p className="text-text-muted tabular-nums">{t('indoor.coachWhy.load', { if: stats.intensity.toFixed(2), tss: stats.tss })}</p>
          <p className="mt-2">{t('indoor.coachWhy.trains.' + stats.focus)}</p>
          <h4 className="mt-2 mb-1 text-xs font-semibold text-text-muted">{t('indoor.coachWhy.zones')}</h4>
          <ul className="grid gap-1">
            {ZONES.map(({ key }) => stats.zones[key] >= 0.5 && <li key={key} className="grid grid-cols-[7.5rem_1fr_3rem] items-center gap-2 text-xs">
              <span>{t('indoor.coachWhy.zone.' + key)}</span>
              <span className="h-2 overflow-hidden rounded-full bg-bg-card">
                <span className={'block h-full ' + ZONE_COLOUR[key]} style={{ width: `${(100 * stats.zones[key]) / stats.minutes}%` }} />
              </span>
              <span className="text-right tabular-nums">{Math.round(stats.zones[key])} min</span>
            </li>)}
          </ul>
        </section>}
      </div>}
    </div>
  )
}

/** Form on the usual −40…+25 scale with the bands the coach reads */
function FormScale({ form }: { form: number }) {
  const at = (v: number) => `${((Math.max(-40, Math.min(25, v)) + 40) / 65) * 100}%`
  return (
    <div className="relative mt-2 mb-1 h-2 rounded-full" aria-hidden="true"
      style={{ background: `linear-gradient(to right, #f43f5e 0 ${at(-30)}, #34d399 ${at(-30)} ${at(-10)}, #94a3b8 ${at(-10)} ${at(5)}, #38bdf8 ${at(5)} 100%)` }}>
      <span className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-bg-card bg-text-main" style={{ left: at(form) }} />
    </div>
  )
}
