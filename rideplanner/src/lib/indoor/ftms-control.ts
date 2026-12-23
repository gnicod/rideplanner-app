// FTMS Control Point (0x2AD9) and Supported Inclination Range (0x2AD5). Pure encoders and
// decoders, plus the grade rules of spec B2-B5: the grade the trainer gets is the road grade
// x difficulty, clamped to the trainer's range, and commands are coalesced (at most one a
// second, the latest value wins, never queued). A virtual gear (gears.ts) scales what goes out;
// a shift goes out within SHIFT_SLOT_MS, even when the grade barely moves (the flat).

import { gearedGrade } from './gears'

export const FTMS_CONTROL_POINT = 0x2ad9
export const SUPPORTED_INCLINATION_RANGE = 0x2ad5

export const OP = {
  REQUEST_CONTROL: 0x00,
  RESET: 0x01,
  SET_TARGET_POWER: 0x05,
  START: 0x07,
  SET_SIM: 0x11,
  RESPONSE: 0x80,
} as const

export const RESULT_SUCCESS = 0x01

/** Rolling resistance and air (spec B2): planner defaults, still air */
export const SIM_CRR = 0.004
const AIR_DENSITY = 1.225

export interface InclinationRange {
  /** Percent */
  min: number
  max: number
  /** True when the trainer didn't report it and the −10 / +15 fallback applies */
  fallback: boolean
}

export const FALLBACK_RANGE: InclinationRange = { min: -10, max: 15, fallback: true }

/** No trainer simulates more than this (direct-drive tops out around 20-25 %) */
export const MAX_PLAUSIBLE_GRADE = 40

export function requestControl(): Uint8Array {
  return Uint8Array.of(OP.REQUEST_CONTROL)
}

export function startResume(): Uint8Array {
  return Uint8Array.of(OP.START)
}

/**
 * Set Indoor Bike Simulation Parameters (0x11): wind speed sint16 (0.001 m/s), grade sint16
 * (0.01 %), Crr uint8 (0.0001), Cw uint8 (0.01 kg/m, = ½ ρ CdA)
 */
export function setSim(gradePct: number, cda: number, crr = SIM_CRR, windMs = 0): Uint8Array {
  const b = new DataView(new ArrayBuffer(7))
  b.setUint8(0, OP.SET_SIM)
  b.setInt16(1, clampInt(Math.round(windMs * 1000), -32768, 32767), true)
  b.setInt16(3, clampInt(Math.round(gradePct * 100), -32768, 32767), true)
  b.setUint8(5, clampInt(Math.round(crr * 10000), 0, 254))
  b.setUint8(6, clampInt(Math.round(0.5 * AIR_DENSITY * cda * 100), 0, 254))
  return new Uint8Array(b.buffer)
}

/** Set Target Power (0x05): sint16 watts */
export function setTargetPower(watts: number): Uint8Array {
  const b = new DataView(new ArrayBuffer(3))
  b.setUint8(0, OP.SET_TARGET_POWER)
  b.setInt16(1, clampInt(Math.round(watts), 0, 4000), true)
  return new Uint8Array(b.buffer)
}

export interface ControlResponse {
  opcode: number
  result: number
}

/** A Control Point indication: 0x80, the request opcode, the result code */
export function parseControlResponse(v: DataView): ControlResponse | null {
  if (v.byteLength < 3 || v.getUint8(0) !== OP.RESPONSE) return null
  return { opcode: v.getUint8(1), result: v.getUint8(2) }
}

/** Supported Inclination Range: sint16 min, sint16 max, uint16 step, all in 0.1 % */
export function parseInclinationRange(v: DataView): InclinationRange | null {
  if (v.byteLength < 4) return null
  let min = v.getInt16(0, true) / 10
  let max = v.getInt16(2, true) / 10
  // A firmware that reports 0.01 % (a "200 %" max): read it as hundredths
  if (max > MAX_PLAUSIBLE_GRADE || min < -MAX_PLAUSIBLE_GRADE) {
    min /= 10
    max /= 10
  }
  if (!(max > min) || max <= 0 || max > MAX_PLAUSIBLE_GRADE || min < -MAX_PLAUSIBLE_GRADE) return null
  return { min, max, fallback: false }
}

