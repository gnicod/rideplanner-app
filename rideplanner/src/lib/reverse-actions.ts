import i18n from '../i18n'
import { useRouteStore } from '../store/route-store'
import { useColDetourPreview } from '../store/col-detour-store'
import { shortColName } from './cols'
import { profileLength, resnapReversed, reversePatch, undoExtras, type ReverseCleared } from './reverse-plan'

/** Stops the wait for the reversed line (a newer Reverse, or Undo) */
let stopWaiting: (() => void) | null = null

/** "Route reversed", plus what no longer applies ("Cleared: the days, your side choice (Galibier)") */
export function reverseToast(cleared: ReverseCleared): string {
  const what = [
    ...(cleared.days > 0 ? [i18n.t('reverse.days')] : []),
    ...cleared.sides.map((name) => i18n.t('reverse.side', { name: shortColName(name) })),
  ]
  if (what.length === 0) return i18n.t('reverse.done')
  const list = new Intl.ListFormat(i18n.language || 'en', { type: 'conjunction' }).format(what)
  return i18n.t('reverse.cleared', { what: list })
}

/**
 * Reverse the plan: the points go in the other order and PlanPanel routes them like any edit
 * (our BRouter, then the fallback), so one-way roads are respected. Everything built on the
 * line (D+, climbs, sides, refills, surface, road classes, wind) follows from the new line
 * through the usual paths. When it lands, places and notes get their km on it. One Undo
 * brings back the points, the old line from the history, the days and the places' km
 */
export function reverseRoute() {
  const store = useRouteStore.getState()
  if (store.plannerWaypoints.length < 2) return
  stopWaiting?.()
  const { patch, cleared, snapshot } = reversePatch(store)
  const oldLength = profileLength(snapshot.elevationData)
  useColDetourPreview.getState().setPreview(null)
  useRouteStore.setState(patch)

  // The first planner line that lands after this is the reversed one (or an edit of it)
  const unsubscribe = useRouteStore.subscribe((s, prev) => {
    if (s.routeData === prev.routeData) return
    stop()
    // Another route was opened, imported or cleared meanwhile: nothing to move
    if (!s.routeFor || s.elevationData === snapshot.elevationData || s.routeData?.elevationData !== s.elevationData) return
    useRouteStore.setState({
      pois: resnapReversed(s.pois, s.elevationData, oldLength),
      selectedPois: resnapReversed(s.selectedPois, s.elevationData, oldLength),
    })
  })
  function stop() {
    unsubscribe()
    if (stopWaiting === stop) stopWaiting = null
  }
  stopWaiting = stop

  store.addToast(reverseToast(cleared), 'success', {
    label: i18n.t('reverse.undo'),
    onClick: () => {
      stop()
      // The store's own undo: the old points, and the old line when it tops the history
      useRouteStore.getState().restoreWaypoints(snapshot.waypoints)
      useRouteStore.setState(undoExtras(useRouteStore.getState(), snapshot))
    },
  })
}
