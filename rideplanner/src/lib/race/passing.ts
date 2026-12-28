import { BIKE_LENGTH_M } from './draft'
import type { RiderState } from './race'

const CLEARANCE = .76
const EDGE = 2.6

/** Choose a free channel before wheels overlap. Hold the passing side
 * alongside the other bike, including just after drawing level. */
export function passingLane(riders: RiderState[], order: number[], index: number, target: number) {
  const rider = riders[order[index]]
  // Do not cut back across the wheel just passed.
  for (let j = index + 1; j < order.length; j++) {
    const behind = riders[order[j]]
    if (rider.d - behind.d >= BIKE_LENGTH_M) break
    if (!behind.finished && Math.abs(behind.lat - target) < CLEARANCE &&
        Math.abs(behind.lat - rider.lat) >= CLEARANCE - .01) return rider.lat
  }
  let left = Infinity, right = Infinity
  for (let j = index - 1; j >= 0; j--) {
    const other = riders[order[j]]
    const gap = other.d - rider.d
    if (gap > 6) break
    if (other.finished || gap >= BIKE_LENGTH_M + Math.max(0, rider.v - other.v) * 1.4) continue
    if (Math.abs(other.lat - rider.lat) >= CLEARANCE && Math.abs(other.lat - target) >= CLEARANCE) continue
    left = other.lat - CLEARANCE
    right = other.lat + CLEARANCE
    break
  }
  if (!Number.isFinite(left)) return target
  // Check adjacent files too. If boxed in, stay in the current file.
  for (let j = index; j > 0 && riders[order[j - 1]].d - rider.d < 6; j--) {
    const other = riders[order[j - 1]]
    if (other.finished) continue
    if (Math.abs(other.lat - left) < CLEARANCE - .001) left = -Infinity
    if (Math.abs(other.lat - right) < CLEARANCE - .001) right = Infinity
  }
  if (left < -EDGE && right > EDGE) return rider.lat
  if (left < -EDGE) return right
  if (right > EDGE) return left
  const preference = rider.lat + .25 * (target - rider.lat)
  return Math.abs(preference - left) < Math.abs(preference - right) ? left : right
}
