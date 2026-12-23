import { savePreference } from '../lib/progress-events'
import { useMemo, useState } from 'react'
import { ROAD_REPLAY, replayEnabled } from '../lib/free-ride/road-replay'
import { LandmarkAlbum } from './LandmarkAlbum'
import { SummitGhost } from './AdventureBook'
import { Award, Check, ChevronDown, Mountain } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DEVICE, scopedKey } from '../lib/access'
import { useAuth } from '../hooks/use-auth'
import { clock } from '../lib/indoor/ghosts'
import { regionProgress, summits } from '../lib/free-ride/region-progress'
import { passportStorage } from '../lib/free-ride/passport'
import type { Exploration } from '../lib/free-ride/world-exploration'
import type { CompiledWorld } from '../../packages/terrae-worlds'

export function RegionProgress({ world, progress }: { world: CompiledWorld; progress: Exploration }) {
  const { t, i18n } = useTranslation()
  const [replay,setReplay]=useState(()=>replayEnabled(passportStorage()))
  const [error,setError]=useState(false)
  const { user, isLoading } = useAuth()
  const { roads, percent, completed, goal, next, views, viewpoints, earned } = useMemo(
    () => regionProgress(world, progress), [world, progress])
  const bests = useMemo(() => isLoading ? [] : summits(passportStorage(), world.def.id, user?.sub ?? 'guest'),
    [world, user?.sub, isLoading])
  return (
    <section className="mb-3 rounded-xl border border-border bg-bg-card p-3 text-xs" data-testid="region-progress">
      {!isLoading && <LandmarkAlbum key={JSON.stringify([world.def.id,user?.sub])} world={world} owner={user?.sub ?? DEVICE} />}
      <div className="flex items-center gap-2">
        <Award size={18} className={earned ? 'text-amber-500' : 'text-text-muted'} />
        <strong className="flex-1 text-sm">{t(earned ? 'rideApp.regionEarned' : 'rideApp.regionGoal')}</strong>
        <span className="font-bold tabular-nums text-accent">{percent}%</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-bg-sunken" role="progressbar"
        aria-label={t('rideApp.roadProgress')} aria-valuenow={percent} aria-valuemax={100}>
        <div className="h-full rounded-full bg-accent" style={{ width: percent + '%' }} />
      </div>
      <p className="mt-2 text-text-muted">{t('rideApp.regionTarget', { n: Math.min(goal, completed), goal })}
        {viewpoints > 0 && ' · ' + t('rideApp.viewTarget', { n: views, goal: viewpoints })}</p>
      {next && <p className="mt-1 font-medium">{t('rideApp.nextRoad', { name: next.name,
        distance: next.left < 1000 ? Math.ceil(next.left) + ' m' : (next.left / 1000).toFixed(1) + ' km' })}</p>}
      <details className="group/roads mt-2 border-t border-border">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold [&::-webkit-details-marker]:hidden">
          {t('rideApp.roadProgress')} <span className="ml-auto tabular-nums">{completed} / {roads.length}</span>
          <ChevronDown size={15} className="group-open/roads:rotate-180" />
        </summary>
        <ul className="space-y-2 pb-2">
          {roads.map(r => <li key={r.id} className="flex items-center gap-2">
            <span className="flex-1">{r.name}</span>
            {r.complete && <Check size={14} className="text-accent" />}
            <span className="tabular-nums">{r.percent}%</span>
          </li>)}
        </ul>
      </details>
      <div className="border-t border-border pt-3">
        <h3 className="flex items-center gap-2 font-semibold"><Mountain size={15} />{t('rideApp.summitBook')}</h3>
        <SummitGhost />
        <label className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
          <input type="checkbox" className="size-4 accent-accent" checked={replay} onChange={()=>{
            try{
              const storage=passportStorage()
              if(!storage)throw new Error()
              savePreference(storage, scopedKey(ROAD_REPLAY),replay?'off':'on')
              setReplay(!replay)
              setError(false)
            }catch{setError(true)}
          }}/>
          {i18n.language.startsWith('fr')?'Enregistrer et rejouer mes temps sur 250 m en mode libre':i18n.language.startsWith('es')?'Guardar y repetir mis tramos de 250 m en modo libre':'Save and replay my 250 m splits in free rides'}
        </label>
        {error && <p role="alert">{t('rideApp.ghostError')}</p>}
        {!bests.length && <p className="mt-1 text-text-muted">{t('rideApp.summitHint')}</p>}
        {bests.map(b => <div key={b.key + b.trainer} className="mt-2 flex items-center gap-2">
          <div className="flex-1">
            <p className="font-medium">{b.name || t('world3d.climbRise', { m: Math.round(b.gain) })}</p>
            <p className="text-text-muted">{t(b.trainer ? 'rideApp.summitTrainer' : 'rideApp.summitPractice')} · +{Math.round(b.gain)} m</p>
          </div>
          <strong className="tabular-nums">{clock(b.time)}</strong>
        </div>)}
      </div>
    </section>
  )
}
