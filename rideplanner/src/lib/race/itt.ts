// Individual time trials (founder, 2026-10-09: "make it real: the best starts last,
// intermediate checkpoints"). Pure rules the race engine (race.ts) uses in an ITT: the start
// order and the start times, each AI rider's pacing, and the splits at the time checks.
//   start order: a stage race goes off in reverse GC (the leader last); a one-day race in reverse
//   UCR order (unranked riders first); one minute apart, two minutes for the last TT_LAST_N
//   pacing: threshold plus most of the battery spread over the expected time, harder uphill,
//   easier downhill, even or negative split by personality, the battery emptied in the last km
//   no drafting: every rider rides alone (the draft factor is 1)

import { normalizeRosterId, USER_ROSTER_ID } from './season-roster'
import type { Personality, RiderProfile } from './riders'

export type RaceFormat = 'road' | 'itt'

export const TT_GAP_S = 60
export const TT_LAST_GAP_S = 120
export const TT_LAST_N = 10

/** Start times (seconds after the first rider), by rider id, for an order (first starter first) */
export function startTimes(order: readonly number[]): Record<number, number> {
  const out: Record<number, number> = {}
  let t = 0
  const n = order.length
  order.forEach((id, i) => {
    if (i > 0) t += i >= n - TT_LAST_N + 1 && n > TT_LAST_N ? TT_LAST_GAP_S : TT_GAP_S
    out[id] = t
  })
  return out
}

/** A course climbing more than this share of its length (1.2 %) is hilly: the start order goes by W/kg */
export const HILLY_GAIN_SHARE = 0.012

/** Is a profile ([distance m, elevation m] pairs) a hilly time trial? */
export function isHillyProfile(profile: ReadonlyArray<readonly [number, number]>): boolean {
  if (profile.length < 2) return false
  let gain = 0
  for (let i = 1; i < profile.length; i++) gain += Math.max(0, profile[i][1] - profile[i - 1][1])
  return gain / Math.max(1, profile[profile.length - 1][0] - profile[0][0]) > HILLY_GAIN_SHARE
}

/** A rider's time-trial strength: sustainable power against air drag (flat) and weight (climbs) */
export function ttStrength(p: Pick<RiderProfile, 'cp' | 'cda' | 'weightKg' | 'form'>, hilly = false): number {
  const cp = p.cp * (1 + p.form)
  return hilly ? cp / p.weightKg : Math.cbrt(cp / p.cda)
}

/** One-day order: the weakest first, the strongest last (seeded reverse order) */
export function strengthOrder(riders: readonly RiderProfile[], hilly = false): number[] {
  return riders
    .slice()
    .sort((a, b) => ttStrength(a, hilly) - ttStrength(b, hilly) || a.id - b.id)
    .map((r) => r.id)
}

/** Adaptive ITT order: unseeded user starts first at t = 0 so AI riders wait for their pace */
export function adaptiveStartOrder(riders: readonly RiderProfile[], hilly = false): number[] {
  const base = strengthOrder(riders, hilly)
  const user = riders.find((r) => r.isUser)
  if (!user) return base
  return [user.id, ...base.filter((id) => id !== user.id)]
}

/** Stage-race order: reverse GC, the leader last (`gc` best first) */
export function reverseGcOrder(gc: readonly number[]): number[] {
  return gc.slice().reverse()
}

/** Keep the exact stage order (including GC tie-breaks). When only standings
 * are available, use the gaps and give yellow the last slot even on a tie. */
export function ttStartOrder(riders: readonly RiderProfile[], config: {
  startOrder?: number[]
  tour?: { total: number }
  ucrRanks?: Record<string, number>
  standing?: { yellow: number; gcGapS: Record<number, number> }
  adaptive?: boolean
}, hilly = false): number[] {
  const ids = riders.map(r => r.id)
  const known = new Set(ids)
  const given = [...new Set(config.startOrder?.filter(id => known.has(id)))]
  const st = config.standing
  if (st && given.length === ids.length && given.at(-1) === st.yellow) return given
  if (st) return ids.sort((a, b) => Number(a === st.yellow) - Number(b === st.yellow)
    || st.gcGapS[b] - st.gcGapS[a] || b - a)
  const base = given.length === ids.length ? given
    : config.adaptive ? adaptiveStartOrder(riders, hilly) : strengthOrder(riders, hilly)
  const ranks = config.ucrRanks
  if (!ranks || (config.tour?.total ?? 1) > 1) return base
  // Keep the existing seed order within ties and among unranked starters.
  const byId = new Map(riders.map(r => {
    const key = r.isUser ? USER_ROSTER_ID : normalizeRosterId(r.rosterId ?? '')
    return [r.id, ranks[key] ?? Number.MAX_SAFE_INTEGER]
  }))
  return base.sort((a, b) => byId.get(b)! - byId.get(a)!)
}

