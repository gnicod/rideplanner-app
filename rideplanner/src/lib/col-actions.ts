import i18n from '../i18n'
import { colGroup, sameWaypoints, useRouteStore } from '../store/route-store'
import type { PlannerWaypoint, RouteData } from '../types'
import { pairInsertIndex, pointInsertIndex, shortColName, type ColSummary, type Versant } from './cols'
import { planColFirst, planColReplace, undoColFirst } from './col-first'
import { useColFirstStore } from '../store/col-first-store'

type MapBridge = Window & { __mapFitBounds?: (coords: [number, number][], padding?: number) => void }

let seq = 0
const newId = () => `col-${Date.now()}-${++seq}`

/** The col's vias already in the course, in order (empty when it isn't on the route) */
export function colOnRoute(wps: readonly PlannerWaypoint[], colId: string): PlannerWaypoint[] {
  const i = wps.findIndex((w) => w.col?.colId === colId)
  return i < 0 ? [] : colGroup(wps, i).map((k) => wps[k])
}

/**
 * Put `next` in the planner and offer one Undo step. Undo brings back `prev` (with its line)
 * when nothing else changed; otherwise it reverts only this change (`revert`). With `route`
 * (a detour routed already) that line goes on the map for `next` at once: no second call
 */
function applyWithUndo(prev: PlannerWaypoint[], next: PlannerWaypoint[], message: string, revert: (wps: PlannerWaypoint[]) => PlannerWaypoint[], route?: RouteData) {
  const store = useRouteStore.getState()
  // The line first (it pushes the old one to history for Undo), then the vias it was routed for
  if (route) store.setRouteFromPlanner(route, next)
  store.setPlannerWaypoints(next)
  const fit = next.map((w) => [w.lng, w.lat] as [number, number])
  if (fit.length > 1) (window as MapBridge).__mapFitBounds?.(fit, 80)
  store.addToast(message, 'success', {
    label: i18n.t('cols.undo'),
    onClick: () => {
      const s = useRouteStore.getState()
      s.restoreWaypoints(sameWaypoints(s.plannerWaypoints, next) ? prev : revert(s.plannerWaypoints))
    },
  })
}

/**
 * "Ride it from X": the foot then the summit, where they add the least detour, so the route
 * climbs that side. When the col is on the route already, the foot moves to this side
 * ("Other side") and the summit stays. One undo step either way
 */
export function rideVersant(col: ColSummary, versant: Versant) {
  const prev = useRouteStore.getState().plannerWaypoints
  const tag = { colId: col.id, versantId: versant.id, name: col.name, ele: col.ele, place: versant.startName }
  const footAt = { lat: versant.start.lat, lng: versant.start.lon }
  const message = i18n.t('cols.added', { name: shortColName(col.name), place: versant.startName })
  const existing = colOnRoute(prev, col.id)

  if (existing.length > 0) {
    const oldFoot = existing.find((w) => w.col?.role === 'foot')
    const summit = existing.find((w) => w.col?.role === 'summit')
    const foot: PlannerWaypoint = { id: newId(), ...footAt, col: { ...tag, role: 'foot' } }
    let next: PlannerWaypoint[]
    if (oldFoot) {
      next = prev.map((w) => (w.id === oldFoot.id ? foot : w.id === summit?.id ? { ...w, col: { ...tag, role: 'summit' } } : w))
    } else {
      // A lone summit ("Route over the summit"): the foot goes just before it
      const at = prev.findIndex((w) => w.id === summit?.id)
      next = [...prev.slice(0, at), foot, ...prev.slice(at).map((w) => (w.id === summit?.id ? { ...w, col: { ...tag, role: 'summit' as const } } : w))]
    }
    applyWithUndo(prev, next, i18n.t('cols.switched', { name: shortColName(col.name), place: versant.startName }), (wps) => {
      const restored = wps.flatMap((w) => (w.id !== foot.id ? [w] : oldFoot ? [oldFoot] : []))
      return summit ? restored.map((w) => (w.id === summit.id ? summit : w)) : restored
    })
    return
  }

  const foot: PlannerWaypoint = { id: newId(), ...footAt, col: { ...tag, role: 'foot' } }
  const summit: PlannerWaypoint = { id: newId(), lat: col.lat, lng: col.lon, col: { ...tag, role: 'summit' } }
  const at = pairInsertIndex(prev, foot, summit)
  const next = [...prev.slice(0, at), foot, summit, ...prev.slice(at)]
  applyWithUndo(prev, next, message, (wps) => wps.filter((w) => w.id !== foot.id && w.id !== summit.id))
}

