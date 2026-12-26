import { Color } from 'three'
import { trackAt, tangentAt } from '@terrae/engine/simulation'
import { smoothstep, vnoise } from '@terrae/engine/scene-kit'
import type { CompiledWorld } from '../shared/open-world/world-map'
import type { LivingSite } from '../shared/open-world/living-worlds'
import type { Sight } from './sight-plan'

// Ice never rests on a meadow. Every glacier gets a bed: blue ice out to
// its margin, then a belt of bare grey till before the first grass. On the
// uphill side the tongue runs on into the slope it came from.
interface Tongue {
  road: string
  x: number
  z: number
  /** Heading of the road at the centre */
  dx: number
  dz: number
  /** Metres of ice either way along the road */
  half: number
  /** Where the ice ends on the left and the right of the road. Zero leaves only till. */
  reach: [number, number]
  /** Centre line either side of the site, so the bed follows a bend */
  line: { x: number; z: number; u: number }[]
}

export interface Icefield {
  /** 0 on grass, 1 on solid ice */
  ice: (x: number, z: number) => number
  /** Bare ground: the ice and the till around it */
  bare: (x: number, z: number) => number
  paint: (x: number, z: number, out: Color) => void
  tongues: readonly Tongue[]
}

const STEP = 12
const TILL = 46
const UPHILL = 270
const CELL = 400
const tint = new Color()

export function icefield(w: CompiledWorld, sights: readonly Sight[], living: readonly LivingSite[]): Icefield | null {
  const tongues: Tongue[] = []
  function add(road: string, s: number, half: number, only = 0) {
    const t = w.roads.get(road)?.track
    if (!t) return
    const c = trackAt(t, s)
    const [dx, dz] = tangentAt(t, s)
    const line = []
    for (let u = -half - 90; u <= half + 90; u += STEP) {
      const at = s + u
      if (at < 0 || at > t.total) continue
      const p = trackAt(t, at)
      line.push({ x: p.x, z: p.z, u })
    }
    const rise = (side: number) => {
      const y = w.heightAt(c.x - dz * 170 * side, c.z + dx * 170 * side)
      return y - c.y
    }
    const reach = ([-1, 1] as const).map((side) =>
      only && side !== only ? 0 : 84 + (UPHILL - 84) * smoothstep(8, 48, rise(side)),
    ) as [number, number]
    tongues.push({ road, x: c.x, z: c.z, dx, dz, half, reach, line })
  }
  if (w.def.id === 'patagonia') {
    for (const p of sights) {
      if (p.feature === 'ice') add(p.road, p.s, 112)
      else if (p.feature === 'portal') add(p.road, p.s, 62)
      // Granite stands on one side of the needles, the ice shelf on the other.
      else if (p.feature === 'needles') add(p.road, p.s, 118, -p.side)
    }
  }
  for (const p of living) if (p.monument === 'glacier') add(p.road, p.s, 96)
  if (!tongues.length) return null

  // A terrain vertex asks this several times. Bin the tongues by cell so
  // the rest of the map costs a single lookup.
  const bins = new Map<number, Tongue[]>()
  const key = (i: number, j: number) => i * 65536 + j
  for (const t of tongues) {
    const r = t.half + UPHILL + 130
    for (let i = Math.floor((t.x - r) / CELL); i <= Math.floor((t.x + r) / CELL); i++)
      for (let j = Math.floor((t.z - r) / CELL); j <= Math.floor((t.z + r) / CELL); j++) {
        const list = bins.get(key(i, j))
        if (list) list.push(t)
        else bins.set(key(i, j), [t])
      }
  }

  let lastX = NaN,
    lastZ = NaN,
    ice = 0,
    bare = 0
  function sample(x: number, z: number) {
    if (x === lastX && z === lastZ) return
    lastX = x
    lastZ = z
    ice = bare = 0
    const near = bins.get(key(Math.floor(x / CELL), Math.floor(z / CELL)))
    if (!near) return
    const ragged = 13 * vnoise(x / 31, z / 27) + 5 * vnoise(x / 9, z / 11)
    for (const t of near) {
      let best = Infinity,
        u = 0,
        px = 0,
        pz = 0
      for (const p of t.line) {
        const d = (p.x - x) ** 2 + (p.z - z) ** 2
        if (d < best) {
          best = d
          u = p.u
          px = p.x
          pz = p.z
        }
      }
      const d = Math.sqrt(best)
      const side = (z - pz) * t.dx - (x - px) * t.dz > 0 ? 1 : 0
      const reach = t.reach[side]
      // The tongue narrows toward its source.
      const narrow = Math.max(0, d - 84) * 0.17
      const along = Math.abs(u) + ragged + narrow
      const edge = d + ragged
      const body = 1 - smoothstep(t.half - 8, t.half + 14, along)
      if (reach) ice = Math.max(ice, body * smoothstep(13, 21, edge) * (1 - smoothstep(reach - 12, reach + 8, edge)))
      const out = Math.max(reach, 24)
      bare = Math.max(
        bare,
        (1 - smoothstep(t.half + 18, t.half + 24 + TILL, along)) * (1 - smoothstep(out + 10, out + 16 + TILL, edge)),
      )
    }
    // Other arms of a switchback stay on till instead of cutting through ice.
    if (ice > 0) ice *= smoothstep(9, 17, w.roadNear(x, z).d)
    bare = Math.max(bare, ice)
  }
  return {
    tongues,
    ice(x, z) {
      sample(x, z)
      return ice
    },
    bare(x, z) {
      sample(x, z)
      return bare
    },
    paint(x, z, out) {
      sample(x, z)
      if (!bare) return
      const grit = vnoise(x / 17, z / 21)
      out.lerp(tint.set(grit > 0.1 ? '#8d909c' : '#737785'), bare * 0.96)
      if (!ice) return
      const fold = vnoise(x / 43 + z / 71, z / 38)
      out.lerp(tint.set('#e3f2fb').lerp(shade, smoothstep(-0.1, 0.75, fold + 0.3 * grit)), ice)
    },
  }
}
const shade = new Color('#a9d6ee')
