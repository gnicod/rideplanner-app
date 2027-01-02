import { RIDER_LANE_M } from '@terrae/engine/environment'
import { ROUTE_HALF_M } from '@terrae/engine/landscape'
import type { RacerPosition } from '../world3d/ghost-riders'

const EDGE = ROUTE_HALF_M - .25
const REACH = 2
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

interface Pass {
  rider: RacerPosition
  distance: number
  lane: number
  target: number
  speed: number
  side: number
  placed: boolean
  lo: number
  hi: number
}

/**
 * Give handlebars room without moving anyone along the road. Only the
 * display stream changes. Race order, wheel choice and drafting all use
 * the original simulation. Keep one steering history per rider.
 */
export class PassingLanes {
  private readonly passes = new Map<number, Pass>()
  private readonly row: Pass[] = []

  place(field: readonly RacerPosition[], s: number, dt: number) {
    const { row, passes } = this
    row.length = 0
    // Sort references, never the field. The first racer carries camera
    // cues and the render order must remain independent of placement.
    for (const rider of field) {
      if (rider.still) {
        passes.delete(rider.id)
        continue
      }
      let pass = passes.get(rider.id)
      if (!pass) {
        pass = { rider, distance: 0, lane: rider.lane, target: rider.lane, speed: 0, side: 0, placed: false, lo: -EDGE, hi: EDGE }
        passes.set(rider.id, pass)
      }
      pass.rider = rider
      const distance = rider.distanceM - s
      // A seek or restart can move the field several bike lengths.
      if (Math.abs(distance - pass.distance) > REACH) {
        pass.placed = false
        pass.side = 0
        pass.lane = rider.lane
      }
      pass.distance = distance
      let i = row.length
      while (i > 0 && row[i - 1].distance > pass.distance) {
        row[i] = row[i - 1]
        i--
      }
      row[i] = pass
    }

    // Start from the last visible positions. A rider in a bunch eases
    // back to the requested wheel. A solo rider returns faster.
    const free = -Math.expm1(-5 * dt)
    const pull = -Math.expm1(-.56 * dt)
    for (let i = 0; i < row.length; i++) {
      const p = row[i]
      const gap = Math.abs(p.distance)
      if (gap >= 3) p.side = 0
      else if (!p.side) {
        // Two bikes fit between the player and the kerb. Commit to a
        // side before drawing level, even if the draft changes mid-pass.
        let outside = 0
        for (const other of row) {
          if (other.side > 0 && Math.abs(other.distance - p.distance) < 1.65) outside++
        }
        p.side = outside < 2 && p.lane > RIDER_LANE_M ? 1 : -1
      }
      const clear = .63 * clamp((3 - gap) / 1.55, 0, 1)
      p.lo = p.side > 0 ? RIDER_LANE_M + clear : -EDGE
      p.hi = p.side < 0 ? RIDER_LANE_M - clear : EDGE
      const solo = gap >= 5 && (!i || p.distance - row[i - 1].distance >= REACH)
        && (i + 1 === row.length || row[i + 1].distance - p.distance >= REACH)
      p.target = clamp(p.lane + (solo ? free : pull) * (p.rider.lane - p.lane), p.lo, p.hi)
    }

    // The row is ordered by distance. Stop at the first clear wheel.
    // Share each correction and pass any remaining space to the rider
    // with room to move. Staggered bikes need less room than shoulders.
    for (let sweep = 0; sweep < 3; sweep++) {
      for (let i = 1; i < row.length; i++) {
        const a = row[i]
        for (let j = i - 1; j >= 0; j--) {
          const b = row[j]
          const gap = a.distance - b.distance
          if (gap >= REACH) break
          const opposite = a.side && b.side && a.side !== b.side
          const first = opposite ? a.side < b.side : a.lane < b.lane
          const left = first ? a : b
          const right = first ? b : a
          const need = Math.min(.64, (REACH - gap) * .54) - (right.target - left.target)
          if (need <= 0) continue
          const shift = Math.min(left.target - left.lo, Math.max(need * .5, need - (right.hi - right.target)))
          left.target -= shift
          right.target = Math.min(right.hi, right.target + need - shift)
        }
      }
    }

    const steer = -Math.expm1(-16 * dt)
    for (const p of row) {
      const r = p.rider
      if (!p.placed) {
        p.lane = p.target
        p.speed = 0
        p.placed = true
      } else if (dt > 0) {
        const speed = clamp((p.target - p.lane) / dt, -1.65, 1.65)
        p.speed += (speed - p.speed) * steer
        p.lane = clamp(p.lane + p.speed * dt, -EDGE, EDGE)
      }
      r.lane = p.lane
      r.laneSlope = clamp(p.speed / Math.max(4, r.speedMs ?? 8), -.12, .12)
    }
  }
}
