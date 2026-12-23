// The free flight's dev panel (E7a, dev switch ?w3dfly): two plain DOM buttons bottom-right, an up and a down arrow, 48 px
// (the 44 px touch minimum), held = climb / sink through FlightControls.press() (FlightInput.climb +1 / -1), and a line of
// text above them that mirrors data-fly (the height, the speed, the heading and, just after take-off, the controls hint).
// Shown only in flight (show(true) once the plane is ready); no React, no Beta entry, no World3dView change.
// The buttons listen on themselves: a press stops there (the stage under them would capture the pointer for the free
// look, use-free-look.ts) and captures the pointer to the button, so its up / cancel / lost capture always come back to it.
// The listeners only flip a flag, nothing is allocated per event. dispose() removes the listeners and the panel.

/** The side of a button, px (>= 44, the touch target minimum) */
export const FLY_BUTTON_PX = 48

export interface FlyPress {
  press(dir: 1 | -1, down: boolean): void
}

export interface FlyButtons {
  /** The text line above the buttons (flyHud writes it) */
  readonly label: HTMLElement
  readonly up: HTMLButtonElement
  readonly down: HTMLButtonElement
  show(on: boolean): void
  dispose(): void
}

const BUTTON_CSS = `width:${FLY_BUTTON_PX}px;height:${FLY_BUTTON_PX}px;border-radius:12px;border:0;background:rgba(14,17,23,0.72);color:#f6f7fa;font-size:22px;line-height:1;touch-action:none;user-select:none;-webkit-user-select:none;pointer-events:auto`

export function createFlyButtons(parent: HTMLElement, controls: FlyPress, doc: Document = parent.ownerDocument): FlyButtons {
  const panel = doc.createElement('div')
  panel.dataset.testid = 'world3d-fly-panel'
  panel.style.cssText = 'position:absolute;right:12px;bottom:9rem;z-index:20;display:none;flex-direction:column;align-items:flex-end;gap:8px;pointer-events:none'
  const label = doc.createElement('p')
  label.dataset.testid = 'world3d-fly-text'
  label.style.cssText = 'margin:0;max-width:16rem;text-align:right;font:600 12px/1.3 system-ui,sans-serif;color:#f6f7fa;background:rgba(14,17,23,0.72);border-radius:8px;padding:4px 8px'
  const off: Array<() => void> = []
  const button = (dir: 1 | -1, text: string, name: string): HTMLButtonElement => {
    const b = doc.createElement('button')
    b.type = 'button'
    b.textContent = text
    b.setAttribute('aria-label', name)
    b.dataset.testid = dir > 0 ? 'world3d-fly-up' : 'world3d-fly-down'
    b.style.cssText = BUTTON_CSS
    const press = (e: PointerEvent) => {
      e.stopPropagation()
      e.preventDefault()
      try { b.setPointerCapture(e.pointerId) } catch { /* not capturable (a synthetic event) */ }
      controls.press(dir, true)
    }
    const release = () => controls.press(dir, false)
    const listen = (k: string, h: EventListener) => {
      b.addEventListener(k, h)
      off.push(() => b.removeEventListener(k, h))
    }
    listen('pointerdown', press as EventListener)
    listen('pointerup', release)
    listen('pointercancel', release)
    listen('lostpointercapture', release)
    // No long-press menu on the phone
    listen('contextmenu', (e) => e.preventDefault())
    return b
  }
  const up = button(1, '▲', 'Climb')
  const down = button(-1, '▼', 'Sink')
  panel.append(label, up, down)
  parent.appendChild(panel)
  return {
    label, up, down,
    show: (on) => {
      panel.style.display = on ? 'flex' : 'none'
      if (!on) {
        controls.press(1, false)
        controls.press(-1, false)
      }
    },
    dispose: () => {
      for (const f of off) f()
      off.length = 0
      controls.press(1, false)
      controls.press(-1, false)
      panel.remove()
    },
  }
}
