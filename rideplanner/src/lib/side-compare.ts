// Compare a col's curated sides side by side: length, D+, average, steepest 500 m and the
// ride time at two effort presets. Times are the one climb time (lib/climb-time: the one
// estimator, still air, no stops): a col sheet has no departure time, so no wind.
// Pure: no React, no store (vitest: side-compare.test.ts).

import type { Versant } from './cols'
import { MAX_GRAD_LONG_RUN } from './climbs'
import { riderFrom, type Effort, type Position } from './ride-time'
import { versantSeconds } from './climb-time'

/** The two presets the table offers: a steady day out, and flat out */
export type CompareEffort = Extract<Effort, 'endurance' | 'race'>
export const COMPARE_EFFORTS: readonly CompareEffort[] = ['endurance', 'race']

/** The chip the table opens on: the rider's own preset when it is one of the two, else Endurance */
export function defaultCompareEffort(effort: Effort): CompareEffort {
  return effort === 'race' ? 'race' : 'endurance'
}

/** Riders' figures, as the profile gives them */
export type RiderProfile = { ftpWkg?: number | null; weightKg?: number | null } | null | undefined

/**
 * Seconds to ride a side foot to top at a preset, still air, no stop allowance: the one climb
 * time (lib/climb-time), so the climb card of a route on this side shows the same number.
 * 0 when the profile has fewer than two points
 */
export function sideSeconds(versant: Versant, user: RiderProfile, preset: { effort: Effort; position: Position }): number {
  return versantSeconds(versant, riderFrom(user, preset))
}

export interface SideColumn {
  id: string
  startName: string
  lengthKm: number
  gainM: number
  avgPct: number
  /**
   * Steepest 500 m (from elevation data, shown as "9.1%" under "Max 500 m"). Null when the side is shorter than
   * 500 m or the figure is missing: never a max over a shorter stretch
   */
  steepest500Pct: number | null
  /** Seconds per compared preset */
  seconds: Record<CompareEffort, number>
}

/**
 * One column per curated side, in the backend's order. Only curated sides exist in a
 * ColDetail (no estimated side is ever built here)
 */
export function compareSides(versants: readonly Versant[], user: RiderProfile, position: Position): SideColumn[] {
  return versants.map((v) => {
    const long = v.lengthKm * 1000 >= MAX_GRAD_LONG_RUN
    const steepest = long && Number.isFinite(v.steepest500Pct) ? v.steepest500Pct : null
    return {
      id: v.id,
      startName: v.startName,
      lengthKm: v.lengthKm,
      gainM: v.gainM,
      avgPct: v.avgPct,
      steepest500Pct: steepest,
      seconds: {
        endurance: sideSeconds(v, user, { effort: 'endurance', position }),
        race: sideSeconds(v, user, { effort: 'race', position }),
      },
    }
  })
}

/**
 * The side of this col the rider's route climbs: the foot via "Ride it" tagged (the rider's
 * own pick wins), else the side the route's climb was matched to (lib/cols versantForClimb).
 * Null when the route doesn't climb a curated side of it
 */
export function routeSideId(
  colId: string,
  footVersantId: string | null,
  names: Iterable<{ colId: string; versantId: string | null }>,
): string | null {
  if (footVersantId) return footVersantId
  for (const n of names) if (n.colId === colId && n.versantId) return n.versantId
  return null
}

/** A neutral word under a side's name: which one is the gentlest, which the steepest */
export type SideHint = 'gentlest' | 'steepest'

/**
 * "gentlest" / "steepest" per side id, from the average gradient and the steepest 500 m only
 * (never length, gain or time: a long side is not a hard one). Sides are ranked on the
 * average (one decimal, as shown); a tie goes to the steepest 500 m (a missing one ranks
 * lowest). An end still tied on both gets no word; under two sides, none
 */
export function sideHints(sides: readonly Pick<SideColumn, 'id' | 'avgPct' | 'steepest500Pct'>[]): Record<string, SideHint> {
  const hints: Record<string, SideHint> = {}
  if (sides.length < 2) return hints
  const key = (s: Pick<SideColumn, 'avgPct' | 'steepest500Pct'>): [number, number] =>
    [Math.round(s.avgPct * 10), s.steepest500Pct === null ? -Infinity : Math.round(s.steepest500Pct * 10)]
  const cmp = (a: [number, number], b: [number, number]) => a[0] - b[0] || a[1] - b[1]
  const sorted = [...sides].sort((a, b) => cmp(key(a), key(b)))
  const first = sorted[0]
  const last = sorted[sorted.length - 1]
  if (cmp(key(first), key(sorted[1])) !== 0) hints[first.id] = 'gentlest'
  if (cmp(key(last), key(sorted[sorted.length - 2])) !== 0) hints[last.id] = 'steepest'
  return hints
}
