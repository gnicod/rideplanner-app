// The moto ardoisier as a real moto (founder, 2026-10-07): it rides up the race to the front,
// pulls over ahead of the leaders and stops, starts the chrono when the head of the race passes,
// times each group as it goes by until the peloton has passed, then rides back up the race and
// shows the slate to each breakaway in turn, rearmost first, up to the leaders. Then it goes
// ahead again and stops for the next time check. Pure and stepped every frame (smooth motion);
// its state lives in race.data.bike, so a saved race resumes mid-check.

import type { MotoPhase } from '../../../packages/terrae-cycling'
import type { GroupView, Race, RaceEvent, RiderState, SlateGroup } from './race'
import { groupLabels } from './broadcast'

export type { MotoPhase } from '../../../packages/terrae-cycling'

export interface MotoBike {
  phase: MotoPhase
  /** Race metres */
  d: number
  /** m/s */
  v: number
  /** Metres from the centre line, positive to the right of travel */
  lane: number
  /** Where it stopped (race metres) */
  stopD: number
  /** Race time the head of the race passed the stop, null until then */
  chrono0: number | null
  /** Passing times at the stop: group id, seconds after the head */
  times: { id: number; s: number; size: number }[]
  /** Group ids still to be shown the slate, rearmost first */
  show: number[]
  /** Race time it has been alongside the group it shows */
  besideT: number
  /** Race time the peloton passed the stop (absent before, and in old saves) */
  pelT?: number
}

/** Ahead of the leaders when it stops, metres */
export const MOTO_STOP_AHEAD_M = 260
/** Riding lane on the left (overtaking), and pulled over on the verge when stopped */
export const MOTO_RIDE_LANE_M = -1.6
export const MOTO_STOP_LANE_M = -3.4
/** Faster than the race when moving up, m/s, and its top speed (about 70 km/h) */
export const MOTO_CATCH_MS = 9
export const MOTO_MAX_MS = 19.5
/** Alongside a group: this far ahead of its head, for this long */
export const MOTO_BESIDE_M = 8
export const MOTO_SHOW_S = 25
/** Away: ahead of the leaders, out of sight */
export const MOTO_AWAY_M = 600
/**
 * The rider's own group is timed too (founder, 2026-10-11: "I never saw the moto" from the second
 * group on the road). Behind the stop by less than this, the moto waits for them (at most this
 * long after the peloton); further back it turns round, out of sight, and rides up to them
 */
export const MOTO_WAIT_USER_M = 900
export const MOTO_WAIT_USER_S = 150
/** Turning round: the moto reappears this far behind the group it rides to (beyond the draw distance) */
export const MOTO_TURN_BEHIND_M = 1100

export function newBike(d: number): MotoBike {
  return { phase: 'away', d, v: 0, lane: MOTO_RIDE_LANE_M, stopD: 0, chrono0: null, times: [], show: [], besideT: 0 }
}

/** A group's live head (its leading rider now: the group views are rebuilt once a second) */
function liveHead(race: Race, g: GroupView): RiderState | null {
  let head: RiderState | null = null
  for (const id of g.riders) {
    const r = race.data.riders[id]
    if (!r.finished && (!head || r.d > head.d)) head = r
  }
  return head
}

/** Approach a target speed with a moto's acceleration and braking (m/s²) */
function approach(v: number, want: number, dt: number): number {
  const a = want > v ? 3 : 5
  return want > v ? Math.min(want, v + a * dt) : Math.max(want, v - a * dt)
}

/** The labels on a slate: front group a break, the biggest the peloton, behind it the gruppetto */
function labelled(times: { id: number; s: number; size: number }[]): SlateGroup[] {
  const labels = groupLabels(times)
  return times.map((g, i) => ({
    id: g.id,
    label: labels[i],
    size: g.size,
    gapS: Math.round(g.s),
    riders: [],
  }))
}

export interface MotoRules {
  /** A time check is due now (the race's every 2–5 km, every 30 s in the last 10 km) */
  due: boolean
  /** The leading groups are far enough apart to be worth a check */
  split: boolean
  /** Called when a check completes: the race writes its slate and schedules the next */
  written(slate: SlateGroup[]): void
}

/**
 * One frame of the moto. Group views come from the race (front first, head distances in race
 * metres). The race decides when a check is due; the moto does the rest
 */
