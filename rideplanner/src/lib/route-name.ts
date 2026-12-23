import type { Coordinate } from '../types'
import { haversineDistance } from './geo'

type T = (key: string, options?: Record<string, unknown>) => string

/** A finish this close to the start makes the route a loop, whatever the place names say */
export const LOOP_MAX_M = 1000

/**
 * The town of a waypoint's short name: "Rue Royale, Annecy" -> "Annecy", "Annecy" -> "Annecy".
 * featureShortName puts the town last when it has one
 */
export function townOf(name: string | null | undefined): string | null {
  if (!name) return null
  const parts = name.split(',').map((p) => p.trim()).filter(Boolean)
  return parts.length > 0 ? parts[parts.length - 1] : null
}

/** "71", or one decimal under 10 km ("4.2"): the same km the figures row shows, rounded */
export function routeNameKm(distanceM: number): string {
  const km = distanceM / 1000
  return km < 9.95 ? km.toFixed(1) : String(Math.round(km))
}

/** A loop: the finish is back near the start, or in the same town */
export function isLoop(start: Coordinate, finish: Coordinate, startTown: string | null, finishTown: string | null): boolean {
  if (haversineDistance([start.lng, start.lat], [finish.lng, finish.lat]) <= LOOP_MAX_M) return true
  return startTown !== null && finishTown !== null && startTown.toLowerCase() === finishTown.toLowerCase()
}

/**
 * The name a planned route gets until the rider names it: the start town and the km,
 * "Annecy loop 71 km" or "Annecy → Chambéry 54 km". Never a router or server name. Without
 * a start name yet: "71 km ride". Without a finish name on a one-way route: "Annecy 54 km".
 * `short`: without the km ("Annecy loop"), for a title that sits beside the km figure
 */
export function defaultRouteName(t: T, opts: {
  start: Coordinate | null
  finish: Coordinate | null
  startName: string | null | undefined
  finishName: string | null | undefined
  distanceM: number
  short?: boolean
}): string {
  const km = routeNameKm(opts.distanceM)
  const key = (k: string) => `routeName.${k}${opts.short ? 'Short' : ''}`
  const startTown = townOf(opts.startName)
  if (!startTown || !opts.start) return t(key('untitled'), { km })
  const finishTown = townOf(opts.finishName)
  if (!opts.finish || isLoop(opts.start, opts.finish, startTown, finishTown)) {
    return t(key('loop'), { start: startTown, km })
  }
  return finishTown
    ? t(key('oneWay'), { start: startTown, finish: finishTown, km })
    : t(key('from'), { start: startTown, km })
}
