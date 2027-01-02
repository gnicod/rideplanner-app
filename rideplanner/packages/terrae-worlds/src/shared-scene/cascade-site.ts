import { districtWaterAt } from '../shared/open-world/worlds/districts'
import type { OpenWorldApi } from './open-world-landscape'

type Bank = Pick<OpenWorldApi, 'w' | 'H' | 'prop'>

// The Blender origin is in the cliff. The pool surface is at (0, 1, 27).
// Sample the rendered terrain under the pool, not the height at the cliff.
// A steep valley can put those two points on opposite sides of a ravine.
export function cascadeSite({ w, H, prop }: Bank, x: number, z: number, width: number, height: number, yaw: number) {
  // At a sheer cut the original bank can be entirely above the road.
  // Search along the stream, then across the valley, within the same sight.
  const dx = Math.sin(yaw), dz = Math.cos(yaw)
  const distance = w.roadNear(x, z).d
  for (const advance of [0, distance * .38, 1.62 * distance, 2 * distance, .61 * distance, 1.39 * distance]) {
    const across = advance > distance
    for (const along of [0, -22, 22, -45, 45]) {
      const cx = x + dx * advance + dz * along, cz = z + dz * advance - dx * along
      if (w.roadNear(cx, cz).d > distance + 36) continue
      const fit = fitBank({ w, H }, cx, cz, width, height, yaw + (across ? Math.PI : 0))
      if (!fit) continue
      for (const k of ['sapins-cirque', 'sapins-falls'] as const)
        prop(k, cx, fit.y, cz, fit.scale, fit.rise, fit.scale, '#ffffff', fit.angle)
      return true
    }
    if (distance > 68) break
  }
  return false
}

function fitBank({ w, H }: Omit<Bank, 'prop'>, x: number, z: number, width: number, height: number, yaw: number) {
  let best: { angle: number, scale: number, rise: number, y: number, score: number } | undefined
  for (const factor of [1, .74, .52, .38]) {
    const scale = width * factor
    // Keep a broad rock shoulder. Avoid stretching the ridge trees into spikes.
    const rise = Math.min(height * factor, scale * 1.65)
    for (const turn of [0, -.48, .48, -.92, .92]) {
      const angle = yaw + turn
      const c = Math.cos(angle), s = Math.sin(angle)
      const px = x + s * 27 * scale, pz = z + c * 27 * scale
      const pool = H(px, pz)
      if (pool < districtWaterAt(w.def, px, pz) + .25) continue
      const fall = H(x, z) - pool
      if (fall < -10 * rise || fall > 23 * rise) continue
      // Check the wings as well as the middle of the cirque. A hairpin
      // can pass behind the spray on a completely different road.
      let relief = 0, safe = true
      for (const side of [-1, 0, 1]) {
        const u = side * scale
        if (w.roadNear(x + c * 51 * u, z - s * 51 * u).d < 7 + (side ? 34 : 43) * scale) {
          safe = false
          break
        }
        for (const depth of [-8, 9]) {
          const y = H(px + c * u * 15 + s * depth * scale, pz - s * u * 15 + c * depth * scale)
          relief = Math.max(relief, Math.abs(y - pool))
        }
      }
      if (!safe || relief > 6 * rise) continue
      const score = relief / rise + .36 * Math.abs(turn) + (1 - factor) * 2.8 + Math.max(0, -fall / rise) * .55
      if (!best || score < best.score) best = { angle, scale, rise, y: pool + .09 - rise, score }
      if (score < .38) break
    }
    if (best && best.score <= 1.5) break
  }
  return best
}
