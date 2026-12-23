import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ElevationPoint } from '../types'
import { useRouteStore } from '../store/route-store'
import { gradientColor, routeHeadingAt } from '../utils/geo'
import { palette, withAlpha, COURSE, SURFACE } from '../config/palette'
import type { RefillGap } from '../lib/refill-gaps'
import { climbsFor, sectionStats } from '../lib/climbs'
import type { DetectedClimb, SectionStats } from '../lib/climbs'

export type { DetectedClimb, SectionStats }

// Refill gap bands are a hatched tint plus a bottom rail rather than colour alone (steep
// gradients are red too). Stale bands (after a route edit, until the rider rechecks) use the
// warning colour. Every colour comes from config/palette
/** Canvas type: Geist with tabular figures (the axis was 9px before the redesign) */
const AXIS_FONT = '500 11px Geist, ui-sans-serif, system-ui, sans-serif'
const LABEL_FONT = '600 11px Geist, ui-sans-serif, system-ui, sans-serif'
const NO_LABELS: ReadonlyMap<number, string> = new Map()
/** Gap between a summit and its name, and the name's max width */
const PEAK_LABEL_GAP = 7
const PEAK_LABEL_MAX_W = 150
const GAP_LABEL_MIN_WIDTH = 64
const GAP_LABEL_MIN_CHART_WIDTH = 640 // no labels on phones, rail and tint only

/** Frame coordinates on the map through the bridge MapView exposes on window */
/** Plot padding inside the canvas. The note markers overlay in ElevationChart mirrors it */
export const CHART_PADDING = { top: 10, right: 10, bottom: 20, left: 45 }
/** Top padding when route notes are shown: their markers sit in this strip, above the plot */
export const NOTE_STRIP_TOP = 22
/**
 * Below this canvas height the strip is not reserved: the plot keeps its full height and
 * the note markers overlay its top edge in a compact form (short viewports, phones)
 */
export const NOTE_STRIP_MIN_CANVAS = 90
/** Height of the compact overlay strip (small dots, no icon) */
export const NOTE_STRIP_COMPACT = 14

/** Hold this long without moving to start a range selection on touch */
const LONG_PRESS_MS = 450
/** Finger movement (px) that still counts as holding still */
const TOUCH_SLOP = 8

interface TouchGesture {
  startX: number
  startY: number
  moved: boolean
  selecting: boolean
  timer: number | null
}

export function fitMapBounds(coords: [number, number][], padding = 80) {
  const bridge = window as Window & { __mapFitBounds?: (coords: [number, number][], padding?: number) => void }
  bridge.__mapFitBounds?.(coords, padding)
}

/** Where the pointer is on the profile: metres along the route and px from the canvas left */
export interface ProfileHover {
  distance: number
  x: number
}

/** Tiny external store: the readout re-renders on every move, the chart component doesn't */
export interface HoverStore {
  get: () => ProfileHover | null
  set: (h: ProfileHover | null) => void
  subscribe: (listener: () => void) => () => void
}

