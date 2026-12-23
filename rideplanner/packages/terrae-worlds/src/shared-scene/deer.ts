import type { CompiledWorld } from '../shared/open-world/world-map'
import { tangentAt, trackAt } from '@terrae/engine/simulation'
export { deerHabitat } from '@terrae/engine/scene-kit'

const clearings = new Set(['alps', 'jura', 'dolomites', 'pyrenees', 'dales', 'atlantic', 'provence'])
export function hasDeer(id: string) {
  return clearings.has(id)
}

export interface DeerSite {
  x: number
  y: number
  z: number
  yaw: number
  road: string
  s: number
  young: boolean
}

/** Try both sides of the road, checking the whole network. Keep the pair
 * inside a single tile so the doe and fawn always stream together. */
export function deerSites(w: CompiledWorld, x0: number, z0: number, size: number,
  ground: (x: number, z: number) => number, occupied: (x: number, z: number) => boolean) {
  const sites: DeerSite[] = []
  if (!hasDeer(w.def.id)) return sites
  const inside = (x: number, z: number) => x > x0 + 5 && x < x0 + size - 5 && z > z0 + 5 && z < z0 + size - 5
  for (const [road, { track }] of w.roads) {
    // Vary spacing along a road without depending on the order of tile loads.
    const seed = track.total * .071
    for (let s = road === 'valley' ? 184 : 218 + 117 * Math.sin(seed); s < track.total - 65;
      s += 1390 + 529 * Math.cos(seed + s * .13)) {
      const p = trackAt(track, s)
      if (!inside(p.x, p.z) || p.y > 1990 || w.def.stops.some(a => Math.hypot(p.x - a.x, p.z - a.z) < 140)) continue
      const [tx, tz] = tangentAt(track, s)
      const side = Math.sin(s * .036) < 0 ? -1 : 1
      for (const offset of [10.5 * side, -12 * side, 16 * side, -18 * side]) {
        const pair: DeerSite[] = []
        for (const young of [false, true]) {
          const along = young ? 3.2 + Math.sin(s) : 0
          const d = offset * (young ? 1.12 : 1)
          const x = p.x - tz * d + tx * along, z = p.z + tx * d + tz * along
          if (!inside(x, z) || w.roadNear(x, z).d < 8 || occupied(x, z)) break
          const y = ground(x, z)
          if (y < (w.def.waterLevel ?? 0) + 1 || Math.abs(y - p.y) > 2.2 ||
            Math.abs(ground(x + .6, z) - ground(x - .6, z)) > .18 ||
            Math.abs(ground(x, z + .6) - ground(x, z - .6)) > .18) break
          const yaw = Math.atan2(-tz, tx) + (young ? Math.PI - .46 : .95) * Math.sign(offset)
          pair.push({ x, y, z, yaw, young, road, s })
        }
        if (pair.length === 2) {
          sites.push(...pair)
          break
        }
      }
    }
  }
  return sites
}
