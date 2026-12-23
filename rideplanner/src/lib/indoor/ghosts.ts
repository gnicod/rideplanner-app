// Ghosts (spec D1-D5): "Previous ride" (a recorded ride on this route) and "Estimated you"
// (the planner's riding time at FTP x intent), as time-at-distance tracks; the live gap; where
// each ghost is at my elapsed time (for the 3D figures); and the per-climb table. Pure.

import { STOP_SECONDS_PER_M, rideTimes, type Rider } from '../ride-time'
import type { ElevationPoint } from '../../types'
import { coveredClimbs, movingTimeAt, type ClimbRange, type RideRecord, type RideSample } from './recorder'
import type { GhostKind, GhostPosition } from '../world3d/ghost-riders'

export type { GhostKind, GhostPosition }

/** A ghost as distances (m, increasing) and the moving seconds it took to reach each */
export interface GhostTrack {
  kind: GhostKind
  d: number[]
  t: number[]
}

/** Moving time at distance `x` on a track, interpolated; null outside it */
export function timeAt(g: Pick<GhostTrack, 'd' | 't'>, x: number): number | null {
  const { d, t } = g
  if (d.length < 2) return null
  // A ride recorded a few metres after this one's start still starts here (1 Hz samples)
  if (x < d[0]) return d[0] - x <= START_SLACK_M ? t[0] : null
  if (x > d[d.length - 1]) return null
  let lo = 0
  let hi = d.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (d[mid] <= x) lo = mid
    else hi = mid
  }
  if (d[hi] === d[lo]) return t[lo]
  return t[lo] + ((x - d[lo]) / (d[hi] - d[lo])) * (t[hi] - t[lo])
}

/** Distance reached `s` seconds after passing `from`; the ghost's end when it stopped earlier */
export function distanceAfter(g: Pick<GhostTrack, 'd' | 't'>, from: number, s: number): number | null {
  const t0 = timeAt(g, from)
  if (t0 === null) return null
  const want = t0 + Math.max(0, s)
  const { d, t } = g
  if (want >= t[t.length - 1]) return d[d.length - 1]
  let lo = 0
  let hi = t.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (t[mid] <= want) lo = mid
    else hi = mid
  }
  if (t[hi] === t[lo]) return d[lo]
  return d[lo] + ((want - t[lo]) / (t[hi] - t[lo])) * (d[hi] - d[lo])
}

/** A recorded ride as a ghost track (moving time, so its pauses don't count) */
export function trackFromRide(r: Pick<RideRecord, 'samples'>): GhostTrack {
  return { kind: 'previous', d: r.samples.map((s) => s.dist), t: r.samples.map((s) => s.mt) }
}

/**
 * "Estimated you": the planner's riding time (lib/ride-time rideTimes, no wind, FTP x intent)
 * without the planner's stop allowance: an indoor ride has no cafés or lights
 */
export function estimatedTrack(points: readonly ElevationPoint[], rider: Rider): GhostTrack {
  const times = rideTimes(points, rider)
  const d0 = points[0]?.distance ?? 0
  return { kind: 'estimated', d: points.map((p) => p.distance), t: times.map((x, i) => x - (points[i].distance - d0) * STOP_SECONDS_PER_M) }
}

/** Ghost seconds from `start` to `x` (both on the ghost), null when it doesn't cover them */
export function ghostSeconds(g: GhostTrack, start: number, x: number): number | null {
  const a = timeAt(g, start)
  const b = timeAt(g, x)
  return a === null || b === null ? null : b - a
}

/**
 * The live gap (D4): my elapsed moving time minus the ghost's time to my distance, from the
 * same start. Positive = I'm behind. Null once I pass where the ghost stopped
 */
export function liveGap(g: GhostTrack, start: number, myDist: number, myElapsed: number): number | null {
  const gs = ghostSeconds(g, start, myDist)
  return gs === null ? null : myElapsed - gs
}

/** m:ss, or h:mm:ss from an hour */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

export type GapWords = { kind: 'level' } | { kind: 'ahead' | 'behind'; t: string }

/** "0:42 behind", "0:12 ahead" (words, never signs), or "Level" within 1 s */
export function gapWords(gap: number): GapWords {
  if (Math.abs(gap) < 1) return { kind: 'level' }
  return { kind: gap > 0 ? 'behind' : 'ahead', t: clock(Math.abs(gap)) }
}

export interface RideCandidate {
  id: string
  startedAt: number
  difficulty: number
  track: GhostTrack
}

export type PreviousMode = 'last' | 'best'

