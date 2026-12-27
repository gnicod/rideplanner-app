import { useId, useState } from 'react'
import { RaceGoals } from './RaceGoals'
import { ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { RaceHud as Hud } from '../../lib/race/race-view'
import { clockText } from '../../lib/race/race-view'
import { slateText } from '../../lib/race/props'
import type { SlateGroup } from '../../lib/race/race'

// Dark and small: small white text over a bright sky stays AA (about 4.9:1 at 80 % white); a soft
// shadow, no blur, so the panel reads as a chip and not as a frosted slab
const PANEL = 'rounded-[10px] bg-[rgba(14,17,23,0.82)] shadow-[0_1px_6px_rgba(0,0,0,0.35)] text-[#f6f7fa]'
const LABEL = 'text-[12px] font-medium text-white/80'
// Kept per kind of screen: a rider who folds it on the phone may want it open on the TV
const openKey = (roomy: boolean) => `rideplanner:race-panel-open:${roomy ? 'tv' : 'phone'}`

function Battery({ share, testId, small = false, thin = false }: { share: number; testId?: string; small?: boolean; thin?: boolean }) {
  const pct = Math.round(Math.max(0, Math.min(1, share)) * 100)
  const colour = pct > 50 ? '#3ccf6e' : pct > 20 ? '#f3c623' : '#ef4444'
  return (
    <div className={`${small ? 'h-1.5 w-14' : thin ? 'h-1.5 w-full' : 'h-2 w-full'} rounded-full bg-white/20 overflow-hidden`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} data-testid={testId}>
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: colour }} />
    </div>
  )
}

/** The moto's slate: chalk on a dark board, front group first; `first` keeps the front line only (the folded panel) */
function Slate({ groups, first = false }: { groups: SlateGroup[]; first?: boolean }) {
  const { t } = useTranslation()
  const words = { break: t('raceMode.breakGroup'), chase: t('raceMode.chaseGroup'), peloton: t('raceMode.pelotonGroup'), gruppetto: t('raceMode.gruppettoGroup') }
  const lines = slateText(groups, words)
  return (
    <div className="mt-1.5 rounded-md border-2 border-[#8a6a43] bg-[#1f2a24] px-2 py-0.5 font-sans shadow-inner" role="status" data-testid="race-slate">
      {first ? (
        <p className="flex items-baseline gap-2 text-[14px] font-semibold leading-snug text-[#f2f0e6] [font-variant-numeric:tabular-nums]">
          <span className="text-[12px] font-medium text-white/75">{t('raceMode.slate')}</span>
          <span className="min-w-0 truncate">{lines[0]}</span>
        </p>
      ) : (
        <>
          <span className="text-[12px] font-medium text-white/75">{t('raceMode.slate')}</span>
          {lines.map((line, i) => (
            <p key={i} className="text-[15px] font-semibold leading-tight text-[#f2f0e6] [font-variant-numeric:tabular-nums]">{line}</p>
          ))}
        </>
      )}
    </div>
  )
}

function readOpen(roomy: boolean): boolean {
  try {
    const v = localStorage.getItem(openKey(roomy))
    if (v === '1' || v === '0') return v === '1'
  } catch {
    // No storage: the default by screen
  }
  return roomy
}

/**
 * The race panel (race mode). Folded (the default on phones): place, gap to the front, your
 * battery and the moto's first line, so the 3D view stays clear. A tap on the place row opens
 * the details: group and km to go, the next sprint or KOM, the draft, the whole slate and the
 * riders near you. "Your turn" with Skip and an empty battery show folded too: they ask for
 * action. Open by default on a TV or laptop (`roomy`); the rider's last choice is kept on the device
 */
export function RaceHud({ hud, finishCamera, onSkip, onHop, roomy = false, folded = false, onExpand }: { hud: Hud; finishCamera?: { armed: boolean; toggle: () => void }; onSkip?: () => void; onHop?: (dir: -1 | 1) => void; roomy?: boolean; folded?: boolean; onExpand?: () => void }) {
  if (hud.tt) return <TTPanel hud={hud} tt={hud.tt} roomy={roomy} />
  return <RoadPanel hud={hud} finishCamera={finishCamera} onSkip={onSkip} onHop={onHop} roomy={roomy} folded={folded} onExpand={onExpand} />
}

const signed = (s: number) => `${s < 0 ? '−' : '+'}${clockText(Math.abs(s))}`

/**
 * The time-trial panel: your time since the start, the next check, and at the last check your
 * place and the gap to the best time (and to your minute man), your battery
 */
