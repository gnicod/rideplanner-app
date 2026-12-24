import type { CourseLine } from '../race/course'
import type { TvPick as EngineTvPick, ShotKind } from '../../../packages/terrae-cycling'
export type { ShotKind } from '../../../packages/terrae-cycling'

// Continuous direction is an app preference. The engine forwards the base frequency to our camera rig.
export type TvPick = EngineTvPick | 'always'
export const engineTvPick = (p: TvPick): EngineTvPick => p === 'always' ? 'often' : p

export const TV_PICKS: readonly TvPick[] = ['off', 'sometimes', 'often', 'always']
export const DEFAULT_TV_PICK: EngineTvPick = 'sometimes'
/** A pick's label key in the world3d strings: world3d.tvOff, tvSometimes, tvOften, tvAlways */
export const tvKey = (p: TvPick): string => `world3d.tv${p[0].toUpperCase()}${p.slice(1)}`

export const SHOT_KINDS: readonly ShotKind[] = ['heli-track', 'heli-orbit', 'drone-reveal', 'moto']
/** Low detail: only the closer shots (less ground to draw from far away) */
export const LOW_TIER_SHOTS: readonly ShotKind[] = ['drone-reveal', 'moto']

/** Seconds between two shots, by pick */
export const GAP_S: Record<Exclude<TvPick, 'off'>, readonly [number, number]> = { sometimes: [120, 240], often: [45, 90], always: [0, 0] }
/** How long a shot holds, seconds (Low: shorter) */
export const HOLD_S = [8, 15] as const
export const LOW_HOLD_S = [6, 10] as const
/** No shot in the ride's first seconds */
export const FIRST_QUIET_S = 30
/** A tap or a camera key: back to the rider, and no shot for this long */
export const INTERRUPT_QUIET_S = 120
/** A shot that is due waits this long at most for a scenic moment, then takes the best it has */
export const WAIT_FOR_SCENE_S = 40
/** The scene could not place the shot (terrain, buildings, unbuilt ground): try again this much later */
export const RETRY_S = 8
/** A score from this up is a scenic moment worth cutting to */
export const SCENIC = 2.5
/** The blend from a shot's last pose back to the rider camera, seconds */
export const BLEND_BACK_S = 0.9

/** What the road ahead offers, as world-scene.ts reads it when a shot is due */
export interface SceneAhead {
  /** Hairpin apexes within 1.5 km ahead */
  hairpins: number
  /** Metres to the climb's summit when it is within 1 km ahead, else null */
  summitM: number | null
  /** A lake or the sea beside the road ahead */
  water: boolean
  /** A town entry within 1 km ahead */
  village: boolean
  /** A bridge within 600 m ahead */
  bridge: boolean
  /** How far the rider stands over the ground around (metres; an open view from a ridge is 100+) */
  viewM: number
  /** Gradient under the rider, fraction (0.06 = 6 %) */
  grade: number
}

// Use the player's road position, even when the leaders have already scored.
export function approachingRaceLine(lines: readonly CourseLine[], distanceM: number): boolean {
  return lines.some(line => (line.kind === 'sprint' || line.kind === 'kom') &&
    line.at >= distanceM && line.at - distanceM <= 200)
}

export interface Moment {
  holdMoto?: boolean
  /** The director's clock, seconds of riding (it stands still while the ride is paused) */
  t: number
  /** Inside a tunnel or a gallery, or one comes within the shot's reach: no shot */
  covered: boolean
  /** The rider is racing hard (attack, sprint, finale, countdown): no shot, and a shot on cuts back */
  busy: boolean
  /** Low detail tier */
  low: boolean
  /** Reads the road ahead (only called when a shot is due) */
  scene: () => SceneAhead
}

export interface Shot {
  kind: ShotKind
  /** Start, director clock */
  t0: number
  /** Hold, seconds */
  dur: number
  /** 0..1, the shot's own random draws (side, drift) */
  seed: number
}

