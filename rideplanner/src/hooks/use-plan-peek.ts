import { useEffect } from 'react'
import { useRouteStore } from '../store/route-store'
import { holdsPeek } from '../lib/plan-peek'

// When the rider last added or dragged a point on the map, for the phone sheet's peek rule
// (lib/plan-peek). Module state: the sheet mounts after the first points were placed, so the
// time has to be known before it exists. Marked where the rider's hand is (a map tap, a
// route or marker drag, Finish at start), not from store changes: a col detour's Apply or a
// restored draft also change the points, and the rider is not drawing on the map then.

let editedAt: number | null = null
/**
 * A plan just came back from the device draft (reload, login, Keep it): the sheet opens at
 * peek, so the restored route and the rider's next tap stay on the map. Held until the rider
 * opens the sheet, edits the plan, or the plan goes
 */
let restoreHold = false
const listeners = new Set<() => void>()

/** The rider just added or dragged a point on the map */
export function markPlanEdit(now = Date.now()) {
  editedAt = now
  restoreHold = false
  listeners.forEach((fn) => fn())
}

/** A plan was restored from the device draft: open the sheet at peek */
export function markPlanRestored() {
  restoreHold = true
}

/** The rider opened the sheet (or the plan went): a restore no longer holds it at peek */
export function releaseRestoreHold() {
  restoreHold = false
}

/** Whether the sheet should sit at peek right now */
export function planHoldsPeekNow(now = Date.now()): boolean {
  if (restoreHold && useRouteStore.getState().plannerWaypoints.length > 0) return true
  return holdsPeek(useRouteStore.getState().plannerWaypoints.length, editedAt, now)
}

/** Calls `onEdit` each time the rider adds or drags a point on the map */
export function usePlanEdit(onEdit: () => void) {
  useEffect(() => {
    listeners.add(onEdit)
    return () => { listeners.delete(onEdit) }
  }, [onEdit])
}
