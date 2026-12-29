import { nationalChampionships, nations } from '../lib/race/nationals'
import { NATIONALITIES, type NationalityCode } from '../lib/race/season-roster'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { accountFinishes, readSchedule } from '../lib/race/championship-schedule'
import { championships, worldTitle } from '../lib/race/championships'
import { localRaces, type LocalRace } from '../lib/race/race-local'
import { hrefFor } from './use-hash-route'
import { nationName, worldEvent, worldWords } from './world-championship'
import { BUTTON_PRIMARY, CARD, H2 } from './ride-ui'
import { RAINBOW, NATIONAL_KITS } from '../../packages/terrae-cycling/jerseys'

type Titles = ReturnType<typeof championships> & { nationals: ReturnType<typeof nationalChampionships> }
export function useTitles() {
  const [state, set] = useState<Titles>()
  useEffect(() => {
    let live = true
    let timer: number | undefined
    const refresh = () => void localRaces().then(r => {
      if (!live) return
      const next = championships(r, readSchedule(), Date.now(), accountFinishes())
      const nationals = nationalChampionships(r)
      set({ ...next, nationals })
      window.clearTimeout(timer)
      const opening = Math.min(next.opensAt?.getTime() ?? Infinity, nationals.opensAt?.getTime() ?? Infinity)
      if (Number.isFinite(opening)) {
        const delay = Math.min(86400000, opening - Date.now())
        timer = window.setTimeout(refresh, Math.max(1, delay))
      }
    })
    refresh()
    window.addEventListener('championship-restored', refresh)
    window.addEventListener('storage', refresh)
    window.addEventListener('nationality-changed', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      live = false
      window.clearTimeout(timer)
      window.removeEventListener('storage', refresh)
      window.removeEventListener('nationality-changed', refresh)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('championship-restored', refresh)
    }
  }, [])
  return state
}

export function Rainbow({ size = 28, nation }: { size?: number; nation?: NationalityCode }) {
  const colours = nation ? NATIONAL_KITS[nation].slice(1) : RAINBOW
  const height = 15 / colours.length
  return <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="inline-block shrink-0 align-middle">
    <path d="M22 5Q32 17 42 5L54 10L63 27L51 34L48 29V59H16V29L13 34L1 27L10 10Z" fill={nation ? NATIONAL_KITS[nation][0] : '#fafafa'} stroke="#85919b" strokeWidth="1.5" />
    {nation === 'CH' ? <path d="M29 20h6v7h7v6h-7v7h-6v-7h-7v-6h7z" fill="#fff"/> : colours.map((fill,i) => <rect key={i} x="16" y={24+i*height} width="32" height={height+.1} fill={fill}/>)}
    <path d="M32 11V58" stroke="#19212a" opacity=".14"/>
  </svg>
}

export function WorldsPanel({ availableOnly = false }: { availableOnly?: boolean }) {
  const state = useTitles()
  if (!state) return null
  return <>
    <SeriesPanel state={{ ...state.nationals, titles: state.nationals.allTitles }} availableOnly={availableOnly} />
    <SeriesPanel state={state} availableOnly={availableOnly} />
  </>
}

function SeriesPanel({ state, availableOnly }: { state: ReturnType<typeof championships>; availableOnly: boolean }) {
  const { t,i18n } = useTranslation()
  if (availableOnly && !state.eligible && !state.active) return null
  const nation = state.next.nation
  const w = worldWords(i18n.language)
  const { next, remaining, active, titles, opensAt, schedule } = state
  const event = worldEvent(next,i18n.language)
  return <section className={CARD + ' flex flex-wrap items-center gap-4 p-4 ' + (availableOnly ? 'mb-4' : 'mt-4')} data-testid={nation ? 'national-championships' : 'world-championships'}>
    <Rainbow size={58} nation={nation}/>
    <div className="grow">
      <h2 className={H2}>{nation ? w.national : w.title}</h2>
      {nation && <div className="text-sm font-semibold">{nationName(nation,i18n.language)}</div>}
      {(['itt','road'] as const).map(d => {
        const c = titles.find(x => x.discipline === d && x.nation === nation)
        return <div key={d} className="mt-1 text-sm text-text-muted">{w[d]} · {c ?
          <a className="font-semibold text-text-main hover:underline" href={hrefFor({ name: 'ucrRider', id: c.winner })}>
            {c.winner === 'user' ? t('raceMode.you') : c.name} ×{titles.filter(x => x.nation === nation && x.discipline === d && x.winner === c.winner).length}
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
  const wins = state && [...state.titles, ...state.nationals.allTitles].filter(t => t.winner === id)
  if (!wins?.length) return null
  const w = worldWords(i18n.language)
  return <div className="max-h-48 space-y-2 overflow-auto p-3 text-sm" data-testid="champion-history">
    {wins.map(t => <div key={t.raceId} className="flex items-center gap-3">
      <Rainbow size={40} nation={t.nation}/>
      <div><strong>{t.nation ? w.champion + ' · ' + NATIONALITIES[t.nation].flag : w.win}</strong>
        <div>{w[t.discipline]} · {t.year} #{t.edition}</div>
      </div>
    </div>)}
  </div>
}

export function NationalHonours() {
  const state = useTitles()
  const { t, i18n } = useTranslation()
  if (!state) return null
  const w = worldWords(i18n.language)
  const { allTitles, home } = state.nationals
  return <details className={CARD + ' mt-4 p-4'} data-testid="national-honours">
    <summary className="cursor-pointer font-semibold">{w.champions}</summary>
    <p className="my-3 text-sm text-text-muted">{w.simulated}</p>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {[home, ...nations.filter(n => n !== home)].map(nation =>
        <div key={nation} className="min-w-0 border-t border-border-strong pt-2 text-sm">
          <div className="flex items-center gap-1 font-semibold"><Rainbow nation={nation}/>{nationName(nation,i18n.language)}</div>
          {(['road','itt'] as const).map(d => {
            const result = allTitles.find(t => t.nation === nation && t.discipline === d)
            return <div key={d} className="mt-1">
              <div className="text-xs text-text-muted">{w[d]}</div>
              {result ? <a className="hover:underline" href={hrefFor({ name: 'ucrRider', id: result.winner })}>
                {result.winner === 'user' ? t('raceMode.you') : result.name}
              </a> : w.open}
            </div>
          })}
        </div>)}
    </div>
  </details>
}

export function WorldsPodium({ race }: { race: LocalRace }) {
  const { t,i18n } = useTranslation()
  const title = worldTitle(race)
  if (!title) return null
  const w = worldWords(i18n.language)
  return <section className={CARD + ' mt-4 p-4 text-center'} data-testid={title.nation ? 'national-podium' : 'world-podium'}>
    <Rainbow size={72} nation={title.nation}/>
    <h2 className={H2}>{title.nation ? w.champion + ' · ' + NATIONALITIES[title.nation].flag : w.win} · {w[title.discipline]}</h2>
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