// Do not rewind a moving shot for a new caption. Give an automatic cut
// time to settle before another story interrupts it. The line hold in
// tick() and explicit viewer requests bypass this editorial delay.
export function raceCueAction(shot: Shot | null, kind: ShotKind, t: number, retarget: boolean) {
  if (!shot) return 'cut'
  if (shot.kind === kind && !retarget) return 'keep'
  return t - shot.t0 < 3 ? 'defer' : 'cut'
}

export interface Tick {
  started?: Shot
  ended?: Shot
}

type Rng = () => number

const draw = ([a, b]: readonly [number, number], rng: Rng) => a + (b - a) * rng()

/**
 * How well each shot suits the road ahead (0 = not this one). The helicopter orbit wants a
 * scenic spot; the tracking helicopter and the drone an open view; the moto a climb;
 * the moto is always fine. The last shot's kind counts less (no two alike in a row)
 */
export function scoreShots(s: SceneAhead, low: boolean, last: ShotKind | null = null): Record<ShotKind, number> {
  const open = Math.max(0, Math.min(1, s.viewM / 120))
  const summit = s.summitM !== null ? 1 : 0
  const climb = Math.max(0, Math.min(1, (s.grade - 0.035) / 0.05))
  const scenic = Math.min(4, s.hairpins) * 1.1 + summit * 2.4 + (s.water ? 2 : 0) + (s.village ? 1.4 : 0) + (s.bridge ? 1.8 : 0)
  const out: Record<ShotKind, number> = {
    'heli-orbit': scenic > 0 ? 1 + scenic : 0,
    'heli-track': 1.2 + open * 2.2 + (s.water ? 1 : 0) + Math.min(2, s.hairpins) * 0.6,
    'drone-reveal': 0.8 + open * 1.6 + summit * 2.2 + (s.bridge ? 0.8 : 0),
    roadside: 0,
    moto: 1.1 + climb + (s.grade < 0.02 ? 0.4 : 0),
  }
  if (low) for (const k of SHOT_KINDS) if (!LOW_TIER_SHOTS.includes(k)) out[k] = 0
  if (last && out[last] > 0) out[last] *= 0.3
  return out
}

/** One kind by weight among the scores (the best one most often, never one scored 0) */
export function chooseShot(scores: Record<ShotKind, number>, rng: Rng): ShotKind | null {
  let sum = 0
  for (const k of SHOT_KINDS) sum += Math.max(0, scores[k]) ** 2
  if (sum <= 0) return null
  let r = rng() * sum
  for (const k of SHOT_KINDS) {
    r -= Math.max(0, scores[k]) ** 2
    if (r <= 0 && scores[k] > 0) return k
  }
  return SHOT_KINDS.filter((k) => scores[k] > 0).pop() ?? null
}

export class ShotDirector {
  pick: TvPick
  shot: Shot | null = null
  /** The next shot is due from this time */
  nextAt: number
  /** No shot before this time (the rider took the camera back) */
  quietUntil = 0
  last: ShotKind | null = null
  private readonly rng: Rng

  constructor(pick: TvPick = DEFAULT_TV_PICK, rng: Rng = Math.random) {
    this.pick = pick
    this.rng = rng
    this.nextAt = this.firstAt(0)
  }

  /** Occasional shots leave the opening 30 seconds to the rider. */
  private firstAt(t: number): number {
    if (this.pick === 'always') return t
    if (this.pick === 'off') return Infinity
    return Math.max(FIRST_QUIET_S, t + draw(GAP_S[this.pick], this.rng) * 0.5)
  }

