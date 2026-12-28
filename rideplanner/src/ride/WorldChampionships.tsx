import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { accountFinishes, readSchedule } from '../lib/race/championship-schedule'
import { championships, worldTitle } from '../lib/race/championships'
import { localRaces, type LocalRace } from '../lib/race/race-local'
import { hrefFor } from './use-hash-route'
import { worldEvent, worldWords } from './world-championship'
import { BUTTON_PRIMARY, CARD, H2 } from './ride-ui'
import { RAINBOW } from '../../packages/terrae-cycling/jerseys'

export function useTitles() {
  const [state, set] = useState<ReturnType<typeof championships>>()
  useEffect(() => {
    let live = true
    let timer: number | undefined
    const refresh = () => void localRaces().then(r => {
      if (!live) return
      const next = championships(r, readSchedule(), Date.now(), accountFinishes())
      set(next)
      window.clearTimeout(timer)
      if (next.opensAt) {
        const delay = Math.min(86400000, next.opensAt.getTime() - Date.now())
        timer = window.setTimeout(refresh, Math.max(1, delay))
      }
    })
    refresh()
    window.addEventListener('championship-restored', refresh)
    window.addEventListener('storage', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      live = false
      window.clearTimeout(timer)
      window.removeEventListener('storage', refresh)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('championship-restored', refresh)
    }
  }, [])
  return state
}

export function Rainbow({ size = 28 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="inline-block shrink-0 align-middle">
    <path d="M22 5Q32 17 42 5L54 10L63 27L51 34L48 29V59H16V29L13 34L1 27L10 10Z" fill="#fafafa" stroke="#85919b" strokeWidth="1.5" />
    {RAINBOW.map((fill,i) => <rect key={fill} x="16" y={24+i*3.4} width="32" height="3.5" fill={fill}/>)}
    <path d="M32 11V58" stroke="#19212a" opacity=".14"/>
  </svg>
}

export function WorldsPanel({ availableOnly = false }: { availableOnly?: boolean }) {
  const state = useTitles()
  const { t,i18n } = useTranslation()
  if (!state || (availableOnly && !state.eligible && !state.active)) return null
  const w = worldWords(i18n.language)
  const { next, remaining, active, titles, opensAt, schedule } = state
  const event = worldEvent(next,i18n.language)
  return <section className={CARD + ' flex flex-wrap items-center gap-4 p-4 ' + (availableOnly ? 'mb-4' : 'mt-4')} data-testid="world-championships">
    <Rainbow size={58}/>
    <div className="grow">
      <h2 className={H2}>{w.title}</h2>
      {(['itt','road'] as const).map(d => {
        const c = state[d]
        return <div key={d} className="mt-1 text-sm text-text-muted">{w[d]} · {c ?
          <a className="font-semibold text-text-main hover:underline" href={hrefFor({ name: 'ucrRider', id: c.winner })}>
            {c.winner === 'user' ? t('raceMode.you') : c.name} ×{titles.filter(x => x.discipline === d && x.winner === c.winner).length}
          </a> : w.open}</div>
      })}
    </div>
    {opensAt ? <div className="text-sm text-text-muted">
      {w.opens} <strong className="text-text-main">{opensAt.toLocaleDateString(i18n.language, { dateStyle: 'medium' })}</strong>
    </div> : remaining > 0 ? <div className="min-w-48 grow text-sm sm:max-w-64">
      <div className="flex justify-between gap-3"><span>{w.left}</span><b>{remaining}</b></div>
      <div className="mt-2 h-2 overflow-hidden rounded-sm bg-border-strong">
        <div className="h-full bg-accent" style={{ width: ((schedule.races - remaining) / schedule.races * 100) + '%' }} />
      </div>
    </div> : <a className={BUTTON_PRIMARY + ' px-4'} href={hrefFor(active ? { name: 'race', id: active.clientId } : { name: 'raceNew', calendar: event.slug })}>
      {active ? w.resume : w.enter} · {w[next.discipline]} #{next.edition}
    </a>}
  </section>
}

export function TitleHistory({ id }: { id: string }) {
  const state = useTitles()
  const { i18n } = useTranslation()
  const wins = state?.titles.filter(t => t.winner === id)
  if (!wins?.length) return null
  const w = worldWords(i18n.language)
  return <div className="flex items-center gap-3 p-3 text-sm">
    <Rainbow size={42}/><div><strong>{w.win} ×{wins.length}</strong>
      {wins.map(t => <div key={t.raceId}>{w[t.discipline]} · {t.year} #{t.edition}</div>)}
    </div>
  </div>
}

export function WorldsPodium({ race }: { race: LocalRace }) {
  const { t,i18n } = useTranslation()
  const title = worldTitle(race)
  if (!title) return null
  const w = worldWords(i18n.language)
  return <section className={CARD + ' mt-4 p-4 text-center'} data-testid="world-podium">
    <Rainbow size={72}/>
    <h2 className={H2}>{w.win} · {w[title.discipline]}</h2>
    <div className="mx-auto mt-4 grid max-w-lg grid-cols-3 items-end gap-1">
      {[2,1,3].map(place => {
        const row = race.stageResults?.[0].rows.find(r => r.finished && r.position === place)
        const p = row && race.state.field.riders[row.id]
        return <div key={place}>{p && <>
          <span className="block text-xs text-text-muted">{p.teamCode}</span>
          <strong className="block break-words py-1 text-sm">{p.isUser ? t('raceMode.you') : p.name}</strong>
          <div className="rounded-t-lg bg-bg-sunken pt-2 font-display text-xl font-bold" style={{height: 96-place*20, borderTop: '4px solid '+['','#ecb327','#a4b2bf','#bc7946'][place]}}>{place}</div>
        </>}</div>
      })}
    </div>
  </section>
}
