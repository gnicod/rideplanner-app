import { useState } from 'react'
import { Activity, Play, ArrowRight, Bike, Flag, Monitor, Search, Trophy } from 'lucide-react'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, SEGMENT, SEGMENT_TRACK } from '../components/ui/styles'
import '../ride/ride-home.css'
import { WorkoutMenu } from './WorkoutMenu'
import type { Link, WorkoutLaunch } from './protocol'

const modes = [
  { id: 'race', label: 'Races', Icon: Trophy },
  { id: 'free', label: 'Free ride', Icon: Bike },
  { id: 'workout', label: 'Workouts', Icon: Activity },
  { id: 'stage', label: 'My races', Icon: Flag },
] as const
const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function RideMenu({ pc, launch }: {
  pc: NonNullable<Link['launchers']>[number]
  launch(index: number, workout?: WorkoutLaunch): void
}) {
  const [mode, setMode] = useState<typeof modes[number]['id']>('race')
  const [query, setQuery] = useState('')
  if (pc.phase === 'ready') return <section className={CARD + ' grid gap-4 p-4'}>
    <h2 className="font-display text-2xl font-bold">{pc.name}</h2>
    {pc.devices !== undefined ? <div className="grid gap-1 text-sm text-text-muted" role="status">
      <h3 className="font-semibold text-text">PC devices</h3>
      {pc.devices.split('\n').map(line => <p key={line} className={line.endsWith('· Connected') ? 'text-accent' : ''}>{line}</p>)}
    </div> : pc.choices.length === 1 && <p className="text-sm text-text-muted">Connect a power source on your PC for a live ride. ERG also needs trainer control. Simulation uses virtual power.</p>}
    {pc.choices.map((label, i) => <button key={i} className={i || /simulat/i.test(label) ? BUTTON_SECONDARY : BUTTON_PRIMARY} onClick={() => launch(i)}>{label}</button>)}
  </section>

  // Keep the original PC index through filtering and sorting.
  const entries = pc.choices.map((title, index) => ({
    title, index, card: pc.cards?.[index] ?? { kind: 'race', cover: 'alps', detail: '' },
  }))
  const today = entries.find(e => e.card.kind === 'today')
  const worlds = entries.filter(e => e.card.kind === 'free')
  const tabs = modes.filter(m => m.id === 'workout' ? pc.workouts && worlds.length : entries.some(e => e.card.kind === m.id))
  const seen = new Set<string>()
  const rows = entries.filter(e => e.card.kind === mode).map(e => {
    const repeat = seen.has(e.card.cover)
    seen.add(e.card.cover)
    return { ...e, repeat }
  }).sort((a, b) => Number(a.repeat) - Number(b.repeat))
    .filter(e => normalize(e.title + ' ' + e.card.cover).includes(normalize(query.trim())))
  const free = mode === 'free'
  return <section className="grid min-w-0 gap-3">
    <div className="flex items-center justify-between gap-2">
      <h1 className="font-display text-[34px] font-bold leading-tight">Ride on PC</h1>
      <span className="flex items-center gap-2 text-sm text-text-muted"><Monitor size={16} />{pc.name}</span>
    </div>
    {today && <button className={CARD + ' grid gap-1 border-accent/50 p-4 text-left focus-visible:outline-accent'}
      onClick={() => launch(today.index)}>
      <span className="flex items-center gap-2 text-sm font-semibold text-accent"><Activity size={16} />Today’s training plan</span>
      <span className="font-display text-[26px] font-bold leading-tight wrap-anywhere">{today.title}</span>
      <span className="text-sm text-text-muted">{today.card.detail}</span>
      <span className={BUTTON_PRIMARY + ' mt-2'}><Play size={16} fill="currentColor" />Start workout on PC</span>
    </button>}
    {tabs.length > 1 && <div className={SEGMENT_TRACK + ' flex'} role="group" aria-label="Ride type">
      {tabs.map(({ id, label, Icon }) => <button key={id} aria-pressed={mode === id}
        className={SEGMENT + ' flex flex-1 flex-col items-center justify-center gap-1 py-1 text-xs'}
        onClick={() => { setMode(id); setQuery('') }}><Icon size={16} />{label}</button>)}
    </div>}
    {mode === 'workout' ? <WorkoutMenu worlds={worlds} enabled={pc.workouts === 'enabled'} launch={launch} /> : <>
    <label className="flex min-h-11 items-center gap-2 rounded-xl border border-border bg-bg-card px-3 text-text-muted focus-within:border-accent">
      <Search size={17} />
      <input type="search" aria-label={free ? 'Search worlds' : 'Search races'} placeholder={free ? 'Search worlds' : 'Search races'}
        className="min-w-0 flex-1 bg-transparent text-base text-text-main outline-none placeholder:text-text-muted"
        value={query} onChange={e => setQuery(e.target.value)} />
    </label>
    {!rows.length && <p className="py-6 text-center text-text-muted">No matches. Try another name.</p>}
    {rows.map(({ title, index, card }) => <button key={index} onClick={() => launch(index)}
      className={CARD + ' group min-w-0 overflow-hidden text-left hover:border-accent focus-visible:outline-2 focus-visible:outline-accent'}>
      <img src={`/ride/thumbs/world-${card.cover}.webp`} loading="lazy" alt="" className="aspect-[2.4] w-full object-cover" />
      <span className="block p-4">
        <span className="block font-display text-[23px] font-bold leading-tight">{title}</span>
        <span className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-text-muted">{card.detail}</span>
          <span className="inline-flex items-center gap-1 font-semibold text-accent">
            {free ? 'Load world' : mode === 'stage' ? 'Load stage' : 'Load race'} <ArrowRight size={16} />
          </span>
        </span>
      </span>
    </button>)}
    </>}
  </section>
}
