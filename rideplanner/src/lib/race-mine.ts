// RL2 "Make my version" (council 24): the rider's start, routed to the race line, then the
// race's own line to the finish, kept as published. Pure helpers: the join point, the lock's
// place in the plan, and the splice of the routed lead-in with the race slice.
//
// Rules:
// - The join is the race-line point nearest the rider's start within [0, total - 20 km], so the
//   final 20 km are always the race's.
// - One routing call, for the lead-in only (start, any vias, the join point). A start more than
//   APPROACH_MAX_M from the join (straight line) is not routed at all.
// - The waypoint holding the lock is always the plan's last one: any later edit (a via, a
//   drag, a reorder) lands before it, and only the points up to the join are ever routed.
// - Heights: the lead-in's come from the routing answer, the slice's from the race line. The
//   D+ is the planner's own count over both, and the Gain note says so.

import { FINALE_M, metresBetween } from './race-lines'
import { NO_ELEVATION_M } from './import-elevation'
import type { Coordinate, ElevationPoint, PlannerWaypoint, RaceLock, RouteData } from '../types'

/** A start further than this from the race line (straight line) is not routed: "~80 km" */
export const APPROACH_MAX_M = 80000
/** Over this before the final 20 km, the toast says how far it is (race.mineFar) */
export const FAR_LEAD_IN_M = 150000

export interface JoinPoint {
  /** Index on the race samples */
  idx: number
  /** Metres from the race's start */
  fromM: number
  lat: number
  lng: number
  /** Straight-line metres from the rider's start */
  straightM: number
}

/**
 * The race-line point nearest `start` among those with at least `finaleM` still to ride. Null for
 * a line shorter than the finale (nothing to join before it)
 */
export function joinPoint(samples: readonly ElevationPoint[], start: Coordinate, finaleM = FINALE_M): JoinPoint | null {
  if (samples.length < 2) return null
  const limit = samples[samples.length - 1].distance - finaleM
  if (limit < 0) return null
  let best: JoinPoint | null = null
  for (let i = 0; i < samples.length && samples[i].distance <= limit; i++) {
    const p = samples[i]
    const m = metresBetween([start.lng, start.lat], [p.lng, p.lat])
    if (!best || m < best.straightM) best = { idx: i, fromM: p.distance, lat: p.lat, lng: p.lng, straightM: m }
  }
  return best
}

/** The race line from `fromM` to its finish, distances from 0 */
export function sliceFrom(samples: readonly ElevationPoint[], fromM: number): ElevationPoint[] {
  let i = samples.findIndex((p) => p.distance >= fromM - 0.5)
  if (i < 0) i = samples.length - 1
  const d0 = samples[i].distance
  return samples.slice(i).map((p) => ({ ...p, distance: p.distance - d0 }))
}

/** The plan's race lock (on its last waypoint), or null */
export function planLock(wps: readonly PlannerWaypoint[]): RaceLock | null {
  return wps.length > 0 ? wps[wps.length - 1].locked ?? null : null
}

/**
 * The plan with its locked point last (the only place a lock may be): an edit that put a point
 * after it, or moved it, is put right. A second lock loses its tag. Same array when already right
 */
export function keepLockedLast(wps: PlannerWaypoint[]): PlannerWaypoint[] {
  let lockIdx = -1
  for (let i = wps.length - 1; i >= 0; i--) if (wps[i].locked) { lockIdx = i; break }
  if (lockIdx < 0) return wps
  const extra = wps.some((w, i) => w.locked && i !== lockIdx)
  if (lockIdx === wps.length - 1 && !extra) return wps
  const strip = (w: PlannerWaypoint): PlannerWaypoint => {
    if (!w.locked) return w
    const { locked: _drop, ...rest } = w
    void _drop
    return rest
  }
  const rest = wps.filter((_, i) => i !== lockIdx).map(strip)
  return [...rest, wps[lockIdx]]
}

/** Where a new point may go in a locked plan: never after the locked point */
export function clampInsertIndex(wps: readonly PlannerWaypoint[], index: number): number {
  return planLock(wps) ? Math.min(index, wps.length - 1) : index
}

/**
 * The routed lead-in followed by the race slice. The slice's first point is the join; when the
 * routed line ends on it (under a metre), that point isn't repeated
 */
export function appendSlice(leadIn: readonly ElevationPoint[], slice: readonly ElevationPoint[]): { elevationData: ElevationPoint[]; startM: number } {
  if (leadIn.length === 0) return { elevationData: slice.map((p) => ({ ...p })), startM: 0 }
  const last = leadIn[leadIn.length - 1]
  const gap = metresBetween([last.lng, last.lat], [slice[0].lng, slice[0].lat])
  const startM = last.distance + gap
  const from = gap < 1 ? 1 : 0
  const tail = slice.slice(from).map((p) => ({ ...p, distance: p.distance + startM }))
  return { elevationData: [...leadIn, ...tail], startM }
}

/** A routing answer's line, as PlanPanel reads it */
export interface LeadIn {
  elevationData: ElevationPoint[]
  /** The answer had no heights (lookup failed): the whole line then has none */
  elevationMissing?: RouteData['elevationMissing']
}

/**
 * The rider's version: the lead-in (null when the plan is the locked point alone) and the slice.
 * Surface and road classes are not known along the race part, so neither is claimed for the
 * whole line (null: "not measured", never a share of a part)
 */
export function mineRouteData(leadIn: LeadIn | null, slice: readonly ElevationPoint[], lock: RaceLock, courseName: string): RouteData {
  const { elevationData, startM } = appendSlice(leadIn?.elevationData ?? [], slice)
  const missing = leadIn?.elevationMissing
  // Never part of a line with heights: a lead-in without them leaves the whole line without
  const points = missing ? elevationData.map((p) => ({ ...p, elevation: NO_ELEVATION_M })) : elevationData
  const total = points[points.length - 1]?.distance ?? 0
  return {
    coordinates: points.map((p) => [p.lng, p.lat]),
    elevationData: points,
    totalDistance: total,
    courseName,
    existingCoursePoints: [],
    roadStats: null,
    roadClasses: null,
    surface: null,
    ...(missing ? { elevationMissing: missing } : {}),
    raceFinale: { lineKey: lock.lineKey, title: lock.title, startM },
  }
}

/** Metres ridden before the final 20 km: the "That's N km before the finale" figure */
export function leadInBeforeFinaleM(totalM: number): number {
  return Math.max(0, totalM - FINALE_M)
}

/** The waypoint that keeps the race from the join point: the plan's last */
export function lockedJoin(id: string, join: JoinPoint, lock: Omit<RaceLock, 'kind' | 'fromM'>): PlannerWaypoint {
  return { id, lat: join.lat, lng: join.lng, locked: { kind: 'race', ...lock, fromM: join.fromM } }
}

/**
 * The locked row's title: "Race finale · final 20 km" when the slice is the race's final 20 km,
 * else its real length in whole km ("last 32 km"), never a 20 the row doesn't hold
 */
export function lockRowTitle(lock: RaceLock): { key: 'race.mineRow' | 'race.mineRowFrom'; km: number | null } {
  const km = Math.round((lock.toM - lock.fromM) / 1000)
  return km > Math.round(FINALE_M / 1000) ? { key: 'race.mineRowFrom', km } : { key: 'race.mineRow', km: null }
}

/** "km 220.8–240.8": where the slice sits on the race line */
export function lockKmRange(lock: RaceLock): { from: string; to: string } {
  return { from: (lock.fromM / 1000).toFixed(1), to: (lock.toM / 1000).toFixed(1) }
}
