// "Plan my version" (RL2): the rider's start, one routing call to the race line, then the race's
// own slice to the finish as one locked plan row. Imperative, like col-actions: it writes the
// store and offers one Undo that puts the race landing back as it was.

import i18n from '../i18n'
import { useRouteStore } from '../store/route-store'
import { useRouteCheckStore } from '../store/route-check-store'
import { useRaceLandingStore, type RaceLanding } from '../store/race-landing-store'
import { seedPlaceName } from '../services/photon'
import { fetchPlanLine } from './plan-line'
import { APPROACH_MAX_M, FAR_LEAD_IN_M, joinPoint, leadInBeforeFinaleM, lockedJoin } from './race-mine'
import { seedRaceSamples } from './race-samples'
import { routeLineKey } from './route-line-cache'
import type { PlannerWaypoint } from '../types'

export interface MineStart {
  lat: number
  lng: number
  /** The town as the rider picked it ("Como"), or the reverse-geocoded place of their location */
  name: string
}

export type MineCheck =
  | { kind: 'ok'; joinM: number; straightM: number }
  /** Further than APPROACH_MAX_M from the race line (straight): no call */
  | { kind: 'far'; straightM: number }
  | { kind: 'none' }

/** Where the rider would join, before any call: the join point and its straight-line distance */
export function checkMineStart(start: Pick<MineStart, 'lat' | 'lng'>): MineCheck {
  const join = joinPoint(useRouteStore.getState().elevationData, start)
  if (!join) return { kind: 'none' }
  if (join.straightM > APPROACH_MAX_M) return { kind: 'far', straightM: join.straightM }
  return { kind: 'ok', joinM: join.fromM, straightM: join.straightM }
}

type Snapshot = Pick<ReturnType<typeof useRouteStore.getState>,
  'routeData' | 'routeCoords' | 'elevationData' | 'plannerWaypoints' | 'routeFor' | 'routeHistory' | 'stages' | 'activePanel' | 'isRouteModified' | 'selectedSegmentCoords'>

let seq = 0

/**
 * Route the rider's version and put it on the map. Resolves false when nothing was applied (the
 * start is too far, or the race line was left meanwhile); rejects when the routing call failed
 */
export async function planMyVersion(landing: RaceLanding, start: MineStart): Promise<boolean> {
  const store = useRouteStore.getState()
  const samples = store.elevationData
  const join = joinPoint(samples, start)
  if (!join || join.straightM > APPROACH_MAX_M) return false
  seedRaceSamples(landing.lineKey, samples)
  const total = samples[samples.length - 1].distance
  const id = `mine-${Date.now()}-${++seq}`
  const waypoints: PlannerWaypoint[] = [
    { id: `${id}-start`, lat: start.lat, lng: start.lng },
    lockedJoin(`${id}-join`, join, { lineKey: landing.lineKey, slug: landing.slug, title: landing.title, toM: total }),
  ]
  const name = i18n.t('race.mineName', { race: landing.title, town: start.name })
  const before: Snapshot = {
    routeData: store.routeData,
    routeCoords: store.routeCoords,
    elevationData: store.elevationData,
    plannerWaypoints: store.plannerWaypoints,
    routeFor: store.routeFor,
    routeHistory: store.routeHistory,
    stages: store.stages,
    activePanel: store.activePanel,
    isRouteModified: store.isRouteModified,
    selectedSegmentCoords: store.selectedSegmentCoords,
  }
  const landingBefore = useRaceLandingStore.getState().landing

  store.setRouting(true)
  try {
    const data = await fetchPlanLine(waypoints, { provider: store.routingProvider, profile: store.routingProfile, reason: 'edit', keepName: name })
    // The rider left the race line meanwhile (another route, an edit): drop the answer
    if (useRouteStore.getState().routeCoords !== before.routeCoords) return false
    seedPlaceName(start.lat, start.lng, start.name)
    const s = useRouteStore.getState()
    // The line first, then the points (the col detour's order): PlanPanel sees the line was
    // routed for exactly these points and sends no second call
    s.setRouteFromPlanner(data, waypoints)
    useRouteCheckStore.getState().setRouted({ data, key: routeLineKey(waypoints, s.routingProfile, s.routingProvider, s.noGoZones) })
    s.setPlannerWaypoints(waypoints)

    const leadIn = leadInBeforeFinaleM(data.totalDistance)
    const message = leadIn > FAR_LEAD_IN_M ? `${name}. ${i18n.t('race.mineFar', { km: Math.round(leadIn / 1000) })}` : name
    s.addToast(message, 'success', {
      label: i18n.t('start.undo'),
      onClick: () => {
        // Only while nothing else changed: the race landing comes back exactly as it was
        const now = useRouteStore.getState()
        if (now.routeData !== data) return
        useRouteStore.setState(before)
        useRaceLandingStore.setState({ landing: landingBefore })
      },
    })
    return true
  } finally {
    useRouteStore.getState().setRouting(false)
  }
}
