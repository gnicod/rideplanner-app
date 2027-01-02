import type { RacerPosition } from './ghost-riders'

/**
 * Follow the rider's number over a wheel in the foreground. Express
 * clearance as a slope above the road so a longer boom at speed and
 * the close TV camera can share the same sight line.
 */
export class PelotonSight {
  private slope = 0

  step(field: readonly RacerPosition[], distance: number, lane: number, dt: number) {
    let target = 0
    for (const rider of field) {
      const behind = distance - rider.distanceM
      if (behind <= 0 || behind >= 7 || rider.still) continue
      // Allow for the shoulder offset of the lens and a bend. Ease
      // the lift in before the helmet reaches the centre of the frame.
      const offset = Math.abs(rider.lane - lane)
      const reach = .58 + .14 * behind
      if (offset >= reach) continue
      const weight = Math.min(1, (reach - offset) * 3, 7 - behind)
      // The following helmet is about half a metre ahead of its
      // crank and 45 cm above the centre of our number.
      const slope = weight * .45 / Math.max(1.05, behind - .55)
      target = Math.max(target, slope)
    }
    // Rise promptly, settle slowly. Successive wheels should not
    // pump the camera up and down as they trade places.
    if (target !== this.slope && dt > 0) {
      this.slope += (target - this.slope) * -Math.expm1(-dt * (target > this.slope ? 5 : 1))
      if (this.slope < .001) this.slope = 0
    }
    return this.slope
  }
}
