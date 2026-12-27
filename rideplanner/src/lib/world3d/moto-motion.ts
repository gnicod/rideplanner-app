import type { RacerPosition } from './ghost-riders'
import { damp } from './camera-rig'

const clamp = (n: number, limit: number) => Math.max(-limit, Math.min(limit, n))

/** One operator per take. Track relative speed, so a change of pace briefly changes
 * the distance to the bike without dragging the camera through a corner. */
export class MotoMotion {
  lag = 0
  pan = 0
  lean = 0
  private speed: number
  private rival: number | undefined

  constructor(speed: number) {
    this.speed = speed
  }

  step(dt: number, s: number, v: number, turn: number, racers: readonly RacerPosition[] | null) {
    const dv = this.speed - v
    // Exact integration of a damped speed error followed by a slower return to position.
    this.speed += (v - this.speed) * damp(2, dt)
    const decay = Math.exp(-dt)
    this.lag = clamp(this.lag * decay + dv * decay * (1 - decay), 1.15)
    this.lean += (clamp(turn * v * v / 9.81, 0.4) - this.lean) * damp(4, dt)

    // Hold one passing wheel through the catch even in a dense bunch.
    let pass = racers?.find(r => r.id === this.rival && !r.still && Math.abs(r.distanceM - s) < 4)
    if (!pass && racers) {
      for (const r of racers) {
        const gap = s - r.distanceM
        if (!r.still && gap >= 0 && gap < 4 && (r.speedMs ?? v) > v + 0.55 &&
            (!pass || r.distanceM > pass.distanceM)) pass = r
      }
    }
    this.rival = pass?.id
    const target = pass ? clamp((pass.distanceM - s) * 0.43, 1) : 0
    this.pan += (target - this.pan) * damp(3, dt)
  }
}
