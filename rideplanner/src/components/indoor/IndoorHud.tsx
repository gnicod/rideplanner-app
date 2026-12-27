import { AlertTriangle, Minus, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { SessionSnapshot } from '../../lib/indoor/indoor-session'
import { FALLBACK_RANGE, trainerGrade } from '../../lib/indoor/ftms-control'
import { GEAR_COUNT, gearFactor } from '../../lib/indoor/gears'
import { CRR } from '../../lib/ride-time'
import { gapWords, type GhostKind } from '../../lib/indoor/ghosts'
import type { GhostLive } from '../../lib/indoor/indoor-session'
import { KeyFig, SecItem } from '../world3d/RideStrip'
import { SEC_UNIT, UNIT, type HudLayout } from '../world3d/strip-style'
import type { StepKind } from '../../lib/indoor/workout'
import type { ErgWorkoutView } from './use-erg-workout'
import { CadenceGuide } from './CadenceTarget'
import { cadenceLabel, validCadence } from '../../lib/indoor/cadence-target'
import { WorkoutProfile } from './WorkoutProfile'

const PANEL = 'rounded-[10px] bg-[rgba(14,17,23,0.78)] shadow-[0_1px_6px_rgba(0,0,0,0.35)] text-[#f6f7fa]'

export interface IndoorHudFigures {
  /** Road grade, percent */
  grade: number
  speedKmh: number
  toGoM: number
  altitudeM: number
  distanceM: number
  finished: boolean
}

export interface HudData {
  fig: IndoorHudFigures
  snap: SessionSnapshot
  power3s: number | null
  difficulty: number
  erg: number | null
  /** Metres to the top of the climb the rider is on, null off climbs */
  toTopM: number | null
  /** A free ride (or a planned ride after leaving the route): no to-go */
  openEnded?: boolean
}

const km = (m: number) => (m / 1000).toFixed(1)

const clock = (s: number) => {
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = Math.floor(s % 60)
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`
}

/**
 * The note next to the road grade (UX §2, §3): what the trainer gets when it differs. The figure
 * always shows the ROAD grade; a capped 18 % still reads 18.0
 */
function gradeNote(d: HudData, t: (k: string, o?: Record<string, unknown>) => string): { text: string; capped: boolean } | null {
  if (d.erg !== null) return { text: t('indoor.holding', { w: d.erg }), capped: false }
  const tr = d.snap.trainer
  if (tr.link.status !== 'connected' || tr.control !== 'ok') return null
  const range = tr.range ?? FALLBACK_RANGE
  const g = trainerGrade(d.fig.grade, d.difficulty, range, gearFactor(d.snap.gear), CRR)
  if (g.capped) return { text: t('indoor.capped', { cap: Math.round(g.felt > 0 ? range.max : range.min) }), capped: true }
  if (d.difficulty < 1) return { text: t('indoor.felt', { g: g.felt.toFixed(1) }), capped: false }
  return null
}

function Distances({ d }: { d: HudData }) {
  const { t } = useTranslation()
  return (
    <span data-testid="indoor-distances">
      {d.fig.finished ? t('world3d.finished') : (
        <>
          {d.toTopM !== null && <>{t('indoor.toTop', { km: km(d.toTopM) })} · </>}
          {d.openEnded ? t('world3d.freeRideOpen') : <>{t('world3d.toGo')} {km(d.fig.toGoM)} km</>}
        </>
      )}
    </span>
  )
}

/**
 * The key figures of a trainer ride, for the bottom strip (RideStrip.tsx): 3 s power, speed and
 * the ROAD grade, with an amber bar on the grade when the trainer is capped. `size` is the
 * layout's figure size
 */
export function TrainerKeys({ d, size, draftCue }: { d: HudData; size: string; draftCue?: React.ReactNode }) {
  const { t } = useTranslation()
  const note = gradeNote(d, t)
  return (
    <>
      <KeyFig label={t('indoor.power')} extra={d.erg !== null ? <span data-testid="indoor-erg-target">→ {d.erg} W</span> : <span>3 s</span>}>
        <div className={`${size} font-bold leading-none`} data-testid="indoor-power">{d.power3s === null ? '–' : Math.round(d.power3s)}<small className={UNIT}>W</small></div>
      </KeyFig>
      <KeyFig label={t('world3d.speedFig')} extra={draftCue}>
        <div className={`${size} font-bold leading-none`} data-testid="indoor-speed">{d.fig.speedKmh.toFixed(1)}<small className={UNIT}>km/h</small></div>
      </KeyFig>
      <KeyFig label={t('indoor.grade')} capped={!!note?.capped}>
        <div className={`${size} font-bold leading-none`} data-testid="indoor-grade">{d.fig.grade.toFixed(1)}<small className={UNIT}>%</small></div>
      </KeyFig>
    </>
  )
}

/**
 * The strip's second line: the grade note when it differs, cadence, heart rate (a lost strap or
 * cadence only turns its figure to "–"), distance, time, and the distance to the top and to go
 */
export function TrainerSecondary({ d, elapsedS }: { d: HudData; elapsedS: number }) {
  const { t } = useTranslation()
  const { snap, fig } = d
  const note = gradeNote(d, t)
  return (
    <>
      {note && <SecItem testId="indoor-grade-note" className={note.capped ? 'font-semibold text-[#f5b544]' : 'font-semibold text-white'}>{note.text}</SecItem>}
      <SecItem testId="indoor-cadence">{snap.cadenceRpm === undefined ? '–' : Math.round(snap.cadenceRpm)}<small className={SEC_UNIT}>rpm</small></SecItem>
      {snap.hr.link.status !== 'idle' && <SecItem testId="indoor-hr">{snap.hr.bpm === undefined ? '–' : snap.hr.bpm}<small className={SEC_UNIT}>bpm</small></SecItem>}
      {d.snap.trainer.control === 'ok' && d.erg === null && (
        <SecItem><span className="text-white/70">{t('indoor.gear')} </span><output data-testid="indoor-gear" aria-label={t('indoor.gearOf', { n: snap.gear, total: GEAR_COUNT })}>{snap.gear}</output></SecItem>
      )}
      <SecItem testId="indoor-travelled"><span className="sr-only">{t('world3d.distance')} </span>{km(fig.distanceM)}<small className={SEC_UNIT}>km</small></SecItem>
      <SecItem testId="indoor-time"><span className="sr-only">{t('world3d.rideTime')} </span>{clock(elapsedS)}</SecItem>
      <SecItem><Distances d={d} /></SecItem>
    </>
  )
}

/**
 * What the riding HUD with real watts shows at the top: the ghost chips and the banners (drop,
 * auto-pause, keep open). The numbers live in the bottom strip. The panels ignore taps, except
 * the Reconnect of a trainer that didn't come back
 */
export function IndoorHud({ d, layout, keepOpen, autoPaused, onReconnect, ghosts, mainGhost, onMainGhost, workout }: {
  d: HudData
  /** The workout being ridden */
  workout?: { view: ErgWorkoutView | null; onAdjust(delta: number): void; onEnd(): void }
  ghosts: GhostLive[]
  mainGhost: GhostKind
  onMainGhost(k: GhostKind): void
  layout: HudLayout
  keepOpen: boolean
  autoPaused: boolean
  onReconnect(): void
}) {
  const { t } = useTranslation()
  const { trainer } = d.snap
  const name = trainer.name || t('indoor.trainer')
  // The banner is about the power source: the trainer, or a power meter on a dumb trainer
  const src = d.snap.powerFrom === 'power' ? d.snap.power : trainer
  const lost = trainer.link.status === 'lost' || (src !== trainer && src.link.status === 'lost')
  const failed = !lost && (trainer.link.status === 'failed' && trainer.link.reason === 'reconnectFailed')
  const chips = ghosts.length > 0
  // Top left, clear of the eye and close buttons; the banner under them
  const chipsPos = layout === 'portrait' ? 'top-3 left-3 right-[6.5rem]' : 'top-3 left-3 w-[22rem]'
  const bannerPos = layout === 'tv' ? 'top-16 left-1/2 -translate-x-1/2 w-[32rem]' : `${chips ? 'top-[8.5rem]' : 'top-[4.25rem]'} left-3 right-3`
  // The workout panel: beside the chips on wide screens, under the chips and any banner on a phone
  const banner = lost || failed || autoPaused || keepOpen
  const workoutPos = layout === 'portrait' ? `left-3 right-3 ${banner ? (chips ? 'top-[12rem]' : 'top-[8.5rem]') : chips ? 'top-[8.5rem]' : 'top-[4.25rem]'}` : 'top-3 right-[6.5rem] w-[21rem]'
  return (
    <div className="absolute inset-0 pointer-events-none font-display tabular-nums" data-testid="indoor-hud" data-layout={layout}>
      {chips && (
        <div className={`absolute ${chipsPos}`}>
          <GhostChips ghosts={ghosts} main={mainGhost} onMain={onMainGhost} />
        </div>
      )}

      {workout?.view && (
        <div className={`absolute ${workoutPos}`}>
          <WorkoutPanel w={workout.view} power={d.power3s} speedKmh={d.fig.speedKmh} rpm={lost || failed || autoPaused ? undefined : d.snap.cadenceRpm} onAdjust={workout.onAdjust} onEnd={workout.onEnd} />
        </div>
      )}

      {(lost || failed || autoPaused || keepOpen) && (
        <div className={`absolute ${bannerPos}`}>
          {lost || failed ? (
            <div role="alert" data-testid="indoor-trainer-banner" className="pointer-events-auto flex items-center gap-3 rounded-[10px] bg-[#f5b544] text-[#1d1607] px-3 py-2 shadow-lg">
              <AlertTriangle size={20} aria-hidden="true" className="shrink-0" />
              <p className="flex-1 text-[15px] font-semibold leading-snug font-sans">{lost ? t('indoor.lostTrainer') : t('indoor.reconnectFailed', { name })}</p>
              {failed && (
                <button type="button" onClick={onReconnect} className="shrink-0 min-h-14 px-4 rounded-lg bg-[#1d1607] text-white text-[15px] font-semibold font-sans focus-visible:outline-2 focus-visible:outline-white">
                  {t('indoor.reconnect', { name })}
                </button>
              )}
            </div>
          ) : (
            <p role="status" data-testid="indoor-status-banner" className={`${PANEL} w-fit px-3 py-1.5 text-[14px] font-sans`}>{autoPaused ? t('indoor.autoPaused') : t('indoor.keepOpen')}</p>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * The ghost chips (UX §4): each with its ghost's rim (magenta = previous ride, teal dotted =
 * estimated you), the label and the gap at 1 Hz in words, never signs or red/green; the
 * main one a little bigger; a tap on the second makes it the main one. Where a ghost is, the
 * world shows itself: its rider on the road, or an edge marker with the metres when it is off screen
 */
function GhostChips({ ghosts, main, onMain }: { ghosts: GhostLive[]; main: GhostKind; onMain(k: GhostKind): void }) {
  const { t } = useTranslation()
  const sorted = [...ghosts].sort((a, b) => (a.kind === main ? -1 : b.kind === main ? 1 : 0))
  const gapText = (g: number | null) => {
    if (g === null) return '–'
    const w = gapWords(g)
    return w.kind === 'level' ? t('indoor.level') : t(`indoor.${w.kind}`, { t: w.t })
  }
  const rim = (k: GhostKind) => (k === 'previous' ? 'border-l-[6px] border-solid border-[#e0187a]' : 'border-l-[4px] border-dotted border-[#2dd4bf]')
  return (
    <div className="flex flex-col items-start gap-1" data-testid="indoor-ghosts">
      {sorted.map((g, i) => {
        const body = (
          <>
            <span className={i === 0 ? 'text-[13px] font-semibold' : 'text-[13px]'}>{t(g.kind === 'previous' ? 'indoor.previousRide' : 'indoor.estimatedYou')}</span>
            <span className={`ml-auto tabular-nums font-display font-bold ${i === 0 ? 'text-[17px]' : 'text-[15px]'}`} data-testid={`indoor-gap-${g.kind}`}>{gapText(g.gap)}</span>
          </>
        )
        const cls = `${PANEL} ${rim(g.kind)} max-w-full flex flex-wrap items-baseline gap-x-2 px-3 ${i === 0 ? 'min-h-9 py-1' : 'min-h-11 py-1'} font-sans`
        return i === 0 ? (
          <div key={g.kind} className={cls} data-testid="indoor-ghost-main">{body}</div>
        ) : (
          <button key={g.kind} type="button" onClick={() => onMain(g.kind)} className={`${cls} pointer-events-auto text-left focus-visible:outline-2 focus-visible:outline-white`} data-testid="indoor-ghost-second">{body}</button>
        )
      })}
    </div>
  )
}

const STEP_KEY: Record<StepKind, string> = { warmup: 'wkStepWarmup', steady: 'wkStepSteady', on: 'wkStepOn', off: 'wkStepOff', ramp: 'wkStepRamp', cooldown: 'wkStepCooldown', freeride: 'wkStepFreeride' }

/**
 * The workout panel: the step and its rep, the target against
 * the rider's power, the step countdown, what comes next, the whole workout's progress, the
 * intensity -/+ (5 % steps) and End workout (save or return to the road grade)
 */
export function WorkoutPanel({ w, power, speedKmh, rpm, onAdjust, onEnd }: { w: ErgWorkoutView; speedKmh?: number; rpm?: number; power: number | null; onAdjust(delta: number): void; onEnd(): void }) {
  const { t } = useTranslation()
  const { pos } = w
  const step = pos.step
  if (!step) return null
  const currentScale = w.eased ? Math.max(0.5, w.scale - 0.05) : w.scale
  const offerEase = w.cue === 'ease' && w.scale > 0.5 && pos.stepRemaining >= 5 && !!pos.next
  const kind = (k: StepKind) => t(`indoor.${STEP_KEY[k]}`)
  const next = pos.next
  const nextText = next
    ? next.kind === 'freeride'
      ? t('indoor.wkNext', { kind: kind(next.kind), dur: clock(next.durationSec) })
      : t('indoor.wkNextW', { kind: kind(next.kind), dur: clock(next.durationSec), w: Math.round(Math.max(next.wattsStart, next.wattsEnd) * w.scale) })
    : null
  const BTN = 'pointer-events-auto w-11 h-11 grid place-items-center rounded-lg hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white disabled:opacity-40'
  return (
    <section aria-label={t('indoor.wkTitle')} data-testid="indoor-workout" className={`${PANEL} px-3 py-2 flex flex-col gap-1.5 font-sans`}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[15px] font-semibold" data-testid="indoor-workout-step">
          {w.mode !== 'erg' && <span className="text-accent">{t(w.mode === 'group' ? 'indoor.wkGroup' : 'indoor.wkPacer')} · </span>}
          {kind(step.kind)}{step.rep && <> <span className="tabular-nums" data-testid="indoor-workout-rep">{t('indoor.wkRep', { n: step.rep.n, of: step.rep.of })}</span></>}
        </p>
        <p className="font-display text-[20px] font-bold tabular-nums" data-testid="indoor-workout-left" aria-label={t('indoor.wkLeft', { t: clock(pos.stepRemaining) })}>{clock(Math.ceil(pos.stepRemaining))}</p>
      </div>
      <p className="flex flex-wrap items-baseline gap-x-2 tabular-nums" data-testid="indoor-workout-target">
        {pos.targetW === null ? (
          <span className="text-[14px]">{t('indoor.wkFree')}</span>
        ) : (
          <>
            <span className="text-[13px] text-white/70">{t('indoor.wkTarget')}</span>
            <b className="font-display text-[22px]">{pos.targetW} W</b>
            <span className="text-[14px] text-white/80">{t('indoor.wkNow', { w: power === null ? '–' : Math.round(power) })}</span>
          </>
        )}
      </p>
      {validCadence(step.cadence) && <CadenceGuide key={step.index} range={step.cadence} rpm={w.paused || w.held ? undefined : rpm} />}
      {speedKmh != null && Number.isFinite(speedKmh) && <p className="flex items-center justify-between gap-2 tabular-nums">
        <span className="text-sm text-white/80">{t('indoor.estimatedSpeed')}</span>
        <b className="whitespace-nowrap text-lg">{speedKmh.toFixed(1)} km/h</b>
      </p>}
      {w.eased || offerEase ? (
        <button type="button" className="pointer-events-auto min-h-11 rounded-lg bg-accent px-2 text-sm font-bold text-accent-foreground"
          onClick={w.toggleEase} data-testid="coach-ease-step">
          {t(w.eased ? 'indoor.wkUndoStep' : 'indoor.wkEaseStep')}
        </button>
      ) : w.cue && <p role="status" className="text-sm text-accent">{t(w.cue === 'ease' ? 'indoor.wkEaseCue' : 'indoor.wkSteadyCue')}</p>}
      {nextText && <p className="text-[13px] text-white/80" data-testid="indoor-workout-next">{nextText}{validCadence(next?.cadence) && ' · ' + cadenceLabel(next.cadence)}</p>}
      {w.paused && <p role="status" className="text-[13px] font-semibold text-[#f5b544]">{t('indoor.wkPaused')}</p>}
      <div role="progressbar" aria-label={t('indoor.wkProgress')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pos.progress * 100)} className="h-1.5 rounded-full bg-white/20 overflow-hidden" data-testid="indoor-workout-progress">
        <div className="h-full bg-accent" style={{ width: `${pos.progress * 100}%` }} />
      </div>
      {w.workout.source !== 'manual' && <WorkoutProfile steps={w.workout.steps} scale={w.scale} easedStep={w.eased ? step.index : undefined} progress={pos.progress} className="h-8 text-white" />}
      <div className="flex items-center justify-between gap-2">
        <div role="group" aria-label={t('indoor.wkIntensity')} className="flex items-center gap-0.5">
          <button type="button" className={BTN} aria-label={t('indoor.wkLower')} title={t('indoor.wkLower')} disabled={currentScale <= 0.5} onClick={() => onAdjust(-1)} data-testid="indoor-workout-lower"><Minus size={20} aria-hidden="true" /></button>
          <output className="min-w-[4ch] text-center text-[16px] font-bold tabular-nums" data-testid="indoor-workout-scale">{Math.round(currentScale * 100)} %</output>
          <button type="button" className={BTN} aria-label={t('indoor.wkRaise')} title={t('indoor.wkRaise')} disabled={currentScale >= 1.5} onClick={() => onAdjust(1)} data-testid="indoor-workout-raise"><Plus size={20} aria-hidden="true" /></button>
        </div>
        <button type="button" onClick={onEnd} className="pointer-events-auto min-h-11 px-3 rounded-lg border border-white/30 text-[14px] font-semibold hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white" data-testid="indoor-workout-end">{t('indoor.wkEnd')}</button>
      </div>
    </section>
  )
}
