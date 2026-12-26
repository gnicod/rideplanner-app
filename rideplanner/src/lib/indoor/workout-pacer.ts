import { RIDER_LANE_M } from '@terrae/engine/environment'
import { stepSpeed, steadySpeed, type SpeedRider } from '../../../packages/terrae-cycling/riding'
import { BIKE_LENGTH_M, draftFactor } from '../race/draft'
import type { RacerPosition } from '../world3d/ghost-riders'

const OFFSET_M = 0.7
const WHEEL_GAP_M = 1
const MAX_GAP_M = 7
const KITS = ['#d9ff67', '#66ddcc', '#ff9662', '#8baeff', '#ffce58']
const TURN_S = 24
const LINE_CENTRE_M = 7
const LINE_RADIUS_M = 4

// The target is the following rider's power. Match their speed in the
// slipstream, then ease the leader back if the gap grows. Never change the
// user's power, position, or workout to make the two riders stay together.
export function pacingSpeed(watts: number, grade: number, rider: SpeedRider, depth = 1) {
  const shelter = draftFactor(WHEEL_GAP_M, OFFSET_M, depth)
  return steadySpeed(watts, grade, { ...rider, cda: rider.cda * shelter })
}

export class WorkoutPacer {
  private gap = WHEEL_GAP_M
  private previous: number | null = null
  private speed = 0
  private rotation = 0
  readonly riders: RacerPosition[]
  draft = 1

  constructor(group = false) {
    this.riders = KITS.slice(0, group ? 5 : 1).map((colour, i) => ({
      id: i + 1, lane: RIDER_LANE_M - OFFSET_M, colour, distanceM: 0,
    }))
  }

  // The lime wheel stays steady. Four teammates ride a rolling paceline,
  // moving forward down one side, then easing back along the other.
  private place(s: number, dt: number) {
    for (let i = 0; i < this.riders.length; i++) {
      const r = this.riders[i]
      const angle = (this.rotation + i - 1) * Math.PI / 2
      const ahead = i === 0 ? 0 : LINE_CENTRE_M + LINE_RADIUS_M * Math.cos(angle)
      r.lane = RIDER_LANE_M - OFFSET_M + (i === 0 ? 0 : 1.25 * Math.sin(angle))
      const distance = s + BIKE_LENGTH_M + this.gap + ahead
      r.speedMs = dt > 0 ? Math.max(0, (distance - r.distanceM) / dt) : 0
      r.still = r.speedMs === 0
      r.distanceM = distance
    }
  }

  reset() {
    this.rotation = 0
    this.previous = null
    this.draft = 1
    this.gap = WHEEL_GAP_M
  }

  update(s: number, dt: number, total: number, watts: number, grade: number, rider: SpeedRider) {
    const finish = this.riders.length === 1 ? 10 : 10 + LINE_CENTRE_M + LINE_RADIUS_M
    if (!(watts > 0) || !Number.isFinite(watts) || !Number.isFinite(grade) || total - s < finish) {
      this.reset()
      return null
    }
    const target = pacingSpeed(watts, grade, rider, this.riders.length)
    let moving = false
    if (this.previous === null || s < this.previous || s - this.previous > 20) {
      this.rotation = 0
      this.speed = target
      this.gap = WHEEL_GAP_M
    } else if (dt > 0) {
      moving = true
      const travel = s - this.previous
      // Limit rotation by travel as well as time on steep climbs and stops.
      this.rotation = (this.rotation + Math.min(dt, travel / 5) / TURN_S) % 4
      const shelter = draftFactor(WHEEL_GAP_M, OFFSET_M, this.riders.length)
      this.speed = stepSpeed(this.speed, watts, grade, dt, { ...rider, cda: rider.cda * shelter })
      const error = this.gap - WHEEL_GAP_M
      const metres = Math.max(0, this.speed - error * 1.4) * dt
      this.gap = Math.max(0.35, Math.min(MAX_GAP_M, this.gap + metres - travel))
    }
    this.previous = s
    this.place(s, moving ? dt : 0)
    this.draft = draftFactor(this.gap, OFFSET_M, this.riders.length)
    return this.riders
  }
}
