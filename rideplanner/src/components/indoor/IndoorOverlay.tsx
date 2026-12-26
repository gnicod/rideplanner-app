import { useAuth } from '../../hooks/use-auth'
import { SwitchIndicator } from '../ui/SwitchIndicator'
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import type { Announce } from '../../lib/indoor/live-notices'
import { achievementHistory, RideAwards, type Award } from '../../lib/indoor/achievements'
import { Trophy, Minus, MoreHorizontal, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ElevationPoint } from '../../types'
import { GetReadySheet } from './GetReadySheet'
import { DoneSheet } from './DoneSheet'
import { IndoorHud, WorkoutPanel, type HudData, type IndoorHudFigures } from './IndoorHud'
import { useHudData, useHudLayout } from './use-hud'
import type { IndoorRide } from './use-indoor-ride'
import { BLE_LOG_ON, downloadBleLog } from '../../lib/indoor/ble-log'
import { clock } from '../../lib/indoor/ghosts'
import { GEAR_COUNT } from '../../lib/indoor/gears'
import { ShifterFrames } from './ShifterFrames'
import { useScreenWakeLock } from '../../hooks/use-screen-wake-lock'

function LiveAwards({ ride, owner, announce }: { ride: IndoorRide; owner: string; announce: Announce }) {
  const { t } = useTranslation()
  const { getToken } = useAuth()
  const [notice, setNotice] = useState<Award | null>(null)
  function awardText(award: Award, phone = false) {
    if ('seconds' in award) return {
      title: t(phone ? 'indoor.awards.pcPower' : 'indoor.awards.power', { minutes: award.seconds / 60 }),
      detail: award.watts + ' W',
    }
    return {
      title: t('indoor.awards.unlocked'),
      detail: t('indoor.awards.' + award.category, { n: award.target }),
    }
  }
  const notifyPhone = useEffectEvent((award: Award) => announce(awardText(award, true)))
  const completed = useRef(false)
  const { session } = ride
  useEffect(() => { completed.current = !!ride.workout.result?.review.completed }, [ride.workout.result])
  useEffect(() => {
    const record = session.recorder?.ride
    if (!record) return
    let live = true
    let tracker: RideAwards | undefined
    const queue: Award[] = []
    let until = 0
    void achievementHistory(owner, record.startedAt, getToken).then(history => {
      if (live) tracker = new RideAwards(history)
    })
    const timer = window.setInterval(() => {
      if (!tracker || session.recorder?.ride !== record) return
      queue.push(...tracker.update(record, completed.current))
      const now = performance.now()
      if (now < until) return
      const next = queue.shift()
      if (next) notifyPhone(next)
      if (next || until) setNotice(next ?? null)
      until = next ? now + 4500 : 0
    }, 1000)
    return () => { live = false; window.clearInterval(timer) }
  }, [session, owner, getToken])
  if (!notice || ride.setupOpen || ride.moreOpen) return null
  const { title, detail } = awardText(notice)
  return <div role="status" data-testid="ride-award"
    className="pointer-events-none absolute inset-x-3 top-[36%] z-10 flex justify-center lg:top-[18%]">
    <div className="flex max-w-[90vw] items-center gap-3 rounded-2xl border border-amber-300/40 bg-black/90 px-4 py-2 text-sm font-semibold text-amber-200 shadow-xl lg:max-w-[72vw] lg:gap-6 lg:rounded-3xl lg:px-10 lg:py-6 lg:text-2xl">
      <Trophy size={22} className="shrink-0 text-amber-300 lg:size-20" aria-hidden="true" />
      <span>{title}<strong className="block text-lg leading-tight text-white lg:mt-1 lg:text-[clamp(36px,3.8vw,64px)]">{detail}</strong></span>
    </div>
  </div>
}

const BAR_BTN = 'w-12 h-12 grid place-items-center rounded-lg hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white disabled:opacity-40'

/**
 * After the tab comes back from the
 * background, say that Chrome pauses Bluetooth there (UX §2, `keepOpen`)
 */
