import { savePreference } from '../lib/progress-events'
import { scopedKey } from '../lib/access'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronDown, Flag } from 'lucide-react'
import { compiledWorld, type CompiledWorld } from '../../packages/terrae-worlds'
import { dailyRide, GHOST_OPTION, ghostEnabled, journeys, stagePercent } from '../lib/free-ride/expeditions'
import { jerseyColours, passport, passportStorage } from '../lib/free-ride/passport'
import type { Exploration } from '../lib/free-ride/world-exploration'
import { WORLD_TOURS } from './scenic-tours'
import { hrefFor } from './use-hash-route'

export function Postmark({ world, index, viewpoint }: { world: string; index: number; viewpoint?: boolean }) {
  const { body, band } = jerseyColours(world)
  const coastal = ['catalunya', 'atlantic', 'asturias', 'canaries', 'bali', 'norway', 'newzealand', 'sweden', 'egypt'].includes(world)
  const hill = viewpoint || ['alps', 'dolomites', 'rockies', 'peru', 'patagonia', 'pyrenees', 'scotland', 'jordan'].includes(world)
  return <svg viewBox="0 0 48 48" width="38" height="38" aria-hidden="true" className="shrink-0">
    <circle cx="24" cy="24" r="22" fill="#faf2d5" stroke={body} strokeWidth="2" strokeDasharray="2 1" />
    <circle cx="24" cy="24" r="18" fill={body} />
    <circle cx={15 + index * 7 % 17} cy="16" r="5" fill={band} />
    {hill ? <>
      <path d="M7 29 18 17 22 22 29 11 41 29Z" fill="#faf2d5" />
      <path d="m18 17 4 5-6 7h-5zm11-6 8 18h-7l-4-7 4-2z" fill="#25495a" />
    </> : coastal ? <>
      <path d="M25 10v17H12zm2 5 10 12H27zM10 29h28l-5 4H15Z" fill="#faf2d5" />
    </> : <path fill="#faf2d5" d="m17 14 6 10h-3l5 8H9l5-8h-3zm13-4 7 12h-4l6 10H23l5-10h-4Z" />}
    <path d="M14 35q5-2 10 0t10 0" fill="none" stroke="#faf2d5" strokeWidth="2"/>
  </svg>
}

function Expedition({ id }: { id: string }) {
  const { t } = useTranslation()
  const trip = useMemo(() => {
    const group = journeys.find(g => g.includes(id)) ?? []
    return group.map(region => {
      const w = compiledWorld(region)
      const route = region === 'catalunya' ? 'coll' : 'pass'
      const stage = WORLD_TOURS.find(item => item.world === region)!.stages.find(s => s.world?.route === route)!
      const percent = stagePercent(w, route, passport(w, passportStorage()).roads)
      return { title: w.def.title, stage, percent }
    })
  }, [id])
  const finished = trip.filter(day => day.percent === 100).length
  return <div className="px-3 pb-2">
    <p className="pb-2 text-xs leading-relaxed text-text-muted">{t('rideApp.expeditionHint', { n: finished, total: trip.length })}</p>
    {trip.map(({ title, stage, percent }, i) => <a key={stage.id} href={hrefFor({ name: 'route', id: stage.id })}
      className="flex min-h-14 items-center gap-3 border-t border-border py-2 text-sm hover:text-accent">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-bg-card font-bold text-accent">{percent === 100 ? <Check size={16}/> : i + 1}</span>
      <span className="min-w-0 flex-1"><strong>{title}</strong><span className="block text-xs text-text-muted">{stage.name}</span></span>
      <span className="text-right text-xs tabular-nums">{stage.km.toFixed(1)} km<span className="block text-accent">{percent}%</span></span>
    </a>)}
  </div>
}

export function AdventureBook({ world, progress, optional }: { world: CompiledWorld; progress: Exploration; optional?: boolean }) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const route = dailyRide(world, progress, new Date())
  const stage = WORLD_TOURS.find(item => item.world === world.def.id)?.stages.find(s => s.world?.route === route)
  return <div className="mx-3 mt-3 rounded-xl bg-bg-sunken text-sm" data-testid="adventure">
    {stage && <a className="flex min-h-14 flex-wrap items-center justify-between gap-2 px-4 py-2 hover:text-accent" href={hrefFor({ name: 'route', id: stage.id })}>
      <span className="text-text-muted">{t(optional ? 'rideApp.optionalStage' : 'rideApp.dailyStage')}</span>
      <strong>{stage.name} · {stage.km.toFixed(1)} km</strong>
    </a>}
    <details className="group border-t border-border" open={expanded} onToggle={e => setExpanded(e.currentTarget.open)}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 font-bold">
        <Flag size={16} className="text-accent" />{t('rideApp.expedition')}
        <ChevronDown size={16} className="ml-auto group-open:rotate-180" />
      </summary>
      {expanded && <Expedition id={world.def.id} />}
    </details>
  </div>
}

export function SummitGhost() {
  const { t } = useTranslation()
  const [on, setOn] = useState(() => ghostEnabled(passportStorage()))
  const [error, setError] = useState(false)
  return <>
    <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
      <input type="checkbox" className="size-4 accent-accent" checked={on} onChange={() => {
        try {
          const storage = passportStorage()
          if (!storage) throw new Error('Storage unavailable')
          savePreference(storage, scopedKey(GHOST_OPTION), on ? 'off' : 'on')
          setOn(!on)
          setError(false)
        } catch { setError(true) }
      }}/>
      {t('rideApp.summitGhost')}
    </label>
    {error && <p role="alert">{t('rideApp.ghostError')}</p>}
  </>
}
