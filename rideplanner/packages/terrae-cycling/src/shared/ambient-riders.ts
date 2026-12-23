import type { Tier } from '@terrae/engine/simulation'
import type { Season } from '@terrae/engine/simulation'

/** Same-way riders: nearer the edge (asphalt half-width 3 m), 1 m clear of us */
export const SAME_LANE_M = 2.35
/** Oncoming riders: their right, our left half of the road */
export const ONCOMING_LANE_M = -1.7
/** Bikes in one lane keep this much between their centres (a bike is about 1.8 m) */
export const MIN_GAP_M = 4.5
/** Riders live in this window around us, metres behind and ahead; outside it they come back in at the far edge */
export const WINDOW_M = { behind: 200, ahead: 480 }

/** Riders around us: Low and the most any detail level draws; winter halves them */
export const CYCLISTS: Record<Tier, number> = { low: 4, high: 9 }
/** Riders around us for a detail level's life density (1 = Low), halved in winter */
export function cyclistCount(scale: number, season: Season): number {
  const n = Math.min(CYCLISTS.high, Math.max(1, Math.round(CYCLISTS.low * scale)))
  return season === 'winter' ? Math.ceil(n / 2) : n
}

export interface AmbientRider {
  /** Metres along our route */
  s: number
  /** 1 = our way, -1 = oncoming */
  dir: 1 | -1
  /** Lateral offset from the centre line, metres (see the lanes above) */
  lane: number
  /** Watts: their pace on the flat and on the climbs comes from the same physics as ours */
  power: number
  /** Current speed, m/s (always ≥ 0, along dir) */
  v: number
  /** Kit colour index (the scene's palette, never course magenta) */
  kit: number
  /** Standing effort, held in the existing rider instance. */
  rise?: number
  partner?: boolean
  /** Crank angle, radians */
  crank: number
  /** False when there is no room for it on this route (short route, crowded window) */
  active: boolean
}

/** Speed (m/s) at a power on a grade (along the rider's own travel) */
export type SpeedAt = (power: number, grade: number) => number
/** Our route's grade at s, along +s */
export type GradeAt = (s: number) => number

/** Is there room for a bike at s in lane `dir` (MIN_GAP_M from every other active rider in that lane)? */
function roomAt(riders: readonly AmbientRider[], s: number, dir: 1 | -1, self?: AmbientRider): boolean {
  for (const r of riders) if (r !== self && r.active && r.dir === dir && Math.abs(r.s - s) < MIN_GAP_M) return false
  return true
}

/** Find a free spot near `s` (searching outward) inside [lo, hi]; null when the stretch is full */
function freeSpot(riders: readonly AmbientRider[], s: number, dir: 1 | -1, lo: number, hi: number, self?: AmbientRider): number | null {
  for (let k = 0; k < 40; k++) {
    for (const sg of [1, -1]) {
      const c = s + sg * k * MIN_GAP_M * 0.6
      if (c >= lo && c <= hi && roomAt(riders, c, dir, self)) return c
    }
  }
  return null
}

/**
 * The riders around us at the start: a third oncoming, the rest our way, most of them ahead
 * (none within 40 m of us, so the first frame is calm). Deterministic for a seed
 */
export function spawnCyclists(total: number, us: number, n: number, rand: () => number, kits: number): AmbientRider[] {
  const out: AmbientRider[] = []
  const lo = Math.max(0, us - WINDOW_M.behind)
  const hi = Math.min(total, us + WINDOW_M.ahead)
  // Once there is enough road behind, faster clubs can catch the player.
  // Keep the first view clear and use the existing seed without extra draws.
  const catchUp = us - lo > 100 && (Math.floor(total / 137) + Math.floor(us / 500)) % 3 === 1
  for (let i = 0; i < n; i++) {
    const dir: 1 | -1 = i % 3 === 2 ? -1 : 1
    const r: AmbientRider = { s: 0, dir, lane: dir > 0 ? SAME_LANE_M : ONCOMING_LANE_M, power: 120 + rand() * 150, v: 0, kit: Math.floor(rand() * kits), crank: rand() * 6.28, active: false }
    // A small club pair sets out together, with the same available lane
    // and headway tests as the solo cyclists. Keep the rest of the seed.
    // Most start ahead, nearer us than not, so the first minute has company
    const want = dir < 0 || rand() < 0.8 ? us + 45 + Math.pow(rand(), 1.6) * (WINDOW_M.ahead - 45) : us - 45 - rand() * (WINDOW_M.behind - 45)
    const pair = n >= 3 && hi - us >= 100
    const station = pair && i < 2 ? us + (catchUp ? -52 : 72) - 6 * i : want
    if (pair && i === 0 && catchUp) r.power = Math.max(230, r.power)
    const s = freeSpot(out, station, dir, lo, hi)
    if (pair && i === 1) {
      r.partner = true
      r.power = out[0].power
      if (kits > 1 && r.kit === out[0].kit) r.kit = (r.kit + 1) % kits
    }
    if (s !== null) {
      r.s = s
      r.active = true
    }
    out.push(r)
  }
  return out
}

