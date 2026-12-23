// Tap rules for the map: only a press on the bare map may add or move course points.
// A pin, popup, label or control drawn over the route opens its own card instead.

interface Pixel {
  x: number
  y: number
}

/** Under this many CSS px between finger down and up it is a tap, not a route drag */
export const TAP_SLOP_PX = 8

/** Whether the pointer moved far enough from `start` to count as a drag */
export function movedPastSlop(start: Pixel, end: Pixel): boolean {
  return Math.hypot(end.x - start.x, end.y - start.y) >= TAP_SLOP_PX
}

/** The bare map: its canvas and the containers around it */
const MAP_SURFACE = 'canvas.maplibregl-canvas, .maplibregl-canvas-container, .maplibregl-map'

/** Every MapLibre DOM marker, decorative or not */
const MARKER = '.maplibregl-marker'

/** What makes a marker interactive: a control in it, a pin, or a draggable course point */
const MARKER_INTERACTIVE = 'button, a, input, select, textarea, label, [data-map-pin], .planner-marker'

/**
 * Whether a DOM event started on something interactive drawn over the map (a col pin, a
 * waypoint, a label you can tap, a popup, a control, a card docked in the map) rather than
 * on the map itself. Markers and popups sit inside the map container, so their presses
 * also reach the map's handlers.
 * Decorative markers (wind cards, stage flags, the profile's position dot) count as the
 * map: a press on them still adds or drags course points, as if they weren't there.
 * No target (a synthetic map event) counts as the map
 */
export function isOverlayTarget(target: EventTarget | null | undefined): boolean {
  const el = target as Element | null | undefined
  if (!el || typeof el.matches !== 'function' || typeof el.closest !== 'function') return false
  if (el.matches(MAP_SURFACE)) return false
  if (el.closest(MARKER)) return el.closest(MARKER_INTERACTIVE) !== null
  return true
}
