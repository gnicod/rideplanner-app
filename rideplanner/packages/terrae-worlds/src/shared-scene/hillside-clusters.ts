import type { CompiledWorld } from '../shared/open-world/world-map'
import { districtStation, districtWaterAt } from '../shared/open-world/worlds/districts'
import { tangentAt } from '@terrae/engine/simulation'
import { inTorrent } from './alpine-stream'
import { inBeck } from './yorkshire-beck'
import { seeded } from '@terrae/engine/scene-kit'
import type { OpenWorldApi } from './open-world-landscape'
import { groundProfile } from './regional-ground'

interface Station {
  x: number
  z: number
  dx: number
  dz: number
  seed: number
}

// Only natural rocky country receives outcrops. Bound the work on a
// hairpin by selecting one station per 90 m square before streaming.
export function hillsideClusters(w: CompiledWorld, tileSize: number) {
  const id = w.def.id
  const profile = groundProfile(id)
  if (!profile || ['terrace', 'vine', 'agave', 'snow', 'dune', 'pasture'].includes(profile.pattern)) return
  const { pattern, colours } = profile
  const tiles = new Map<string, Station[]>()
  const cells = new Set<number>()
  const key = (x: number, z: number) => Math.floor(x / tileSize) + ',' + Math.floor(z / tileSize)
  const volcanic = pattern === 'basalt' || pattern === 'lava'
  const desert = pattern === 'sandstone'
  const rocky = volcanic || desert || pattern === 'steppe' || pattern === 'icefield' || pattern === 'karst'
  for (const road of w.roads.values()) {
    const { def, track: t } = road
    const skip = id === 'norway' && def.id === 'balcony' ? districtStation(road) : -500
    for (let i = 4; i < t.n - 4; i += 4) {
      const x = t.x[i],
        z = t.z[i]
      if (
        Math.abs(t.s[i] - skip) < 140 ||
        (def.bridge && Math.abs(t.s[i] - def.bridge.span) < def.bridge.halfSpan + 30)
      )
        continue
      const cell = Math.floor(x / 90) * 65536 + Math.floor(z / 90)
      if (cells.has(cell)) continue
      cells.add(cell)
      const bin = key(x, z)
      let slots = tiles.get(bin)
      if (!slots) tiles.set(bin, (slots = []))
      const [dx, dz] = tangentAt(t, t.s[i])
      slots.push({ x, z, dx, dz, seed: cell * 17 + i * 61 + 851 })
    }
  }

  return (x0: number, z0: number, api: OpenWorldApi, blocked: (x: number, z: number) => boolean) => {
    const slots = tiles.get(key(x0, z0))
    if (!slots) return
    const { H, prop } = api
    for (const slot of slots) {
      const { x, z, dx, dz } = slot
      const random = seeded(slot.seed)
      const lateral = (random() < 0.5 ? 1 : -1) * (12 + random() * 54)
      const u = x - dz * lateral,
        v = z + dx * lateral
      const tilt = (H(u + 4, v) - H(u - 4, v)) * 0.125,
        lean = (H(u, v + 4) - H(u, v - 4)) * 0.125
      const slope = Math.hypot(tilt, lean)
      if (slope > 1.3 || (slope < 0.13 && !rocky && id !== 'rockies')) continue
      const along = slope > 0.1 ? Math.atan2(tilt, lean) : random() * Math.PI
      const size = Math.min(Math.abs(lateral) * 0.12, 1.3 + random() * 2.2)
      const count = 3 + Math.floor(random() * 4)
      for (let j = 0; j < count; j++) {
        const d = (j - (count - 1) * 0.5) * size * 1.63
        const a = u + Math.cos(along) * d + random() * size
        const b = v - Math.sin(along) * d + random() * size
        const s = (1 - (0.62 * j) / count) * size * (0.82 + 0.34 * random())
        const radius = 1.38 * s
        const h = H(a, b)
        if (w.roadNear(a, b).d < 6.2 + radius || blocked(a, b)) continue
        if (h < districtWaterAt(w.def, a, b) + 0.6 + radius * slope) continue
        if ((id === 'alps' && inTorrent(a, b)) || (id === 'dales' && inBeck(a, b))) continue
        const ink = volcanic || j % 3 === 0 ? colours[2] : colours[3]
        prop(
          'rock-shelf',
          a,
          h - 0.22 * s,
          b,
          1.25 * s,
          s * (0.88 + Math.min(slope, 0.84)),
          s,
          ink,
          along + random() * 0.47,
        )
      }
    }
  }
}
