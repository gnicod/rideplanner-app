import { track } from '../../lib/analytics'
import { DEVICE } from '../../lib/access'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../../store/route-store'
import type { ElevationPoint } from '../../types'
import type { IndoorSession, ShiftIgnored, ShiftSource, WorldFigures } from '../../lib/indoor/indoor-session'
import { getSharedSession } from '../../lib/indoor/shared-session'
import type { ConnectTarget, DeviceKind } from '../../lib/indoor/device-manager'
import { routeKey, type RideRecord } from '../../lib/indoor/recorder'
import { activeRideFor, deleteRide } from '../../lib/indoor/ride-store'
import { uploadFinishedRide } from '../../lib/indoor/finish-upload'
import { deleteRemote, getSaveHr, setSaveHr as putSaveHr, type DeleteResult, type SaveStatus } from '../../lib/indoor/ride-sync'
import type { GhostTrack } from '../../lib/indoor/ghosts'
import { useAuth } from '../../hooks/use-auth'
import { registerIndoorStrings } from './strings'
import { useGhosts, type Ghosts } from './use-ghosts'
import { CRR } from '../../lib/ride-time'
import type { ControllerAction } from '../../lib/indoor/controller-map'
import type { WorkoutPick } from '../../lib/indoor/erg-selection'
import { localDate } from '../../lib/indoor/workout'
import { useErgWorkout, type ErgWorkout } from './use-erg-workout'

/** preview: the world before any ride; sim: "Ride without a trainer" (slider); trainer: real watts */
export type RideMode = 'preview' | 'sim' | 'trainer'

const HINT_KEY = 'rideplanner:indoor-difficulty-hint'
/** A shift that changes nothing says why at most this often (a Click pressed 5 times = 1 toast) */
const IGNORED_TOAST_MS = 8000

export interface IndoorRide {
  session: IndoorSession
  snap: ReturnType<IndoorSession['getSnapshot']>
  mode: RideMode
  setupOpen: boolean
  moreOpen: boolean
  endAsk: boolean
  autoPaused: boolean
  /** The finished ride, for the done screen */
  done: RideRecord | null
  /** Where the finished ride is kept (C4), null while it uploads */
  saveStatus: SaveStatus | null
  login(): void
  loggedIn: boolean
  coachOwner?: string
  recordingOwner?: string
  getToken(): Promise<string | null>
  doneGhosts: GhostTrack[]
  saveHr: boolean | null
  setSaveHr(v: boolean): void
  deleteDone(): void
  /** Why the last Delete didn't go through (C5), null otherwise */
  deleteError: Exclude<DeleteResult, 'ok'> | null
  /** An unfinished ride on this route found at open, until the rider resumes, saves or deletes it */
  pending: RideRecord | null
  /** Resolves once the unfinished-ride lookup is done: the world starts where it stopped */
  pendingReady: Promise<RideRecord | null>
  difficulty: number
  erg: number | null
  pick: WorkoutPick | null
  setPick(pick: WorkoutPick | null): void
  workout: ErgWorkout
  ghosts: Ghosts
  openSetup(): void
  closeSetup(): void
  toggleMore(): void
  rideWithout(): void
  start(): void
  connect(target: ConnectTarget, name?: string): void
  reconnectRemembered(kind: DeviceKind): void
  reconnect(kind: DeviceKind): void
  disconnect(kind: DeviceKind): void
  /** The Zwift Click (shift remote) */
  connectShifter(): void
  reconnectShifter(): void
  reconnectRememberedShifter(): void
  disconnectShifter(): void
  /** The last paired Click's name, for "Reconnect Zwift Click" */
  rememberedShifter: string | null
  /** +1 harder, -1 easier */
  shift(delta: number, source: ShiftSource): void
  stepDifficulty(delta: number): void
  setErg(w: number | null, opts?: { silent?: boolean }): void
  askEnd(): void
  cancelEnd(): void
  endRide(): void
  finishStage(): void
  closeDone(): void
  savePending(): void
  resume(): void
  discard(): void
}

/**
 * The indoor ride state for the 3D view: the Bluetooth session, the ride mode, Get ready,
 * the controls bar, recording and the done screen. `world` gives the view's pause and restart
 */