/** Within this of the start, a ride counts as starting there (resampling, 4 m track steps) */
export const START_SLACK_M = 30

/**
 * "Previous ride" (D2): rides on this route at 100 % difficulty (an easier ride never becomes
 * the record, Léa must-fix 2) that cover the current start. Last = the newest; Best = the
 * fastest among those that cover the whole range to `end`. Null when none qualifies
 */
export function pickPrevious(rides: readonly RideCandidate[], start: number, end: number, mode: PreviousMode): RideCandidate | null {
  const ok = rides.filter((r) => r.difficulty >= 1 && r.track.d.length >= 2 && r.track.d[0] <= start + START_SLACK_M && r.track.d[r.track.d.length - 1] > start)
  if (ok.length === 0) return null
  if (mode === 'last') return ok.reduce((a, b) => (b.startedAt > a.startedAt ? b : a))
  const full = ok.filter((r) => r.track.d[r.track.d.length - 1] >= end - START_SLACK_M)
  let best: RideCandidate | null = null
  let bestS = Infinity
  for (const r of full) {
    const s = ghostSeconds(r.track, Math.max(start, r.track.d[0]), Math.min(end, r.track.d[r.track.d.length - 1]))
    if (s !== null && s < bestS) {
      bestS = s
      best = r
    }
  }
  return best
}

/** Is there a Best different from Last? (the toggle shows only then: no dead controls) */
export function hasDistinctBest(rides: readonly RideCandidate[], start: number, end: number): boolean {
  const last = pickPrevious(rides, start, end, 'last')
  const best = pickPrevious(rides, start, end, 'best')
  return !!best && best.id !== last?.id
}

export interface ClimbRow<C extends ClimbRange> {
  climb: C
  /** My moving seconds over the whole climb; null for a climb the ride only partly covers ("–") */
  mine: number | null
  /** Each ghost's seconds on the same distances; null when the ghost doesn't cover it */
  ghosts: Record<GhostKind, number | null>
}

/**
 * The per-climb table (D5): every climb the ride touches; full ones get times interpolated at
 * the climb's start and end distances, for me and each ghost; partial ones show "–"
 */
export function climbTable<C extends ClimbRange>(samples: readonly RideSample[], climbs: readonly C[], ghosts: Partial<Record<GhostKind, GhostTrack | null>>): ClimbRow<C>[] {
  if (samples.length < 2) return []
  const first = samples[0].dist
  const last = samples[samples.length - 1].dist
  const full = new Set(coveredClimbs(samples, climbs))
  return climbs
    .filter((c) => c.endDist > first && c.startDist < last)
    .map((c) => {
      const isFull = full.has(c)
      const a = movingTimeAt(samples, c.startDist)
      const b = movingTimeAt(samples, c.endDist)
      const g = (k: GhostKind) => {
        const tr = ghosts[k]
        return isFull && tr ? ghostSeconds(tr, c.startDist, c.endDist) : null
      }
      return { climb: c, mine: isFull && a !== null && b !== null ? b - a : null, ghosts: { previous: g('previous'), estimated: g('estimated') } }
    })
}

export interface GhostTotal {
  /** Ghost minus me over my ride's range (positive = I was faster) */
  diff: number | null
  /** Where the ghost stopped when it doesn't cover my whole ride ("partial") */
  stopsAtM: number | null
}

/** "vs Previous ride: 0:42 faster" over the range I rode, or how far the ghost got */
export function ghostTotal(samples: readonly RideSample[], g: GhostTrack | null): GhostTotal {
  if (!g || samples.length < 2) return { diff: null, stopsAtM: null }
  const first = samples[0]
  const last = samples[samples.length - 1]
  const gEnd = g.d[g.d.length - 1]
  if (gEnd < last.dist) {
    const mine = movingTimeAt(samples, gEnd)
    const gs = ghostSeconds(g, first.dist, gEnd)
    return { diff: mine === null || gs === null ? null : gs - (mine - first.mt), stopsAtM: gEnd }
  }
  const gs = ghostSeconds(g, first.dist, last.dist)
  return { diff: gs === null ? null : gs - (last.mt - first.mt), stopsAtM: null }
}

/** The two ghosts' distances at my elapsed moving time: for the 3D figures (Kenji) and edge markers */
export function ghostPositions(ghosts: readonly GhostTrack[], start: number, elapsed: number): GhostPosition[] {
  const out: GhostPosition[] = []
  for (const g of ghosts) {
    const d = distanceAfter(g, start, elapsed)
    if (d !== null) out.push({ kind: g.kind, distanceM: d })
  }
  return out
}
