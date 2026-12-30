// One indoor session per open 3D view: the device manager (created on open, disposed on
// close, so React's double mount in dev gets a fresh one), the power mux the fly loop reads,
// the grade sent to the trainer, the recorder, auto-pause, the HUD's 3 s power and "Pedal to
// start", the virtual gear and the Zwift Click that shifts it. A plain external store for
// useSyncExternalStore: no React, no route-store.

import { track } from '../analytics'
import { canSync } from '../access'
import { ASPHALT_CRR } from '@terrae/engine/environment'
import { DeviceManager, type ConnectTarget, type DeviceKind, type IndoorSnapshot } from './device-manager'
import { FALLBACK_RANGE, GradeSender, setSim, setTargetPower, trainerGrade } from './ftms-control'
import { DEFAULT_GEAR, gearFactor, gearedCda, shiftGear } from './gears'
import type { ShifterView } from './shifter'
import { ControllerHub, type ControllerPress, type LockPhase, type LockTestResult } from './controllers'
import type { ControllerAction } from './controller-map'
import { bleLog } from './ble-log'
import { IDLE } from './reconnect'
import { PedalStart, PowerMux, RollingAverage } from './power-source'
import { activityTitle, AutoPause, Recorder, positionAt, type RideRecord } from './recorder'
import { saveRide } from './ride-store'
import { distanceAfter, ghostPositions, liveGap, type GhostKind, type GhostPosition, type GhostTrack } from './ghosts'
import type { BtApi } from './web-bluetooth'

/** The device manager's snapshot plus the shift remote and the virtual gear */
export interface SessionSnapshot extends IndoorSnapshot {
  /** One controller for the ride's one-slot UI (a connected one first) */
  shifter: ShifterView
  /** Every Zwift controller (a Click v2 is two pucks), for the Garage */
  controllers: ShifterView[]
  /** 1-based, 1 = easiest (gears.ts) */
  gear: number
}

export function emptySnapshot(supported: boolean, gear = DEFAULT_GEAR): SessionSnapshot {
  const v = (kind: DeviceKind) => ({ kind, name: null, link: IDLE })
  return { supported, trainer: v('trainer'), hr: v('hr'), power: v('power'), cadence: v('cadence'), powerFrom: null, cadenceFrom: null, remembered: [], shifter: { kind: 'shifter', name: null, link: IDLE }, controllers: [], gear }
}

/** Why a shift changed nothing: Hold watts is on, or no trainer takes the grade */
export type ShiftIgnored = 'erg' | 'noControl'
/** Where a shift came from (BLE log) */
export type ShiftSource = 'click' | 'keys' | 'buttons'

/** What the session reads from the world each HUD frame */
export interface WorldFigures {
  distanceM: number
  /** Cumulative cycling distance across maps. Positions still use the local course. */
  journeyM?: number
  speedKmh: number
  /** Road grade, percent */
  grade: number
  /** Rolling resistance of the road surface here (asphalt ASPHALT_CRR); absent = asphalt */
  crr?: number
}

export interface RoutePoint {
  lat: number
  lng: number
  distance: number
  elevation: number
}

export type SessionMode = 'preview' | 'sim' | 'trainer'

/** One ghost right now (1 Hz): the gap (s, positive = I'm behind) and where it is relative to me (m) */
export interface GhostLive {
  kind: GhostKind
  gap: number | null
  deltaM: number | null
}

/** Save the ride in progress at least this often (spec C1) */
export const SAVE_EVERY_MS = 10_000
export const DIFFICULTY_KEY = 'rideplanner:indoor-difficulty'
/** Race mode: the trainer's Cw is re-sent when the draft factor moves this much */
export const DRAFT_STEP = 0.05

function readDifficulty(id: string | null): number {
  try {
    const v = Number(localStorage.getItem(`${DIFFICULTY_KEY}:${id ?? 'any'}`))
    return Number.isFinite(v) && v >= 0 && v <= 100 && localStorage.getItem(`${DIFFICULTY_KEY}:${id ?? 'any'}`) !== null ? v / 100 : 1
  } catch {
    return 1
  }
}