/**
 * One via at the summit, where it adds the least detour: "Route over the summit" on a col
 * without curated sides, and a detour's Apply. `routed` is the line with the detour spliced
 * in (lib/col-detour), routed for the summit inserted at `routedAt`
 */
export function routeOverSummit(col: ColSummary, routed?: RouteData, routedAt?: number) {
  const prev = useRouteStore.getState().plannerWaypoints
  if (colOnRoute(prev, col.id).length > 0) return
  const summit: PlannerWaypoint = { id: newId(), lat: col.lat, lng: col.lon, col: { colId: col.id, versantId: null, role: 'summit', name: col.name, ele: col.ele } }
  const at = pointInsertIndex(prev, summit)
  const next = [...prev.slice(0, at), summit, ...prev.slice(at)]
  applyWithUndo(prev, next, i18n.t('cols.addedSummit', { name: shortColName(col.name) }), (wps) => wps.filter((w) => w.id !== summit.id), routed && routedAt === at ? routed : undefined)
}

/**
 * "Ride it and back" (lib/col-first): the listed side's foot and the summit, or the summit
 * alone on a col without listed sides, then a point on the start. PlanPanel routes the
 * whole list with the current profile (our BRouter, then the fallback, one call), so the
 * way back is a real route. The col sheet follows that call (useColFirst): "Routing…", the
 * routed km and D+, or "Route unavailable" + Retry. One Undo removes every added point.
 * Returns what stopped it ('no-start', 'on-route'), or null once added
 */
export function rideColAndBack(col: ColSummary, versant: Versant | null): 'no-start' | 'on-route' | null {
  const prev = useRouteStore.getState().plannerWaypoints
  const plan = planColFirst(prev, col, versant, newId)
  if (plan.kind !== 'ok') return plan.kind
  const name = shortColName(col.name)
  // "Added Galibier from Valloire": never "and the way back" before it is routed (the sheet
  // says "There and back: …" once it is)
  const message = versant
    ? i18n.t('cols.added', { name, place: versant.startName })
    : i18n.t('cols.addedSummit', { name })
  applyWithUndo(prev, plan.next, message, (wps) => undoColFirst(wps, plan.added))
  useColFirstStore.getState().setPending({ points: useRouteStore.getState().plannerWaypoints, colId: col.id, listed: plan.listed })
  return null
}

/**
 * "Ride it and back from A" with a route present (the sheet confirmed it first): the plan
 * becomes A > (foot >) summit > A (lib/col-first planColReplace), routed by the planner in
 * one call with the current profile. Undo brings the whole old plan back, with its line
 * when nothing else changed. Returns what stopped it, or null once replaced
 */
export function replaceWithColAndBack(col: ColSummary, versant: Versant | null): 'no-start' | 'on-route' | null {
  const prev = useRouteStore.getState().plannerWaypoints
  const plan = planColReplace(prev, col, versant, newId)
  if (plan.kind !== 'ok') return plan.kind
  const name = shortColName(col.name)
  const message = versant
    ? i18n.t('cols.replaced', { name, place: versant.startName })
    : i18n.t('cols.replacedSummit', { name })
  applyWithUndo(prev, plan.next, message, () => prev)
  useColFirstStore.getState().setPending({ points: useRouteStore.getState().plannerWaypoints, colId: col.id, listed: plan.listed })
  return null
}
