import type { PlannerWaypoint } from '../types'
import { haversineDistance } from './geo'

// What a place search does once the start (A) exists: the start stays, and the picked
// place becomes a via or the finish. Pure, so the rules are tested without a map or a store.

/**
 * Where a searched via goes: the gap between two course points that adds the least
 * straight-line detour. Never before the start, never after the finish (that would make it
 * the finish), never between a col's foot and its summit (they climb one side together)
 */
export function viaInsertIndex(waypoints: readonly PlannerWaypoint[], point: { lat: number; lng: number }): number {
  const n = waypoints.length
  if (n < 2) return n
  const d = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => haversineDistance([a.lng, a.lat], [b.lng, b.lat])
  let best = -1
  let bestCost = Infinity
  for (let k = 1; k < n; k++) {
    const prev = waypoints[k - 1]
    const next = waypoints[k]
    if (prev.col && next.col && prev.col.colId === next.col.colId) continue
    const cost = d(prev, point) + d(point, next) - d(prev, next)
    if (cost < bestCost) {
      best = k
      bestCost = cost
    }
  }
  // Every gap sits inside a col pair (A is the foot, B the summit): the via goes before the finish
  return best < 0 ? n - 1 : best
}

/** The course with `via` added where it adds the least detour (start and finish stay) */
export function planSearchVia(waypoints: readonly PlannerWaypoint[], via: PlannerWaypoint): PlannerWaypoint[] {
  const at = viaInsertIndex(waypoints, via)
  return [...waypoints.slice(0, at), via, ...waypoints.slice(at)]
}

/**
 * The course with `finish` as its finish. Only a start: it becomes the second point. A
 * finish already there moves to the new place, unless it is a col's summit or foot (a side
 * the rider picked): then the new finish goes after it and the col stays whole
 */
export function planSearchFinish(waypoints: readonly PlannerWaypoint[], finish: PlannerWaypoint): PlannerWaypoint[] {
  if (waypoints.length < 2) return [...waypoints, finish]
  const last = waypoints[waypoints.length - 1]
  if (last.col) return [...waypoints, finish]
  return [...waypoints.slice(0, -1), finish]
}
