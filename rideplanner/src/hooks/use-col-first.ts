import { selectRouteStats, useRouteStore } from '../store/route-store'
import { useRouteCheckStore } from '../store/route-check-store'
import { useColFirstStore } from '../store/col-first-store'
import { isColAndBack } from '../lib/col-first'

export type ColFirstStatus =
  | { kind: 'none' }
  /** The planner's call for the col-first list is out: "Routing…" and nothing else */
  | { kind: 'routing' }
  /**
   * The routed line for exactly that list: its own km and D+ (never an estimate). `andBack`:
   * the list really is start → (foot →) col → start; false when the col went in as a via of
   * a route that had a finish already
   */
  | { kind: 'done'; distanceM: number; gainM: number; listed: boolean; andBack: boolean }
  /** That call failed: "Route unavailable" + Retry (the old line stays, never a straight one) */
  | { kind: 'failed' }

/**
 * Where the last "Ride it and back" on this col stands, from the planner's own routing call
 * (PlanPanel): nothing once the plan changed (another edit, Undo) or for another col
 */
export function useColFirst(colId: string): ColFirstStatus {
  const pending = useColFirstStore((s) => s.pending)
  const plannerWaypoints = useRouteStore((s) => s.plannerWaypoints)
  const routed = useRouteStore((s) => !!pending && s.routeFor === pending.points && !!s.routeData)
  const stats = useRouteStore(selectRouteStats)
  const failed = useRouteCheckStore((s) => !!pending && s.failedFor === pending.points)
  if (!pending || pending.colId !== colId || plannerWaypoints !== pending.points) return { kind: 'none' }
  if (routed) return { kind: 'done', distanceM: stats.distance, gainM: stats.gain, listed: pending.listed, andBack: isColAndBack(pending.points, colId) }
  if (failed) return { kind: 'failed' }
  return { kind: 'routing' }
}

/** Retry the planner's call (PlanPanel listens to the route-check store's retry tick) */
export function retryColFirst() {
  useRouteCheckStore.getState().retry()
}

/**
 * The open col sheet shows the routing status of this list itself (its "Ride it and back"):
 * PlanPanel then keeps its own failure toast back, so the rider reads one message, not three
 */
export function colSheetOwnsRouting(points: unknown): boolean {
  const pending = useColFirstStore.getState().pending
  return !!pending && pending.points === points && useRouteStore.getState().selectedColId === pending.colId
}
