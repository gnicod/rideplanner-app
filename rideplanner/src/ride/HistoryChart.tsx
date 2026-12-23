import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { HistoryDay, Metric } from '../lib/indoor/training-history'
import { CARD } from './ride-ui'

const METRICS = ['form', 'ctl', 'atl', 'score'] as const
const STEP = 'grid size-11 shrink-0 place-items-center rounded-xl hover:bg-bg-sunken disabled:opacity-30'
const WIDTH = 540
const HEIGHT = 140
const PAD = 10

interface Props {
  days: HistoryDay[]
  index: number
  metric: Metric
  select(index: number): void
  setMetric(metric: Metric): void
}

export function HistoryChart({ days, index, select, metric, setMetric }: Props) {
  const { t, i18n } = useTranslation()
  const date = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' })
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 })
  const short = (day: HistoryDay) => date.format(new Date(day.date + 'T12:00:00'))
  const selected = days[index]
  const colour = metric === 'ctl' ? 'text-sky-300' : metric === 'atl' ? 'text-violet-300' : 'text-accent'
  const long = new Date(selected.date + 'T12:00:00').toLocaleDateString(i18n.language, {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  })
  const values = days.map(d => d[metric]).filter((v): v is number => v !== null)
  const domain = metric === 'form' || !values.length ? [0, ...values] : values
  const bottom = metric === 'score' ? 0 : Math.floor(Math.min(...domain))
  const top = metric === 'score' ? 100 : Math.max(bottom + 1, Math.ceil(Math.max(...domain)))
  const x = (n: number) => n * WIDTH / (days.length - 1)
  const y = (v: number) => PAD + (top - v) / (top - bottom) * (HEIGHT - PAD * 2)
  const path = days.map((d, n) => {
    const value = d[metric]
    if (value === null) return ''
    return (n > 0 && days[n - 1][metric] !== null ? 'L' : 'M') + x(n) + ',' + y(value)
  }).join(' ')
  return (
    <section className={CARD + ' min-w-0 p-3 sm:p-4'} data-testid="history-chart" aria-label={t('rideApp.history.load')}>
      <div className="flex items-center justify-between gap-1">
        <button type="button" className={STEP} disabled={index === 0} onClick={() => select(index - 1)}
          aria-label={t('rideApp.history.prevDay')}><ChevronLeft size={18} /></button>
        <time dateTime={selected.date} aria-live="polite" className="text-sm font-semibold">{long}</time>
        <button type="button" className={STEP} disabled={index === days.length - 1} onClick={() => select(index + 1)}
          aria-label={t('rideApp.history.nextDay')}><ChevronRight size={18} /></button>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-1.5 min-[440px]:grid-cols-4">
        {METRICS.map(key => (
          <button type="button" key={key} aria-pressed={metric === key} data-testid={'trend-' + key}
            onClick={() => setMetric(key)}
            className="rounded-xl border border-transparent bg-bg-sunken px-1 py-2 text-center aria-pressed:border-accent aria-pressed:bg-accent-soft">
            <span className="block text-xs text-text-muted">{t('rideApp.history.' + key)}</span>
            <span className="font-display text-2xl font-semibold tabular-nums">
              {selected[key] === null ? '—' : number.format(selected[key])}
            </span>
          </button>
        ))}
      </div>
      <div className="mt-5">
        {values.length ? <>
          <div className="flex gap-2">
            <div className="flex h-36 flex-col justify-between text-right text-xs tabular-nums text-text-muted" aria-hidden="true">
              <span>{number.format(top)}</span><span>{number.format(bottom)}</span>
            </div>
            <div className="min-w-0 flex-1 px-2">
              <div className="relative h-36 rounded-md focus-within:ring-2 focus-within:ring-accent">
                <svg aria-hidden="true" viewBox={'0 0 ' + WIDTH + ' ' + HEIGHT} preserveAspectRatio="none"
                  className={'size-full overflow-visible ' + colour}>
                  {[top, (top + bottom) / 2, bottom].map(v => (
                    <line key={v} x2={WIDTH} y1={y(v)} y2={y(v)} className="stroke-border" />
                  ))}
                  {bottom < 0 && top > 0 && <line x2={WIDTH} y1={y(0)} y2={y(0)} strokeDasharray="5 5" className="stroke-text-muted" />}
                  <path d={path} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                  <line x1={x(index)} x2={x(index)} y2={HEIGHT} stroke="currentColor" strokeDasharray="3 3" opacity=".7" />
                </svg>
                {days.map((d, n) => {
                  const value = d[metric]
                  return value !== null && <span key={d.date} aria-hidden="true"
                    style={{ left: 100 * n / (days.length - 1) + '%', top: y(value) / HEIGHT * 100 + '%' }}
                    className={'absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-current ' + colour + ' ' +
                      (n === index ? 'size-3 border-2 border-bg-card ring-1 ring-current' : days.length > 60 ? 'size-0' : 'size-1')} />
                })}
                <input type="range" min={0} max={days.length - 1} value={index} aria-label={t('rideApp.history.day')}
                  aria-valuetext={long + ' · ' + (selected[metric] === null ? t('rideApp.history.noValue') : number.format(selected[metric]))}
                  onChange={event => select(event.target.valueAsNumber)}
                  className="absolute inset-y-0 -left-2 h-full w-[calc(100%+1rem)] cursor-pointer opacity-0" />
              </div>
              <div className="mt-1 flex justify-between text-xs text-text-muted">
                <span>{short(days[0])}</span><span>{short(days.at(-1)!)}</span>
              </div>
            </div>
          </div>
        </> : <p className="py-4 text-center text-sm text-text-muted">{t('rideApp.history.noValues')}</p>}
        <p className="mt-3 text-xs leading-relaxed text-text-muted">{t('rideApp.history.about.' + metric)}</p>
      </div>
    </section>
  )
}
