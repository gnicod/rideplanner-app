import { useEffect, type RefObject } from 'react'
import type { WorldHandle } from './world-scene'
import { invertLook, type LookInvert } from '../../lib/world3d/look-invert'

/** A press that moves less than this is a tap, never a look */
const DRAG_START_PX = 6
const KEY_STEP_PX = 40

/**
 * Free look input on the 3D canvas (founder request): one finger or the mouse drags to orbit,
 * two fingers pinch and the wheel zoom, arrow keys look on desktop. Only presses on the canvas
 * count: the HUD panels ignore pointers and every button keeps its own taps
 */
export function useFreeLook(stageRef: RefObject<HTMLDivElement | null>, worldRef: RefObject<WorldHandle | null>, ready: boolean, invertRef?: RefObject<LookInvert>): void {
  useEffect(() => {
    const el = stageRef.current
    if (!el || !ready) return
    // The rider's axis inversion (settings), read at each move so a change applies at once
    const look = (dx: number, dy: number) => {
      const [x, y] = invertRef?.current ? invertLook(dx, dy, invertRef.current) : [dx, dy]
      worldRef.current?.look(x, y)
    }
    const pts = new Map<number, { x: number; y: number }>()
    let start: { x: number; y: number } | null = null
    let dragging = false
    let pinch = 0
    const spread = () => {
      const [a, b] = [...pts.values()]
      return Math.hypot(a.x - b.x, a.y - b.y)
    }
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
      try { el.setPointerCapture(e.pointerId) } catch { /* not capturable */ }
      if (pts.size === 1) {
        start = { x: e.clientX, y: e.clientY }
        dragging = false
      } else if (pts.size === 2) {
        pinch = spread()
      }
    }
    const move = (e: PointerEvent) => {
      const prev = pts.get(e.pointerId)
      if (!prev) return
      const now = { x: e.clientX, y: e.clientY }
      pts.set(e.pointerId, now)
      if (pts.size === 1 && start) {
        if (!dragging && Math.hypot(now.x - start.x, now.y - start.y) > DRAG_START_PX) dragging = true
        if (dragging) look(now.x - prev.x, now.y - prev.y)
      } else if (pts.size === 2) {
        const d = spread()
        // Fingers apart: closer (a shorter boom)
        if (pinch > 0 && d > 0) worldRef.current?.lookZoom(pinch / d)
        pinch = d
      }
    }
    const up = (e: PointerEvent) => {
      pts.delete(e.pointerId)
      if (pts.size < 2) pinch = 0
      if (pts.size === 0) {
        start = null
        dragging = false
      }
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      worldRef.current?.lookZoom(Math.exp(Math.max(-200, Math.min(200, e.deltaY)) * 0.002))
    }
    const key = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      const d = { ArrowLeft: [-KEY_STEP_PX, 0], ArrowRight: [KEY_STEP_PX, 0], ArrowUp: [0, -KEY_STEP_PX], ArrowDown: [0, KEY_STEP_PX] }[e.key]
      if (!d) return
      e.preventDefault()
      look(d[0], d[1])
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('wheel', wheel, { passive: false })
    document.addEventListener('keydown', key)
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('wheel', wheel)
      document.removeEventListener('keydown', key)
    }
  }, [stageRef, worldRef, ready, invertRef])
}