function TTPanel({ hud, tt, roomy }: { hud: Hud; tt: NonNullable<Hud['tt']>; roomy: boolean }) {
  const { t } = useTranslation()
  const last = tt.lastCheck
  return (
    <section className={`${PANEL} ${roomy ? 'w-60' : 'w-[13.5rem]'} px-3 py-1.5 font-display tabular-nums`} aria-label={t('raceMode.ttPanel')} data-testid="race-hud" data-format="itt">
      <div className="flex items-baseline justify-between gap-2">
        <span className={LABEL}>{t('raceMode.ttElapsed')}</span>
        <span className="text-[26px] font-bold leading-none" data-testid="tt-elapsed">{clockText(tt.elapsedS)}</span>
      </div>
      <p className="mt-0.5 font-sans text-[14px] text-white/90" data-testid="tt-next">
        {tt.nextCheck ? t('raceMode.ttNext', { n: tt.nextCheck.n, km: tt.nextCheck.km.toFixed(1) }) : t('raceMode.ttFinishNext', { km: hud.kmToGo.toFixed(1) })}
      </p>
      <RaceGoals goals={hud.goals} />
      {last && (
        <p className="font-sans text-[14px] font-semibold text-white" data-testid="tt-last-check">
          {last.gapBestS <= 0 ? t('raceMode.ttLastBest', { n: last.n }) : t('raceMode.ttLast', { n: last.n, place: last.place, gap: clockText(last.gapBestS) })}
        </p>
      )}
      {last && last.gapPrevS !== null && <p className="font-sans text-[13px] text-white/80" data-testid="tt-vs-prev">{t('raceMode.ttVsPrev', { gap: signed(last.gapPrevS) })}</p>}
      <div className="mt-1.5 flex items-center gap-2">
        <span className="sr-only">{t('raceMode.battery')}</span>
        <div className="flex-1"><Battery share={hud.battery} testId="race-battery" /></div>
        {hud.blown ? (
          <b className="font-sans text-[13px] text-[#ff9b9b]">{t('raceMode.empty')}</b>
        ) : hud.batteryTimeS !== null && (
          <span className="font-sans text-[12px] font-semibold text-[#f3c623] tabular-nums" data-testid="race-battery-drain">−{clockText(hud.batteryTimeS)}</span>
        )}
      </div>
    </section>
  )
}

