import i18n from '../i18n'
import { selectRouteStats, useRouteStore } from '../store/route-store'
import { useRouteCheckStore } from '../store/route-check-store'
import type { PlannerWaypoint } from '../types'
import { closingWaypoint, loopDoneText } from './close-loop'
import { markPlanEdit } from '../hooks/use-plan-peek'
import { tagRouteReason } from './route-reason'

/** Past this, the toast is dropped: the routing call is long gone (PlanPanel has its own error) */
const LOOP_TOAST_WAIT_MS = 60_000

/**
 * Finish at start: one more point, on the start. PlanPanel routes that last leg like any
 * edit (our BRouter with the current profile, then the fallback), so the way back is a real
 * route: never a straight line, never the outbound track flipped. D+, climbs, refills, wind
 * and the target check all follow from the new line through their usual paths.
 * The toast waits for that line: "Loop closed · 55.9 km", the closed loop's own distance,
 * never a "routing back" that outlives the call. A failed call has PlanPanel's error and
 * Retry instead; another edit before the line comes back drops it.
 * One tap on Undo removes the added point; the line before it comes back from the history.
 * Returns the added point's id, or null when there was nothing to close
 */
export function closeLoop(): string | null {
  const store = useRouteStore.getState()
  const wp = closingWaypoint(store.plannerWaypoints, `loop-${Date.now()}`)
  if (!wp) return null
  // The phone sheet drops to peek: the new leg comes into view on the map
  markPlanEdit()
  store.addWaypoint(wp)
  // PlanPanel's call for the closed loop says so in its X-Route-Reason header
  tagRouteReason(useRouteStore.getState().plannerWaypoints, 'loop')
  whenRouted(useRouteStore.getState().plannerWaypoints, () => {
    const s = useRouteStore.getState()
    s.addToast(loopDoneText(i18n.t, selectRouteStats(s).distance), 'success', {
      label: i18n.t('loop.undo'),
      onClick: () => undoCloseLoop(wp.id),
    })
  })
  return wp.id
}

/**
 * Calls `done` once the line for exactly these points is on the map. Nothing on a failed
 * call, on another edit first (the list changes identity), or after LOOP_TOAST_WAIT_MS
 */
function whenRouted(points: PlannerWaypoint[], done: () => void) {
  let finished = false
  const check = () => {
    if (finished) return
    const s = useRouteStore.getState()
    const routed = s.routeFor === points && !!s.routeData
    const gaveUp = s.plannerWaypoints !== points || useRouteCheckStore.getState().failedFor === points
    if (!routed && !gaveUp) return
    stop()
    if (routed) done()
  }
  const offRoute = useRouteStore.subscribe(check)
  const offCheck = useRouteCheckStore.subscribe(check)
  const timer = setTimeout(() => stop(), LOOP_TOAST_WAIT_MS)
  function stop() {
    finished = true
    offRoute()
    offCheck()
    clearTimeout(timer)
  }
}

/** Undo: drop the closing point if it is still in the plan (the rider may have removed it) */
export function undoCloseLoop(id: string) {
  const s = useRouteStore.getState()
  const i = s.plannerWaypoints.findIndex((w) => w.id === id)
  if (i >= 0) s.removeWaypoint(i)
}
