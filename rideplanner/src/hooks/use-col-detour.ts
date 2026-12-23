import { useEffect, useMemo, useRef, useState } from 'react'
import { sameWaypoints, useRouteStore } from '../store/route-store'
import { useColDetourPreview } from '../store/col-detour-store'
import { apiClient } from '../services/api-client'
import { colOnRoute, routeOverSummit } from '../lib/col-actions'
import { detourApplyLine, detourKey, detourSide, MAX_DETOUR_CALLS, measureDetour, planDetour, spliceDetour, type ColDetour, type DetourSide } from '../lib/col-detour'
import type { ColDetail } from '../lib/cols'
import type { ElevationPoint } from '../types'
import { routedProfile } from '../lib/import-elevation'

// One routed detour per course + col for the session, so the sheet opened again (or
// "Route over the summit") shows the same km and D+ without routing again
const MAX_ENTRIES = 40
const cache = new Map<string, { detour: ColDetour; samples: readonly ElevationPoint[] }>()

function remember(key: string, detour: ColDetour, samples: readonly ElevationPoint[]) {
  cache.delete(key)
  cache.set(key, { detour, samples })
  if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value as string)
}

/** Test and dev hook: forget every routed detour */
export function clearDetourCache() {
  cache.clear()
}

export type DetourView =
  /** No routed line to measure on (no route, not routed yet, a file), or the col is on it */
  | { kind: 'none' }
  /** "Add as detour"; capped = the sheet used its calls: "Detour unavailable", disabled */
  | { kind: 'idle'; capped: boolean }
  | { kind: 'loading' }
  | { kind: 'ready'; detour: ColDetour }
  | { kind: 'error'; capped: boolean }

export interface ColDetourState {
  view: DetourView
  /** The detour routed for this course + col, shown or not ("Route over the summit" shows it) */
  cached: ColDetour | null
  /** The curated side the routed line climbs ('unlisted': the col matched, no curated side fits) */
  side: DetourSide | null
  /** "Add as detour" and Retry: the cached detour, or one routing call (at most 3 per sheet) */
  start: () => void
  /** Cancel: the preview goes, the result stays cached */
  cancel: () => void
  /** Apply (and "Route over the summit" once routed): the summit via, on the routed line */
  apply: () => void
}

type Phase = { kind: 'idle' | 'loading' | 'shown' | 'error'; key: string | null }

/**
 * The col sheet's detour, one per sheet session (the sheet is keyed by col). Only a tap
 * routes: 1 call to /v1/routing/calculate for the legs next to the summit (our BRouter
 * first, the public one as fallback, as for any route), never on open or hover
 */
export function useColDetour(col: ColDetail | null): ColDetourState {
  const waypoints = useRouteStore((s) => s.plannerWaypoints)
  const routeFor = useRouteStore((s) => s.routeFor)
  const elevationData = useRouteStore((s) => s.elevationData)
  const provider = useRouteStore((s) => s.routingProvider)
  const profile = useRouteStore((s) => s.routingProfile)
  const noGoZones = useRouteStore((s) => s.noGoZones)
  const setPreview = useColDetourPreview((s) => s.setPreview)

  const zones = useMemo(
    () => noGoZones.filter((z) => z.sessionOnly).map((z) => ({ coordinates: z.geometry.coordinates[0] as [number, number][] })),
    [noGoZones],
  )
  const onRoute = col ? colOnRoute(waypoints, col.id).length > 0 : false
  // Only a line routed for exactly these vias can be measured
  const measurable = col !== null && !onRoute && waypoints.length >= 2 && elevationData.length >= 2 && sameWaypoints(routeFor, waypoints)
  const key = measurable ? detourKey(waypoints, { provider, profile, zones: zones.length > 0 ? JSON.stringify(zones) : '' }, col.id) : null

  const [calls, setCalls] = useState(0)
  const [phase, setPhase] = useState<Phase>({ kind: 'idle', key: null })
  const abortRef = useRef<AbortController | null>(null)
  useEffect(() => () => abortRef.current?.abort(), [])

  const entry = key ? cache.get(key) ?? null : null
  const cached = entry?.detour ?? null
  const current = phase.key === key ? phase.kind : 'idle'
  const capped = calls >= MAX_DETOUR_CALLS
  let view: DetourView
  if (!key) view = { kind: 'none' }
  else if (current === 'loading') view = { kind: 'loading' }
  else if (current === 'shown' && cached) view = { kind: 'ready', detour: cached }
  else if (current === 'error') view = { kind: 'error', capped }
  else view = { kind: 'idle', capped: capped && !cached }

  const start = () => {
    if (!key || !col) return
    if (cache.has(key)) {
      setPhase({ kind: 'shown', key })
      return
    }
    if (calls >= MAX_DETOUR_CALLS) return
    const plan = planDetour(waypoints, { lat: col.lat, lng: col.lon }, elevationData)
    if (!plan) {
      setPhase({ kind: 'error', key })
      return
    }
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setCalls((n) => n + 1)
    setPhase({ kind: 'loading', key })
    const samples = elevationData
    const started = performance.now()
    apiClient.calculateRoute(plan.legs, provider, profile, zones.length > 0 ? zones : undefined, controller.signal, 'detour')
      .then((res) => {
        // A detour without heights can't be measured (its D+ is the point): the sheet says
        // "Route unavailable" + Retry rather than a figure off a missing profile
        const { elevationData, elevationMissing } = routedProfile(res.elevationData)
        if (elevationMissing) throw new Error('no elevation')
        const detour = measureDetour(plan, samples, { ...res, elevationData }, Math.round(performance.now() - started))
        if (!detour) throw new Error('empty detour')
        remember(key, detour, samples)
        if (!controller.signal.aborted) setPhase({ kind: 'shown', key })
      })
      .catch(() => {
        if (!controller.signal.aborted) setPhase({ kind: 'error', key })
      })
  }

  // The side, read off the line the route would become (only once a result is shown)
  const shownDetour = view.kind === 'ready' ? view.detour : null
  const entrySamples = entry?.samples ?? null
  const side = useMemo(() => {
    if (!shownDetour || !entrySamples || !col) return null
    const line = spliceDetour(entrySamples, shownDetour, null, null).elevationData
    const from = shownDetour.plan.fromIdx
    return detourSide(line, col, from, from + shownDetour.segment.length - 1)
  }, [shownDetour, entrySamples, col])

  const cancel = () => setPhase({ kind: 'idle', key })

  const apply = () => {
    if (!col) return
    const s = useRouteStore.getState()
    // The routed legs spliced in (no second call), or null: the planner routes the new
    // course (lib/col-detour detourApplyLine says when)
    const line = entry ? detourApplyLine(entry.samples, entry.detour, s.routeData, s.elevationData) : null
    if (entry && line) routeOverSummit(col, line, entry.detour.plan.at)
    else routeOverSummit(col)
    setPhase({ kind: 'idle', key: null })
  }

  // The dashed preview follows the shown result; Cancel, Apply, a route edit or closing the
  // sheet takes it off the map
  const shown = view.kind === 'ready' ? view.detour : null
  const coords = useMemo(() => (shown ? shown.segment.map((p) => [p.lng, p.lat] as [number, number]) : null), [shown])
  useEffect(() => { setPreview(coords) }, [coords, setPreview])
  useEffect(() => () => setPreview(null), [setPreview])

  return { view, cached, side, start, cancel, apply }
}
