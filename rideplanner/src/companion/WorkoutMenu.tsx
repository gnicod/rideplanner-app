import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Clock3 } from 'lucide-react'
import { WorkoutProfile } from '../components/indoor/WorkoutProfile'
import { CARD, FIELD, SEGMENT, SEGMENT_TRACK } from '../components/ui/styles'
import { INTENSITIES, matchingSessions, SESSIONS, type Intensity } from '../lib/indoor/ride-workouts'
import type { WorkoutLaunch } from './protocol'

const durations = [...new Set(Object.values(SESSIONS).map(s => s.minutes))].sort((a, b) => a - b)

export function WorkoutMenu({ worlds, enabled, launch }: {
  worlds: { title: string; index: number }[]
  enabled: boolean
  launch(index: number, workout: WorkoutLaunch): void
}) {
  const { t } = useTranslation()
  const [minutes, setMinutes] = useState(0)
  const [level, setLevel] = useState<Intensity | 'all'>('all')
  const [world, setWorld] = useState(worlds[0].index)
  const [mode, setMode] = useState<WorkoutLaunch['mode']>('group')
  const matches = matchingSessions(minutes, level)
  return <>
    <div className="grid grid-cols-2 gap-3 text-sm text-text-muted">
      <label>Duration
        <select className={FIELD + ' mt-1'} value={minutes} onChange={e => setMinutes(Number(e.target.value))}>
          <option value={0}>Any length</option>
          {durations.map(n => <option key={n} value={n}>{n} min</option>)}
        </select>
      </label>
      <label>Intensity
        <select className={FIELD + ' mt-1'} value={level} onChange={e => setLevel(e.target.value as typeof level)}>
          <option value="all">All efforts</option>
          {INTENSITIES.map(i => <option key={i} value={i}>{i[0].toUpperCase() + i.slice(1)}</option>)}
        </select>
      </label>
      <label className="col-span-2">Ride in
        <select className={FIELD + ' mt-1'} value={world} onChange={e => setWorld(Number(e.target.value))}>
          {worlds.map(w => <option key={w.index} value={w.index}>{w.title}</option>)}
        </select>
      </label>
    </div>
    <div role="group" aria-label="Workout mode" className={SEGMENT_TRACK + ' flex'}>
      {(['group', 'pacer', 'erg'] as const).map(m => <button key={m} className={SEGMENT + ' flex-1 text-sm'}
        aria-pressed={mode === m} onClick={() => setMode(m)}>{m === 'erg' ? 'ERG' : m === 'group' ? 'Group' : 'Pacer'}</button>)}
    </div>
    <p role="status" className="text-sm text-text-muted">{!enabled ? 'Set your FTP in your Ride profile on the PC to load workouts.'
      : mode === 'erg' ? 'Connect a controllable trainer on your PC for ERG.' : t('indoor.' + mode + 'How')}</p>
    {!matches.length && <p>No workouts match. Try another duration or intensity.</p>}
    {matches.map(session => {
      const plan = SESSIONS[session]
      return <button key={session} disabled={!enabled} onClick={() => launch(world, { session, mode })}
        className={CARD + ' grid min-w-0 gap-2 p-4 text-left enabled:hover:border-accent focus-visible:outline-accent'}>
        <span className="font-display text-[23px] font-bold leading-tight">{t('indoor.sessions.' + session)}</span>
        <WorkoutProfile thumbnail steps={plan.steps} className="h-14" />
        <span className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="inline-flex items-center gap-1.5 text-text-muted"><Clock3 size={14} />{plan.minutes} min · Peak {plan.peak}% FTP</span>
          {enabled && <span className="inline-flex items-center gap-1 font-semibold text-accent">Load workout <ArrowRight size={16} /></span>}
        </span>
      </button>
    })}
  </>
}
