import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { useVisualViewport } from '../../hooks/use-visual-viewport'
import { sheetHeights } from '../../lib/sheet-detents'

export type Detent = 'peek' | 'half' | 'full'

const ORDER: Detent[] = ['peek', 'half', 'full']
/** Finger travel before a press on the header becomes a drag */
const DRAG_SLOP = 6
/** A release faster than this (px/ms) moves one detent in the flick direction */
const FLICK = 0.45

interface BottomSheetProps {
  detent: Detent
  onDetentChange: (detent: Detent) => void
  /** Height of the peek detent, without the home-indicator inset */
  peekHeight: number
  /** Drag zone: the rows under the grabber. Buttons in it stay tappable */
  header: ReactNode
  /** Below the header: laid out by the caller (flex column, min-h-0) */
  children: ReactNode
  label: string
  /** Settled or live height in px, so the page can keep toasts and map fits clear of it */
  onHeightChange?: (px: number) => void
  /** Extra px for the half detent (a strip opened above the content), capped at full */
  halfHeight?: (viewport: number) => number
  halfExtra?: number
  className?: string
  testId?: string
}

interface Drag {
  pointerId: number
  startY: number
  startH: number
  lastY: number
  lastT: number
  velocity: number
  active: boolean
}

/**
 * Phone sheet with three detents (peek, half, full). Only the header drags the sheet: the
 * content under it (a profile you scrub sideways, a list you scroll) never fights the
 * vertical drag. Sized to the visual viewport, so the keyboard never hides it
 */
export function BottomSheet({ detent, onDetentChange, peekHeight, header, children, label, onHeightChange, halfHeight, halfExtra = 0, className = '', testId }: BottomSheetProps) {
  const vv = useVisualViewport()
  const viewH = vv?.height ?? window.innerHeight
  const keyboardInset = vv ? Math.max(0, window.innerHeight - (vv.top + vv.height)) : 0
  const base = sheetHeights(viewH)
  const heights: Record<Detent, number> = { ...base, half: Math.min(base.full, (halfHeight?.(viewH) ?? base.half) + Math.max(0, halfExtra)), peek: peekHeight }
  const [live, setLive] = useState<number | null>(null)
  const drag = useRef<Drag | null>(null)
  const suppressClick = useRef(false)
  const height = live ?? heights[detent]

  useEffect(() => { onHeightChange?.(height) }, [height, onHeightChange])

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    drag.current = { pointerId: e.pointerId, startY: e.clientY, startH: height, lastY: e.clientY, lastT: e.timeStamp, velocity: 0, active: false }
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    const dy = e.clientY - d.startY
    if (!d.active) {
      if (Math.abs(dy) < DRAG_SLOP) return
      d.active = true
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    const dt = Math.max(1, e.timeStamp - d.lastT)
    d.velocity = (e.clientY - d.lastY) / dt
    d.lastY = e.clientY
    d.lastT = e.timeStamp
    setLive(Math.max(heights.peek, Math.min(heights.full, d.startH - dy)))
  }

  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    drag.current = null
    if (!d || d.pointerId !== e.pointerId || !d.active) return
    // The click that follows a drag must not press the button it started on
    suppressClick.current = true
    window.setTimeout(() => { suppressClick.current = false }, 0)
    const h = live ?? d.startH
    let target: Detent = ORDER.reduce((best, k) => (Math.abs(heights[k] - h) < Math.abs(heights[best] - h) ? k : best), detent)
    if (Math.abs(d.velocity) > FLICK) {
      const from = ORDER.indexOf(d.startH >= heights.full - 1 ? 'full' : d.startH <= heights.peek + 1 ? 'peek' : detent)
      const step = d.velocity < 0 ? 1 : -1
      target = ORDER[Math.max(0, Math.min(ORDER.length - 1, from + step))]
    }
    setLive(null)
    onDetentChange(target)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = ORDER.indexOf(detent)
    if (e.key === 'ArrowUp' && i < ORDER.length - 1) { e.preventDefault(); onDetentChange(ORDER[i + 1]) }
    if (e.key === 'ArrowDown' && i > 0) { e.preventDefault(); onDetentChange(ORDER[i - 1]) }
  }

  return (
    <section
      aria-label={label}
      data-testid={testId}
      data-detent={detent}
      className={`fixed inset-x-0 z-20 flex flex-col bg-bg-card border-t border-border rounded-t-sheet shadow-[0_-8px_28px_-12px_color-mix(in_srgb,var(--color-ink)_35%,transparent)] pb-[env(safe-area-inset-bottom)] ${live === null ? 'transition-[height] duration-200 ease-out motion-reduce:transition-none' : ''} ${className}`}
      style={{ bottom: keyboardInset, height: `calc(${height}px + env(safe-area-inset-bottom))` }}
    >
      <div
        className="shrink-0 touch-none select-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClickCapture={(e) => { if (suppressClick.current) { e.stopPropagation(); e.preventDefault() } }}
        onKeyDown={onKeyDown}
      >
        <div className="flex justify-center pt-1.5 pb-0.5" aria-hidden="true">
          <span className="w-9 h-1 rounded-full bg-border-strong" />
        </div>
        {header}
      </div>
      <div className="flex-1 min-h-0 flex flex-col">{children}</div>
    </section>
  )
}