export function useIndoorRide(sliderWatts: number, points: ElevationPoint[], world: { routeName?: string; ready?: boolean; worldId?: string; journeyKey?: string; isRace(): boolean; initialWorkout?: WorkoutPick | null; setPaused(p: boolean): void; restart(): void; paused: boolean; figures: WorldFigures | null; onControllerAction?: (a: ControllerAction) => void; onErgShift?: (delta: number) => boolean; onErgTrim?: (deltaW: number) => boolean }): IndoorRide {
  registerIndoorStrings()
  const { t, i18n } = useTranslation()
  // The Ride app's one session: devices paired in the Garage or an earlier ride stay connected
  const [session] = useState(() => getSharedSession())
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot)
  const [mode, setMode] = useState<RideMode>('preview')
  const [pick, setPick] = useState<WorkoutPick | null>(world.initialWorkout ?? null)
  const [setupOpen, setSetupOpen] = useState(!!world.initialWorkout)
  const [moreOpen, setMoreOpen] = useState(false)
  const [endAsk, setEndAsk] = useState(false)
  const [autoPaused, setAutoPaused] = useState(false)
  const [done, setDone] = useState<RideRecord | null>(null)
  const [saveStatus, setSaveStatus] = useState<SaveStatus | null>(null)
  const { getToken, login, isAuthenticated, user } = useAuth()
  const coachOwner = isAuthenticated ? user?.sub : DEVICE
  const [recordingOwner, setRecordingOwner] = useState<string>()
  const recording = useRef<{ owner: string; race: boolean } | null>(null)
  const [doneGhosts, setDoneGhosts] = useState<GhostTrack[]>([])
  const [saveHr, setSaveHrState] = useState<boolean | null>(null)
  const [deleteError, setDeleteError] = useState<Exclude<DeleteResult, 'ok'> | null>(null)
  const [pending, setPending] = useState<RideRecord | null>(null)
  // The difficulty lives in the session (per trainer, re-read when it connects); bump re-renders
  const [, bump] = useState(0)
  const [erg, setErgState] = useState<number | null>(null)
  const workout = useErgWorkout(session, mode !== 'preview', world.paused, setErgState)
  const [key] = useState(() => world.journeyKey ?? routeKey(points))
  const [pendingReady] = useState(() => activeRideFor(key))
  const [ghostRefresh, setGhostRefresh] = useState(0)
  const ghostStart = pending?.samples[0]?.dist ?? world.figures?.distanceM ?? 0
  const ghosts = useGhosts(points, key, getToken, ghostStart, ghostRefresh)
  const ghostsRef = useRef(ghosts)
  // The rider's own weight and CdA reach the physics interface (and the trainer's air term)
  const { kg, cda } = ghosts.estimate
  useEffect(() => { session.mux.setRider({ weightKg: kg, cda, crr: CRR }, Date.now()) }, [session, kg, cda])
  useEffect(() => { ghostsRef.current = ghosts })
  const worldRef = useRef(world)
  useEffect(() => { worldRef.current = world })
  // A controller's pause button only acts once a ride runs (the preview waits paused)
  const modeRef = useRef(mode)
  useEffect(() => { modeRef.current = mode })

  // A new landscape can replace the course within a single trainer session.
  useEffect(() => { session.setRoute(points) }, [session, points])
  useEffect(() => {
    session.open()
    let live = true
    void pendingReady.then((r) => {
      if (!live || !r) return
      setPick(null)
      setPending(r)
      setSetupOpen(true)
    })
    return () => {
      live = false
      // The ride ends here, the devices don't (shared-session.ts)
      session.resetRide()
    }
  }, [session, pendingReady])

  const ignoredAt = useRef<Record<ShiftIgnored, number>>({ erg: -Infinity, noControl: -Infinity })
  useEffect(() => {
    const toast = useRouteStore.getState().addToast
    session.setEvents({
      onBack: (kind) => {
        if (kind === 'trainer') toast(t('indoor.trainerBack'), 'success')
      },
      onShiftIgnored: (why) => {
        const now = Date.now()
        if (now - ignoredAt.current[why] < IGNORED_TOAST_MS) return
        ignoredAt.current[why] = now
        toast(t(why === 'erg' ? 'indoor.gearsErg' : 'indoor.gearsNoControl'), 'info')
      },
      onErgShift: (delta) => !!worldRef.current.onErgShift?.(delta),
      onShifterBack: (name) => toast(t('indoor.shifterBack', { name: name || t('indoor.shifter') }), 'success'),
      onShifterGone: (name) => toast(t('indoor.shifterGone', { name: name || t('indoor.shifter') }), 'info'),
      onShifterSilent: (name) => toast(t('indoor.shifterSilent', { name: name || t('indoor.shifter') }), 'error'),
      onShifterStopped: (name) => toast(t('indoor.shifterStopped', { name: name || t('indoor.shifter') }), 'error'),
      onAutoPause: (p) => {
        setAutoPaused(p)
        worldRef.current.setPaused(p)
      },
      onFirstCap: (cap) => useRouteStore.getState().addToast(t('indoor.capNotice', { cap: Math.round(cap) }), 'info'),
      // A controller button mapped in the Garage (controller-map.ts); harder / softer shift in the session
      onControllerAction: (a) => {
        if (a === 'pause') {
          if (modeRef.current !== 'preview') worldRef.current.setPaused(!worldRef.current.paused)
        }
        else if (a === 'lap') toast(t(session.markLap() ? 'indoor.lapMarked' : 'indoor.lapNotYet'), 'info')
        else worldRef.current.onControllerAction?.(a)
      },
    })
    return () => session.setEvents({})
  }, [session, t])

  // A Click that can't be read (locked to Zwift, or a Play that encrypts) says so in a toast
  // too, not only in its row: the rider may be looking at the trainer, not the sheet
  const shifterLink = snap.shifter.link
  const shifterName = snap.shifter.name
  useEffect(() => {
    if (shifterLink.status !== 'failed' || (shifterLink.reason !== 'notController' && shifterLink.reason !== 'encrypted')) return
    useRouteStore.getState().addToast(t(`indoor.${shifterLink.reason}`, { name: shifterName || t('indoor.shifter') }), 'error')
  }, [shifterLink, shifterName, t])

  useEffect(() => { session.mux.setSlider(sliderWatts, Date.now()) }, [session, sliderWatts])
  useEffect(() => { session.setPaused(world.paused) }, [session, world.paused])
  useEffect(() => { if (world.figures) session.setFigures(world.figures) }, [session, world.figures])

  const startWorkout = workout.start
  const begin = useCallback((m: 'sim' | 'trainer') => {
    const plan = worldRef.current.isRace() ? null : pick
    if (plan && plan.workout.date !== localDate()) {
      setPick(null)
      useRouteStore.getState().addToast(t('indoor.wkExpired'), 'info')
      return
    }
    session.armPedalStart(null)
    session.setMode(m)
    if (m === 'trainer') {
      recording.current = coachOwner ? { owner: coachOwner, race: worldRef.current.isRace() } : null
      setRecordingOwner(coachOwner)
      session.startRecording(key, plan?.workout.name, worldRef.current.routeName, worldRef.current.worldId)
      session.setGhosts(plan ? [] : ghostsRef.current.tracks())
    }
    if (plan) startWorkout(m === 'sim' && plan.mode === 'erg' ? { ...plan, mode: 'pacer' } : plan)
    setPick(null)
    setMode(m)
    setSetupOpen(false)
    setPending(null)
    worldRef.current.setPaused(false)
  }, [session, key, pick, startWorkout, t, coachOwner])
  const start = useCallback(() => begin('trainer'), [begin])

  // Only an explicit Today/library start can skip setup. Never auto-start
  // on a later reconnect, an ERG control request or an unfinished ride.
  const quick = useRef(!!world.initialWorkout?.quickStart && snap.powerFrom !== null)
  useEffect(() => {
    if (!world.ready || !quick.current) return
    let live = true
    void pendingReady.then(record => {
      if (!live || !quick.current) return
      quick.current = false
      if (record || !pick || pick !== world.initialWorkout || pick.mode === 'erg' ||
          !setupOpen || mode !== 'preview' || world.isRace() || document.hidden) return
      const devices = session.getSnapshot()
      if (devices.supported && devices.powerFrom !== null) start()
    })
    return () => { live = false }
  }, [world, pendingReady, pick, setupOpen, mode, session, start])

  // "Pedal to start": while Get ready shows a connected power source, 2 s over 30 W starts the ride
  const sourceReady = !pick && setupOpen && mode !== 'trainer' && snap.powerFrom !== null && !pending
  useEffect(() => {
    if (!sourceReady) return
    session.armPedalStart(start)
    return () => session.armPedalStart(null)
  }, [session, sourceReady, start])

  const stepDifficulty = useCallback((delta: number) => {
    const next = Math.max(0, Math.min(1, Math.round((session.difficulty + delta) * 10) / 10))
    if (next === session.difficulty) return
    if (next < 1 && session.difficulty === 1) {
      try {
        if (!localStorage.getItem(HINT_KEY)) {
          localStorage.setItem(HINT_KEY, '1')
          useRouteStore.getState().addToast(t('indoor.difficultyHint'), 'info')
        }
      } catch {
        // storage blocked: no hint memory
      }
    }
    session.setDifficulty(next)
    bump((n) => n + 1)
  }, [session, t])

  // Riding with real watts: Esc asks to end the ride, − / + change the difficulty (UX §2)
  const riding = mode === 'trainer' && !setupOpen && !done
  useEffect(() => {
    if (!riding) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return
      if (e.key === 'Escape') {
        e.stopPropagation()
        setEndAsk(true)
      } else if (e.key === '-' || e.key === '+' || e.key === '=') {
        if (worldRef.current.onErgTrim?.(e.key === '-' ? -5 : 5)) {
          e.stopPropagation()
          return
        }
        e.stopPropagation()
        stepDifficulty(e.key === '-' ? -0.1 : 0.1)
      } else if (e.key === '[' || e.key === ']') {
        // Virtual gears without a Click: [ easier, ] harder
        e.stopPropagation()
        session.shift(e.key === ']' ? 1 : -1, 'keys')
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [riding, stepDifficulty, session])


  function endRide() {
    setEndAsk(false)
    worldRef.current.setPaused(true)
    const finished = workout.finishRide()
    const current = recording.current
    recording.current = null
    if (session.ergWatts() !== null) session.holdWatts(null)
    setErgState(null)
    const coach = current && current.owner === coachOwner ? {
      ...current, workout: current.race ? undefined : finished?.review,
    } : undefined
    void session.endRide(coach).then(async (r) => {
      session.setMode('preview')
      setMode('preview')
      setSaveStatus(null)
      setDoneGhosts(session.ghostTracks())
      setDone(r)
      session.setGhosts([])
      setSaveHrState(null)
      if (isAuthenticated) void getSaveHr(getToken).then(setSaveHrState)
      setGhostRefresh((n) => n + 1)
      if (r) {
        const status = await uploadFinishedRide(r, getToken, i18n.language)
        track('ride_sync', { status })
        setSaveStatus(status)
      }
    })
  }

  return {
    session,
    snap,
    mode,
    setupOpen,
    moreOpen,
    endAsk,
    autoPaused,
    done,
    saveStatus,
    login,
    loggedIn: isAuthenticated,
    coachOwner,
    recordingOwner: coachOwner === recordingOwner ? recordingOwner : undefined,
    getToken,
    doneGhosts,
    saveHr,
    setSaveHr: (v) => {
      setSaveHrState(v)
      void putSaveHr(getToken, v).then((ok) => { if (!ok) setSaveHrState(!v) })
    },
    deleteError,
    deleteDone: () => {
      const r = done
      if (!r) return
      setDeleteError(null)
      void deleteRemote(r, getToken).then(async (res) => {
        // Not gone from the account: say why; Delete stays as the retry
        if (res !== 'ok') return setDeleteError(res)
        await deleteRide(r.id)
        workout.clearResult()
        setDone(null)
        setGhostRefresh((n) => n + 1)
      })
    },
    pending,
    pendingReady,
    difficulty: session.difficulty,
    ghosts,
    erg,
    workout,
    pick,
    setPick,
    openSetup: () => {
      track('ride_setup')
      setMoreOpen(false)
      setSetupOpen(true)
    },
    closeSetup: () => {
      setPick(null)
      setSetupOpen(false)
    },
    toggleMore: () => setMoreOpen((v) => !v),
    rideWithout: () => begin('sim'),
    start,
    connect: (target, name) => { void session.connect(target, name) },
    reconnectRemembered: (kind) => { void session.reconnectRemembered(kind) },
    reconnect: (kind) => { void session.reconnect(kind) },
    disconnect: (kind) => session.disconnect(kind),
    connectShifter: () => { void session.connectShifter() },
    reconnectShifter: () => { void session.reconnectShifter() },
    reconnectRememberedShifter: () => { void session.reconnectRememberedShifter() },
    disconnectShifter: () => session.disconnectShifter(),
    rememberedShifter: session.rememberedShifter(),
    shift: (delta, source) => session.shift(delta, source),
    stepDifficulty,
    setErg: (w, opts) => {
      session.holdWatts(w)
      setErgState(w)
      if (w === null && !opts?.silent) useRouteStore.getState().addToast(t('indoor.backToGrade'), 'info')
    },
    askEnd: () => {
      setMoreOpen(false)
      setEndAsk(true)
    },
    cancelEnd: () => setEndAsk(false),
    finishStage: () => {
      // Stage results return straight to the race page, bypassing Done.
      // Detach the recorder synchronously before the shared session resets.
      const current = recording.current
      recording.current = null
      void session.endRide(current?.owner === coachOwner && current?.race ? current : undefined)
        .then(record => { if (record) return uploadFinishedRide(record, getToken, i18n.language) })
    },
    endRide,
    savePending: () => {
      if (!pending || session.recorder) return
      // Close the checkpoint with its original samples, without starting sensors
      // or crediting a newly selected workout to an earlier recording.
      session.resumeRecording(pending)
      setPending(null)
      setSetupOpen(false)
      endRide()
    },
    closeDone: () => {
      workout.clearResult()
      setDone(null)
      setDeleteError(null)
    },
    resume: () => {
      if (pending) {
        recording.current = null
        setRecordingOwner(undefined)
        track('ride_resume')
        session.resumeRecording(pending)
      }
      setPending(null)
    },
    discard: () => {
      if (pending) {
        track('ride_discard')
        void deleteRide(pending.id)
      }
      setPending(null)
      if (!worldRef.current.journeyKey) worldRef.current.restart()
    },
  }
}
