import type { PlannerWaypoint } from '../types'
import { closingWaypoint, isLoopClosed } from './close-loop'
import { pairInsertIndex, pointInsertIndex, type ColSummary, type Versant } from './cols'

// "Ride it and back" (col-first route). Pure: no React, no store.
// A listed side: the side's foot then the summit, where "Ride it" puts them (pairInsertIndex),
// then one more point on the start (closingWaypoint, as Finish at start). An unlisted col:
// the summit alone ("Route over the summit"), then the start. The planner routes the whole
// list with the current profile, so the way back is a real routed leg: never a mirrored or
// straight line, and never a guessed foot for a col without listed sides.

export type ColFirstPlan =
  /** No start in the plan: nothing to come back to. Never a guessed start */
  | { kind: 'no-start' }
  /** The col is in the course already */
  | { kind: 'on-route' }
  /** The new list, and the ids of the points it adds (Undo removes exactly these) */
  | { kind: 'ok'; next: PlannerWaypoint[]; added: string[]; listed: boolean }

/**
 * The plan for "Ride it and back" from `wps`: `versant` null for a col without listed sides
 * (summit only). The start never moves; a plan that is already a closed loop gets no second
 * return point
 */
export function planColFirst(wps: readonly PlannerWaypoint[], col: ColSummary, versant: Versant | null, newId: () => string): ColFirstPlan {
  if (wps.length === 0) return { kind: 'no-start' }
  if (wps.some((w) => w.col?.colId === col.id)) return { kind: 'on-route' }
  const base = { colId: col.id, name: col.name, ele: col.ele }
  let next: PlannerWaypoint[]
  const added: string[] = []
  if (versant) {
    const foot: PlannerWaypoint = { id: newId(), lat: versant.start.lat, lng: versant.start.lon, col: { ...base, versantId: versant.id, role: 'foot', place: versant.startName } }
    const summit: PlannerWaypoint = { id: newId(), lat: col.lat, lng: col.lon, col: { ...base, versantId: versant.id, role: 'summit', place: versant.startName } }
    const at = pairInsertIndex(wps, foot, summit)
    next = [...wps.slice(0, at), foot, summit, ...wps.slice(at)]
    added.push(foot.id, summit.id)
  } else {
    const summit: PlannerWaypoint = { id: newId(), lat: col.lat, lng: col.lon, col: { ...base, versantId: null, role: 'summit' } }
    const at = pointInsertIndex(wps, summit)
    next = [...wps.slice(0, at), summit, ...wps.slice(at)]
    added.push(summit.id)
  }
  // The way back: a point on the start, routed like any leg (none when it closes already)
  const back = closingWaypoint(next, newId())
  if (back) {
    next = [...next, back]
    added.push(back.id)
  }
  return { kind: 'ok', next, added, listed: versant !== null }
}

/**
 * The plan really is "there and back" over this col: start, (this col's foot,) this col's
 * summit, back at the start (within LOOP_CLOSED_M) and nothing else. Any other shape (the col
 * went in as a via of a route that already had a finish) is not: the sheet then says the col
 * was added as a via, never "There and back"
 */
export function isColAndBack(wps: readonly PlannerWaypoint[], colId: string): boolean {
  if (wps.length < 3 || wps.length > 4 || !isLoopClosed(wps)) return false
  const middle = wps.slice(1, -1)
  if (middle.some((w) => w.col?.colId !== colId)) return false
  if (middle[middle.length - 1].col?.role !== 'summit') return false
  return middle.length === 1 || middle[0].col?.role === 'foot'
}

/**
 * "Ride it and back from A", with a route present: the whole plan becomes A > (the listed
 * side's foot >) summit > A. Only the start is kept; every other point goes (the sheet asks
 * first, and Undo brings the old plan back). Same plan as "Ride it and back" from the start
 * alone, so an unlisted col never gets a guessed foot here either
 */
export function planColReplace(wps: readonly PlannerWaypoint[], col: ColSummary, versant: Versant | null, newId: () => string): ColFirstPlan {
  if (wps.length === 0) return { kind: 'no-start' }
  return planColFirst([wps[0]], col, versant, newId)
}

/** Undo: the plan without the points "Ride it and back" added (the rest stays as edited) */
export function undoColFirst(wps: readonly PlannerWaypoint[], added: readonly string[]): PlannerWaypoint[] {
  const gone = new Set(added)
  return wps.filter((w) => !gone.has(w.id))
}

/**
 * "Col du Galibier from Valloire": the route's name while the plan is exactly a col-first
 * route on a listed side (start, that side's foot, the summit, back at the start). Null for
 * anything else, so any other edit gives the route its usual start-place name back
 */
export function colFirstName(wps: readonly PlannerWaypoint[] | null | undefined): { col: string; place: string } | null {
  if (!wps || wps.length !== 4) return null
  const [, foot, summit] = wps
  if (foot.col?.role !== 'foot' || summit.col?.role !== 'summit') return null
  if (foot.col.colId !== summit.col.colId || !foot.col.versantId || !foot.col.place) return null
  if (!isLoopClosed(wps)) return null
  return { col: foot.col.name, place: foot.col.place }
}