export interface SessionEvents {
  onBack?(kind: DeviceKind, name: string): void
  /** The ride paused or resumed itself (auto-pause at 0 W) */
  onAutoPause?(paused: boolean): void
  /** The first time in a ride the sent grade is clamped */
  onFirstCap?(cap: number): void
  /** A shift that changes nothing (said, never dropped silently) */
  onShiftIgnored?(why: ShiftIgnored): void
  /** The Zwift Click came back by itself, or didn't */
  onShifterBack?(name: string): void
  onShifterGone?(name: string): void
  /** Connected, but the Click sends nothing; or a Click v2 that stopped sending */
  onShifterSilent?(name: string): void
  onShifterStopped?(name: string): void
  /** A controller button mapped to something other than a shift (look behind, pause…) */
  onControllerAction?(action: ControllerAction): void
  /** In ERG mode, a shifter press (+1 / -1) can be handled by tactical Race ERG; return true if handled */
  onErgShift?(delta: number, source: ShiftSource): boolean
}

export class IndoorSession {
  readonly mux: PowerMux
  readonly avg = new RollingAverage(3000)
  private mgr: DeviceManager | null = null
  private shifter: ControllerHub | null = null
  private pressListeners = new Set<(p: ControllerPress) => void>()
  private unsub: (() => void) | null = null
  private snap: SessionSnapshot
  private listeners = new Set<() => void>()
  private pedal = new PedalStart()
  private onPedal: (() => void) | null = null
  private events: SessionEvents = {}
  private readonly bt: BtApi | null
  private readonly now: () => number
  private grades: GradeSender
  private figures: WorldFigures | null = null
  private points: readonly RoutePoint[] = []
  private mode: SessionMode = 'preview'
  private paused = true
  private autoPaused = false
  private auto = new AutoPause()
  private timer: ReturnType<typeof setInterval> | null = null
  private lastSave = 0
  private capShown = false
  private ergTarget: number | null = null
  recorder: Recorder | null = null
  private ghosts: GhostTrack[] = []
  private live: GhostLive[] = []
  /** 0..1, per trainer (B4) */
  difficulty = 1
  /** The virtual gear, 1..GEAR_COUNT */
  private gear = DEFAULT_GEAR
  /** Race mode: the share of CdA left behind other riders (lib/race draftFactorFor), 1 alone */
  private draft = 1

  constructor(bt: BtApi | null, sliderWatts: number, now: () => number = () => Date.now()) {
    this.bt = bt
    this.now = now
    this.mux = new PowerMux(sliderWatts)
    this.snap = emptySnapshot(!!bt)
    // The air term follows the gear too (gears.ts): Cw x k³, and in a race the draft (setDraft)
    this.grades = new GradeSender((g) => { void this.mgr?.command(setSim(g, gearedCda(this.mux.rider.cda * this.draft, gearFactor(this.gear)), this.crr())) }, now)
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }

  getSnapshot = (): SessionSnapshot => this.snap

  setEvents(e: SessionEvents): void {
    this.events = e
  }

  open(): void {
    if (this.mgr) return
    const mgr = new DeviceManager(this.bt, {
      now: this.now,
      onPower: (w, now) => this.onPower(w, now),
      onBack: (kind, name) => this.events.onBack?.(kind, name),
      onControl: () => {
        this.grades.reset()
        if (this.ergTarget !== null) void this.mgr?.command(setTargetPower(this.ergTarget))
        else this.offerGrade()
      },
    })
    this.mgr = mgr
    this.shifter = new ControllerHub(this.bt, {
      now: this.now,
      onPress: (p) => this.onControllerPress(p),
      onChange: () => this.rebuild(),
      onBack: (name) => this.events.onShifterBack?.(name),
      onGone: (name) => this.events.onShifterGone?.(name),
      onSilent: (name) => this.events.onShifterSilent?.(name),
      onStopped: (name) => this.events.onShifterStopped?.(name),
    })
    // Remembered controllers come back on their own: getDevices(), no chooser (controllers.ts)
    void this.shifter.acquire()
    let trainerId: string | null = null
    this.unsub = mgr.subscribe(() => {
      this.rebuild(false)
      const id = this.snap.trainer.name
      if (id !== trainerId && id) {
        trainerId = id
        this.difficulty = readDifficulty(id)
      }
      this.emit()
    })
    this.rebuild(false)
    this.timer = setInterval(() => this.tick(), 1000)
    this.emit()
  }

  /**
   * End of a ride (the 3D view closes): forget the ride, keep the devices. The recorder is saved
   * and dropped, ghosts, Hold watts, the race's draft, the route and the mode go back to
   * preview; the trainer, sensors and Zwift Click stay connected for the next ride
   */
  resetRide(): void {
    if (this.recorder && this.recorder.takeDirty()) void saveRide(this.recorder.ride)
    this.recorder = null
    this.ghosts = []
    this.live = []
    this.figures = null
    this.points = []
    this.ergTarget = null
    this.draft = 1
    this.capShown = false
    this.onPedal = null
    this.pedal.reset()
    this.paused = true
    this.autoPaused = false
    this.auto.reset()
    this.events = {}
    this.mode = 'preview'
    this.mux.use('slider', this.now())
    // The next ride's first grade goes out at once
    this.grades.reset()
    this.emit()
  }

