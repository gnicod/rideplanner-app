import i18n from '../i18n'
import { sameWaypoints, useRouteStore } from '../store/route-store'
import { seedPlaceName } from '../services/photon'
import { requestLocationWatch } from '../hooks/use-geolocation'
import { planSearchFinish, planSearchVia } from './search-plan'
import type { PlannerWaypoint } from '../types'

type MapBridge = Window & {
  __mapFlyTo?: (center: [number, number], zoom?: number) => void
  __mapFitBounds?: (coords: [number, number][], padding?: number) => void
}

/** Zoom that shows the streets around a start, so the next click lands on a road */
const START_ZOOM = 13

/** Put the start (A) here, fly the map to it, and open the plan panel */
export function startAt(lng: number, lat: number, name?: string) {
  if (name) seedPlaceName(lat, lng, name)
  const { plannerWaypoints, setPlannerWaypoints } = useRouteStore.getState()
  const start = { id: Date.now().toString(), lat, lng }
  // Empty state: a new start. Otherwise the search replaces the start, keeping the rest
  setPlannerWaypoints(plannerWaypoints.length === 0 ? [start] : [start, ...plannerWaypoints.slice(1)])
  ;(window as MapBridge).__mapFlyTo?.([lng, lat], START_ZOOM)
}

let seq = 0
const searchId = () => `search-${Date.now()}-${++seq}`

/**
 * Put `next` in the planner (PlanPanel routes it with the rider's profile), frame the course
 * and offer one Undo step: `prev` comes back when nothing else changed, else only this edit
 * is reverted
 */
function applySearchEdit(prev: PlannerWaypoint[], next: PlannerWaypoint[], message: string, revert: (wps: PlannerWaypoint[]) => PlannerWaypoint[]) {
  const store = useRouteStore.getState()
  store.setPlannerWaypoints(next)
  const fit = next.map((w) => [w.lng, w.lat] as [number, number])
  if (fit.length > 1) (window as MapBridge).__mapFitBounds?.(fit, 80)
  store.addToast(message, 'success', {
    label: i18n.t('start.undo'),
    onClick: () => {
      const s = useRouteStore.getState()
      s.restoreWaypoints(sameWaypoints(s.plannerWaypoints, next) ? prev : revert(s.plannerWaypoints))
    },
  })
}

/** A searched place as the finish: the start stays (only the chip's × removes it) */
export function finishAt(lng: number, lat: number, name: string) {
  seedPlaceName(lat, lng, name)
  const prev = useRouteStore.getState().plannerWaypoints
  const finish: PlannerWaypoint = { id: searchId(), lat, lng }
  const next = planSearchFinish(prev, finish)
  const replaced = next.length === prev.length ? prev[prev.length - 1] : null
  const message = prev.length < 2 || !replaced ? i18n.t('start.finishSet', { name }) : i18n.t('start.finishMoved', { name })
  applySearchEdit(prev, next, message, (wps) => {
    const i = wps.findIndex((w) => w.id === finish.id)
    if (i < 0) return wps
    return replaced ? wps.map((w) => (w.id === finish.id ? replaced : w)) : wps.filter((w) => w.id !== finish.id)
  })
}

/** A searched place as a via, where it adds the least detour; start and finish stay */
export function viaAt(lng: number, lat: number, name: string) {
  seedPlaceName(lat, lng, name)
  const prev = useRouteStore.getState().plannerWaypoints
  const via: PlannerWaypoint = { id: searchId(), lat, lng }
  applySearchEdit(prev, planSearchVia(prev, via), i18n.t('start.viaAdded', { name }), (wps) => wps.filter((w) => w.id !== via.id))
}

/** The start chip's ×: the only way the search takes the start (A) away. One Undo step */
export function removeStart() {
  const store = useRouteStore.getState()
  const prev = store.plannerWaypoints
  if (prev.length === 0) return
  store.removeWaypoint(0)
  const next = useRouteStore.getState().plannerWaypoints
  store.addToast(i18n.t('start.startRemoved'), 'info', {
    label: i18n.t('start.undo'),
    onClick: () => {
      const s = useRouteStore.getState()
      if (sameWaypoints(s.plannerWaypoints, next)) s.restoreWaypoints(prev)
    },
  })
}

/** Frame an area (country, region) without placing anything */
export function frameExtent(extent: [number, number, number, number]) {
  const [west, north, east, south] = extent
  ;(window as MapBridge).__mapFitBounds?.([[west, north], [east, south]], 40)
}

/**
 * "Start near me": one location fix, then the start goes there. Refused or unavailable
 * location says what to do instead, it never blocks the other ways to start
 */
export function startNearMe(onDone?: () => void) {
  const { addToast } = useRouteStore.getState()
  if (!('geolocation' in navigator)) {
    addToast(i18n.t('start.locationUnavailable'), 'info')
    onDone?.()
    return
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      startAt(pos.coords.longitude, pos.coords.latitude)
      // Allowed now: show the rider's dot and keep it current (no second prompt)
      requestLocationWatch()
      onDone?.()
    },
    (err) => {
      addToast(i18n.t(err.code === err.PERMISSION_DENIED ? 'start.locationDenied' : 'start.locationUnavailable'), 'info')
      onDone?.()
    },
    { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
  )
}