function createHoverStore(): HoverStore {
  let value: ProfileHover | null = null
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set: (h) => {
      if (h === value) return
      value = h
      listeners.forEach((l) => l())
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}

function flyMapTo(center: [number, number], zoom: number) {
  const bridge = window as Window & { __mapFlyTo?: (center: [number, number], zoom?: number) => void }
  bridge.__mapFlyTo?.(center, zoom)
}

interface ChartParams {
  padding: { top: number; right: number; bottom: number; left: number }
  cw: number
  ch: number
  totalD: number
  vStart: number
  vEnd: number
  minE: number
  maxE: number
  range: number
  pElev: number
}

/** Index range of the samples between two distances (inclusive), or null if none */
function rangeIndices(data: ElevationPoint[], startDist: number, endDist: number): [number, number] | null {
  let lo = -1
  let hi = -1
  for (let i = 0; i < data.length; i++) {
    const d = data[i].distance
    if (d < startDist || d > endDist) continue
    if (lo < 0) lo = i
    hi = i
  }
  return lo < 0 ? null : [lo, hi]
}

export function useElevationChart(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  elevationData: ElevationPoint[],
  refillGaps: RefillGap[] = [],
  gapLabel: (km: number) => string = (km) => `${km} km`,
  gapsStale = false,
  noteDistances: number[] = [],
  /** Named cols by climb peakIdx: a summit tick with the name above the line */
  peakLabels: ReadonlyMap<number, string> = NO_LABELS,
  /** The route's climbs (useRouteClimbs: col-aware). Default: detected from the profile */
  climbs?: DetectedClimb[],
) {
  const paramsRef = useRef<ChartParams | null>(null)
  // Detected once per route: render() runs every frame while a selected climb pulses
  const cols = useMemo(() => climbs ?? climbsFor(elevationData), [climbs, elevationData])
  const setHoveredPosition = useRouteStore((s) => s.setHoveredPosition)
  const setStreetViewPosition = useRouteStore((s) => s.setStreetViewPosition)
  const [selectedClimb, setSelectedClimb] = useState<DetectedClimb | null>(null)
  const selectedClimbRef = useRef<DetectedClimb | null>(null)
  const [selectionStats, setSelectionStats] = useState<SectionStats | null>(null)
  const animPhaseRef = useRef(0)
  const animRafRef = useRef<number | null>(null)

  // Touch gesture state. `cursorIdx` is the sample under the finger while scrubbing (or the
  // mouse while hovering), drawn as a cursor line because the finger hides the profile
  const touchRef = useRef<TouchGesture | null>(null)
  const touchCursorIdxRef = useRef<number | null>(null)
  const touchRafRef = useRef<number | null>(null)
  // Hover/scrub position for the timeline readout (ETA, wind) over the plot
  const [hover] = useState(createHoverStore)

  // Drag selection state (refs to avoid triggering re-renders)
  const isDraggingRef = useRef(false)
  // During a flyover a press or drag on the profile moves the flight there (and pauses it)
  const flyScrubRef = useRef(false)
  const selectionRef = useRef<{ startX: number; endX: number } | null>(null)
  // Committed range after release — stored as distances so it survives canvas resizes
  const selectionRangeRef = useRef<{ startDist: number; endDist: number } | null>(null)

  // Zoom window — when set, the chart renders only this distance range
  const [zoomRange, setZoomRange] = useState<{ startDist: number; endDist: number } | null>(null)
  const zoomRangeRef = useRef<{ startDist: number; endDist: number } | null>(null)

  // Refill gaps and theme are read by render() through refs so they don't rebuild handlers
  const refillGapsRef = useRef<RefillGap[]>(refillGaps)
  const gapLabelRef = useRef(gapLabel)
  const gapsStaleRef = useRef(gapsStale)
  const noteDistancesRef = useRef<number[]>(noteDistances)
  const peakLabelsRef = useRef<ReadonlyMap<number, string>>(peakLabels)
  // True when the canvas is too short for a reserved note strip (markers overlay the plot)
  const [notesOverlay, setNotesOverlay] = useState(false)
  const isDarkRef = useRef(document.documentElement.classList.contains('dark'))

  const render = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas || elevationData.length === 0) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    // Size to the parent's content box: its padding used to be counted in, so the canvas
    // overflowed (clipped) by 32px on the right and 16px at the bottom, hiding the end of
    // the route and the distance axis
    const parent = canvas.parentElement!
    const cs = getComputedStyle(parent)
    const rect = {
      width: parent.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
      height: parent.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom),
    }
    if (rect.width <= 0 || rect.height <= 0) return

    const dpr = window.devicePixelRatio || 1
    canvas.width = rect.width * dpr
    canvas.height = rect.height * dpr
    canvas.style.width = rect.width + 'px'
    canvas.style.height = rect.height + 'px'
    ctx.scale(dpr, dpr)

    const w = rect.width
    const h = rect.height
    const overlayNotes = h < NOTE_STRIP_MIN_CANVAS
    setNotesOverlay(overlayNotes)
    const reserveStrip = noteDistancesRef.current.length > 0 && !overlayNotes
    const pad = { ...CHART_PADDING, top: reserveStrip ? NOTE_STRIP_TOP : CHART_PADDING.top }
    const cw = w - pad.left - pad.right
    const ch = h - pad.top - pad.bottom

    const fullD = elevationData[elevationData.length - 1].distance
    const zoom = zoomRangeRef.current
    const vStart = zoom ? Math.max(0, Math.min(zoom.startDist, zoom.endDist)) : 0
    const vEnd = zoom ? Math.min(fullD, Math.max(zoom.startDist, zoom.endDist)) : fullD
    const vSpan = vEnd - vStart || 1

    // Elevation domain comes from the visible window so a zoomed section fills
    // the vertical space instead of staying flat
    const visible = elevationData.filter((d) => d.distance >= vStart && d.distance <= vEnd)
    const elevs = (visible.length ? visible : elevationData).map((d) => d.elevation)
    const minE = Math.min(...elevs)
    const maxE = Math.max(...elevs)
    const range = maxE - minE || 1
    const pElev = range * 0.1
    const totalD = fullD

    const xForDist = (d: number) => pad.left + ((d - vStart) / vSpan) * cw
    const yForElev = (e: number) =>
      pad.top + ch - ((e - minE + pElev) / (range + 2 * pElev)) * ch

    paramsRef.current = { padding: pad, cw, ch, totalD, vStart, vEnd, minE, maxE, range, pElev }

    ctx.clearRect(0, 0, w, h)
    const isDark = isDarkRef.current
    const { data: colors, grade } = palette(isDark)
    const course = isDark ? COURSE.lineDark : COURSE.line
    ;(ctx as CanvasRenderingContext2D & { fontVariantNumeric?: string }).fontVariantNumeric = 'tabular-nums'

    // Grid
    ctx.strokeStyle = colors.grid
    ctx.lineWidth = 1
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (ch * i) / 4
      ctx.beginPath()
      ctx.moveTo(pad.left, y)
      ctx.lineTo(w - pad.right, y)
      ctx.stroke()
      const e = maxE + pElev - ((range + 2 * pElev) * i) / 4
      ctx.fillStyle = colors.axis
      ctx.font = AXIS_FONT
      ctx.textAlign = 'right'
      ctx.fillText(`${Math.round(e)}m`, pad.left - 8, y + 3)
    }

    ctx.fillStyle = colors.axis
    ctx.font = AXIS_FONT
    ctx.textAlign = 'center'
    const labelDec = vSpan < 10000 ? 1 : 0
    for (let i = 0; i <= 5; i++) {
      const x = pad.left + (cw * i) / 5
      // The last label ends at the plot edge instead of spilling past the canvas
      ctx.textAlign = i === 5 ? 'right' : 'center'
      ctx.fillText(`${((vStart + (vSpan * i) / 5) / 1000).toFixed(labelDec)}km`, x, h - 5)
    }

    // Precompute x/y for each point
    const pts = elevationData.map((p) => ({
      x: xForDist(p.distance),
      y: yForElev(p.elevation),
    }))

    // Clip the series to the plot area so off-window points (when zoomed) don't
    // bleed over the axes
    ctx.save()
    ctx.beginPath()
    ctx.rect(pad.left, pad.top, cw, ch)
    ctx.clip()

    // Refill gap tint + 45° hatching, behind the profile
    const gapStyle = gapsStaleRef.current
      ? { tint: colors.gapStaleTint, hatch: colors.gapStaleHatch, rail: colors.gapStale }
      : { tint: colors.gapTint, hatch: colors.gapHatch, rail: colors.gap }
    const gapRects = refillGapsRef.current
      .map((gap) => ({ gap, x0: xForDist(gap.startDist), x1: xForDist(gap.endDist) }))
      .filter(({ x0, x1 }) => x1 > pad.left && x0 < pad.left + cw)
    for (const { x0, x1 } of gapRects) {
      ctx.fillStyle = gapStyle.tint
      ctx.fillRect(x0, pad.top, x1 - x0, ch)
      ctx.save()
      ctx.beginPath()
      ctx.rect(x0, pad.top, x1 - x0, ch)
      ctx.clip()
      ctx.strokeStyle = gapStyle.hatch
      ctx.lineWidth = 1
      ctx.beginPath()
      const hx0 = Math.max(x0, pad.left)
      const hx1 = Math.min(x1, pad.left + cw)
      for (let hx = hx0 - ch; hx < hx1; hx += 6) {
        ctx.moveTo(hx, pad.top + ch)
        ctx.lineTo(hx + ch, pad.top)
      }
      ctx.stroke()
      ctx.restore()
    }

    // Area fill
    ctx.beginPath()
    pts.forEach(({ x, y }, i) => {
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.lineTo(pad.left + cw, h - pad.bottom)
    ctx.lineTo(pad.left, h - pad.bottom)
    ctx.closePath()
    const g = ctx.createLinearGradient(0, pad.top, 0, h - pad.bottom)
    g.addColorStop(0, colors.area)
    g.addColorStop(1, withAlpha(colors.ink, 0))
    ctx.fillStyle = g
    ctx.fill()

    // Climb segment highlights: a hard-grade tint between valley and peak for each col,
    // the selected one in the course colour (a selection is yours, like the course)
    const activeClimb = selectedClimbRef.current
    const pulse = activeClimb ? 0.28 + 0.22 * (0.5 + 0.5 * Math.sin(animPhaseRef.current)) : 0
    for (const col of cols) {
      const vIdx = col.valleyIdx
      const pIdx = col.peakIdx
      const isSelected = activeClimb && col.peakIdx === activeClimb.peakIdx
      ctx.beginPath()
      ctx.moveTo(pts[vIdx].x, pts[vIdx].y)
      for (let j = vIdx + 1; j <= pIdx; j++) ctx.lineTo(pts[j].x, pts[j].y)
      ctx.lineTo(pts[pIdx].x, h - pad.bottom)
      ctx.lineTo(pts[vIdx].x, h - pad.bottom)
      ctx.closePath()
      const cg = ctx.createLinearGradient(0, pad.top, 0, h - pad.bottom)
      if (isSelected) {
        cg.addColorStop(0, withAlpha(course, pulse))
        cg.addColorStop(1, withAlpha(course, pulse * 0.18))
      } else {
        cg.addColorStop(0, withAlpha(grade.hard, 0.22))
        cg.addColorStop(1, withAlpha(grade.hard, 0.04))
      }
      ctx.fillStyle = cg
      ctx.fill()

      // Glow stroke on selected climb
      if (isSelected) {
        ctx.beginPath()
        ctx.moveTo(pts[vIdx].x, pts[vIdx].y)
        for (let j = vIdx + 1; j <= pIdx; j++) ctx.lineTo(pts[j].x, pts[j].y)
        ctx.strokeStyle = withAlpha(course, 0.5 + 0.5 * Math.sin(animPhaseRef.current))
        ctx.lineWidth = 2
        ctx.shadowColor = withAlpha(course, 0.8)
        ctx.shadowBlur = 8
        ctx.stroke()
        ctx.shadowBlur = 0
        // Frame the whole climb in the course colour: the selection is yours, like the course
        const fx0 = Math.round(pts[vIdx].x) + 0.5
        const fx1 = Math.round(pts[pIdx].x) - 0.5
        ctx.strokeStyle = withAlpha(course, 0.85)
        ctx.lineWidth = 1.5
        ctx.strokeRect(fx0, pad.top + 0.75, Math.max(1, fx1 - fx0), ch - 1.5)
      }
    }

    // Route note guides: a faint dotted line under each marker (the markers themselves
    // are HTML in the top strip, see ElevationChart)
    if (noteDistancesRef.current.length > 0) {
      ctx.strokeStyle = colors.guide
      ctx.lineWidth = 1
      ctx.setLineDash([2, 3])
      ctx.beginPath()
      for (const d of noteDistancesRef.current) {
        if (d < vStart || d > vEnd) continue
        const x = Math.round(xForDist(d)) + 0.5
        ctx.moveTo(x, pad.top)
        ctx.lineTo(x, h - pad.bottom)
      }
      ctx.stroke()
      ctx.setLineDash([])
    }

    // Precompute smoothed gradients — window capped at min(200m, totalD/4)
    // so short routes still get meaningful per-segment colors
    const halfWin = Math.min(100, totalD / 4)
    const smoothed = elevationData.map((_, i) => {
      const dCenter = elevationData[i].distance
      let lo = i
      let hi = i
      while (lo > 0 && dCenter - elevationData[lo - 1].distance < halfWin) lo--
      while (hi < elevationData.length - 1 && elevationData[hi + 1].distance - dCenter < halfWin) hi++
      const rise = elevationData[hi].elevation - elevationData[lo].elevation
      const run = elevationData[hi].distance - elevationData[lo].distance
      return run > 1 ? (rise / run) * 100 : 0
    })

    // Thin dark casing under the gradient line: it carries the 3:1 contrast of the pale bands
    ctx.lineWidth = 4
    ctx.lineJoin = 'round'
    ctx.strokeStyle = grade.casing
    ctx.beginPath()
    pts.forEach(({ x, y }, i) => {
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.stroke()

    // Per-segment gradient coloring using smoothed values
    ctx.lineWidth = 2.5
    for (let i = 0; i < elevationData.length - 1; i++) {
      const gradPct = (smoothed[i] + smoothed[i + 1]) / 2
      ctx.beginPath()
      ctx.strokeStyle = gradientColor(gradPct, isDark)
      ctx.moveTo(pts[i].x, pts[i].y)
      ctx.lineTo(pts[i + 1].x, pts[i + 1].y)
      ctx.stroke()
    }

    // Refill gap rail at the bottom of the plot, and a label when there's room
    for (const { gap, x0, x1 } of gapRects) {
      ctx.fillStyle = gapStyle.rail
      ctx.fillRect(x0, h - pad.bottom - 4, x1 - x0, 4)
      const visibleX0 = Math.max(x0, pad.left)
      const visibleW = Math.min(x1, pad.left + cw) - visibleX0
      if (w >= GAP_LABEL_MIN_CHART_WIDTH && visibleW >= GAP_LABEL_MIN_WIDTH) {
        ctx.font = LABEL_FONT
        ctx.textAlign = 'left'
        ctx.fillText(gapLabelRef.current(Math.round(gap.length / 1000)), visibleX0 + 4, pad.top + 12)
      }
    }

    // Draw a subtle peak tick for each detected col (clickable area hint)
    for (const col of cols) {
      const { x, y } = pts[col.peakIdx]
      ctx.beginPath()
      ctx.arc(x, y, 3, 0, Math.PI * 2)
      ctx.fillStyle = grade.hard
      ctx.fill()
    }

    ctx.restore()

    // Named cols: a short tick up from the summit and the name above it, never on the
    // line. Drawn outside the clip so a name can use the top padding; a name that would
    // overlap one already drawn (or leave the plot) is skipped
    const labels = peakLabelsRef.current
    if (labels.size > 0) {
      ctx.font = LABEL_FONT
      ctx.textAlign = 'center'
      ctx.textBaseline = 'alphabetic'
      const placed: Array<[number, number]> = []
      for (const col of cols) {
        const label = labels.get(col.peakIdx)
        if (!label) continue
        const { x, y } = pts[col.peakIdx]
        if (x < pad.left || x > pad.left + cw) continue
        let text = label
        while (text.length > 4 && ctx.measureText(text).width > PEAK_LABEL_MAX_W) text = `${text.slice(0, -2)}…`
        const tw = ctx.measureText(text).width
        const x0 = Math.max(pad.left, Math.min(pad.left + cw - tw, x - tw / 2))
        if (placed.some(([a, b]) => x0 < b + 6 && x0 + tw > a - 6)) continue
        const base = Math.max(12, y - PEAK_LABEL_GAP)
        // No room above the summit: skip rather than write over the profile
        if (y - base < 4) continue
        placed.push([x0, x0 + tw])
        ctx.strokeStyle = colors.ink
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(Math.round(x) + 0.5, y - 3)
        ctx.lineTo(Math.round(x) + 0.5, base + 2)
        ctx.stroke()
        ctx.lineWidth = 3
        ctx.lineJoin = 'round'
        ctx.strokeStyle = withAlpha(SURFACE[isDark ? 'dark' : 'light'].card, 0.85)
        ctx.strokeText(text, x0 + tw / 2, base - 1)
        ctx.fillStyle = colors.ink
        ctx.fillText(text, x0 + tw / 2, base - 1)
      }
    }

    // Drag selection overlay — live while dragging
    const sel = selectionRef.current
    if (sel) {
      const minX = Math.max(pad.left, Math.min(sel.startX, sel.endX))
      const maxX = Math.min(pad.left + cw, Math.max(sel.startX, sel.endX))
      if (maxX > minX) {
        ctx.fillStyle = withAlpha(course, 0.14)
        ctx.fillRect(minX, pad.top, maxX - minX, ch)
        ctx.strokeStyle = withAlpha(course, 0.9)
        ctx.lineWidth = 1.5
        ctx.setLineDash([])
        ctx.strokeRect(minX, pad.top, maxX - minX, ch)
      }
    } else {
      // Committed selection band — persists after release so the chart stays
      // highlighted just like a climb click does
      const selRange = selectionRangeRef.current
      if (selRange) {
        const minX = Math.max(pad.left, xForDist(Math.min(selRange.startDist, selRange.endDist)))
        const maxX = Math.min(pad.left + cw, xForDist(Math.max(selRange.startDist, selRange.endDist)))
        if (maxX > minX) {
          ctx.fillStyle = withAlpha(course, 0.12)
          ctx.fillRect(minX, pad.top, maxX - minX, ch)
          ctx.strokeStyle = withAlpha(course, 0.8)
          ctx.lineWidth = 1.5
          ctx.setLineDash([])
          ctx.strokeRect(minX, pad.top, maxX - minX, ch)
        }
      }
    }

    // Flyover position indicator, or where a share link pointed (`&fly=`) once its flight is left
    const chartState = useRouteStore.getState()
    const linkCursor = chartState.linkCursor && chartState.linkCursor.coords === chartState.routeCoords && !chartState.isFlyoverActive
      ? chartState.linkCursor
      : null
    const flyoverPos = chartState.flyoverPosition ?? linkCursor
    if (flyoverPos && flyoverPos.distance >= vStart && flyoverPos.distance <= vEnd) {
      const fx = xForDist(flyoverPos.distance)
      let elev = elevationData[0].elevation
      for (let i = 0; i < elevationData.length - 1; i++) {
        if (elevationData[i + 1].distance >= flyoverPos.distance) {
          const seg = elevationData[i + 1].distance - elevationData[i].distance
          const t = seg > 0 ? (flyoverPos.distance - elevationData[i].distance) / seg : 0
          elev = elevationData[i].elevation + (elevationData[i + 1].elevation - elevationData[i].elevation) * t
          break
        }
      }
      const fy = pad.top + ch - ((elev - minE + pElev) / (range + 2 * pElev)) * ch

      ctx.beginPath()
      ctx.moveTo(fx, pad.top)
      ctx.lineTo(fx, h - pad.bottom)
      ctx.strokeStyle = withAlpha(course, 0.5)
      ctx.lineWidth = 1.5
      ctx.setLineDash([4, 3])
      ctx.stroke()
      ctx.setLineDash([])

      ctx.beginPath()
      ctx.arc(fx, fy, 5, 0, Math.PI * 2)
      ctx.fillStyle = course
      ctx.fill()
      ctx.strokeStyle = COURSE.casing
      ctx.lineWidth = 2
      ctx.stroke()
    }

    // Touch scrub cursor: the finger covers the plot, so show where it points
    const cursorIdx = touchCursorIdxRef.current
    if (cursorIdx !== null && cursorIdx < pts.length) {
      const { x: cx, y: cy } = pts[cursorIdx]
      if (cx >= pad.left && cx <= pad.left + cw) {
        const ink = colors.cursor
        ctx.beginPath()
        ctx.moveTo(cx, pad.top)
        ctx.lineTo(cx, h - pad.bottom)
        ctx.strokeStyle = ink
        ctx.lineWidth = 1
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(cx, cy, 4, 0, Math.PI * 2)
        ctx.fillStyle = ink
        ctx.fill()
      }
    }

    // Street view position marker
    const { streetViewPosition: svPos, isStreetViewEnabled } = useRouteStore.getState()
    if (svPos && isStreetViewEnabled) {
      let bestIdx = 0
      let bestDist = Infinity
      for (let i = 0; i < elevationData.length; i++) {
        const d = (elevationData[i].lng - svPos.lng) ** 2 + (elevationData[i].lat - svPos.lat) ** 2
        if (d < bestDist) { bestDist = d; bestIdx = i }
      }
      const { x: sx, y: sy } = pts[bestIdx]
      ctx.beginPath()
      ctx.arc(sx, sy, 6, 0, Math.PI * 2)
      ctx.fillStyle = colors.ink
      ctx.fill()
      ctx.strokeStyle = COURSE.casing
      ctx.lineWidth = 2
      ctx.stroke()
    }
  }, [canvasRef, elevationData, cols])

  // Re-render when refill gaps, their label or their staleness change
  useEffect(() => {
    refillGapsRef.current = refillGaps
    gapLabelRef.current = gapLabel
    gapsStaleRef.current = gapsStale
    render()
  }, [refillGaps, gapLabel, gapsStale, render])

  // Re-render when a climb gets its col name
  useEffect(() => {
    peakLabelsRef.current = peakLabels
    render()
  }, [peakLabels, render])

  // Re-render when route notes move, appear or disappear
  const noteKey = noteDistances.join(',')
  useEffect(() => {
    noteDistancesRef.current = noteKey ? noteKey.split(',').map(Number) : []
    render()
  }, [noteKey, render])

  // Re-render when the light/dark theme is toggled (class on <html>)
  useEffect(() => {
    const root = document.documentElement
    const observer = new MutationObserver(() => {
      const isDark = root.classList.contains('dark')
      if (isDark !== isDarkRef.current) {
        isDarkRef.current = isDark
        render()
      }
    })
    observer.observe(root, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [render])

  // Resize observer
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas?.parentElement) return
    const observer = new ResizeObserver(() => render())
    observer.observe(canvas.parentElement)
    return () => observer.disconnect()
  }, [canvasRef, render])

  // Initial render
  useEffect(() => {
    render()
  }, [render])

  // Re-render on flyover position changes (throttled). During a flight, only when the
  // position itself changed: the flight writes its distance to the store every frame, and a
  // redraw of the whole chart on each of those starved the camera loop
  useEffect(() => {
    let rafId: number | null = null
    let scheduled = false
    const unsub = useRouteStore.subscribe((s, prev) => {
      if (s.isFlyoverActive && s.flyoverPosition === prev.flyoverPosition) return
      if (s.flyoverPosition && !scheduled) {
        scheduled = true
        rafId = requestAnimationFrame(() => {
          render()
          scheduled = false
        })
      } else if (!s.flyoverPosition) {
        render()
      }
    })
    return () => {
      unsub()
      if (rafId) cancelAnimationFrame(rafId)
    }
  }, [render])

  // Re-render on street view position/enabled changes
  useEffect(() => {
    const unsub = useRouteStore.subscribe((s, prev) => {
      if (
        s.streetViewPosition !== prev.streetViewPosition ||
        s.isStreetViewEnabled !== prev.isStreetViewEnabled
      ) {
        render()
      }
    })
    return () => unsub()
  }, [render])

  // Animate selected climb and sync map on selection change
  useEffect(() => {
    selectedClimbRef.current = selectedClimb

    // Stop any running animation
    if (animRafRef.current !== null) {
      cancelAnimationFrame(animRafRef.current)
      animRafRef.current = null
    }

    if (selectedClimb) {
      // Center map and highlight the climb section
      const climbPoints = elevationData.slice(selectedClimb.valleyIdx, selectedClimb.peakIdx + 1)
      const coords = climbPoints.map((p) => [p.lng, p.lat] as [number, number])
      fitMapBounds(coords, 60)
      useRouteStore.getState().setSelectedSegment(coords)

      // Start pulsing animation loop
      const loop = () => {
        animPhaseRef.current += 0.06
        render()
        animRafRef.current = requestAnimationFrame(loop)
      }
      animRafRef.current = requestAnimationFrame(loop)
    } else {
      animPhaseRef.current = 0
      useRouteStore.getState().setSelectedSegment(null)
      render()
    }

    return () => {
      if (animRafRef.current !== null) cancelAnimationFrame(animRafRef.current)
    }
  }, [selectedClimb, elevationData, render])

  // Erase the committed selection band when the info box is dismissed
  useEffect(() => {
    if (!selectionStats) {
      selectionRangeRef.current = null
      render()
    }
  }, [selectionStats, render])

  // Re-render when the zoom window changes
  useEffect(() => {
    zoomRangeRef.current = zoomRange
    render()
  }, [zoomRange, render])

  // Zoom the chart x-axis into a distance range, keeping its stats in the info box
  const zoomToRange = useCallback((startDist: number, endDist: number) => {
    if (endDist - startDist < 50) return
    // Keep the section stats in the info box, but drop the highlight band and
    // climb pulse so the zoomed view reads cleanly
    const idx = rangeIndices(elevationData, startDist, endDist)
    if (idx) setSelectionStats(sectionStats(elevationData, idx[0], idx[1]))
    selectionRangeRef.current = null
    setSelectedClimb(null)
    setZoomRange({ startDist, endDist })
  }, [elevationData])

  // Zoom the chart x-axis into the current selection (drag range or clicked climb)
  const zoomToSelection = useCallback(() => {
    const sr = selectionRangeRef.current
    if (sr) {
      zoomToRange(Math.min(sr.startDist, sr.endDist), Math.max(sr.startDist, sr.endDist))
    } else if (selectedClimbRef.current) {
      zoomToRange(elevationData[selectedClimbRef.current.valleyIdx].distance, elevationData[selectedClimbRef.current.peakIdx].distance)
    }
  }, [elevationData, zoomToRange])

  // Select a distance range like a drag would: highlight band, stats and map segment
  const selectRange = useCallback((startDist: number, endDist: number) => {
    const idx = rangeIndices(elevationData, startDist, endDist)
    if (!idx) return
    const coords = elevationData.slice(idx[0], idx[1] + 1).map((pt) => [pt.lng, pt.lat] as [number, number])
    fitMapBounds(coords, 80)
    useRouteStore.getState().setSelectedSegment(coords)
    setSelectedClimb(null)
    setSelectionStats(sectionStats(elevationData, idx[0], idx[1]))
    selectionRangeRef.current = { startDist, endDist }
    render()
  }, [elevationData, render])

  const resetZoom = useCallback(() => setZoomRange(null), [])

  // Drop the zoom window when the route data changes (adjust-state-on-prop-change
  // during render, per the React docs pattern)
  const [prevData, setPrevData] = useState(elevationData)
  if (prevData !== elevationData) {
    setPrevData(elevationData)
    setZoomRange(null)
  }
  useEffect(() => {
    touchCursorIdxRef.current = null
    hover.set(null)
  }, [elevationData, hover])

  const getPointAtX = useCallback(
    (clientX: number): ElevationPoint | null => {
      const canvas = canvasRef.current
      const p = paramsRef.current
      if (!canvas || !p || elevationData.length === 0) return null

      const x = clientX - canvas.getBoundingClientRect().left
      if (x < p.padding.left || x > p.padding.left + p.cw) return null

      const d = p.vStart + ((x - p.padding.left) / p.cw) * (p.vEnd - p.vStart)
      let closest = elevationData[0]
      let minDiff = Math.abs(closest.distance - d)
      for (const pt of elevationData) {
        const diff = Math.abs(pt.distance - d)
        if (diff < minDiff) {
          minDiff = diff
          closest = pt
        }
      }
      return closest
    },
    [canvasRef, elevationData],
  )

  // Turn a dragged pixel range into a committed selection: band, stats, map segment
  const commitDrag = useCallback((startX: number, endX: number) => {
    const p = paramsRef.current
    if (!p) { render(); return }
    const xToDistance = (x: number) =>
      Math.max(
        p.vStart,
        Math.min(p.vEnd, p.vStart + ((x - p.padding.left) / p.cw) * (p.vEnd - p.vStart)),
      )
    const startDist = xToDistance(Math.min(startX, endX))
    const endDist = xToDistance(Math.max(startX, endX))
    const idx = rangeIndices(elevationData, startDist, endDist)

    if (idx) {
      const [lo, hi] = idx
      const coords = elevationData.slice(lo, hi + 1).map((pt) => [pt.lng, pt.lat] as [number, number])
      fitMapBounds(coords, 80)
      useRouteStore.getState().setSelectedSegment(coords)
      setSelectionStats(sectionStats(elevationData, lo, hi))
      selectionRangeRef.current = { startDist, endDist }

      const { isStreetViewEnabled } = useRouteStore.getState()
      if (isStreetViewEnabled) {
        const heading = routeHeadingAt(elevationData, lo)
        setStreetViewPosition({ lng: elevationData[lo].lng, lat: elevationData[lo].lat, heading })
      }
    }
    render()
  }, [elevationData, render, setStreetViewPosition])

  // One redraw per frame for pointer-driven cursors
  const scheduleRender = useCallback(() => {
    if (touchRafRef.current !== null) return
    touchRafRef.current = requestAnimationFrame(() => {
      touchRafRef.current = null
      render()
    })
  }, [render])

  // Cursor distance under clientX (not snapped to a sample), for the timeline readout
  const hoverAt = useCallback((clientX: number): ProfileHover | null => {
    const canvas = canvasRef.current
    const p = paramsRef.current
    if (!canvas || !p) return null
    const x = clientX - canvas.getBoundingClientRect().left
    if (x < p.padding.left || x > p.padding.left + p.cw) return null
    const distance = p.vStart + ((x - p.padding.left) / p.cw) * (p.vEnd - p.vStart)
    return { distance, x }
  }, [canvasRef])

  // The flight follows the profile: the cursor's distance becomes the flight's, paused
  const seekFlightTo = useCallback((clientX: number) => {
    const at = hoverAt(clientX)
    if (!at) return
    const s = useRouteStore.getState()
    s.setFlyoverPlaying(false)
    s.seekFlyover(at.distance)
  }, [hoverAt])

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      const canvas = canvasRef.current
      if (!canvas) return
      if (useRouteStore.getState().isFlyoverActive) {
        flyScrubRef.current = true
        seekFlightTo(e.clientX)
        return
      }
      isDraggingRef.current = true
      const x = e.clientX - canvas.getBoundingClientRect().left
      selectionRef.current = { startX: x, endX: x }
      selectionRangeRef.current = null
      touchCursorIdxRef.current = null
      hover.set(null)
      // Clear previous selection when starting a new drag
      useRouteStore.getState().setSelectedSegment(null)
      setSelectedClimb(null)
      setSelectionStats(null)
    },
    [canvasRef, hover, seekFlightTo],
  )

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (flyScrubRef.current) {
        seekFlightTo(e.clientX)
        return
      }
      if (isDraggingRef.current && selectionRef.current) {
        const canvas = canvasRef.current
        if (canvas) {
          const x = e.clientX - canvas.getBoundingClientRect().left
          selectionRef.current = { ...selectionRef.current, endX: x }
          render()
        }
        return
      }
      const pt = getPointAtX(e.clientX)
      if (pt) setHoveredPosition({ lng: pt.lng, lat: pt.lat })
      else setHoveredPosition(null)
      hover.set(hoverAt(e.clientX))
      const idx = pt ? elevationData.indexOf(pt) : null
      if (idx !== touchCursorIdxRef.current) {
        touchCursorIdxRef.current = idx
        scheduleRender()
      }
    },
    [canvasRef, elevationData, getPointAtX, setHoveredPosition, render, hover, hoverAt, scheduleRender, seekFlightTo],
  )

  const handleMouseUp = useCallback(
    (e: React.MouseEvent) => {
      flyScrubRef.current = false
      if (!isDraggingRef.current) return
      isDraggingRef.current = false

      const sel = selectionRef.current
      const p = paramsRef.current
      selectionRef.current = null

      if (!sel || !p) { render(); return }

      const dragSize = Math.abs(sel.endX - sel.startX)

      // Treat tiny drags as clicks
      if (dragSize < 6) {
        useRouteStore.getState().setSelectedSegment(null)
        render()
        const pt = getPointAtX(e.clientX)

        // Check if the click falls inside a detected climb section
        if (pt && p) {
          const clickDist = pt.distance
          const col = cols.find((c) => {
            const valDist = elevationData[c.valleyIdx].distance
            const peakDist = elevationData[c.peakIdx].distance
            return clickDist >= valDist && clickDist <= peakDist
          })
          if (col) {
            setSelectedClimb(col)
            const { isStreetViewEnabled } = useRouteStore.getState()
            if (isStreetViewEnabled && pt) {
              const idx = elevationData.indexOf(pt)
              const heading = routeHeadingAt(elevationData, idx)
              setStreetViewPosition({ lng: pt.lng, lat: pt.lat, heading })
            }
            return
          }
        }

        // A click inside a refill gap band selects the whole gap
        const gap = pt ? refillGapsRef.current.find((g) => pt.distance >= g.startDist && pt.distance <= g.endDist) : null
        if (gap) {
          selectRange(gap.startDist, gap.endDist)
          return
        }

        setSelectedClimb(null)
        setSelectionStats(null)
        if (pt) {
          flyMapTo([pt.lng, pt.lat], 14)
          const { isStreetViewEnabled } = useRouteStore.getState()
          if (isStreetViewEnabled) {
            const idx = elevationData.indexOf(pt)
            const heading = routeHeadingAt(elevationData, idx)
            setStreetViewPosition({ lng: pt.lng, lat: pt.lat, heading })
          }
        }
        return
      }

      commitDrag(sel.startX, sel.endX)
    },
    [elevationData, cols, getPointAtX, setStreetViewPosition, render, selectRange, commitDrag],
  )

  const handleMouseLeave = useCallback(() => {
    flyScrubRef.current = false
    if (isDraggingRef.current) {
      isDraggingRef.current = false
      selectionRef.current = null
      render()
    }
    setHoveredPosition(null)
    hover.set(null)
    if (touchCursorIdxRef.current !== null) {
      touchCursorIdxRef.current = null
      render()
    }
  }, [setHoveredPosition, render, hover])

  // Touch: a drag scrubs the hover marker along the map; hold still ~0.5 s, then drag, to
  // select a range. Taps still reach the click logic above through the browser's emulated
  // mouse events. The chart container sets touch-action: pan-y, so horizontal drags are
  // ours without preventDefault (React touch listeners are passive) and vertical swipes
  // still belong to the browser.
  useEffect(() => () => {
    if (touchRafRef.current !== null) cancelAnimationFrame(touchRafRef.current)
    const timer = touchRef.current?.timer
    if (timer) clearTimeout(timer)
  }, [])

  const cancelTouch = useCallback(() => {
    const gesture = touchRef.current
    touchRef.current = null
    if (!gesture) return
    if (gesture.timer) clearTimeout(gesture.timer)
    if (gesture.selecting) {
      selectionRef.current = null
      render()
    }
  }, [render])

  const handleTouchStart = useCallback(
    (e: React.TouchEvent) => {
      cancelTouch()
      const canvas = canvasRef.current
      if (!canvas || e.touches.length !== 1) return
      const t = e.touches[0]
      if (useRouteStore.getState().isFlyoverActive) {
        seekFlightTo(t.clientX)
        return
      }
      const gesture: TouchGesture = {
        startX: t.clientX - canvas.getBoundingClientRect().left,
        startY: t.clientY,
        moved: false,
        selecting: false,
        timer: null,
      }
      gesture.timer = window.setTimeout(() => {
        gesture.timer = null
        if (gesture.moved || touchRef.current !== gesture) return
        gesture.selecting = true
        selectionRef.current = { startX: gesture.startX, endX: gesture.startX }
        selectionRangeRef.current = null
        touchCursorIdxRef.current = null
        hover.set(null)
        useRouteStore.getState().setSelectedSegment(null)
        setSelectedClimb(null)
        setSelectionStats(null)
        navigator.vibrate?.(10)
        render()
      }, LONG_PRESS_MS)
      touchRef.current = gesture
    },
    [canvasRef, cancelTouch, render, hover, seekFlightTo],
  )

  const handleTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (useRouteStore.getState().isFlyoverActive && e.touches.length === 1) {
        seekFlightTo(e.touches[0].clientX)
        return
      }
      const gesture = touchRef.current
      const canvas = canvasRef.current
      if (!gesture || !canvas || e.touches.length !== 1) return
      const t = e.touches[0]
      const x = t.clientX - canvas.getBoundingClientRect().left

      if (gesture.selecting) {
        selectionRef.current = { startX: gesture.startX, endX: x }
        scheduleRender()
        return
      }
      if (!gesture.moved && Math.abs(x - gesture.startX) < TOUCH_SLOP && Math.abs(t.clientY - gesture.startY) < TOUCH_SLOP) return
      gesture.moved = true
      if (gesture.timer) {
        clearTimeout(gesture.timer)
        gesture.timer = null
      }

      const pt = getPointAtX(t.clientX)
      // The marker stays where the finger left it, so the rider can look at the map
      if (pt) {
        setHoveredPosition({ lng: pt.lng, lat: pt.lat })
        touchCursorIdxRef.current = elevationData.indexOf(pt)
        hover.set(hoverAt(t.clientX))
        scheduleRender()
      }
    },
    [canvasRef, elevationData, getPointAtX, setHoveredPosition, scheduleRender, hover, hoverAt, seekFlightTo],
  )

  const handleTouchEnd = useCallback(() => {
    const gesture = touchRef.current
    touchRef.current = null
    if (!gesture) return
    if (gesture.timer) clearTimeout(gesture.timer)
    if (!gesture.selecting) return
    const sel = selectionRef.current
    selectionRef.current = null
    if (sel && Math.abs(sel.endX - sel.startX) >= 6) commitDrag(sel.startX, sel.endX)
    else render()
  }, [commitDrag, render])

  // A long-press opens the browser's context menu on Android; the chart uses it to select
  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    if (touchRef.current) e.preventDefault()
  }, [])

  // Highest point of the route. Distance and D+ come from selectRouteStats so every view agrees.
  // A loop, not Math.max(...spread), which overflows the stack on very long routes
  const maxElevation = useMemo(() => {
    if (elevationData.length === 0) return null
    let max = -Infinity
    for (const p of elevationData) if (p.elevation > max) max = p.elevation
    return max
  }, [elevationData])

  return {
    render,
    getPointAtX,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleMouseLeave,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleTouchCancel: cancelTouch,
    handleContextMenu,
    /** Pointer position on the profile, for the timeline readout */
    hover,
    /** Detected climbs, route order: the phone sheet lists them */
    climbs: cols,
    selectedClimb,
    setSelectedClimb,
    selectionStats,
    setSelectionStats,
    zoomToSelection,
    zoomToRange,
    resetZoom,
    isZoomed: zoomRange !== null,
    /** Canvas too short for the note strip: markers overlay the top of the plot */
    notesOverlay,
    /** Visible distance window (metres), for overlays positioned over the plot */
    viewRange: zoomRange
      ? { start: Math.min(zoomRange.startDist, zoomRange.endDist), end: Math.max(zoomRange.startDist, zoomRange.endDist) }
      : { start: 0, end: elevationData.length > 0 ? elevationData[elevationData.length - 1].distance : 0 },
    maxElevation,
  }
}