  /** Every device let go: an explicit disconnect of everything, a sign-out or the tab closing */
  close(): void {
    this.resetRide()
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.unsub?.()
    this.unsub = null
    this.mgr?.dispose()
    this.mgr = null
    this.shifter?.dispose()
    this.shifter = null
    this.grades.dispose()
    this.onPedal = null
    this.avg.clear()
    this.mux.clearTrainer(this.now())
    this.mux.use('slider', this.now())
    this.snap = emptySnapshot(!!this.bt, this.gear)
    this.emit()
  }

  connect(target: ConnectTarget, name?: string): Promise<void> {
    return this.mgr?.connect(target, name) ?? Promise.resolve()
  }

  connectSaved(): Promise<boolean> {
    return this.mgr?.connectSaved() ?? Promise.resolve(false)
  }

  reconnectRemembered(kind: DeviceKind): Promise<void> {
    return this.mgr?.reconnectRemembered(kind) ?? Promise.resolve()
  }

  reconnect(kind: DeviceKind): Promise<void> {
    return this.mgr?.reconnect(kind) ?? Promise.resolve()
  }

  disconnect(kind: DeviceKind): void {
    this.mgr?.disconnect(kind)
  }

  /** The Zwift Click: chooser, one-tap reconnect, × */
  connectShifter(name?: string): Promise<void> {
    return this.shifter?.connect(name) ?? Promise.resolve()
  }

  reconnectShifter(): Promise<void> {
    return this.shifter?.reconnect() ?? Promise.resolve()
  }

  reconnectRememberedShifter(): Promise<void> {
    return this.shifter?.reconnectRemembered() ?? Promise.resolve()
  }

  disconnectShifter(): void {
    this.shifter?.disconnect()
  }

  rememberedShifter(): string | null {
    return this.shifter?.rememberedName() ?? null
  }

  /** The Garage's controllers card: remembered ones, × and forget per device, every press */
  rememberedControllers(): Array<{ id: string; name: string }> {
    return this.shifter?.rememberedList() ?? []
  }

  disconnectController(id: string): void {
    this.shifter?.disconnectOne(id)
  }

  forgetController(id: string): void {
    this.shifter?.forget(id)
  }

  /** "Keep left puck awake (experimental)" (controllers.ts) */
  controllersKeepAwake(): boolean {
    return this.shifter?.keepAwake() ?? false
  }

  setControllersKeepAwake(on: boolean): void {
    this.shifter?.setKeepAwake(on)
  }

  /** The Garage's lock experiment on one puck (controllers.ts runLockTest) */
  runControllerLockTest(id: string, onPhase: (p: LockPhase, r?: LockTestResult) => void): Promise<LockTestResult | null> {
    return this.shifter?.runLockTest(id, onPhase) ?? Promise.resolve(null)
  }

  onControllerPressed(fn: (p: ControllerPress) => void): () => void {
    this.pressListeners.add(fn)
    return () => { this.pressListeners.delete(fn) }
  }

  /** A controller press: shifts for harder / softer, the ride's handler for the rest */
  private onControllerPress(p: ControllerPress): void {
    for (const fn of this.pressListeners) fn(p)
    this.controllerAction(p.action, 'click')
  }

  controllerAction(action: ControllerAction, source: ShiftSource): void {
    if (action === 'harder') this.shift(1, source)
    else if (action === 'softer') this.shift(-1, source)
    else if (action !== 'none') this.events.onControllerAction?.(action)
  }

  /**
   * One shift (+1 harder, -1 easier) from the Click, the keys or the on-screen buttons. In Hold
   * watts the trainer holds the watts whatever the gear: nothing changes, and the rider is told.
   * Riding with a trainer that takes the grade, the new gear goes out at once
   */
  shift(delta: number, source: ShiftSource): void {
    if (this.ergTarget !== null) {
      if (this.events.onErgShift?.(delta, source)) {
        bleLog('erg-shift', { source, delta })
        return
      }
      bleLog('shift-ignored', { source, delta, why: 'erg' })
      this.events.onShiftIgnored?.('erg')
      return
    }
    const next = shiftGear(this.gear, delta)
    bleLog('shift', { source, delta, from: this.gear, to: next })
    if (next === this.gear) return
    this.gear = next
    if (this.mode === 'trainer' && !this.controlled()) this.events.onShiftIgnored?.('noControl')
    this.offerGrade(true)
    this.rebuild()
  }

