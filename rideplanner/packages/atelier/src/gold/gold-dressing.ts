import type { GoldInstanceXform } from './gold-cc0'
import {
  GOLD_BUILDINGS,
  GOLD_TRACK_META,
  GOLD_TRACK_X,
  GOLD_TRACK_Y,
  GOLD_TRACK_Z,
  GOLD_TREES,
} from './gold-route-data'

/**
 * Gold V4 set dressing on top of the offline placement manifest: maps the procedural tree, shrub,
 * house and rock slots onto the curated CC0 kit, and adds the living layer the experts asked for
 * (verge ground cover & wildflowers, a cape lighthouse, a hill windmill, a market piazza, villagers
 * and spectators, start & summit flags). Deterministic: the same world every ride.
 */

type HeightFn = (x: number, z: number) => number
export type GoldDressing = Map<string, GoldInstanceXform[]>

function rng(seed: number): () => number {
  let s = seed >>> 0 || 1
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

const STEP = GOLD_TRACK_META.step
const N = GOLD_TRACK_META.n

/** Point, unit tangent and right normal on the ridden track at distance s */
export function goldTrackFrame(s: number): { x: number; y: number; z: number; tx: number; tz: number; rx: number; rz: number } {
  const i = Math.max(0, Math.min(N - 2, Math.floor(s / STEP)))
  const f = Math.max(0, Math.min(1, s / STEP - i))
  const x = GOLD_TRACK_X[i] + (GOLD_TRACK_X[i + 1] - GOLD_TRACK_X[i]) * f
  const y = GOLD_TRACK_Y[i] + (GOLD_TRACK_Y[i + 1] - GOLD_TRACK_Y[i]) * f
  const z = GOLD_TRACK_Z[i] + (GOLD_TRACK_Z[i + 1] - GOLD_TRACK_Z[i]) * f
  let tx = GOLD_TRACK_X[i + 1] - GOLD_TRACK_X[i]
  let tz = GOLD_TRACK_Z[i + 1] - GOLD_TRACK_Z[i]
  const l = Math.hypot(tx, tz) || 1
  tx /= l
  tz /= l
  return { x, y, z, tx, tz, rx: -tz, rz: tx }
}

function nearestRoadDist(x: number, z: number): number {
  let best = Infinity
  for (let i = 0; i < N; i += 3) {
    const d = (GOLD_TRACK_X[i] - x) ** 2 + (GOLD_TRACK_Z[i] - z) ** 2
    if (d < best) best = d
  }
  return Math.sqrt(best)
}

function push(d: GoldDressing, key: string, t: GoldInstanceXform): void {
  const list = d.get(key)
  if (list) list.push(t)
  else d.set(key, [t])
}

const pick = <T,>(r: () => number, arr: readonly T[]): T => arr[Math.min(arr.length - 1, Math.floor(r() * arr.length))]

export function buildGoldDressing(groundY: HeightFn, bridgeS: [number, number]): GoldDressing {
  const d: GoldDressing = new Map()
  const r = rng(20261212)
  const buildingPts = GOLD_BUILDINGS.map(([, x, , z]) => [x, z] as const)
  const nearBuilding = (x: number, z: number, m: number) => buildingPts.some(([bx, bz]) => (bx - x) ** 2 + (bz - z) ** 2 < m * m)

  // 1. Trees & shrubs: procedural slots -> sculpted CC0 species (Mediterranean mix)
  for (let i = 0; i < GOLD_TREES.length; i++) {
    const [m, x, , z, yaw, sc] = GOLD_TREES[i]
    const y = groundY(x, z) - 0.15
    if (m === 'tree_cypress') push(d, 'pine_d', { x, y, z, yaw, s: sc * 0.95 })
    else if (m === 'tree_pine_coastal') push(d, r() < 0.55 ? 'umbrella_pine' : pick(r, ['pine_a', 'pine_b', 'pine_c']), { x, y, z, yaw, s: sc * 0.95 })
    else if (m === 'shrub_wild') push(d, pick(r, ['bush_lush', 'bush_flowers', 'bush_lush', 'hedge']), { x, y: y + 0.05, z, yaw, s: sc * 1.1 })
    else push(d, pick(r, ['tree_a', 'tree_b', 'tree_c', 'tree_d', 'tree_e']), { x, y, z, yaw, s: sc * 0.92 })
  }

  // 2. Village houses & church -> CC0 terracotta-roof kit
  for (const [m, x, y, z, yaw, sc] of GOLD_BUILDINGS) {
    if (m === 'church_belltower') push(d, 'church', { x, y: Math.max(y, groundY(x, z) - 0.4), z, yaw, s: 1 })
    else if (m === 'house_a' || m === 'house_b' || m === 'house_tower') {
      const key = m === 'house_tower' ? (r() < 0.6 ? 'tower_house' : 'house_e') : pick(r, ['house_a', 'house_b', 'house_c', 'house_d', 'house_f'])
      push(d, key, { x, y: Math.max(y, groundY(x, z) - 0.45), z, yaw: yaw + Math.PI, s: sc })
    }
  }

  // 3. Verge ground cover & wildflowers hugging the 0-15 m cycling corridor (never on the asphalt)
  const cover: Array<[string, number]> = [
    ['grass_clump', 34], ['grass_wispy', 14], ['lavender', 18], ['agave_a', 6], ['agave_b', 5],
    ['flowers_pink', 8], ['flowers_yellow', 4], ['fern', 7], ['grass_tall', 9],
  ]
  const coverTotal = cover.reduce((a, [, w]) => a + w, 0)
  const coverKey = () => {
    let t = r() * coverTotal
    for (const [k, w] of cover) {
      t -= w
      if (t <= 0) return k
    }
    return 'grass_clump'
  }
  for (let s = 6; s < GOLD_TRACK_META.total - 4; s += 2.9) {
    if (s > bridgeS[0] - 6 && s < bridgeS[1] + 6) continue
    const f = goldTrackFrame(s)
    for (const side of [-1, 1]) {
      if (r() < 0.18) continue
      const lat = 5.6 + Math.pow(r(), 1.6) * 11
      const x = f.x + f.rx * side * lat + (r() - 0.5) * 2
      const z = f.z + f.rz * side * lat + (r() - 0.5) * 2
      const gy = groundY(x, z)
      if (gy < 1.0 || Math.abs(gy - f.y) > 5 || nearBuilding(x, z, 6.5)) continue
      if (nearestRoadDist(x, z) < 5.4) continue
      push(d, coverKey(), { x, y: gy - 0.04, z, yaw: r() * Math.PI * 2, s: 0.8 + r() * 0.55 })
    }
  }

  // 4. Mossy rocks scattered as natural clusters on the open hillsides
  for (let k = 0; k < 70; k++) {
    const s = 60 + r() * (GOLD_TRACK_META.total - 120)
    const f = goldTrackFrame(s)
    const side = r() < 0.5 ? -1 : 1
    const lat = 12 + r() * 50
    const cx = f.x + f.rx * side * lat
    const cz = f.z + f.rz * side * lat
    const n = 1 + Math.floor(r() * 3)
    for (let j = 0; j < n; j++) {
      const x = cx + (r() - 0.5) * 6
      const z = cz + (r() - 0.5) * 6
      const gy = groundY(x, z)
      if (gy < 1.2 || nearBuilding(x, z, 8) || nearestRoadDist(x, z) < 8) continue
      push(d, pick(r, ['rock_moss_a', 'rock_moss_b', 'rock_moss_c', 'rock_moss_d']), { x, y: gy - 0.35, z, yaw: r() * 6.28, s: 0.7 + r() * 0.8 })
    }
  }

  // 5. Landmark magnets visible across chapters: cape lighthouse & hill windmill
  const lhX = 772
  const lhZ = 228
  push(d, 'watchtower_a', { x: lhX, y: groundY(lhX, lhZ) - 0.6, z: lhZ, yaw: 2.1, s: 1 })
  const village = goldTrackFrame(1500)
  const wmX = village.x - village.rx * 58
  const wmZ = village.z - village.rz * 58
  push(d, 'windmill', { x: wmX, y: groundY(wmX, wmZ) - 0.3, z: wmZ, yaw: 0.6, s: 1 })

  // 6. Market piazza beside the church & café (s ~ 2050): stalls, well, barrels, cart, benches
  const pz = goldTrackFrame(2050)
  const seaward = (dist: number, along: number): [number, number] => [pz.x - pz.rx * dist + pz.tx * along, pz.z - pz.rz * dist + pz.tz * along]
  const yawFace = Math.atan2(pz.rx, pz.rz)
  const piazza: Array<[string, number, number, number]> = [
    ['market_stand_a', 9.5, -14, 0], ['market_stand_b', 9.5, -7, 0], ['market_stand_a', 9.5, 16, 0],
    ['well', 15, 4, 0], ['barrel', 8.2, -10.5, 0], ['barrel', 8.6, -10, 0.4], ['cart', 11, 22, 0.5],
    ['bench', 7.2, 6, 0], ['bench', 7.2, 10, 0], ['flag', 6.6, -20, 0], ['flag', 6.6, 26, 0],
  ]
  for (const [k, dist, along, dyaw] of piazza) {
    const [x, z] = seaward(dist, along)
    push(d, k, { x, y: groundY(x, z) - 0.05, z, yaw: yawFace + dyaw, s: 1 })
  }

  // 7. Villagers & spectators (start gate, piazza, climb hairpin, summit) facing the road
  const crowds: Array<[number, number, number]> = [
    [12, 6.4, 5], [20, -6.4, 4], [2010, -7, 6], [2090, -7.2, 5], [2060, 7.4, 3], [2900, 6.8, 6], [3790, 6.6, 7], [3840, -6.8, 5],
  ]
  const people = ['person_a', 'person_b', 'person_c', 'person_d', 'person_e', 'person_f', 'person_g']
  for (const [s, lat, n] of crowds) {
    const f = goldTrackFrame(Math.min(GOLD_TRACK_META.total - 2, s))
    for (let j = 0; j < n; j++) {
      const along = (j - n / 2) * 1.35 + (r() - 0.5) * 0.6
      const l = lat + Math.sign(lat) * (r() * 1.4)
      const x = f.x + f.rx * l + f.tx * along
      const z = f.z + f.rz * l + f.tz * along
      const face = Math.atan2(-f.rx * Math.sign(lat), -f.rz * Math.sign(lat))
      push(d, pick(r, people), { x, y: groundY(x, z) + 0.02, z, yaw: face + (r() - 0.5) * 0.7, s: 0.95 + r() * 0.1 })
    }
  }

  // 8. Start & summit flags framing the road
  for (const s of [4, 3866]) {
    const f = goldTrackFrame(s)
    for (const side of [-1, 1]) {
      const x = f.x + f.rx * side * 5.7
      const z = f.z + f.rz * side * 5.7
      push(d, 'flag', { x, y: groundY(x, z), z, yaw: Math.atan2(f.tx, f.tz), s: 1 })
    }
  }

  return d
}

/** Every CC0 kit the dressing can use (load list) */
export const GOLD_DRESSING_KITS = [
  'tree_a', 'tree_b', 'tree_c', 'tree_d', 'tree_e', 'pine_a', 'pine_b', 'pine_c', 'pine_d', 'umbrella_pine',
  'bush_lush', 'bush_flowers', 'hedge', 'grass_clump', 'grass_wispy', 'grass_tall', 'lavender', 'agave_a', 'agave_b',
  'flowers_pink', 'flowers_yellow', 'fern', 'rock_moss_a', 'rock_moss_b', 'rock_moss_c', 'rock_moss_d',
  'house_a', 'house_b', 'house_d', 'house_e', 'house_f', 'church',
  'watchtower_a', 'windmill', 'market_stand_a', 'market_stand_b', 'well', 'barrel', 'cart', 'bench', 'flag',
  'person_a', 'person_b', 'person_c', 'person_d', 'person_e', 'person_f', 'person_g', 'sailboat',
] as const
