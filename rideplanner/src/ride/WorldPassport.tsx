import { currentOwner, DEVICE } from '../lib/access'
import { useMemo, useState } from 'react'
import { Postmark } from './AdventureBook'
import { BookOpen, Check, ChevronDown, Compass, LockKeyhole, Mountain, Shirt } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { LandmarkSeal } from '../components/world3d/LandmarkSeal'
import { OPEN_WORLDS, compiledWorld, type CompiledWorld } from '../../packages/terrae-worlds'
import { passport, passportStorage, challenge, jerseyColours, equippedWorld, wearJersey } from '../lib/free-ride/passport'
import type { Exploration } from '../lib/free-ride/world-exploration'
import { EncounterStamp } from './LivingWorlds'
import { regionProgress } from '../lib/free-ride/region-progress'
import { RegionProgress } from './RegionProgress'
import { lastWorld } from './world-selection'

export function WorldPassport({world,progress,expanded=false,onEquip}:{
  world:CompiledWorld
  progress:Exploration
  expanded?:boolean
  onEquip?:()=>void
}) {
  const { t, i18n }=useTranslation()
  const [kit,setKit]=useState(()=>equippedWorld(passportStorage()))
  const [error,setError]=useState(false)
  const { km, stamps, earned:standard }=challenge(progress)
  const champion=regionProgress(world,progress).earned
  const earned=standard||champion
  const { visited, covered }=progress
  const { id, title, stops }=world.def
  const { body, band }=jerseyColours(id,champion)
  const wearing=kit===id
  const toggle=()=>{
    const choice=wearing ? null : id
    const saved=wearJersey(choice,passportStorage())
    setError(!saved)
    if(saved){setKit(choice);onEquip?.()}
  }
  const jersey = <>
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-bg-card p-3">
          <svg width="48" height="48" viewBox="0 0 64 64" aria-hidden="true">
            <path d="M22 6 11 11 2 28l10 6 5-7v31h30V27l5 7 10-6-9-17-11-5Q32 17 22 6Z" fill={body} stroke="#ffffff88" strokeWidth="1.6"/>
            <path fill={band} d="M17 33h30v8H17zM17 44h30v2H17zM3 26l11 6 2-4-11-6zM61 26l-11 6-2-4 11-6z"/>
            <path d="M32 13v44" stroke="#101c2644" strokeWidth="1.5"/>
          </svg>
          <div className="min-w-36 flex-1">
            <p className="text-sm font-bold">{t('rideApp.worldJersey',{world:title})}</p>
            <p className="mt-1 text-xs text-text-muted">{champion ? (i18n.language.startsWith('fr') ? 'Maillot de champion régional' : i18n.language.startsWith('es') ? 'Maillot de campeón regional' : 'Regional champion jersey') : earned?t('rideApp.unlocked'):t('rideApp.jerseyGoal',{km,stamps})}</p>
            {!earned && <div className="mt-2 flex gap-4 text-xs tabular-nums">
              <span>{Math.floor(covered/100)/10} / {km} km</span>
              <span>{t('rideApp.stampCount',{n:visited.size,goal:stamps})}</span>
            </div>}
          </div>
          <button type="button" disabled={!earned || !progress.savedLocally} aria-pressed={wearing} onClick={toggle}
            className="flex min-h-11 items-center gap-1.5 rounded-full bg-accent px-4 text-sm font-bold text-accent-foreground disabled:bg-bg-sunken disabled:text-text-muted">
            {wearing?<Check size={16} />:earned?<Shirt size={16} />:<LockKeyhole size={15}/>}
            {t(wearing?'rideApp.defaultKit':earned?'rideApp.wearKit':'rideApp.lockedKit')}
          </button>
        </div>
        {error && <p role="alert" className="mt-2 text-sm">{t('rideApp.kitError')}</p>}
  </>
  if (onEquip) return jersey
  const lane=world.roads.get('secret') ?? world.roads.get('hidden')
  return (
    <details className="group rounded-xl border border-border bg-bg-sunken/70" open={expanded || undefined}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm font-bold [&::-webkit-details-marker]:hidden">
        <BookOpen size={19} className="shrink-0 text-accent" />
        <span className="flex-1">{t('rideApp.passport')}</span>
        {earned && <Shirt aria-label={t('rideApp.unlocked')} size={19} className="text-accent" />}
        <span className="tabular-nums text-text-muted">{visited.size} / {stops.length}</span>
        <ChevronDown size={16} className="shrink-0 transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-border px-4 pb-4 pt-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <strong>{title}</strong>
          <span className="text-text-muted">{t(!progress.savedLocally ? 'rideApp.sessionOnly' : currentOwner() === DEVICE ? 'rideApp.localOnly' : 'rideApp.accountProgress')}</span>
        </div>
        <div className="my-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stops.map((stop,i)=>{
            const done=visited.has(stop.name)
            const secret=stop.secret && !done
            const Icon=secret ? LockKeyhole : stop.viewpoint ? Mountain : Compass
            return <div key={i} className={'flex min-h-14 items-center gap-2 rounded-lg border px-2 py-2 text-xs font-semibold '+
              (done?'border-accent/50 bg-accent-soft text-accent':'border-dashed border-border text-text-muted')}>
              {stop.stamp && !secret
                ? <LandmarkSeal stamp={stop.stamp} size={32} pending={!done} label={done ? t('rideApp.stamped') : undefined} />
                : done
                  ? <><Postmark world={id} index={i} viewpoint={stop.viewpoint}/><span className="sr-only">{t('rideApp.stamped')}</span></>
                  : <Icon size={16} className="shrink-0" />}
              {secret ? t('rideApp.secretStop') : stop.name}
            </div>
          })}
        </div>
        <EncounterStamp world={world} progress={progress} />
        <RegionProgress world={world} progress={progress} />
        {lane && stops.some(s=>s.secret && !visited.has(s.name)) &&
          <p className="mb-3 text-xs text-text-muted">{t('rideApp.secretHint',{road:lane.def.name})}</p>}
        {jersey}
        <p className="mt-3 text-xs text-text-muted">{t('rideApp.passportHint')}</p>
      </div>
    </details>
  )
}

export function GaragePassport({ onEquip }: { onEquip?: () => void } = {}) {
  const {t}=useTranslation()
  const [id,setId]=useState(()=>equippedWorld(passportStorage()) ?? lastWorld().world)
  const world=compiledWorld(id)
  const progress=useMemo(()=>passport(world,passportStorage()),[world])
  return <section className="space-y-3">
    <label className="flex flex-wrap items-center justify-between gap-2 font-bold">
      {t('rideApp.jerseyCollection')}
      <select className="max-w-full rounded-xl border border-border bg-bg-card p-3 text-sm" value={id} onChange={event=>setId(event.target.value)}>
        {Object.values(OPEN_WORLDS).map(w=><option key={w.id} value={w.id}>{w.title}</option>)}
      </select>
    </label>
    <WorldPassport key={id} expanded onEquip={onEquip} world={world} progress={progress}/>
  </section>
}
