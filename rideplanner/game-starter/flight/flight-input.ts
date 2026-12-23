// The free flight's controls (E6, dev switch ?w3dfly): keys and touch into one FlightInput the vehicle reads each step.
// The plane flies forward by itself; the pilot only turns, looks up / down and changes the speed:
//   keys: A / D or left / right yaw, W / S or up / down pitch the look (W and up push the nose down, as a stick),
//         Q / E lower / raise the target height, Shift x3 speed while held, Space brakes;
//   touch (or a mouse drag): one finger, the horizontal offset from where it went down is the yaw rate (full at 120 px),
//         the vertical movement pitches the look;
//         two fingers (E7a), the first GESTURE_LOCK_PX of motion decides and the choice holds until the fingers lift:
//         both fingers moving the same way vertically (more than the spread changes) = a height drag, the offset from
//         where they went down is the climb rate (up climbs, full at 120 px); otherwise a pinch, the spread sets the
//         speed (x0.25 .. x3 of the height's default, kept after the fingers lift);
//   buttons (E7a, flight-buttons.ts): the up / down arrows bottom-right, held = climb / sink (FlightInput.climb +1 / -1),
//         shown only in flight; they listen on themselves and call press().
// The keys, the height drag and the buttons add into one climb, clamped to -1 .. 1.
// update(dt) folds the held keys into the input once a frame; the listeners only flip flags and slot coordinates, so a
// frame allocates nothing. dispose() removes every listener. flyHud() writes data-fly through the attr sink (no React),
// with the controls hint for FLY_HINT_MS after take-off.

import { cruiseFor, PITCH_MAX, PITCH_MIN, type FlightInput, type FreeFlightVehicle } from './free-flight'
import type { AttrSink } from '@terrae/engine/streaming'

/** Look pitch rate on W / S, rad/s; a one-finger drag this far sideways is a full-rate turn, px; look pitch per px of drag, rad */
export const PITCH_RATE = (40 * Math.PI) / 180
export const DRAG_FULL_PX = 120
export const DRAG_PITCH_RAD = 0.004
/** The pinch's speed range (times the height's default), Shift's factor, data-fly at most this often (ms) */
export const PINCH_MIN = 0.25
export const PINCH_MAX = 3
export const BOOST_X = 3
export const FLY_HUD_MS = 250
/** Two fingers: this much motion (px, either finger from where it went down) decides height drag or pinch */
export const GESTURE_LOCK_PX = 24
/** The hint follows data-fly this long after take-off, ms */
export const FLY_HINT_MS = 6000
export const FLY_HINT = '1 finger turn + look · 2 fingers speed / height'
/** The two-finger gesture: not decided yet, the pinch (speed), the vertical drag (height) */
export const Gesture = { Open: 0, Pinch: 1, Height: 2 } as const
export type Gesture = (typeof Gesture)[keyof typeof Gesture]

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)
const HELD_KEYS = ['left', 'right', 'up', 'down', 'rise', 'sink', 'shift', 'brake'] as const

export class FlightControls {
  /** Times the height's default speed (the pinch) */
  speedX = 1
  /** False: update() leaves the input alone (the fly tool's autopilot writes it) */
  enabled = true
  /** The keys held now */
  private readonly held = { left: false, right: false, up: false, down: false, rise: false, sink: false, shift: false, brake: false }
  /** Two pointer slots: id (-1 = free), down point, last point */
  private readonly ids = [-1, -1]
  private readonly x0 = [0, 0]
  private readonly px = [0, 0]
  private readonly py = [0, 0]
  private readonly y0 = [0, 0]
  private pinch0 = 0
  /** The two-finger gesture, locked from the first GESTURE_LOCK_PX of motion until a finger lifts */
  gesture: Gesture = Gesture.Open
  /** The height drag's offset (px, mean of both fingers, + = down) */
  private heightDy = 0
  /** The climb / sink buttons held */
  private btnUp = false
  private btnDown = false
  private pinchX0 = 1
  private dragDy = 0
  private readonly off: Array<() => void> = []
  readonly input: FlightInput
  private readonly targetAgl: () => number