  /**
   * Race mode, SIM only: the trainer's Cw follows the draft factor, so the shelter is felt in
   * the legs. Sent like a shift (the grade alone may not move) when it changes by DRAFT_STEP;
   * ERG ignores it (offerGrade does nothing while watts are held)
   */
  setDraft(factor: number): void {
    const f = Math.max(0.4, Math.min(1, factor))
    if (Math.abs(f - this.draft) < DRAFT_STEP && !(f === 1 && this.draft !== 1)) return
    this.draft = f
    this.offerGrade(true)
  }

  draftNow(): number {
    return this.draft
  }

  gearNow(): number {
    return this.gear
  }

  setRoute(points: readonly RoutePoint[]): void {
    this.points = points
  }

  setMode(mode: SessionMode): void {
    if (mode === 'trainer' && this.mode !== 'trainer') this.capShown = false
    this.mode = mode
    this.mux.use(mode === 'trainer' ? 'trainer' : 'slider', this.now())
    if (mode === 'trainer') this.offerGrade()
  }

  /** A manual lap at the rider's position (a controller button): false when nothing recorded yet */
  markLap(): boolean {
    const at = this.recorder?.mark() ?? null
    bleLog('lap', { at })
    return at !== null
  }

  setPaused(p: boolean): void {
    if (p === this.paused) return
    this.paused = p
    if (!p) {
      this.autoPaused = false
      this.auto.reset()
      this.recorder?.breakRun()
    }
  }

  isAutoPaused(): boolean {
    return this.autoPaused
  }

  /** The world's figures (every HUD frame): the grade the trainer gets follows them, and so does its Crr (the road surface) */
  setFigures(f: WorldFigures): void {
    const before = this.crr()
    this.figures = f
    // Onto gravel or cobbles: the trainer gets the new rolling resistance now, even on a steady grade
    this.offerGrade(Math.abs(this.crr() - before) > 1e-4)
  }

  /** The rolling resistance sent: the rider's own (for asphalt) times the road surface's ratio */
  crr(): number {
    const road = this.figures?.crr ?? ASPHALT_CRR
    return this.mux.rider.crr * (road / ASPHALT_CRR)
  }

  setDifficulty(d: number): void {
    this.difficulty = Math.max(0, Math.min(1, Math.round(d * 10) / 10))
    try {
      localStorage.setItem(`${DIFFICULTY_KEY}:${this.snap.trainer.name ?? 'any'}`, String(Math.round(this.difficulty * 100)))
    } catch {
      // storage blocked: kept for this ride only
    }
    this.offerGrade()
    this.emit()
  }

  /** "Hold watts" (ERG, B7): a target in watts, or null to go back to the road grade */
  holdWatts(target: number | null): void {
    this.ergTarget = target === null ? null : Math.max(0, Math.round(target))
    if (this.ergTarget !== null) {
      if (this.recorder) this.recorder.ride.erg = true
      void this.mgr?.command(setTargetPower(this.ergTarget))
    } else {
      this.grades.reset()
      this.offerGrade()
    }
    this.emit()
  }

  ergWatts(): number | null {
    return this.ergTarget
  }

  /** Start recording (real power only, from now on: never backwards) */
  startRecording(routeKey: string, workoutName?: string, routeName?: string, worldId?: string): void {
    if (this.recorder) return
    this.recorder = Recorder.start(routeKey, this.now(), this.difficulty)
    this.recorder.ride.trainer = this.mode === 'trainer'
    this.recorder.ride.activityTitle = activityTitle(workoutName, routeName)
    if (worldId) this.recorder.ride.worldId = worldId
  }

  /** Carry on an unfinished ride after a reload */
  resumeRecording(ride: RideRecord): void {
    this.recorder = new Recorder(ride)
    this.recorder.breakRun()
  }

  /** End the ride: the record is finished and saved; null when nothing was recorded */
  async endRide(coach?: RideRecord['coach']): Promise<RideRecord | null> {
    const r = this.recorder
    this.recorder = null
    if (!r || r.ride.samples.length === 0) return null
    r.ride.status = 'done'
    if (coach) r.ride.coach = coach
    // Persist the queue marker before navigation can interrupt the first upload.
    if (canSync(r.ride.owner) && r.ride.samples.length >= 2) r.ride.upload = 'queued'
    const saved = await saveRide(r.ride)
    track(saved ? 'ride_saved' : 'ride_save_error')
    return r.ride
  }

  /** The ghosts to race this ride, main first (spec D3) */
  setGhosts(g: GhostTrack[]): void {
    this.ghosts = g
    this.live = []
  }

