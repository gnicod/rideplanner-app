// Route Check: which side rule reads a line. A routed line went through our routing, so the
// approach rule of lib/cols (sideOfClimb: the route passes the foot of a curated side on the
// way up to that col) is enough. A line we didn't route (a dropped or imported file: GPS
// drift, parallel roads, a partial side) goes through build B's matcher (lib/side-match): a
// curated side only on foot-to-top coverage, in the right direction, inside a corridor.
//
// Every consumer (the Check card, the climb cards, the roadbook, the FIT names) reads the side
// through nameClimbs -> loadRouteClimbs, which asks sideRuleFor(line, details). Nothing else
// picks a side.

import type { ColDetail, SideRule } from './cols'
import { sideOfClimb } from './cols'
import { matchSides, sideRuleFromMatches, type SideMatch } from './side-match'

/** Profiles of lines we didn't route (a file's line, its DEM or file heights), by identity */
const unrouted = new WeakSet<readonly unknown[]>()

/** Mark a profile as a line we didn't route: its sides go through build B's matcher */
export function markUnroutedLine(profile: readonly unknown[]): void {
  unrouted.add(profile)
}

export function isUnroutedLine(profile: readonly unknown[]): boolean {
  return unrouted.has(profile)
}

/** B's matches for a line, once per line and set of loaded cols (0.1-0.5 s on a long day) */
const matchCache = new WeakMap<readonly unknown[], { key: string; matches: SideMatch[] }>()

/**
 * The side matches of an unrouted line against the curated cols whose sides are loaded.
 * `details` holds only cols whose sides did load: a col whose sides failed is left out (its
 * climb reads "side not checked yet", never "Not a listed side")
 */
export function unroutedMatches(profile: readonly { lat: number; lng: number }[], details: ReadonlyMap<string, ColDetail>): SideMatch[] {
  const key = [...details.keys()].sort().join('|')
  const hit = matchCache.get(profile)
  if (hit && hit.key === key) return hit.matches
  // The same points as the elevation samples, so the climbs' indices line up with the passes
  const matches = details.size > 0 ? matchSides(profile, [...details.values()]) : []
  matchCache.set(profile, { key, matches })
  return matches
}

/** The side rule for a profile: B's matches for a line we didn't route, the approach rule otherwise */
export function sideRuleFor(profile: readonly { lat: number; lng: number }[], details: ReadonlyMap<string, ColDetail>): SideRule {
  return unrouted.has(profile) ? sideRuleFromMatches(unroutedMatches(profile, details)) : sideOfClimb
}
