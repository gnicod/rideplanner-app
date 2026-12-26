import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  RACE_ERG_PRESETS,
  RACE_ERG_STEP_W,
  createRaceErg,
  nudgeWatts,
  presetPct,
  raceErgSnapshot,
  selectPreset as selectPresetState,
  setRaceErgActive,
  stepPreset,
  targetWatts,
  type RaceErgPreset,
  type RaceErgSnapshot,
  type RaceErgState,
} from '../../lib/race/race-erg'
import type { RideMode } from '../indoor/use-indoor-ride'

/** Trainers can leave ERG if no target command arrives for a while (matches useErgWorkout) */
const KEEPALIVE_MS = 5000

export interface RaceErgParams {
  raceActive: boolean
  raceFinished: boolean
  baseFtpW: number
  format: 'road' | 'itt'
  startInErg: boolean
  mode: RideMode
  trainerControlled: boolean
  paused: boolean
  setupOpen: boolean
  done: boolean
  setErg(w: number | null, opts?: { silent?: boolean }): void
  holdWattsKeepalive(w: number): void
  setSimPower(w: number): void
}

export interface RaceErgController {
  available: boolean
  active: boolean
  /** True once ERG has been active at least once during this race (keeps the 1-tap Resume pill) */
  used: boolean
  state: RaceErgState
  watts: number
  pct: number
  preset: RaceErgPreset
  selectPreset(index: number): void
  step(delta: number): void
  nudge(deltaW: number): void
  setActive(active: boolean): void
  toggle(): void
  snapshot: RaceErgSnapshot | null
}

/**
 * Tactical Race ERG controller: manages the 5 FTP-anchored effort presets, ±5 W trim,
 * SIM escape hatch, FTMS keepalive, and keyboard shortcuts (1–5, and [ ] / − + in sim mode).
 */
export function useRaceErg(p: RaceErgParams): RaceErgController {
  const {
    raceActive,
    raceFinished,
    baseFtpW,
    format,
    startInErg,
    mode,
    trainerControlled,
    paused,
    setupOpen,
    done,
    setErg,
    holdWattsKeepalive,
    setSimPower,
  } = p

  const canControl = mode === 'sim' || (mode === 'trainer' && trainerControlled)
  const available = raceActive && !raceFinished && canControl

  const [state, setState] = useState<RaceErgState>(() => createRaceErg(baseFtpW, false, format))
  const [used, setUsed] = useState(false)

  const wasActiveRef = useRef(false)
  const wasTrainerErgRef = useRef(false)
  const stateRef = useRef(state)
  const modeRef = useRef(mode)
  const pausedRef = useRef(paused)
  const setErgRef = useRef(setErg)
  const keepaliveRef = useRef(holdWattsKeepalive)
  const setSimPowerRef = useRef(setSimPower)

  useEffect(() => {
    stateRef.current = state
    modeRef.current = mode
    pausedRef.current = paused
    setErgRef.current = setErg
    keepaliveRef.current = holdWattsKeepalive
    setSimPowerRef.current = setSimPower
  })

  // Initialize once when a race starts (locking baseFtpW so adaptive shifts never move preset buttons)
  // and release trainer ERG cleanly when the race stops or finishes.
  useEffect(() => {
    const running = raceActive && !raceFinished
    if (running && !wasActiveRef.current) {
      wasActiveRef.current = true
      const initActive = startInErg && (modeRef.current === 'sim' || trainerControlled)
      const next = createRaceErg(baseFtpW, initActive, format)
      stateRef.current = next
      setState(next)
      setUsed(initActive)
      wasTrainerErgRef.current = initActive && modeRef.current === 'trainer'
    } else if (!running && wasActiveRef.current) {
      wasActiveRef.current = false
      if (wasTrainerErgRef.current || (stateRef.current.active && modeRef.current === 'trainer')) {
        setErgRef.current(null, { silent: true })
      }
      wasTrainerErgRef.current = false
      setState((prev) => (prev.active ? setRaceErgActive(prev, false) : prev))
      setUsed(false)
    }
  }, [raceActive, raceFinished, startInErg, baseFtpW, format, trainerControlled])

  const watts = targetWatts(state)
  const active = available && state.active

  // Sync active target wattage to trainer (with 5 s keepalive) or sim slider power.
  useEffect(() => {
    if (!active) return
    if (mode === 'trainer') {
      wasTrainerErgRef.current = true
      setErgRef.current(watts, { silent: true })
      const id = window.setInterval(() => {
        if (!pausedRef.current) keepaliveRef.current(watts)
      }, KEEPALIVE_MS)
      return () => window.clearInterval(id)
    }
    setSimPowerRef.current(watts)
  }, [active, mode, watts])

  const setActive = useCallback((nextActive: boolean) => {
    if (nextActive) {
      setUsed(true)
      setState((prev) => setRaceErgActive(prev, true))
    } else {
      if (modeRef.current === 'trainer' && wasTrainerErgRef.current) {
        wasTrainerErgRef.current = false
        setErgRef.current(null)
      }
      setState((prev) => setRaceErgActive(prev, false))
    }
  }, [])

  const selectPreset = useCallback((index: number) => {
    setUsed(true)
    setState((prev) => selectPresetState(prev, index))
  }, [])

  const step = useCallback((delta: number) => {
    setUsed(true)
    setState((prev) => stepPreset(prev, delta))
  }, [])

  const nudge = useCallback((deltaW: number) => {
    setState((prev) => nudgeWatts(prev, deltaW))
  }, [])

  const toggle = useCallback(() => {
    setActive(!stateRef.current.active)
  }, [setActive])

  // Keyboard shortcuts: 1-5 jump directly to presets; in sim mode [ ] and -/+ also work here
  // (trainer mode routes those through useIndoorRide / IndoorSession.shift).
  useEffect(() => {
    if (!available || setupOpen || done) return
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (!stateRef.current.active) return
      if (e.key >= '1' && e.key <= String(RACE_ERG_PRESETS.length)) {
        e.stopPropagation()
        selectPreset(Number(e.key) - 1)
      } else if (modeRef.current === 'sim') {
        if (e.key === '[' || e.key === ']') {
          e.stopPropagation()
          step(e.key === ']' ? 1 : -1)
        } else if (e.key === '-' || e.key === '+' || e.key === '=') {
          e.stopPropagation()
          nudge(e.key === '-' ? -RACE_ERG_STEP_W : RACE_ERG_STEP_W)
        }
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [available, setupOpen, done, selectPreset, step, nudge])

  const pct = presetPct(state)
  const preset = RACE_ERG_PRESETS[state.presetIndex] ?? RACE_ERG_PRESETS[1]
  const snapshot = useMemo(
    () => (available ? raceErgSnapshot(state, available) : null),
    [available, state],
  )

  return {
    available,
    active,
    used,
    state,
    watts,
    pct,
    preset,
    selectPreset,
    step,
    nudge,
    setActive,
    toggle,
    snapshot,
  }
}