function useRideScreen(active: boolean): boolean {
  const [keepOpen, setKeepOpen] = useState(false)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useScreenWakeLock(active, () => {
    setKeepOpen(true)
    if (hideTimer.current) clearTimeout(hideTimer.current)
    hideTimer.current = setTimeout(() => setKeepOpen(false), 8000)
  })
  useEffect(() => () => {
    if (hideTimer.current) clearTimeout(hideTimer.current)
    setKeepOpen(false)
  }, [active])
  return keepOpen
}

/**
 * Everything indoor the 3D view shows on top of the world: Get ready, the riding HUD with real
 * watts, the "Not recorded" chip of a slider ride and the done screen
 */
export function IndoorOverlay({ ride, announce, fig, points, racing, simulatedPower, setupExtra, hudHidden = false, openEnded = false, noGhosts = false }: {
  ride: IndoorRide
  announce: Announce
  fig: IndoorHudFigures | null
  points: ElevationPoint[]
  racing: boolean
  simulatedPower: number
  setupExtra?: ReactNode
  hudHidden?: boolean
  /** A free ride (or a planned ride after leaving the route): no to-go */
  openEnded?: boolean
  /** Off the planned route: the ghosts ride the plan, none shown */
  noGhosts?: boolean
}) {
  const layout = useHudLayout()
  // The screen stays on in every mode while the 3D world is up; the Bluetooth notice is trainer-only
  useScreenWakeLock(true)
  const keepOpen = useRideScreen(ride.mode === 'trainer')
  const hd = useHudData(ride, fig, points)
  const d = hd && openEnded ? { ...hd, openEnded } : hd
  return (
    <>
      {ride.mode === 'trainer' && ride.recordingOwner &&
        <LiveAwards key={ride.recordingOwner} owner={ride.recordingOwner} ride={ride} announce={announce} />}
      {ride.mode === 'trainer' && d && (
        <IndoorHud d={d} layout={layout} keepOpen={keepOpen} autoPaused={ride.autoPaused} onReconnect={() => ride.reconnect(ride.snap.powerFrom === 'power' ? 'power' : 'trainer')} ghosts={hudHidden || noGhosts ? [] : ride.session.ghostLive()} mainGhost={ride.ghosts.main} onMainGhost={ride.ghosts.setMain} workout={{ view: ride.endAsk ? null : ride.workout.active, onAdjust: ride.workout.adjust, onEnd: ride.askEnd }} />
      )}
      {ride.mode === 'sim' && ride.workout.active && !hudHidden && (
        <div className="absolute left-3 right-3 top-16 z-10 sm:right-auto sm:w-72">
          <WorkoutPanel w={ride.workout.active} power={simulatedPower} speedKmh={fig?.speedKmh} onAdjust={ride.workout.adjust} onEnd={ride.workout.end} />
        </div>
      )}
      {ride.setupOpen && <GetReadySheet ride={ride} racing={racing} extra={setupExtra} />}
      {ride.done && <DoneSheet ride={ride.done} points={points} ghosts={ride.doneGhosts} previousMode={ride.ghosts.mode} a={{ status: ride.saveStatus, loggedIn: ride.loggedIn, saveHr: ride.saveHr, onSaveHr: ride.setSaveHr, onLogin: ride.login, onDelete: ride.deleteDone, getToken: ride.getToken, deleteError: ride.deleteError, onClose: ride.closeDone, workout: ride.workout.result }} />}
    </>
  )
}

