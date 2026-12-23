import type { AtelierTrack, AtelierRoadQuery } from '../types'

// The same shelf for the road mesh, terrain and building/foliage clearance.
// Leave the ridden track, minimap, classification and trainer unchanged.
export function finishRoad(track: AtelierTrack, query: (x: number, z: number) => AtelierRoadQuery) {
  const { x, y, z, total } = track
  const i = track.n - 1
  const len = Math.hypot(x[i] - x[i-2], z[i] - z[i-2]) || 1
  const tx = (x[i] - x[i-2]) / len
  const tz = (z[i] - z[i-2]) / len
  const grade = (y[i] - y[i-2]) / len
  const height = (d: number) => y[i] + grade * 24 * (1 - Math.exp(-d / 24)) + 3.8 * (1 - Math.cos(d / 32))
  // Stop before crossing an earlier leg or re-entering a circuit.
  let length = 0
  for (let d = 4; d <= 200; d += 4) {
    const near = query(x[i] + tx*d, z[i] + tz*d)
    if (near.s < total - 20 && near.dist < 14) break
    length = d
  }
  const finishFrames = []
  for (let d = 4; d <= length; d += 4) {
    finishFrames.push({ s: total + d, x: x[i] + tx*d, z: z[i] + tz*d, y: height(d), tx, tz, rx: -tz, rz: tx })
  }
  const nearestRoad = (px: number, pz: number) => {
    const hit = query(px, pz)
    const dx = px - x[i]
    const dz = pz - z[i]
    const forward = dx * tx + dz * tz
    if (!length || forward <= 0 || forward > length + 55) return hit
    const d = Math.min(forward, length)
    const side = dz * tx - dx * tz
    const dist = Math.hypot(side, forward - d)
    if (dist >= hit.dist || dist > 55) return hit
    return { s: total, roadY: height(d), signedSide: side, dist }
  }
  return { nearestRoad, finishFrames }
}