function RoadPanel({ hud, finishCamera, onSkip, onHop, roomy, folded, onExpand }: { hud: Hud; finishCamera?: { armed: boolean; toggle: () => void }; onSkip?: () => void; onHop?: (dir: -1 | 1) => void; roomy: boolean; folded: boolean; onExpand?: () => void }) {
  const { t } = useTranslation()
  const [pick, setPick] = useState<{ roomy: boolean; open: boolean } | null>(null)
  // A resize across the TV threshold reads that screen's own choice. The broadcast overlay folds this panel.
  const open = !folded && (pick && pick.roomy === roomy ? pick.open : readOpen(roomy))
  const detailsId = useId()
  const next = hud.nextLine
  const toggle = () => {
    if (folded) {
      setPick({ roomy, open: true })
      onExpand?.()
      return
    }
    const next = !open
    try {
      localStorage.setItem(openKey(roomy), next ? '1' : '0')
    } catch {
      // Not kept: fine for this ride
    }
    setPick({ roomy, open: next })
  }
  const draftSave = Math.round((1 - hud.draft) * 100)
  return (
    <section className={`${PANEL} ${roomy ? 'w-60' : 'w-[13.5rem]'} font-display tabular-nums`} aria-label={t('raceMode.panel')} data-testid="race-hud" data-open={open ? 'true' : 'false'}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={detailsId}
        data-testid="race-hud-toggle"
        className="pointer-events-auto flex w-full min-h-11 items-center gap-2 rounded-[10px] px-3 text-left focus-visible:outline-2 focus-visible:outline-white"
      >
        <span className="text-[22px] font-bold leading-none" data-testid="race-position">{t('raceMode.place', { pos: hud.position, field: hud.field })}</span>
        <span className="min-w-0 flex-1 truncate text-[16px] font-semibold leading-none text-white" data-testid="race-gap">
          {hud.gapToFrontS > 0 ? t('raceMode.behindFront', { gap: clockText(hud.gapToFrontS) }) : t('raceMode.inFront')}
        </span>
        <span className="sr-only">{t(open ? 'raceMode.hideDetails' : 'raceMode.showDetails')}</span>
        <ChevronDown size={18} aria-hidden="true" className={`shrink-0 text-white/80 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      <div className="px-3 pb-1.5">
        <div className="flex items-center gap-2">
          <span className="sr-only">{t('raceMode.battery')}</span>
          <div className="flex-1"><Battery share={hud.battery} testId="race-battery" thin /></div>
          {hud.blown ? (
            <b className="font-sans text-[13px] text-[#ff9b9b]">{t('raceMode.empty')}</b>
          ) : hud.batteryTimeS !== null && (
            <span className="font-sans text-[12px] font-semibold text-[#f3c623] tabular-nums" data-testid="race-battery-drain">−{clockText(hud.batteryTimeS)}</span>
          )}
        </div>

        {/* The moto's slate is the open panel's: the place and gap already say where the front is */}
        {open && finishCamera && (
          <button type="button" aria-pressed={finishCamera.armed} onClick={finishCamera.toggle}
            className="pointer-events-auto mt-1 min-h-11 w-full rounded-lg bg-white/15 font-sans text-sm font-semibold aria-pressed:bg-[#f3c623] aria-pressed:text-black">
            {finishCamera.armed && '✓ '}{t('raceMode.finishCamera')}
          </button>
        )}
        {open && <RaceGoals goals={hud.goals} />}
        {open && hud.slate && <Slate groups={hud.slate} />}

        {hud.yourTurn && (
          <div className="mt-1.5 flex items-center justify-between gap-2" data-testid="race-your-turn">
            <p className="font-sans text-[14px] font-semibold leading-tight text-[#ffd34d]" role="status">{t('raceMode.yourTurn')}</p>
            {onSkip && <button type="button" onClick={onSkip} className="pointer-events-auto shrink-0 min-h-11 px-3 rounded-lg bg-white/15 font-sans text-[14px] font-semibold hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-white">{t('raceMode.skipTurn')}</button>}
          </div>
        )}

        {/* Folded on a phone the wheel hops wait in the details (their 44 px row doubled the panel); open on a TV */}
        {(open || roomy) && onHop && hud.hop && (hud.hop.left || hud.hop.right) && (
          <div className="mt-1.5 flex gap-2" data-testid="race-hop">
            {([[-1, hud.hop.left, 'hopLeft'], [1, hud.hop.right, 'hopRight']] as const).map(([dir, on, key]) => (
              <button key={key} type="button" disabled={!on} onClick={() => onHop(dir)} aria-label={t(`raceMode.${key}Label`)}
                className="pointer-events-auto min-h-11 flex-1 rounded-lg bg-white/15 px-3 font-sans text-[14px] font-semibold hover:bg-white/25 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-white">
                {t(`raceMode.${key}`)}
              </button>
            ))}
          </div>
        )}

        {open && (
          <div id={detailsId} className="mt-1.5 flex max-h-[min(calc(100dvh-19rem),18rem)] flex-col gap-0.5 overflow-y-auto font-sans text-[14px] text-white/90" data-testid="race-details">
            <p data-testid="race-group">
              {hud.groupSize > 1 ? t('raceMode.group', { n: hud.groupSize }) : t('raceMode.alone')}
              {' · '}{t('raceMode.toGo', { km: hud.kmToGo.toFixed(1) })}
            </p>
            {next && (
              <p data-testid="race-next-line">
                {next.kind === 'sprint' ? t('raceMode.nextSprint', { km: next.km.toFixed(1) }) : next.category === 'HC' ? t('raceMode.nextKomHc', { km: next.km.toFixed(1) }) : t('raceMode.nextKom', { cat: next.category, km: next.km.toFixed(1) })}
              </p>
            )}
            {!hud.blown && draftSave >= 2 && <p data-testid="race-draft">{t('raceMode.draft', { pct: draftSave })}</p>}
            {hud.near.length > 0 && (
              <div className="mt-1" data-testid="race-near">
                <span className={LABEL}>{t('raceMode.near')}</span>
                <ul className="flex flex-col gap-0.5">
                  {hud.near.map((n) => (
                    <li key={n.id} className="flex items-center gap-2 text-[13px]">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-white/50" style={{ background: n.colour }} aria-hidden="true" />
                      <span className="flex min-w-0 flex-1 items-center gap-1.5">
                        <span className="min-w-0">
                          <span className="block truncate">{n.name}</span>
                          {n.action && <span className="block text-xs text-[#ffd34d]">{t(`raceMode.${n.action}`)}</span>}
                        </span>
                        {n.ucrRank !== undefined && (
                          <span className="shrink-0 rounded bg-white/15 px-1 text-[10px] font-semibold leading-tight text-white/90 tabular-nums" aria-label={`UCR #${n.ucrRank}`}>
                            #{n.ucrRank}
                          </span>
                        )}
                      </span>
                      <Battery share={n.battery} small />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
