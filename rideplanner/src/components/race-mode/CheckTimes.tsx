import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Flag } from 'lucide-react'
import { clockText, type TTHud } from '../../lib/race/race-view'
import { ttClassification, ttProgress, type TTClassification } from '../../lib/race/tt-classification'

import './tt-board.css'

type Panel = TTClassification | 'spotlight'

function gap(seconds: number) {
  return '+' + (seconds > 0 && seconds < 1 ? seconds.toFixed(2) + ' s' : clockText(seconds))
}

export function TTBoard({ tt, tv = false, companion = false, field }: {
  tt: TTHud; tv?: boolean; companion?: boolean; field: number
}) {
  const { t } = useTranslation()
  const [turn, setTurn] = useState(0)
  const [choice, setChoice] = useState<{ check: number; panel: Panel } | null>(null)
  useEffect(() => {
    if (!tv) return
    const timer = window.setInterval(() => setTurn(n => n + 1), 4000)
    return () => window.clearInterval(timer)
  }, [tv])

  const live = tt.live ?? []
  const { projection, estimated, remaining, best } = ttProgress(live, field)
  const me = live.find(r => r.user)
  const rivals = live.filter(r => !r.user && !r.finished)
  const panels: Panel[] = []
  if (companion || live.some(r => r.stage)) panels.push('stage')
  if (live.some(r => r.gc)) panels.push('gc')
  for (let i = 0; i < tt.checks; i++) {
    if (companion || live.some(r => r.splits[i] != null)) panels.push(i)
  }
  if (companion || live.some(r => r.finished)) panels.push('finish')
  if (companion || live.some(r => !r.finished)) panels.push('power')
  if (!panels.length) panels.push('stage')
  const rotation: Panel[] = rivals.length ? [...panels, 'spotlight'] : panels
  const check = tt.lastCheck?.n ?? 0
  const manual = choice?.check === check && panels.includes(choice.panel) ? choice.panel : null
  const justCrossed = tt.lastCheck && tt.elapsedS - tt.lastCheck.timeS < 6
  // A split is a snapshot. Return to the projected stage after the crossing
  // unless the rider explicitly pinned another view.
  const panel = manual ?? (justCrossed ? check - 1 : tv ? rotation[turn % rotation.length] : panels[0])
  const title = (p: Panel) => typeof p === 'number' ? t('raceMode.checkCol', { n: p + 1 })
    : t(p === 'gc' ? 'raceMode.ttVirtual' : p === 'stage' ? 'raceMode.ttProjected'
      : p === 'finish' ? 'raceMode.ttRecorded' : p === 'power' ? 'raceMode.ttPower' : 'raceMode.ttSpotlight')
  const tab = (p: Panel) => typeof p === 'number' ? 'C' + (p + 1)
    : p === 'stage' ? t('raceMode.ttStage') : p === 'gc' ? t('raceMode.gc')
      : p === 'finish' ? <Flag size={15} aria-hidden className="mx-auto" /> : 'W'
  const rows = ttClassification(live, panel === 'spotlight' ? 'power' : panel)
  const focus = rivals.length ? rivals[Math.floor(turn / rotation.length) % rivals.length] : null
  const user = rows.find(row => row.rider.user)
  const line = ({ rider, place, timeS, gapS }: typeof rows[number]) => (
    <li key={rider.id} className={`flex items-stretch border-t border-white/10 ${companion ? 'h-10 text-base' : 'h-7 text-[15px] [@media(max-height:500px)]:h-6'} ${rider.user ? 'bg-[#e0187a] font-bold' : 'bg-[#111318]/90'}`}>
      <b className={`grid w-8 shrink-0 place-items-center ${rider.user ? 'bg-white text-[#111318]' : place === 1 ? 'bg-[#FFD200] text-[#111318]' : 'bg-white/10'}`}>{place}</b>
      <span className="w-1 shrink-0" style={{ backgroundColor: rider.colour }} />
      <span className="min-w-0 flex-1 truncate self-center px-2 font-semibold" title={rider.name}>
        {rider.finished && panel === 'stage' && <span aria-label={t('raceMode.ttFinished')}>✓ </span>}
        {rider.user ? t('raceMode.you') : rider.name}
      </span>
      <span className="self-center text-sm">{panel === 'power' ? rider.watts + ' W' : panel === 'gc' ? t('raceMode.ttStage') + ' ' + rider.stage!.place : <>{panel === 'stage' && !rider.finished && '≈ '}{clockText(timeS!)}</>}</span>
      <b className={`min-w-[4.75rem] self-center pr-2 text-right text-sm ${place === 1 && !rider.user ? 'text-[#FFD200]' : ''}`}>
        {panel === 'power' ? rider.wKg!.toFixed(1) + ' W/kg' : place === 1 ? panel === 'stage' || panel === 'gc' ? '—' : t('raceMode.ttLeader') : gap(gapS!)}
      </b>
    </li>
  )
  return (
    <section data-testid="tt-board" data-panel={panel} aria-label={t('raceMode.standingsTab')}
      className={`flex flex-col overflow-hidden rounded-[3px] border-t-2 border-[#FFD200] font-display tabular-nums text-white shadow-[0_6px_18px_rgba(0,0,0,0.38)] ${companion ? 'min-h-0 flex-1' : 'tt-ride w-[min(20rem,100%)] shrink-0 mb-2'}`}>
      {!companion && (
        <div className="tt-progress hidden bg-[#10141b] px-3 py-2 font-semibold" data-testid="tt-progress">
          <div className="flex items-center justify-between gap-2 text-xl">
            {projection ? <>
              <span>{t('raceMode.ttEstimate')} <b className="text-[#FFD200]">#{projection.place} / {estimated}</b></span>
              <span>≈ {clockText(projection.timeS)}</span>
            </> : <span>{t('raceMode.ttCalculating')}</span>}
          </div>
          <div className="flex justify-between gap-2 text-base text-white/90">
            <span>{t('raceMode.ttPending', { n: remaining })}</span>
            {best !== null && <span>{t('raceMode.ttTarget')} <b>{clockText(best)}</b></span>}
          </div>
        </div>
      )}
      <div className="flex min-h-8 items-center justify-between gap-2 bg-[#111318]/95 pr-2 font-bold uppercase">
        <h3 className="self-stretch flex items-center bg-[#FFD200] pl-2 pr-5 text-sm tracking-wide text-[#111318] [clip-path:polygon(0_0,100%_0,calc(100%-12px)_100%,0_100%)]">{title(panel)}</h3>
        <span className="text-xs tracking-wider text-white/85">{rows.length} / {field}</span>
      </div>
      {!companion && (
        <div className="flex items-center justify-between bg-[#181c26]/95 px-2 py-0.5 text-[13px] font-semibold">
          <span data-testid="tt-next">{tt.nextCheck ? t('raceMode.ttNext', { n: tt.nextCheck.n, km: tt.nextCheck.km.toFixed(1) }) : me && !me.finished ? t('raceMode.ttFinishIn', { km: me.kmToGo.toFixed(1) }) : t('raceMode.ttFinished')}</span>
          <span data-testid="tt-elapsed">{clockText(Math.floor(tt.elapsedS))}</span>
        </div>
      )}
      {panel === 'spotlight' && focus ? (
        <div data-testid="tt-spotlight" className="bg-[#111318]/90 px-3 py-2">
          <div className="border-l-4 pl-2 text-lg font-bold" style={{ borderColor: focus.colour }}>{focus.name}</div>
          <div className="my-1 flex items-baseline gap-2"><b className="text-2xl">{focus.watts} W</b><span className="text-[#FFD200]">{focus.wKg!.toFixed(2)} W/kg</span></div>
          <div className="flex justify-between"><span>{clockText(focus.elapsedS)}</span>{t('raceMode.ttLeft', { km: focus.kmToGo.toFixed(1) })}</div>
        </div>
      ) : (
        <>
          {!rows.length && <p className="flex-1 bg-[#111318] p-3 text-center text-sm">{t('raceMode.ttWaiting')}</p>}
          <ol key={panel} data-testid={typeof panel === 'number' ? 'tt-check-times' : undefined}
            className={companion ? 'min-h-0 flex-1 overflow-y-auto touch-pan-y' : tv ? 'max-h-28 overflow-hidden [@media(max-height:500px)]:max-h-12' : 'pointer-events-auto max-h-[5.25rem] overflow-y-auto touch-pan-y overscroll-contain [@media(max-height:500px)]:max-h-12'}>
            {rows.filter(row => !row.rider.user).slice(0, tv ? (justCrossed ? 4 : 2) : rows.length).map(line)}
          </ol>
          {user && <ol>{line(user)}</ol>}
        </>
      )}
      {!tv && panels.length > 1 && (
        <div className="pointer-events-auto flex shrink-0 divide-x divide-white/15 bg-[#111318]/95">
          {panels.map(p => (
            <button type="button" className={`flex-1 px-1 text-[13px] font-semibold text-white/85 aria-pressed:bg-[#FFD200] aria-pressed:text-[#111318] ${companion ? 'min-h-11' : 'min-h-8'}`}
              key={p} aria-pressed={p === panel} aria-label={title(p)} onClick={() => setChoice({ check, panel: p })}>
              {tab(p)}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
