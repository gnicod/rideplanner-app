import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { localRaces } from '../../lib/race/race-local'
import { profilePairs } from '../../lib/race/stage-race'
import type { ElevationSample } from '../../lib/climbs'
import type { IndoorRide } from '../indoor/use-indoor-ride'
import type { RaceMode } from './use-race'
import { nextFinish, RaceStartGate, type FinishPhase } from './sequence'
import './sequence.css'

export function useRaceSequence(race: RaceMode, ride: IndoorRide, paused: boolean, ready: boolean, points: readonly ElevationSample[]) {
  const { countdown, results } = race
  const grid = countdown === 'grid'
  const holding = !!countdown
  const blocked = !ready || ride.endAsk || ride.setupOpen || paused
  const gate = useRef<RaceStartGate | null>(null)
  useEffect(() => {
    gate.current = grid && !blocked && ride.mode === 'trainer' ? new RaceStartGate(Date.now()) : null
  }, [grid, blocked, ride.mode])
  useEffect(() => {
    if (gate.current?.update(ride.snap)) race.launch()
  }, [ride.snap, race.launch])

  // Read before the current result is persisted. Only compare identical
  // course snapshots in the same discipline, never a partial start.
  const [best, setBest] = useState<number | null>(null)
  const format = race.stage?.config.format ?? race.setup.format
  useEffect(() => {
    if (!grid) return
    setBest(null)
    if (!race.fullCourse || ride.mode !== 'trainer' || points.length < 2) return
    let live = true
    const profile = JSON.stringify(profilePairs(points))
    void localRaces().then(history => {
      if (!live) return
      let fastest = Infinity
      for (const race of history) {
        const id = race.state.field.riders.findIndex(r => r.isUser)
        race.stages.forEach((stage, i) => {
          if ((stage.format ?? 'road') !== format || JSON.stringify(stage.profile) !== profile) return
          const row = race.stageResults?.[i]?.rows.find(r => r.id === id && r.finished)
          if (row && row.time > 0) fastest = Math.min(fastest, row.rawTime ?? row.time)
        })
      }
      if (Number.isFinite(fastest)) setBest(fastest)
    }).catch(() => {})
    return () => { live = false }
  }, [grid, points, ride.mode, format, race.fullCourse])
  const [phase, setPhase] = useState<FinishPhase>('coast')
  const medal = !!results?.some(l => l.isUser && l.finished && l.position <= 3)
  useEffect(() => {
    if (!results) { setPhase('coast'); return }
    const next = nextFinish(phase, medal, window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    if (!next) return
    const id = window.setTimeout(() => setPhase(next[0]), next[1])
    return () => window.clearTimeout(id)
  }, [results, phase, medal])
  const skip = () => setPhase('results')
  useEffect(() => {
    if (!results || phase === 'results') return
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setPhase('results')
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [results, phase])

  const neutral = holding || !!results
  useEffect(() => {
    ride.session.setNeutralRoad(neutral)
    return () => ride.session.setNeutralRoad(false)
  }, [ride.session, neutral])
  useEffect(() => {
    if (race.active || results) ride.session.setPaused(paused || neutral)
  }, [ride.session, race.active, results, neutral, paused])
  return { holding, phase, medal, best, skip, podium: phase === 'podium' || phase === 'results' }
}

export function RaceSequence({ race, ride, title, stage, km, gain, sequence, onContinue }: {
  race: RaceMode
  ride: IndoorRide
  title: string
  stage: string | null
  km: number
  gain: number
  sequence: ReturnType<typeof useRaceSequence>
  onContinue?: () => void
}) {
  const { t } = useTranslation()
  const { phase, medal, skip } = sequence
  const { countdown, results } = race
  const { snap } = ride
  const trainer = ride.mode === 'trainer'
  const me = results?.find(l => l.isUser)
  const button = 'min-h-12 rounded-xl px-5 font-semibold bg-black/70 text-white hover:bg-black focus-visible:outline-2 focus-visible:outline-white'
  if (countdown === 'grid') return (
    <div className="race-air" data-testid="race-grid">
      <div className="race-head">
        {stage && <p>{stage}</p>}
        <h2 className="font-display font-bold text-2xl sm:text-4xl">{title}</h2>
        <p className="tabular-nums">{km.toFixed(1)} km · ↗ {Math.round(gain)} m</p>
      </div>
      <div className="race-foot">
        {trainer && <>
          <h2 className="font-display text-2xl sm:text-4xl font-bold" role="status">{t(snap.powerFrom ? 'raceMode.pedal' : 'raceMode.waitSensor')}</h2>
          <p className="tabular-nums text-lg my-2">
            {snap.powerFrom && <span className="text-emerald-300">● {snap[snap.powerFrom].name} · </span>}
            {snap.powerFrom ? snap[snap.powerFrom].powerW ?? 0 : '–'} W · {snap.cadenceRpm ?? '–'} rpm
          </p>
        </>}
        <button type="button" className={trainer ? button : 'min-h-14 px-8 bg-accent text-accent-foreground rounded-xl text-xl font-bold hover:bg-accent-hover'} onClick={race.launch} data-testid="race-launch">{t('raceMode.launch')}</button>
      </div>
    </div>
  )
  if (typeof countdown === 'number') return (
    <div className="race-count" role="status" aria-live="assertive" data-testid="tt-countdown">
      <span key={countdown} className="font-display font-bold">{countdown || t('raceMode.ttGo')}</span>
    </div>
  )
  if (!results || !me || phase === 'results') return null
  return (
    <div className="race-air" data-phase={phase} data-testid="race-finish">
      {phase === 'place' && <div role="status" className="race-head race-place">
        <p className="text-lg font-semibold">{t('raceMode.tv.finish')}</p>
        <h2 className="font-display font-bold text-3xl sm:text-5xl my-2">{t('raceMode.yourPlace', { position: me.position, field: results.length })}</h2>
        {sequence.best !== null && me.rawSeconds !== undefined && me.rawSeconds < sequence.best && <p className="font-bold text-amber-200">{t('raceMode.bestRide')}</p>}
        <p className="tabular-nums text-2xl">{me.elapsed}{me.gap && me.gap !== 's.t.' && '  ·  ' + me.gap}</p>
      </div>}
      {phase === 'podium' && <>
        {medal && <div aria-hidden className="race-confetti">{Array.from({ length: 64 }, (_, i) =>
          <i key={i} style={{ left: (i * 37 % 100) + '%', animationDelay: (i * 17 % 31) / 10 + 's', background: ['#ffda78', '#fff', '#fa6452', '#72d6cf'][i % 4] }} />)}</div>}
        <ol className="race-head flex justify-center gap-3 sm:gap-8" aria-live="polite">
          {results.filter(r => r.finished).slice(0, 3).map(r =>
            <li key={r.id} className="min-w-0 max-w-[31%] font-semibold sm:text-xl">
              <div className="font-display text-2xl font-bold">{r.position}</div>
              <div className="truncate border-b-4 pb-1" style={{ borderColor: r.colour }}>{r.isUser ? t('raceMode.you') : r.name}</div>
            </li>)}
        </ol>
      </>}
      <div className="race-foot flex flex-wrap justify-center gap-2">
        {onContinue && <button type="button" className={button} onClick={onContinue}>{t('raceMode.continueRide')}</button>}
        <button type="button" className={button} onClick={skip} data-testid="race-skip">{t('raceMode.skipCeremony')}</button>
      </div>
      <div className="race-veil" />
    </div>
  )
}