/** ⋯ (UX §2, §3), in the controls tray: altitude and distance, Add sensors, Hold watts, the cap fallback, End ride */
export function MorePanel({ ride, d, raceErg }: { ride: IndoorRide; d: HudData; raceErg?: { available: boolean; active: boolean; toggle(): void } }) {
  const { t } = useTranslation()
  const tr = ride.snap.trainer
  // The workout (or tactical Race ERG) owns the target while it runs
  const canErg = tr.link.status === 'connected' && tr.control === 'ok' && !ride.workout.active && !raceErg?.available
  const ergOn = ride.erg !== null
  return (
    <div className="pointer-events-auto w-full sm:w-96 rounded-lg bg-white/[0.07] px-3 py-2 flex flex-col gap-2 font-sans" data-testid="indoor-more">
      <p className="text-[15px] font-display tabular-nums">
        {t('world3d.altitude')} <b>{Math.round(d.fig.altitudeM).toLocaleString()} m</b> · {t('world3d.distance')} <b>{(d.fig.distanceM / 1000).toFixed(1)} km</b>
      </p>
      {canErg && (
        <div className="flex items-center gap-3">
          <button
            type="button"
            role="switch"
            aria-checked={ergOn}
            onClick={() => ride.setErg(ergOn ? null : Math.round(ride.session.power3s() ?? 150))}
            className="flex-1 min-h-14 flex items-center justify-between gap-3 rounded-lg px-3 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
          >
            <span className="text-[15px] font-semibold">{t('indoor.holdWatts')}</span>
            <SwitchIndicator checked={ergOn} />
          </button>
          {ergOn && ride.erg !== null && (
            <div className="flex items-center gap-1">
              <button type="button" className={BAR_BTN} aria-label="−5 W" onClick={() => ride.setErg(Math.max(0, (ride.erg ?? 0) - 5))}><Minus size={20} aria-hidden="true" /></button>
              <output className="font-display text-[18px] font-bold tabular-nums min-w-[4.5ch] text-center">{ride.erg} W</output>
              <button type="button" className={BAR_BTN} aria-label="+5 W" onClick={() => ride.setErg((ride.erg ?? 0) + 5)}><Plus size={20} aria-hidden="true" /></button>
            </div>
          )}
        </div>
      )}
      {tr.range?.fallback && <p className="text-[14px] text-white/85" data-testid="indoor-cap-fallback">{t('indoor.capFallback')}</p>}
      {ride.snap.shifter.link.status === 'connected' && <ShifterFrames sh={ride.snap.shifter} className="text-[13px] font-mono text-white/85" />}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={ride.openSetup} className="min-h-14 px-4 rounded-lg border border-white/30 text-[15px] font-semibold hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white">{t('indoor.addSensors')}</button>
        <button type="button" onClick={ride.askEnd} className="min-h-14 px-4 rounded-lg border border-white/30 text-[15px] font-semibold hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white">{t('indoor.endRide')}</button>
        {/* Review aid for real-trainer tests (?w3dble=log), not a rider control: English only */}
        {BLE_LOG_ON && <button type="button" onClick={downloadBleLog} className="min-h-14 px-4 rounded-lg border border-dashed border-white/40 text-[13px] hover:bg-white/10" data-testid="indoor-ble-log">BLE log (JSON)</button>}
      </div>
    </div>
  )
}

/**
 * The ride's own controls in the bar (UX §2, §3), 56 px with 12 px gaps: the difficulty
 * stepper (0-100 %, steps of 10; it changes the feel only, never the speed), the virtual gear
 * (the Zwift Click, [ and ], or these two buttons) and ⋯. End ride confirms inline here,
 * never in a second modal
 */