  /**
   * `surface` takes the presses (only a press on the canvas starts a drag); `moves` takes the move / up / cancel events. The
   * two differ in the app: the stage over the canvas captures every pointer it sees (use-free-look.ts setPointerCapture), and
   * a captured pointer's moves are retargeted to the stage, so a listener on the canvas never sees them. They still bubble to
   * the window, which is what the adapter passes (v1.259.0 shipped with the canvas for both: no turning on the phone)
   */
  constructor(keys: EventTarget, surface: EventTarget, input: FlightInput, targetAgl: () => number, moves: EventTarget = surface) {
    this.input = input
    this.targetAgl = targetAgl
    const on = <E extends Event>(t: EventTarget, k: string, f: (e: E) => void) => {
      const h = f as EventListener
      t.addEventListener(k, h)
      this.off.push(() => t.removeEventListener(k, h))
    }
    on<KeyboardEvent>(keys, 'keydown', (e) => this.key(e, true))
    on<KeyboardEvent>(keys, 'keyup', (e) => this.key(e, false))
    on<FocusEvent>(keys, 'blur', () => { for (const k of HELD_KEYS) this.held[k] = false })
    on<PointerEvent>(surface, 'pointerdown', (e) => this.pDown(e))
    on<PointerEvent>(moves, 'pointermove', (e) => this.pMove(e))
    on<PointerEvent>(moves, 'pointerup', (e) => this.pUp(e))
    on<PointerEvent>(moves, 'pointercancel', (e) => this.pUp(e))
  }

  /** Fold the held keys and the drag into the input (once a frame, before the vehicle steps) */
  update(dt: number): void {
    if (!this.enabled) return
    const i = this.input
    const one = this.ids[0] >= 0 && this.ids[1] < 0
    const keySteer = (this.held.right ? 1 : 0) - (this.held.left ? 1 : 0)
    i.steer = one ? clamp((this.px[0] - this.x0[0]) / DRAG_FULL_PX, -1, 1) : keySteer
    const pitchKeys = (this.held.down ? 1 : 0) - (this.held.up ? 1 : 0)
    i.pitchLook = clamp(i.pitchLook + pitchKeys * PITCH_RATE * dt - this.dragDy * DRAG_PITCH_RAD, PITCH_MIN, PITCH_MAX)
    this.dragDy = 0
    const keyClimb = (this.held.rise ? 1 : 0) - (this.held.sink ? 1 : 0) + (this.btnUp ? 1 : 0) - (this.btnDown ? 1 : 0)
    i.climb = clamp(keyClimb - (this.gesture === Gesture.Height ? this.heightDy / DRAG_FULL_PX : 0), -1, 1)
    i.brake = this.held.brake ? 1 : 0
    const x = this.speedX * (this.held.shift ? BOOST_X : 1)
    i.cruise = x === 1 ? null : cruiseFor(this.targetAgl()) * x
  }

  /** A climb (+1) / sink (-1) button went down or up (flight-buttons.ts) */
  press(dir: 1 | -1, down: boolean): void {
    if (dir > 0) this.btnUp = down
    else this.btnDown = down
  }

  dispose(): void {
    for (const f of this.off) f()
    this.off.length = 0
  }

  private key(e: KeyboardEvent, d: boolean): void {
    switch (e.code) {
      case 'KeyA': case 'ArrowLeft': this.held.left = d; break
      case 'KeyD': case 'ArrowRight': this.held.right = d; break
      case 'KeyW': case 'ArrowUp': this.held.up = d; break
      case 'KeyS': case 'ArrowDown': this.held.down = d; break
      case 'KeyE': this.held.rise = d; break
      case 'KeyQ': this.held.sink = d; break
      case 'ShiftLeft': case 'ShiftRight': this.held.shift = d; break
      case 'Space': this.held.brake = d; break
      default: return
    }
    e.preventDefault()
  }

