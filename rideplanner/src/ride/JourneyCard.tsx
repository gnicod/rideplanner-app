import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronDown, Flag } from 'lucide-react'
import { chapter, DREAMS, type Dream, type Journey } from '../lib/indoor/journeys'
import { OPEN_WORLDS } from '../../packages/terrae-worlds'
import { WORLD_TOURS } from './scenic-tours'
import { BUTTON_SECONDARY, CARD } from './ride-ui'

export function JourneyCard({ journey, date, update, choose, expanded }: {
  expanded?: boolean
  journey: Journey | null
  date: string
  update(value: Journey | null): boolean
  choose(id: string): void
}) {
  const { t } = useTranslation()
  const [dream, setDream] = useState<Dream>('fit')
  const [error, setError] = useState(false)
  const text = (key: string) => t('rideApp.journey.' + key)
  const state = journey && chapter(journey, date)
  const active = state && WORLD_TOURS.find(w => w.world === state.region)
  const save = (next: Journey | null) => {
    const ok = update(next)
    setError(!ok)
    return ok
  }
  return <details open={expanded} className={CARD + ' group/journey min-w-0 px-4 text-sm open:pb-4'} data-testid="journey">
    <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-3 font-semibold [&::-webkit-details-marker]:hidden">
      <Flag className="shrink-0 text-accent" size={18} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        {journey && state ? text(journey.dream) : t('rideApp.goals')}
        {state && <span className="ml-2 tabular-nums">{state.finished}/{state.weeks}</span>}
        {state && journey && <span className="mt-2 block font-normal text-text-muted">
          {state.complete ? text('complete') : state.recovery ? text('rest') : t('rideApp.journey.week', { n: state.done, target: journey.target })}
          {state.streak > 1 && ' · ' + t('rideApp.journey.streak', { n: state.streak })}
        </span>}
      </span>
      <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-text-muted group-open/journey:rotate-180" />
    </summary>
    {error && <p role="alert">{text('error')}</p>}
    {journey && <p className="mb-3 leading-relaxed">{text('help.' + journey.dream)}</p>}
    {!journey || !state || !active ? <form className="grid gap-3" onSubmit={event => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      const next = { dream, start: date, target: Number(data.get('target')), days: [], recovery: [],
        event: String(data.get('event') || '') || undefined }
      if (save(next)) choose('world-' + DREAMS[dream].regions[0])
    }}>
      <label>{text('goal')}
        <select className="mt-1 min-h-11 w-full rounded-lg bg-bg-sunken px-2" value={dream} onChange={e => setDream(e.target.value as Dream)}>
          {(Object.keys(DREAMS) as Dream[]).map(d => <option key={d} value={d}>{text(d)} · {DREAMS[d].weeks} {text('weeks')}</option>)}
        </select>
      </label>
      <p className="rounded-xl bg-accent-soft p-3 leading-relaxed" aria-live="polite" data-testid="journey-help">
        {text('help.' + dream)}
        <span className="mt-1 block text-text-muted">{DREAMS[dream].weeks} {text('weeks')} · {WORLD_TOURS.find(w => w.world === DREAMS[dream].regions[0])?.name}</span>
      </p>
      <label>{text('target')}
        <select className="ml-2 min-h-11 rounded-lg bg-bg-sunken px-3" name="target" defaultValue="3">
          {[1, 2, 3, 4, 5].map(n => <option key={n}>{n}</option>)}
        </select>
      </label>
      {dream === 'event' && <label>{t('rideApp.hub.event')}<input className="ml-2 min-h-11" type="date" name="event" min={date} required /></label>}
      <p className="leading-relaxed text-text-muted">{text('hint')}</p>
      <button className={BUTTON_SECONDARY}>{text('begin')}</button>
    </form> : <>
      <p className="mb-3 text-text-muted">{text('hint')}</p>
      {journey.event && <p>{t('rideApp.hub.event')} · {journey.event}</p>}
      <button type="button" className={BUTTON_SECONDARY + ' w-full'} onClick={() => choose(active.id)}>
        {text('train')} · {active.name}
      </button>
      <ol className="my-3 max-h-64 overflow-auto">
        {Array.from({ length: state.weeks }, (_, i) => {
          const regions = DREAMS[journey.dream].regions
          const tour = WORLD_TOURS.find(w => w.world === regions[i % regions.length])!
          const stages = tour.stages.filter(s => OPEN_WORLDS[tour.world].routes.some(route =>
            route.id === s.world?.route && !route.legs.some(leg => ['hidden', 'secret'].includes(leg.road))))
          const stage = i === state.weeks - 1 ? stages.find(s => s.world?.route === 'pass') ?? stages[0] : stages[i % stages.length]
          return <li key={i} aria-current={i === state.current && !state.complete ? 'step' : undefined}
            className="border-b border-border aria-[current=step]:text-accent">
            <a className="flex min-h-14 items-center gap-2 py-1" href={'#/route/' + stage.id}>
              {i < state.finished ? <Check size={16} /> : i + 1}
              <img src={'/ride/thumbs/' + tour.id + '.webp'} loading="lazy" alt="" className="h-10 w-14 rounded-lg object-cover" />
              <span>{i === state.weeks - 1 && text('final') + ' · '}{stage.name}</span>
            </a>
          </li>
        })}
      </ol>
      {!state.complete && state.done < journey.target && <button className="min-h-11 text-accent" onClick={() => save({
        ...journey, recovery: state.recovery ? journey.recovery.filter(w => w !== state.week) : [...journey.recovery, state.week],
      })}>{text(state.recovery ? 'resume' : 'pause')}</button>}
      <button className="block min-h-11 text-text-muted underline" onClick={() => {
        if (window.confirm(text('confirm'))) save(null)
      }}>{text('stop')}</button>
    </>}
  </details>
}