export function IndoorBarControls({ ride, raceErg }: { ride: IndoorRide; raceErg?: { available: boolean; active: boolean; toggle(): void } }) {
  const { t } = useTranslation()
  if (ride.mode !== 'trainer') return null
  if (ride.endAsk) {
    const workout = ride.workout.active ?? ride.workout.result
    const last = ride.session.recorder?.ride.samples.at(-1)
    return (
      <div className="flex flex-wrap items-center gap-3" data-testid="indoor-end-confirm">
        <span className="text-[15px] font-semibold">{t('indoor.endConfirm')}</span>
        {workout && last && <span className="text-sm tabular-nums">{t('indoor.recordedTime', { time: clock(last.mt) })}</span>}
        <button type="button" onClick={ride.cancelEnd} className="min-h-14 px-4 rounded-lg border border-white/30 text-[15px] font-semibold hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white">{t('indoor.keepRiding')}</button>
        {ride.workout.active && <button type="button" onClick={() => { ride.workout.end(); ride.cancelEnd() }}
          className="min-h-14 rounded-lg border border-white/30 px-4 text-[15px] font-semibold hover:bg-white/10">
          {t('indoor.freeAfterWorkout')}
        </button>}
        <button type="button" onClick={ride.endRide} className="min-h-14 px-4 rounded-lg bg-accent text-accent-foreground text-[15px] font-semibold hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-white">{t(workout && last ? 'indoor.saveRide' : 'indoor.stopResults')}</button>
      </div>
    )
  }
  const pct = Math.round(ride.difficulty * 100)
  const ctl = ride.snap.trainer.control === 'ok' && ride.erg === null
  return (
    <div className="flex items-center gap-3">
      {ctl && (
        <div role="group" aria-label={t('indoor.difficulty')} className="flex items-center gap-1">
          <button type="button" className={BAR_BTN} aria-label={t('indoor.lower')} title={t('indoor.lower')} disabled={pct <= 0} onClick={() => ride.stepDifficulty(-0.1)}><Minus size={22} aria-hidden="true" /></button>
          <output className="font-display text-[18px] font-bold tabular-nums min-w-[4.5ch] text-center whitespace-nowrap" data-testid="indoor-difficulty">{pct} %</output>
          <button type="button" className={BAR_BTN} aria-label={t('indoor.raise')} title={t('indoor.raise')} disabled={pct >= 100} onClick={() => ride.stepDifficulty(0.1)}><Plus size={22} aria-hidden="true" /></button>
        </div>
      )}
      {ctl && <GearStepper ride={ride} />}
      {raceErg?.available && (
        <button
          type="button"
          aria-pressed={raceErg.active}
          onClick={raceErg.toggle}
          data-testid="indoor-race-erg-toggle"
          className={`min-h-12 px-3 rounded-lg text-[14px] font-semibold focus-visible:outline-2 focus-visible:outline-white ${
            raceErg.active
              ? 'bg-accent text-accent-foreground hover:bg-accent-hover'
              : 'border border-white/30 hover:bg-white/10'
          }`}
        >
          {t('raceMode.ergSwitchTo')}
        </button>
      )}
      <button type="button" className={BAR_BTN} aria-label={t('indoor.rideOptions')} title={t('indoor.rideOptions')} aria-expanded={ride.moreOpen} onClick={ride.toggleMore} data-testid="indoor-more-button"><MoreHorizontal size={22} aria-hidden="true" /></button>
    </div>
  )
}

/** The virtual gear (gears.ts): easier, the gear, harder. Only while the trainer takes the grade */
function GearStepper({ ride }: { ride: IndoorRide }) {
  const { t } = useTranslation()
  const gear = ride.snap.gear
  return (
    <div role="group" aria-label={t('indoor.gear')} className="flex items-center gap-1" data-testid="indoor-gears">
      <button type="button" className={BAR_BTN} aria-label={t('indoor.easierGear')} title={`${t('indoor.easierGear')} ([)`} disabled={gear <= 1} onClick={() => ride.shift(-1, 'buttons')}><Minus size={22} aria-hidden="true" /></button>
      <div className="flex flex-col items-center leading-none min-w-[3.5ch]">
        <span className="text-[11px] uppercase tracking-[0.08em] text-white/70">{t('indoor.gear')}</span>
        <output className="font-display text-[20px] font-bold tabular-nums" aria-hidden="true">{gear}</output>
      </div>
      <button type="button" className={BAR_BTN} aria-label={t('indoor.harderGear')} title={`${t('indoor.harderGear')} (])`} disabled={gear >= GEAR_COUNT} onClick={() => ride.shift(1, 'buttons')}><Plus size={22} aria-hidden="true" /></button>
    </div>
  )
}