export interface SentGrade {
  /** What the trainer gets, percent */
  sent: number
  /** road x difficulty before the gear and the clamp */
  felt: number
  /** The clamp changed it */
  capped: boolean
}

/**
 * Road grade (percent) x difficulty (0..1), scaled by the virtual gear (factor k, 1 = the
 * neutral gear), clamped to the trainer range (spec B4, B5)
 */
export function trainerGrade(roadPct: number, difficulty: number, range: InclinationRange, gearK = 1, crr = SIM_CRR): SentGrade {
  const felt = roadPct * difficulty
  const geared = gearedGrade(felt, gearK, crr)
  const sent = Math.max(range.min, Math.min(range.max, geared))
  return { sent: Math.round(sent * 100) / 100, felt, capped: Math.abs(sent - geared) > 1e-9 }
}

/** Minimum change that is worth a new command, percentage points */
export const GRADE_STEP = 0.2
export const GRADE_SLOT_MS = 1000
/** A shift waits at most this long since the last command (a tap must feel like a shift) */
export const SHIFT_SLOT_MS = 250
/** Largest road-grade jump sent in one 1 s simulation slot (percentage points): prevents trainer flywheel slams */
export const MAX_GRADE_SLEW = 2.5

/**
 * Coalesces grade commands (spec B3): at most one per GRADE_SLOT_MS, the latest value wins.
 * A change of at least GRADE_STEP goes out in the next free slot; values in between are
 * dropped, never queued. Large road-grade jumps slew smoothly at MAX_GRADE_SLEW per slot so a
 * smart trainer never slams into a wall and back. Clock and timer are injected for tests.
 */
export class GradeSender {
  private lastSent: number | null = null
  private lastAt = -Infinity
  private pending: number | null = null
  /** The pending value is a shift: it goes out even under GRADE_STEP, in a short slot */
  private forced = false
  private timer: ReturnType<typeof setTimeout> | null = null
  private readonly send: (g: number) => void
  private readonly now: () => number

  constructor(send: (g: number) => void, now: () => number = () => Date.now()) {
    this.send = send
    this.now = now
  }

  /**
   * The latest grade to send (call as often as the HUD updates). `force`: a gear change, sent
   * even when the grade moved less than GRADE_STEP (on the flat a shift changes mostly the air
   * term), within SHIFT_SLOT_MS of the last command
   */
  offer(g: number, force = false): void {
    if (!force && this.lastSent !== null && Math.abs(g - this.lastSent) < GRADE_STEP && this.pending === null) return
    this.pending = g
    if (force) this.forced = true
    const wait = this.lastAt + (this.forced ? SHIFT_SLOT_MS : GRADE_SLOT_MS) - this.now()
    if (wait <= 0) {
      if (this.timer) clearTimeout(this.timer)
      this.timer = null
      this.flush()
    } else if (!this.timer || force) {
      if (this.timer) clearTimeout(this.timer)
      this.timer = setTimeout(() => { this.timer = null; this.flush() }, wait)
    }
  }

  /** Forget what was sent (after a reconnect): the next offer goes out at once */
  reset(): void {
    this.lastSent = null
    this.lastAt = -Infinity
    this.pending = null
    this.forced = false
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  dispose(): void {
    this.reset()
  }

  private flush(): void {
    const target = this.pending
    const forced = this.forced
    this.pending = null
    this.forced = false
    if (target === null) return
    if (!forced && this.lastSent !== null && Math.abs(target - this.lastSent) < GRADE_STEP) return
    let g = target
    let slewing = false
    if (!forced && this.lastSent !== null && Math.abs(target - this.lastSent) > MAX_GRADE_SLEW) {
      g = Math.round((this.lastSent + Math.sign(target - this.lastSent) * MAX_GRADE_SLEW) * 100) / 100
      slewing = Math.abs(target - g) >= GRADE_STEP
    }
    this.lastSent = g
    this.lastAt = this.now()
    this.send(g)
    if (slewing && this.pending === null) {
      this.pending = target
      if (this.timer) clearTimeout(this.timer)
      this.timer = setTimeout(() => { this.timer = null; this.flush() }, GRADE_SLOT_MS)
    }
  }
}

function clampInt(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}