export type TTPacing = 'even' | 'negative'

/** Rouleurs, diesels and domestiques hold back and finish hard; the others ride even */
export function pacingOf(p: Personality): TTPacing {
  return p === 'rouleur' || p === 'diesel' || p === 'domestique' || p === 'baroudeur' ? 'negative' : 'even'
}

/** Share of the battery a rider plans to spend over the course (the last km empties the rest) */
const BATTERY_SPENT = 0.8

/** The power a rider aims to hold: threshold plus the planned battery spread over the expected time */
export function ttTargetPower(cp: number, wPrimeJ: number, expectedS: number): number {
  return cp + (BATTERY_SPENT * wPrimeJ) / Math.max(300, expectedS)
}

export interface TTPaceInput {
  target: number
  pacing: TTPacing
  /** 0..1 of the course */
  progress: number
  /** Gradient over the next 200 m */
  grade: number
  toGoM: number
  v: number
  cp: number
  wbal: number
  wPrimeJ: number
  /** Metres to the top of the climb the rider is on (0 off climbs) */
  climbLeftM?: number
}

/** Below this battery share a rider stops pushing over threshold (until the last km) */
const TT_SAVE_SHARE = 0.3
/** The last kilometre empties the battery down to this share, not to the blow-up line */
const TT_FINAL_SHARE = 0.06

/** The power an AI rider rides now in a time trial */
export function ttPower(i: TTPaceInput): number {
  let p = i.target
  if (i.pacing === 'negative') p *= i.progress < 0.5 ? 0.98 : 1.02
  if (i.grade > 0.03) {
    // Uphill: spend what the battery can give over what is left of the climb, at most +10 %
    const leftS = (i.climbLeftM ?? 1000) / Math.max(2, i.v)
    const afford = (0.6 * Math.max(0, i.wbal - TT_SAVE_SHARE * i.wPrimeJ)) / Math.max(30, leftS)
    p = Math.max(p, Math.min(i.target * 1.1, i.cp + afford))
  }
  else if (i.grade < -0.02) p *= Math.max(0.55, 1 + (i.grade + 0.02) * 6)
  // A low battery: back to threshold, so a long climb doesn't blow the rider up
  if (i.toGoM >= 1000 && i.wbal < TT_SAVE_SHARE * i.wPrimeJ) p = Math.min(p, i.cp * 0.98)
  // The last kilometre: whatever is left of the battery goes (down to a sliver)
  if (i.toGoM < 1000) p = Math.max(p, i.cp + Math.max(0, i.wbal - TT_FINAL_SHARE * i.wPrimeJ) / Math.max(10, i.toGoM / Math.max(3, i.v)))
  return p
}

export interface Split {
  /** Seconds since the rider's start */
  timeS: number
  /** Place at the check among the riders through so far */
  place: number
  /** Against the best time through so far (negative: the new best) */
  gapBestS: number
  /** Against the rider who started just before, when they are through; null otherwise */
  gapPrevS: number | null
}

/**
 * A rider's split at a check, against the riders through before (their times since their own
 * start), and the rider who started just before when through
 */
export function splitAt(timeS: number, before: ReadonlyArray<{ id: number; timeS: number }>, prevStarter: number | null): Split {
  let best = Infinity
  let place = 1
  for (const b of before) {
    if (b.timeS < best) best = b.timeS
    if (b.timeS < timeS) place++
  }
  const prev = prevStarter === null ? undefined : before.find((b) => b.id === prevStarter)
  return { timeS, place, gapBestS: best === Infinity ? 0 : timeS - best, gapPrevS: prev ? timeS - prev.timeS : null }
}
