import type { PlannerWaypoint } from '../types'

// Close the loop: finish where you started. Pure: no React, no store.
// The plan gets one more point, on the start. The planner then routes that last leg like any
// other, with the current profile: never a straight line, never a copied or flipped track.

/** A finish this close to the start (m) already closes the loop */
export const LOOP_CLOSED_M = 30
/**
 * A tap this close to the start marker's centre (CSS px) is a tap on the start: the marker is
 * 24 px, so this is a 44 px target, the smallest a finger hits reliably
 */
export const START_HIT_PX = 22

function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLng = (b.lng - a.lng) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
}

/** The plan already finishes at its start */
export function isLoopClosed(wps: readonly PlannerWaypoint[]): boolean {
  if (wps.length < 2) return false
  return metres(wps[0], wps[wps.length - 1]) <= LOOP_CLOSED_M
}

/** "Finish at start" makes sense: a start and somewhere to come back from, not closed yet */
export function canCloseLoop(wps: readonly PlannerWaypoint[]): boolean {
  // A rider's version of a race ends on the race's finish (RL2): nothing comes after it
  return wps.length >= 2 && !isLoopClosed(wps) && !wps[wps.length - 1].locked
}

/**
 * The point that closes the loop: on the start, with its own id. A col tag is not copied:
 * the start is a place, not a side of a climb
 */
export function closingWaypoint(wps: readonly PlannerWaypoint[], id: string): PlannerWaypoint | null {
  if (!canCloseLoop(wps)) return null
  const start = wps[0]
  return { id, lat: start.lat, lng: start.lng }
}

/** Whether a tap at `tap` (screen px) is on or next to the start drawn at `start` */
export function tapNearStart(tap: { x: number; y: number }, start: { x: number; y: number }, radius = START_HIT_PX): boolean {
  return Math.hypot(tap.x - start.x, tap.y - start.y) <= radius
}

/**
 * "Loop closed · 55.9 km": said once the closed loop is routed, with its distance as the
 * ride card shows it (one decimal)
 */
export function loopDoneText(t: (k: string, o?: Record<string, unknown>) => string, distanceM: number): string {
  return t('loop.done', { km: (distanceM / 1000).toFixed(1) })
}