  setPick(p: TvPick, t: number): Shot | null {
    if (p === this.pick) return null
    const previous = this.pick
    this.pick = p
    if (p === 'always') {
      this.quietUntil = t
      this.nextAt = t
      return null
    }
    if (p === 'off') {
      const ended = this.end(t)
      this.nextAt = Infinity
      return ended
    }
    // Turned on: about half a gap from now; Sometimes ↔ Often: the sooner of the two
    const fresh = this.firstAt(t)
    this.nextAt = previous !== 'always' && Number.isFinite(this.nextAt) ? Math.min(this.nextAt, t + draw(GAP_S[p], this.rng)) : fresh
    return null
  }

  /** One step: a shot ends (held long enough, the rider got busy, a tunnel) or one starts */
  tick(m: Moment): Tick {
    if (this.pick === 'off') {
      const ended = this.end(m.t)
      return ended ? { ended } : {}
    }
    if (m.holdMoto && !m.covered && m.t >= this.quietUntil) {
      // Hold across the normal shot timeout and any effort surge.
      if (this.shot?.kind === 'moto') return {}
      const ended = this.end(m.t)
      return { ...(ended ? { ended } : {}), started: this.start('moto', m.t, m.low) }
    }
    const continuous = this.pick === 'always'
    const blocked = m.covered || (m.busy && !continuous)
    if (this.shot && !blocked && m.t < this.shot.t0 + this.shot.dur) return {}
    const ended = this.end(m.t)
    const change: Tick = ended ? { ended } : {}
    if (blocked || m.t < this.nextAt || m.t < this.quietUntil || (!continuous && m.t < FIRST_QUIET_S)) return change
    const scores = scoreShots(m.scene(), m.low, this.last)
    if (continuous && this.last) scores[this.last] = 0
    const best = Math.max(...SHOT_KINDS.map((k) => scores[k]))
    // Due, but nothing worth showing yet: wait a little for a better moment
    if (!continuous && best < SCENIC && m.t < this.nextAt + WAIT_FOR_SCENE_S) return {}
    const kind = chooseShot(scores, this.rng)
    if (!kind) {
      this.nextAt = m.t + RETRY_S
      return {}
    }
    return { ...change, started: this.start(kind, m.t, m.low) }
  }

  private start(kind: ShotKind, t: number, low: boolean): Shot {
    this.shot = { kind, t0: t, dur: draw(low ? LOW_HOLD_S : HOLD_S, this.rng), seed: this.rng() }
    return this.shot
  }

  private end(t: number): Shot | null {
    const s = this.shot
    if (!s) return null
    this.shot = null
    this.last = s.kind
    this.nextAt = this.pick === 'off' ? Infinity : t + draw(GAP_S[this.pick], this.rng)
    return s
  }

  /** A deliberate tap briefly takes the camera back in continuous mode. */
  interrupt(t: number): Shot | null {
    const ended = this.end(t)
    this.quietUntil = t + (this.pick === 'always' ? 10 : INTERRUPT_QUIET_S)
    this.nextAt = Math.max(this.nextAt, this.quietUntil)
    return ended
  }

  /** The scene could not place the shot just started: it is dropped, another try soon */
  cancel(t: number): void {
    const s = this.shot
    this.shot = null
    if (s) this.last = s.kind
    this.nextAt = t + (this.pick === 'always' ? 0.5 : RETRY_S)
  }

  /**
   * A shot now (test and review hook): any time, but never with TV cameras off, inside a tunnel
   * or while racing hard. Low detail swaps a far shot for a close one
   */
  force(kind: ShotKind, m: Pick<Moment, 't' | 'covered' | 'busy' | 'low'>): Shot | null {
    if (this.pick === 'off' || m.covered || m.busy) return null
    this.end(m.t)
    const k = kind === 'roadside' ? 'moto' : m.low && !LOW_TIER_SHOTS.includes(kind) ? 'drone-reveal' : kind
    return this.start(k, m.t, m.low)
  }
}

/**
 * The rider attacking (race only): the power well over its recent average. `avgW` is a ~20 s
 * moving average of the power
 */
export function effortSurge(powerW: number, avgW: number): boolean {
  return powerW > avgW * 1.3 && powerW > avgW + 80
}
