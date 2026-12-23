// Keyboard and touch controls into the plane's Stick.
//   keys: arrows or WASD (Up / W = nose down, like a pilot's stick; ?invert=1 flips it), Left / Right or A / D bank,
//         Shift / E throttle up, Ctrl / Q throttle down, Space boost (held), R restart, P autopilot
//   touch: an on-screen stick bottom-left (drag: bank and pitch; drag down = nose up), a throttle slider bottom-right
//   a BOOST button above the throttle, on every pointer: hold it to go past full throttle
// Keys ease the stick toward full deflection (a tap is a nudge, not a jerk). Plain DOM, no framework.

import type { Stick } from './arcade-plane'

/** How fast a held key moves the stick, 1/s; the throttle per second on Shift / Ctrl */
export const KEY_RATE = 4
export const THROTTLE_RATE = 0.5
/** The touch stick's reach, px */
export const STICK_R = 56

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)
const ease = (v: number, to: number, k: number) => v + clamp(to - v, -k, k)

export interface ControlActions {
  restart(): void
  autopilot(): void
}

export class Controls {
  private readonly held = new Set<string>()
  private touchX = 0
  private touchY = 0
  private touchId = -1
  private readonly off: Array<() => void> = []
  private readonly root: HTMLElement
  private readonly knob: HTMLElement
  private readonly thrFill: HTMLElement
  private readonly boostBtn: HTMLElement
  private boostPointers = 0
  private readonly invert: boolean
  private readonly stick: Stick

  constructor(host: HTMLElement, stick: Stick, actions: ControlActions, invert: boolean) {
    this.stick = stick
    this.invert = invert
    const on = <E extends Event>(t: EventTarget, k: string, f: (e: E) => void, opts?: AddEventListenerOptions) => {
      t.addEventListener(k, f as EventListener, opts)
      this.off.push(() => t.removeEventListener(k, f as EventListener, opts))
    }
    on<KeyboardEvent>(window, 'keydown', (e) => {
      if (e.code === 'KeyR' && !e.repeat) actions.restart()
      else if (e.code === 'KeyP' && !e.repeat) actions.autopilot()
      else if (/^(Arrow|Key[WASDQE]|Shift|Control|Space)/.test(e.code)) {
        this.held.add(e.code)
        e.preventDefault()
      }
    })
    on<KeyboardEvent>(window, 'keyup', (e) => this.held.delete(e.code))
    on(window, 'blur', () => {
      this.held.clear()
      this.boostPointers = 0
    })

    // The touch layer: shown on coarse pointers (or the first touch)
    this.root = el('div', 'position:absolute;inset:0;pointer-events:none;display:none;touch-action:none')
    const base = el('div', `position:absolute;left:28px;bottom:36px;width:${STICK_R * 2 + 40}px;height:${STICK_R * 2 + 40}px;border-radius:50%;background:rgba(10,14,22,.35);border:2px solid rgba(255,255,255,.4);pointer-events:auto;touch-action:none`)
    this.knob = el('div', 'position:absolute;left:50%;top:50%;width:48px;height:48px;margin:-24px 0 0 -24px;border-radius:50%;background:rgba(255,255,255,.8)')
    base.append(this.knob)
    const thr = el('div', 'position:absolute;right:28px;bottom:36px;width:56px;height:180px;border-radius:14px;background:rgba(10,14,22,.35);border:2px solid rgba(255,255,255,.4);pointer-events:auto;touch-action:none;overflow:hidden')
    this.thrFill = el('div', 'position:absolute;left:0;right:0;bottom:0;background:rgba(216,36,111,.75)')
    const thrLabel = el('div', 'position:absolute;left:0;right:0;top:6px;text-align:center;font:600 11px system-ui;color:#fff')
    thrLabel.textContent = 'THR'
    thr.append(this.thrFill, thrLabel)
    this.root.append(base, thr)
    host.append(this.root)
    this.boostBtn = el('button', 'position:absolute;right:20px;bottom:232px;width:72px;height:72px;border-radius:50%;border:2px solid rgba(255,255,255,.6);background:rgba(216,36,111,.55);color:#fff;font:800 13px system-ui;letter-spacing:.5px;touch-action:none;user-select:none;-webkit-user-select:none;cursor:pointer')
    this.boostBtn.textContent = 'BOOST'
    host.append(this.boostBtn)
    on<PointerEvent>(this.boostBtn, 'pointerdown', (e) => {
      e.preventDefault()
      this.boostBtn.setPointerCapture(e.pointerId)
      this.boostPointers++
    })
    const unboost = () => (this.boostPointers = Math.max(0, this.boostPointers - 1))
    on<PointerEvent>(this.boostBtn, 'pointerup', unboost)
    on<PointerEvent>(this.boostBtn, 'pointercancel', unboost)
    on<Event>(this.boostBtn, 'contextmenu', (e) => e.preventDefault())
    if (matchMedia('(pointer: coarse)').matches) this.root.style.display = 'block'
    on<PointerEvent>(host, 'pointerdown', (e) => {
      if (e.pointerType === 'touch') this.root.style.display = 'block'
    })
    on<PointerEvent>(base, 'pointerdown', (e) => {
      this.touchId = e.pointerId
      base.setPointerCapture(e.pointerId)
      this.moveStick(base, e)
    })
    on<PointerEvent>(base, 'pointermove', (e) => {
      if (e.pointerId === this.touchId) this.moveStick(base, e)
    })
    const release = (e: PointerEvent) => {
      if (e.pointerId !== this.touchId) return
      this.touchId = -1
      this.touchX = 0
      this.touchY = 0
      this.knob.style.transform = ''
    }
    on<PointerEvent>(base, 'pointerup', release)
    on<PointerEvent>(base, 'pointercancel', release)
    const setThr = (e: PointerEvent) => {
      const r = thr.getBoundingClientRect()
      this.stick.throttle = clamp(1 - (e.clientY - r.top) / r.height, 0, 1)
    }
    on<PointerEvent>(thr, 'pointerdown', (e) => {
      thr.setPointerCapture(e.pointerId)
      setThr(e)
    })
    on<PointerEvent>(thr, 'pointermove', (e) => {
      if (e.buttons || e.pointerType === 'touch') setThr(e)
    })
  }

