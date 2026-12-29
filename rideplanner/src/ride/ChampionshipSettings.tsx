import { readNation, saveNation } from '../lib/race/nationality'
import { nations } from '../lib/race/nationals'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FIELD } from '../components/ui/styles'
import { MAX_INTERVAL, readSchedule, saveSchedule, type ChampionshipSchedule } from '../lib/race/championship-schedule'
import { CARD, HINT } from './ride-ui'
import { nationName, worldWords } from './world-championship'
import { hrefFor } from './use-hash-route'

export function ChampionshipSettings() {
  const { i18n } = useTranslation()
  const w = worldWords(i18n.language)
  const [country, setCountry] = useState(readNation)
  const [error, setError] = useState(false)
  return <>
    <section className={CARD + ' mt-5 space-y-3 p-4'}>
      <h3 className="text-[15px] font-semibold">{w.profile}</h3>
      <label className="block text-sm">{w.nationality}
        <select className={FIELD + ' mt-1'} data-testid="rider-nationality" value={country} onChange={e => {
          const code = nations.find(c => c === e.target.value)
          if (code && saveNation(code)) { setCountry(code); setError(false) }
          else setError(true)
        }}>
          {nations.map(code => <option key={code} value={code}>{nationName(code,i18n.language)}</option>)}
        </select>
      </label>
      <p className={HINT}>{w.nationHint}</p>
      {error && <p role="alert">{w.failed}</p>}
    </section>
    <Schedule national />
    <Schedule national={false} />
  </>
}

function Schedule({ national }: { national: boolean }) {
  const { i18n } = useTranslation()
  const w = worldWords(i18n.language)
  const [schedule, setSchedule] = useState(() => readSchedule(national))
  const [error, setError] = useState(false)
  const { mode } = schedule
  const change = (next: ChampionshipSchedule) => {
    const saved = saveSchedule(next, national)
    setError(!saved)
    if (saved) setSchedule(next)
  }
  return <section className={CARD + ' mt-5 space-y-3 p-4'} data-testid={national ? 'national-settings' : 'championship-settings'}>
    <h3 className="text-[15px] font-semibold">{national ? w.national : w.title}</h3>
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
    <p className={HINT}>{mode === 'monthly' ? w.monthHint : mode === 'days' ? w.daysHint : national ? w.nationalHint : w.raceHint}</p>
    {error && <p role="alert">{w.failed}</p>}
    <a className="inline-flex min-h-11 items-center text-sm font-semibold text-accent" href={hrefFor({ name: 'home', page: 'races' })}>{w.view} →</a>
  </section>
}
