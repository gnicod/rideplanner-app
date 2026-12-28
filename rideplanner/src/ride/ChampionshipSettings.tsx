import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FIELD } from '../components/ui/styles'
import { MAX_INTERVAL, readSchedule, saveSchedule, type ChampionshipSchedule } from '../lib/race/championship-schedule'
import { CARD, HINT } from './ride-ui'
import { worldWords } from './world-championship'
import { hrefFor } from './use-hash-route'

export function ChampionshipSettings() {
  const { i18n } = useTranslation()
  const w = worldWords(i18n.language)
  const [schedule, setSchedule] = useState(readSchedule)
  const [error, setError] = useState(false)
  const { mode } = schedule
  const change = (next: ChampionshipSchedule) => {
    const saved = saveSchedule(next)
    setError(!saved)
    if (saved) setSchedule(next)
  }
  return <section className={CARD + ' mt-5 space-y-3 p-4'} data-testid="championship-settings">
    <h3 className="text-[15px] font-semibold">{w.title}</h3>
    <div className="flex flex-wrap gap-3">
      <label className="min-w-40 grow text-sm">{w.frequency}
        <select className={FIELD + ' mt-1'} value={mode} onChange={e => change({ ...schedule, mode: e.target.value as ChampionshipSchedule['mode'] })}>
          <option value="races">{w.byRaces}</option>
          <option value="days">{w.byDays}</option>
          <option value="monthly">{w.monthly}</option>
        </select>
      </label>
      {mode !== 'monthly' && <label className="w-24 text-sm">{mode === 'races' ? w.races : w.days}
        <input key={mode} type="number" inputMode="numeric" min={mode === 'races' ? 0 : 1} max={MAX_INTERVAL}
          required className={FIELD + ' mt-1'} defaultValue={schedule[mode]}
          onChange={e => { if (e.target.validity.valid) change({ ...schedule, [mode]: e.target.valueAsNumber }) }}
          onBlur={e => { e.target.value = String(schedule[mode]) }} />
      </label>}
    </div>
    <p className={HINT}>{mode === 'monthly' ? w.monthHint : mode === 'days' ? w.daysHint : w.raceHint}</p>
    {error && <p role="alert">{w.failed}</p>}
    <a className="inline-flex min-h-11 items-center text-sm font-semibold text-accent" href={hrefFor({ name: 'home', page: 'races' })}>{w.view} →</a>
  </section>
}
