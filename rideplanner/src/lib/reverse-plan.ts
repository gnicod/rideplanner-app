import type { ElevationPoint, PlannerWaypoint, POI, RouteData, StageSplit } from '../types'
import type { PoiSearchCoverage } from '../store/route-store'

// Reverse: ride the same points the other way. Pure: no React, no store writes.
// The reversed list is routed again through the planner (one-way roads, turn rules), never
// made by flipping the line's coordinates. What only held for the old direction is cleared,
// and kept here so one Undo brings it all back.

/** What the reverse cleared, for the toast: the day splits, and the col sides picked by hand */
export interface ReverseCleared {
  /** Day-end splits removed (0 = the route had no days) */
  days: number
  /** Cols whose chosen side ("Ride it from X") no longer applies, by name, course order */
  sides: string[]
}

/**
 * The waypoints in reverse order, same ids and places. A col picked by its side (a foot then
 * a summit tagged with that side) would now be ridden down that side: the foot stays as a
 * plain point, so the course still passes it, and the summit keeps the col but no side. The
 * side line then comes from the climb the new route actually has (lib/cols versantForClimb),
 * never from the old pick. A lone summit (Route over the summit, a col detour) is kept as is
 */
export function reverseWaypoints(wps: readonly PlannerWaypoint[]): { waypoints: PlannerWaypoint[]; sides: string[] } {
  const picked = new Set(wps.flatMap((w) => (w.col?.role === 'foot' && w.col.versantId ? [w.col.colId] : [])))
  const sides: string[] = []
  const waypoints = [...wps].reverse().map((w): PlannerWaypoint => {
    if (!w.col || !picked.has(w.col.colId)) return w
    if (w.col.role === 'foot') {
      const { col, ...plain } = w
      if (!sides.includes(col.name)) sides.push(col.name)
      return plain
    }
    return { ...w, col: { ...w.col, versantId: null } }
  })
  return { waypoints, sides }
}

/** Everything Undo restores, as it was the moment before Reverse */
export interface ReverseSnapshot {
  waypoints: PlannerWaypoint[]
  routeFor: PlannerWaypoint[] | null
  routeData: RouteData | null
  routeCoords: [number, number][]
  elevationData: ElevationPoint[]
  stages: StageSplit[]
  pois: POI[]
  selectedPois: POI[]
  poiSearch: PoiSearchCoverage | null
  isRouteModified: boolean
}

type SnapshotSource = ReverseSnapshot & { plannerWaypoints: PlannerWaypoint[]; savedRouteId: string | null }

export function snapshotOf(s: Omit<SnapshotSource, 'waypoints'>): ReverseSnapshot {
  return {
    waypoints: s.plannerWaypoints,
    routeFor: s.routeFor,
    routeData: s.routeData,
    routeCoords: s.routeCoords,
    elevationData: s.elevationData,
    stages: s.stages,
    pois: s.pois,
    selectedPois: s.selectedPois,
    poiSearch: s.poiSearch,
    isRouteModified: s.isRouteModified,
  }
}

/**
 * The store change for Reverse: the reversed points (PlanPanel routes them, as for any edit)
 * and no days. Day splits sit at a km from the start, so on the way back they would cut the
 * days in the wrong places: they go, and the rider splits again. A saved route is only marked
 * changed; nothing is written until Save
 */
export function reversePatch(s: Omit<SnapshotSource, 'waypoints'>) {
  const { waypoints, sides } = reverseWaypoints(s.plannerWaypoints)
  const cleared: ReverseCleared = { days: s.stages.length, sides }
  return {
    patch: {
      plannerWaypoints: waypoints,
      stages: [] as StageSplit[],
      isEditingStages: false,
      selectedSegmentCoords: null,
      isRouteModified: s.savedRouteId !== null ? true : s.isRouteModified,
    },
    cleared,
    snapshot: snapshotOf(s),
  }
}

/**
 * What Undo sets once the store's own undo (restoreWaypoints) has put the points back, and
 * the old line when it was still on top of the history. With the old line back, its route
 * data (road classes, surface) and saved state come back too. Days, places and notes always
 * do: they are the rider's, and the notes' km must match the line on screen again
 */
export function undoExtras(
  after: { elevationData: ElevationPoint[]; plannerWaypoints: PlannerWaypoint[] },
  snap: ReverseSnapshot,
) {
  const lineBack = after.elevationData === snap.elevationData
  return {
    ...(lineBack
      ? {
          routeData: snap.routeData,
          // The very list in the planner when it is the one routed: PlanPanel then knows the
          // line is right and sends no request
          routeFor: sameList(snap.routeFor, after.plannerWaypoints) ? after.plannerWaypoints : snap.routeFor,
          isRouteModified: snap.isRouteModified,
        }
      : {}),
    stages: snap.stages,
    isEditingStages: false,
    pois: snap.pois,
    selectedPois: snap.selectedPois,
    poiSearch: snap.poiSearch,
  }
}

function sameList(a: readonly PlannerWaypoint[] | null, b: readonly PlannerWaypoint[]): boolean {
  return !!a && a.length === b.length && a.every((w, i) => w.id === b[i].id && w.lat === b[i].lat && w.lng === b[i].lng)
}

/** Profile length in metres (0 without a profile) */
export function profileLength(profile: readonly ElevationPoint[]): number {
  return profile.length > 0 ? profile[profile.length - 1].distance : 0
}

/** Samples this close to the nearest one count as the same pass of the road */
const SAME_PASS_M = 30
const M_PER_DEG = 111_320

/**
 * Places and notes keep their spot on the map; only their km changes on the reversed line.
 * Each goes to the nearest sample of the new profile. Where the road is ridden twice (an
 * out-and-back), the pass nearest to the mirrored km (new length minus the old km, scaled)
 * wins, so a note on the way out stays on the way out
 */
export function resnapReversed(pois: readonly POI[], profile: readonly ElevationPoint[], oldLengthM: number): POI[] {
  if (profile.length === 0) return [...pois]
  const newLength = profileLength(profile)
  return pois.map((p) => {
    const cosLat = Math.cos((p.lat * Math.PI) / 180)
    const dist = new Float64Array(profile.length)
    let best = Infinity
    for (let i = 0; i < profile.length; i++) {
      const dx = (profile[i].lng - p.lng) * cosLat
      const dy = profile[i].lat - p.lat
      dist[i] = Math.sqrt(dx * dx + dy * dy) * M_PER_DEG
      if (dist[i] < best) best = dist[i]
    }
    const expected = oldLengthM > 0 ? newLength * (1 - Math.min(1, Math.max(0, p.distanceAlongRoute / oldLengthM))) : 0
    const near = (i: number) => dist[i] <= best + SAME_PASS_M
    let pick = -1
    for (let i = 0; i < profile.length; i++) {
      if (near(i) && (pick < 0 || Math.abs(profile[i].distance - expected) < Math.abs(profile[pick].distance - expected))) pick = i
    }
    // Then the nearest sample of that pass (the run of near samples around the pick)
    let at = pick
    for (let i = pick - 1; i >= 0 && near(i); i--) if (dist[i] < dist[at]) at = i
    for (let i = pick + 1; i < profile.length && near(i); i++) if (dist[i] < dist[at]) at = i
    const distanceAlongRoute = profile[at].distance
    return distanceAlongRoute === p.distanceAlongRoute ? p : { ...p, distanceAlongRoute }
  })
}