  /** Fold the keys and the touch stick into the stick (once a frame, before the step is read) */
  update(dt: number): void {
    const s = this.stick
    const h = this.held
    const k = KEY_RATE * dt
    const keyRoll = (h.has('ArrowRight') || h.has('KeyD') ? 1 : 0) - (h.has('ArrowLeft') || h.has('KeyA') ? 1 : 0)
    const fwd = (h.has('ArrowUp') || h.has('KeyW') ? 1 : 0) - (h.has('ArrowDown') || h.has('KeyS') ? 1 : 0)
    const keyPitch = this.invert ? fwd : -fwd
    if (this.touchId >= 0) {
      s.roll = this.touchX
      s.pitch = this.invert ? -this.touchY : this.touchY
    } else {
      s.roll = keyRoll === 0 ? 0 : ease(s.roll, keyRoll, k)
      s.pitch = keyPitch === 0 ? 0 : ease(s.pitch, keyPitch, k)
    }
    const up = h.has('ShiftLeft') || h.has('ShiftRight') || h.has('KeyE')
    const down = h.has('ControlLeft') || h.has('ControlRight') || h.has('KeyQ')
    if (up !== down) s.throttle = clamp(s.throttle + (up ? 1 : -1) * THROTTLE_RATE * dt, 0, 1)
    this.thrFill.style.height = `${Math.round(s.throttle * 100)}%`
    s.boost = this.boostPointers > 0 || h.has('Space')
    this.boostBtn.style.background = s.boost ? 'rgba(216,36,111,.95)' : 'rgba(216,36,111,.55)'
  }

  dispose(): void {
    for (const f of this.off) f()
    this.off.length = 0
    this.root.remove()
    this.boostBtn.remove()
  }

  private moveStick(base: HTMLElement, e: PointerEvent): void {
    const r = base.getBoundingClientRect()
    let dx = e.clientX - (r.left + r.width / 2)
    let dy = e.clientY - (r.top + r.height / 2)
    const d = Math.hypot(dx, dy)
    if (d > STICK_R) {
      dx *= STICK_R / d
      dy *= STICK_R / d
    }
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`
    this.touchX = dx / STICK_R
    // Drag down = pull back = nose up
    this.touchY = dy / STICK_R
  }
}

export function el(tag: string, css: string): HTMLElement {
  const e = document.createElement(tag)
  e.style.cssText = css
  return e
}