  /** The ghosts this ride races (for the done screen) */
  ghostTracks(): GhostTrack[] {
    return this.ghosts
  }

  /** The ghosts' gaps and offsets, refreshed every second */
  ghostLive(): GhostLive[] {
    return this.live
  }

  /**
   * Where each ghost is at `elapsedS` seconds of my moving time (default: now), as route
   * distances: the 3D world draws its ghost riders from this (no shadow, no collision)
   */
  ghostPositions(elapsedS?: number): GhostPosition[] {
    const rec = this.recorder
    if (!rec || rec.ride.samples.length === 0) return []
    return ghostPositions(this.ghosts, rec.ride.samples[0].dist, elapsedS ?? rec.movingS)
  }

  armPedalStart(fn: (() => void) | null): void {
    this.onPedal = fn
    this.pedal.reset()
  }

  power3s(): number | null {
    return this.avg.value(this.now())
  }

  /** Moving time of this ride so far, seconds (the HUD's time figure); 0 before the first sample */
  elapsedS(): number {
    return this.recorder?.movingS ?? 0
  }

  // --- internals ---

  private onPower(w: number | null, now: number): void {
    if (w === null) {
      this.mux.clearTrainer(now)
      this.avg.clear()
      this.pedal.reset()
      return
    }
    this.mux.pushTrainer(w, now)
    this.avg.push(w, now)
    if (this.autoPaused && w > 0) {
      this.autoPaused = false
      this.auto.reset()
      this.events.onAutoPause?.(false)
    }
    if (this.onPedal && this.pedal.push(w, now)) {
      const fn = this.onPedal
      this.onPedal = null
      this.pedal.reset()
      fn()
    }
  }

  private controlled(): boolean {
    const t = this.snap.trainer
    return t.link.status === 'connected' && t.control === 'ok'
  }

  private neutralRoad = false

  setNeutralRoad(neutral: boolean): void {
    if (neutral === this.neutralRoad) return
    this.neutralRoad = neutral
    this.offerGrade(true)
  }

  private offerGrade(force = false): void {
    if (this.mode !== 'trainer' || this.ergTarget !== null || !this.figures) return
    const t = this.snap.trainer
    if (!this.controlled()) return
    const g = trainerGrade(this.figures.grade, this.difficulty, t.range ?? FALLBACK_RANGE, gearFactor(this.gear), this.crr())
    if (g.capped && !this.capShown && g.felt > 0) {
      this.capShown = true
      this.events.onFirstCap?.((t.range ?? FALLBACK_RANGE).max)
    }
    this.grades.offer(this.neutralRoad ? 0 : g.sent, force)
  }

  /** The snapshot from the device manager, the shifter and the gear (`notify`: tell React) */
  private rebuild(notify = true): void {
    const base = this.mgr?.getSnapshot() ?? emptySnapshot(!!this.bt)
    this.snap = { ...base, shifter: this.shifter?.getView() ?? emptySnapshot(!!this.bt).shifter, controllers: this.shifter?.views() ?? [], gear: this.gear }
    if (notify) this.emit()
  }

  private tick(): void {
    const now = this.now()
    this.mux.tick(now)
    const f = this.figures
    if (this.mode !== 'trainer' || !f) return
    const r = this.mux.reading(now)
    const watts = r.coasting ? null : r.watts
    if (!this.paused && this.auto.push(f.speedKmh, watts, f.grade, now)) {
      this.auto.reset()
      this.autoPaused = true
      this.events.onAutoPause?.(true)
    }
    const rec = this.recorder
    if (!rec) return
    const pos = positionAt(this.points, f.distanceM)
    rec.tick({ now, dist: f.journeyM ?? f.distanceM, lat: pos.lat, lon: pos.lon, ele: pos.ele, speed: f.speedKmh / 3.6, w: watts, rpm: this.snap.cadenceRpm, bpm: this.snap.hr.bpm, paused: this.paused })
    if (this.ghosts.length && rec.ride.samples.length) {
      const start = rec.ride.samples[0].dist
      const elapsed = rec.movingS
      this.live = this.ghosts.map((g) => {
        const at = distanceAfter(g, start, elapsed)
        return { kind: g.kind, gap: liveGap(g, start, f.distanceM, elapsed), deltaM: at === null ? null : at - f.distanceM }
      })
    }
    if (now - this.lastSave >= SAVE_EVERY_MS && rec.takeDirty()) {
      this.lastSave = now
      void saveRide(rec.ride)
    }
  }

  private emit(): void {
    for (const fn of this.listeners) fn()
  }
}