  private pDown(e: PointerEvent): void {
    const k = this.ids[0] < 0 ? 0 : this.ids[1] < 0 ? 1 : -1
    if (k < 0) return
    this.ids[k] = e.pointerId
    this.x0[k] = this.px[k] = e.clientX
    this.py[k] = this.y0[k] = e.clientY
    if (k === 1) {
      this.pinch0 = this.spread()
      this.pinchX0 = this.speedX
      this.gesture = Gesture.Open
      this.heightDy = 0
      // Both fingers' motion counts from here (the first one may have dragged already)
      this.x0[0] = this.px[0]
      this.y0[0] = this.py[0]
      this.x0[1] = this.px[1]
    }
  }

  private pMove(e: PointerEvent): void {
    const k = this.ids[0] === e.pointerId ? 0 : this.ids[1] === e.pointerId ? 1 : -1
    if (k < 0) return
    if (this.ids[1] < 0) this.dragDy += e.clientY - this.py[k]
    this.px[k] = e.clientX
    this.py[k] = e.clientY
    if (this.ids[1] < 0) return
    const dy0 = this.py[0] - this.y0[0]
    const dy1 = this.py[1] - this.y0[1]
    if (this.gesture === Gesture.Open) {
      const m0 = Math.hypot(this.px[0] - this.x0[0], dy0)
      const m1 = Math.hypot(this.px[1] - this.x0[1], dy1)
      if (m0 <= GESTURE_LOCK_PX && m1 <= GESTURE_LOCK_PX) return
      this.gesture = twoFingerGesture(dy0, dy1, this.spread() - this.pinch0)
    }
    if (this.gesture === Gesture.Height) this.heightDy = (dy0 + dy1) / 2
    else if (this.pinch0 > 1) this.speedX = clamp((this.pinchX0 * this.spread()) / this.pinch0, PINCH_MIN, PINCH_MAX)
  }

  private pUp(e: PointerEvent): void {
    const k = this.ids[0] === e.pointerId ? 0 : this.ids[1] === e.pointerId ? 1 : -1
    if (k < 0) return
    this.ids[k] = -1
    this.gesture = Gesture.Open
    this.heightDy = 0
    // The finger left on the glass goes back to slot 0, its drag from where it is now (no jump into a turn)
    if (k === 0 && this.ids[1] >= 0) {
      this.ids[0] = this.ids[1]
      this.px[0] = this.px[1]
      this.py[0] = this.py[1]
      this.ids[1] = -1
    }
    this.x0[0] = this.px[0]
  }

  private spread(): number {
    return Math.hypot(this.px[0] - this.px[1], this.py[0] - this.py[1])
  }
}

/** The two fingers moved past GESTURE_LOCK_PX: same way vertically, and more than the spread changed = height, else pinch */
export function twoFingerGesture(dy0: number, dy1: number, dSpread: number): Gesture {
  const dy = (dy0 + dy1) / 2
  return dy0 * dy1 > 0 && Math.abs(dy) >= Math.abs(dSpread) ? Gesture.Height : Gesture.Pinch
}

/**
 * data-fly="alt 312 m, 41 m/s, hdg 212" at most every FLY_HUD_MS, the string built only when a rounded number moved; until
 * `last.hintUntil` (ms, the frame clock) it ends with " · " and FLY_HINT. `label` (the fly buttons' panel) shows the same text
 */
export function flyHud(attr: AttrSink, v: FreeFlightVehicle, t: number, last: { at: number; hintUntil?: number }, label?: { textContent: string | null }): void {
  if (t - last.at < FLY_HUD_MS) return
  last.at = t
  const p = v.pose()
  const alt = Math.round(v.agl)
  const ms = Math.round(p.speed)
  const hdg = Math.round((p.heading * 180) / Math.PI) % 360
  const hint = t < (last.hintUntil ?? -Infinity) ? 1 : 0
  if (!attr.changed('fly', alt, ms, hdg, hint)) return
  const s = `alt ${alt} m, ${ms} m/s, hdg ${hdg}${hint ? ` · ${FLY_HINT}` : ''}`
  attr.str('fly', s)
  if (label) label.textContent = s
}