/**
 * One step: each rider's speed from its power on the grade, capped so it never closes
 * within MIN_GAP_M of the rider ahead in its lane (riders in a lane never overtake each
 * other: they bunch into small groups); riders leaving the window come back in at its far
 * edge, at a free spot. `usV` (our speed) decides which edge: a rider faster than us
 * comes back behind and passes us again; a slower one comes back ahead
 */
export function stepCyclists(riders: AmbientRider[], us: number, usV: number, total: number, dt: number, speedAt: SpeedAt, gradeAt: GradeAt, rand: () => number): void {
  if (dt <= 0) return
  const lo = Math.max(0, us - WINDOW_M.behind)
  const hi = Math.min(total, us + WINDOW_M.ahead)
  for (const dir of [1, -1] as const) {
    // Front to back along the lane's travel: each rider sees the one ahead already moved
    const lane = riders.filter((r) => r.active && r.dir === dir).sort((a, b) => (b.s - a.s) * dir)
    for (let k = 0; k < lane.length; k++) {
      const r = lane[k]
      const grade = gradeAt(r.s) * dir
      const stand = grade > .061 && (grade > .1 || Math.sin(r.s / 12 + r.kit) > -.15)
      r.rise = (r.rise ?? 0) + ((stand ? 1 : 0) - (r.rise ?? 0)) * Math.min(1, dt * 3)
      // A club leader sometimes presses on over the top. Ease the
      // effort back after the crest and let the partner close the gap.
      const surge = dir > 0 && r === riders[0] && riders[1]?.partner && grade > .022 && grade < .09
        ? Math.max(0, Math.sin(r.s / 92 + r.kit * 1.7) - .56) / .44 : 0
      let target = speedAt(r.power * (1 + .26 * surge), grade)
      if (r.partner && k > 0 && lane[k - 1] === riders[0]) {
        const gap = lane[k - 1].s - r.s
        if (gap < 14) {
          const leader = lane[k - 1]
          const attacking = grade > .022 && grade < .09 && Math.sin(leader.s / 92 + leader.kit * 1.7) > .67
          target = Math.max(0, leader.v + .48 * (gap - (attacking ? 11 : 6)))
        }
      }
      r.v += (target - r.v) * Math.min(1, dt / 2.5)
      let next = r.s + r.v * dt * dir
      if (k > 0) {
        const ahead = lane[k - 1]
        const limit = ahead.s - MIN_GAP_M * dir
        if ((next - limit) * dir > 0) {
          next = (r.s - limit) * dir > 0 ? r.s : limit
          r.v = Math.min(r.v, ahead.v)
        }
      }
      r.s = next
      // Pedals turn with the speed (a 50x17-ish gear at 90 rpm makes 30 km/h)
      const cadence = r.v / 8.3
      r.crank -= Math.min(1.24, Math.max(grade > .045 ? .67 : 0, cadence)) * Math.PI * 3 * dt
    }
  }
  for (const r of riders) {
    const out = !r.active || r.s < lo - 1 || r.s > hi + 1 || r.s <= 0 || r.s >= total
    if (!out) continue
    // Back in at the far edge: oncoming riders always ahead; ours by pace
    const ahead = r.dir < 0 || r.v <= usV
    const edge = ahead ? hi - rand() * 60 : lo + rand() * 40
    r.active = false
    const s = freeSpot(riders, edge, r.dir, Math.max(lo, 1), Math.min(hi, total - 1), r)
    if (s === null || Math.abs(s - us) < 25) continue
    r.s = s
    r.rise = 0
    r.v = speedAt(r.power, gradeAt(s) * r.dir)
    r.active = true
  }
}
