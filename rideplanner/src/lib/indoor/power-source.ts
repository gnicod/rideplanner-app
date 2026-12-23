// What moves the rider in the 3D world: one PowerSource at a time (spec B1, B8).
// - slider: the step-1 "Simulated power" slider. Never recorded, labelled as simulated.
// - trainer: the watts the trainer's Indoor Bike Data reports. While it is lost or silent the
//   rider coasts on physics (0 W), never falls back to the slider: a slider value must never
//   pass for real power.
// The world's fly loop reads only `PowerMux.watts`, through `subscribe`. Each reading also
// carries the rider's physics (weight, CdA, Crr) so the world can move the rider with their own
// profile instead of the default rider (world-scene steadySpeed: Kenji's side, not wired yet).

import { CRR, DEFAULT_RIDER } from '../ride-time'

export type PowerKind = 'slider' | 'trainer'

/** What the speed model needs about the rider: total mass is weightKg + the bike */
export interface RiderPhysics {
  weightKg: number
  /** Drag area, m² */
  cda: number
  crr: number
}

export const DEFAULT_PHYSICS: RiderPhysics = { weightKg: DEFAULT_RIDER.weightKg, cda: DEFAULT_RIDER.cda, crr: CRR }

export interface PowerReading {
  watts: number
  kind: PowerKind
  /** True for trainer watts while the trainer is lost or silent: 0 W, coasting */
  coasting: boolean
  /** The rider's profile for the speed model */
  rider: RiderPhysics
}

export interface PowerSource {
  readonly kind: PowerKind
  /** Latest watts, or null while there is no fresh reading */
  read(now: number): number | null
}

/** A trainer sample older than this is no reading: the rider coasts */
export const STALE_MS = 3000

export class SliderSource implements PowerSource {
  readonly kind = 'slider' as const
  watts: number
  constructor(watts: number) {
    this.watts = watts
  }
  read(): number {
    return this.watts
  }
}

export class TrainerSource implements PowerSource {
  readonly kind = 'trainer' as const
  private last: { w: number; at: number } | null = null
  push(watts: number, now: number): void {
    this.last = { w: watts, at: now }
  }
  /** The trainer dropped: no reading until the next sample */
  clear(): void {
    this.last = null
  }
  read(now: number): number | null {
    if (!this.last || now - this.last.at > STALE_MS) return null
    return this.last.w
  }
}

export class PowerMux {
  readonly slider: SliderSource
  readonly trainer = new TrainerSource()
  private active: PowerKind = 'slider'
  private listeners = new Set<(r: PowerReading) => void>()
  private lastKey = ''
  rider: RiderPhysics = DEFAULT_PHYSICS

  constructor(sliderWatts: number) {
    this.slider = new SliderSource(sliderWatts)
  }

  get kind(): PowerKind {
    return this.active
  }

  reading(now: number): PowerReading {
    const rider = this.rider
    if (this.active === 'slider') return { watts: this.slider.read(), kind: 'slider', coasting: false, rider }
    const w = this.trainer.read(now)
    return w === null ? { watts: 0, kind: 'trainer', coasting: true, rider } : { watts: w, kind: 'trainer', coasting: false, rider }
  }

  use(kind: PowerKind, now: number): void {
    this.active = kind
    this.emit(now)
  }

  /** The rider's weight and CdA (from the account and the position preset) */
  setRider(r: RiderPhysics, now: number): void {
    this.rider = r
    this.emit(now)
  }

  setSlider(watts: number, now: number): void {
    this.slider.watts = watts
    this.emit(now)
  }

  pushTrainer(watts: number, now: number): void {
    this.trainer.push(watts, now)
    this.emit(now)
  }

  clearTrainer(now: number): void {
    this.trainer.clear()
    this.emit(now)
  }

  /** Re-check staleness (call about once a second) */
  tick(now: number): void {
    this.emit(now)
  }

  subscribe(fn: (r: PowerReading) => void, now: number): () => void {
    this.listeners.add(fn)
    fn(this.reading(now))
    return () => { this.listeners.delete(fn) }
  }

  private emit(now: number): void {
    const r = this.reading(now)
    const key = `${r.kind}:${r.watts}:${r.coasting}:${r.rider.weightKg}:${r.rider.cda}:${r.rider.crr}`
    if (key === this.lastKey) return
    this.lastKey = key
    for (const fn of this.listeners) fn(r)
  }
}

/** Rolling average over the last `windowMs` (the HUD's 3 s power) */
export class RollingAverage {
  private samples: Array<{ v: number; at: number }> = []
  private readonly windowMs: number
  constructor(windowMs = 3000) {
    this.windowMs = windowMs
  }
  push(v: number, now: number): void {
    this.samples.push({ v, at: now })
    this.trim(now)
  }
  clear(): void {
    this.samples = []
  }
  value(now: number): number | null {
    this.trim(now)
    if (this.samples.length === 0) return null
    return this.samples.reduce((s, x) => s + x.v, 0) / this.samples.length
  }
  private trim(now: number): void {
    while (this.samples.length > 0 && now - this.samples[0].at > this.windowMs) this.samples.shift()
  }
}

/** "Pedal to start": over 30 W for 2 s in a row (UX §1) */
export class PedalStart {
  private since: number | null = null
  private readonly minW: number
  private readonly holdMs: number
  constructor(minW = 30, holdMs = 2000) {
    this.minW = minW
    this.holdMs = holdMs
  }
  /** True once the rider has held the power long enough */
  push(watts: number, now: number): boolean {
    if (watts <= this.minW) {
      this.since = null
      return false
    }
    if (this.since === null) this.since = now
    return now - this.since >= this.holdMs
  }
  reset(): void {
    this.since = null
  }
}