export function stepMoto(race: Race, dt: number, rules: MotoRules, events: RaceEvent[]): void {
  const data = race.data
  const views = race.views
  if (!views.length) return
  const lead = views[0]
  const leadV = data.riders[lead.riders[0]]?.v ?? 10
  data.bike ??= newBike(lead.headD + MOTO_AWAY_M)
  const b = data.bike
  const L = race.course.length
  const move = (want: number) => {
    b.v = approach(b.v, want, dt)
    b.d = Math.min(L + 200, b.d + b.v * dt)
  }

  switch (b.phase) {
    case 'away': {
      // Out of sight ahead of the leaders, at their pace; a due check sends it to the stop
      b.lane = MOTO_RIDE_LANE_M
      const want = lead.headD + MOTO_AWAY_M
      move(Math.min(MOTO_MAX_MS, leadV + Math.max(-3, Math.min(MOTO_CATCH_MS, (want - b.d) * 0.2))))
      if (rules.due && rules.split) {
        b.phase = 'rideUp'
        b.stopD = Math.min(L - 50, Math.max(b.d, lead.headD + MOTO_STOP_AHEAD_M))
      }
      break
    }
    case 'rideUp': {
      // Up the race on the left, faster than the riders, to the stop ahead of the leaders
      b.lane = MOTO_RIDE_LANE_M
      b.stopD = Math.max(b.stopD, lead.headD + 120)
      const left = b.stopD - b.d
      const brake = (b.v * b.v) / 10
      move(left <= brake + 1 ? Math.max(0, Math.sqrt(Math.max(0, 2 * 5 * left))) : Math.min(MOTO_MAX_MS, leadV + MOTO_CATCH_MS))
      if (b.d >= b.stopD - 0.5 || (left < 2 && b.v < 0.5)) {
        b.d = b.stopD
        b.v = 0
        b.phase = 'stopped'
        b.lane = MOTO_STOP_LANE_M
        b.chrono0 = null
        b.times = []
        b.pelT = undefined
      }
      break
    }
    case 'stopped':
    case 'timing': {
      // Pulled over: the chrono starts as the head of the race passes, then each group is timed
      b.v = 0
      b.lane = MOTO_STOP_LANE_M
      if (!rules.split && b.chrono0 === null) {
        b.phase = 'away'
        break
      }
      for (const g of views) {
        if (b.times.some((x) => x.id === g.id)) continue
        // The live head (not the once-a-second view), and the moment it crossed the stop line
        // within this step (the riders have moved to t + dt already)
        const head = liveHead(race, g)
        if (!head || head.d < b.stopD) continue
        const passT = data.t + dt - (head.d - b.stopD) / Math.max(1, head.v)
        if (b.chrono0 === null) {
          b.chrono0 = passT
          b.phase = 'timing'
        }
        b.times.push({ id: g.id, s: Math.max(0, passT - b.chrono0), size: g.riders.length })
      }
      // Done once the peloton (the biggest group) is past, or every group is
      let pel = views[0]
      for (const g of views) if (g.riders.length > pel.riders.length) pel = g
      const pelPast = b.times.some((x) => x.id === pel.id)
      if (pelPast) b.pelT ??= data.t
      // The rider's own group, if it is yet to pass the stop
      const me = data.riders[data.userId]
      const mine = me && !me.finished ? views.find((g) => g.riders.includes(data.userId)) : undefined
      const mineLate = !!mine && !b.times.some((x) => x.id === mine.id) && me.d < b.stopD
      const mineClose = mineLate && b.stopD - me.d <= MOTO_WAIT_USER_M && data.t - (b.pelT ?? data.t) < MOTO_WAIT_USER_S
      if (b.chrono0 !== null && (pelPast || b.times.length >= views.length) && !mineClose) {
        // A group still to come is on the slate as it stands (its gap behind the front group now)
        const timed = b.times.slice()
        if (mineLate && mine && !timed.some((x) => x.id === mine.id)) timed.push({ id: mine.id, s: Math.max(0, mine.gapS - views[0].gapS), size: mine.riders.length })
        const slate = labelled(timed.slice(0, 4))
        rules.written(slate)
        events.push({ type: 'gap', t: data.t, groups: slate })
        // Then back up the race: each group ahead of the peloton, rearmost first
        const ahead = b.times.filter((x) => x.s < (b.times.find((t) => t.id === pel.id)?.s ?? Infinity)).map((x) => x.id)
        b.show = ahead.reverse()
        // The rider's group far behind the stop: the moto turns round to it first
        if (mineLate && mine && b.stopD - me.d > MOTO_WAIT_USER_M) b.show.unshift(mine.id)
        b.besideT = 0
        b.phase = b.show.length ? 'showing' : 'away'
        b.lane = MOTO_RIDE_LANE_M
      }
      break
    }
    case 'showing': {
      // Alongside each group in turn, slate up, then on to the next one ahead
      b.lane = MOTO_RIDE_LANE_M
      const id = b.show[0]
      const g = views.find((v) => v.id === id)
      // Caught before the slate reached it: merged into another group, or now the peloton itself
      let pel = views[0]
      for (const v of views) if (v.riders.length > pel.riders.length) pel = v
      if (!g || (g.id === pel.id && views.length > 1)) {
        b.show.shift()
        b.besideT = 0
        if (!b.show.length) b.phase = 'away'
        break
      }
      const gv = data.riders[g.riders[0]]?.v ?? leadV
      // The group is down the road behind it: it turns round out of sight (behind the draw distance
      // of the rider's camera and of the group) and comes up from behind
      if (b.d > g.headD + MOTO_BESIDE_M + 150) {
        const me = data.riders[data.userId]
        b.d = Math.min(g.headD - MOTO_TURN_BEHIND_M, me ? me.d - MOTO_TURN_BEHIND_M + 100 : Infinity)
        b.v = gv + MOTO_CATCH_MS
      }
      const want = g.headD + MOTO_BESIDE_M
      const gap = want - b.d
      move(Math.min(MOTO_MAX_MS, Math.max(0, gv + Math.max(-4, Math.min(MOTO_CATCH_MS, gap * 0.5)))))
      if (Math.abs(gap) < 6) b.besideT += dt
      if (b.besideT >= MOTO_SHOW_S) {
        b.show.shift()
        b.besideT = 0
        if (!b.show.length) b.phase = 'away'
      }
      break
    }
  }
}

/** The group the moto is with now: the one it shows, else the leaders */
export function motoGroup(race: Race): number {
  const b = race.data.bike
  if (b?.phase === 'showing' && b.show.length) return b.show[0]
  return race.views[0]?.id ?? 0
}
