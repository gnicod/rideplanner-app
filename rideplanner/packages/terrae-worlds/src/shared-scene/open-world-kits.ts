import { groundColour } from './ground-colour'
// Biome kits for the open worlds: how a world's ground is painted, what grows and stands on it, how its set pieces
// (villages, landmarks, hero landforms) are built, and the painted ranges on its horizon.
import * as THREE from 'three'
import { COVE_M, coveLookout, inFairway, vineReserve } from './catalan-coast'
import { COUNTRY_KITS } from './open-world-countryside'
import { HIGHLAND_KITS } from './highland-kits'
import { CROSSING_KITS } from './crossing-kit'
import { HORIZON_KITS } from './horizon-kit'
import { LATITUDE_KITS } from './latitude-kit'
import { JOURNEY_KITS } from './journey-kit'
import type { CompiledWorld, PlaceDef } from '../shared/open-world/world-map'
import { BREAKWATER, FARO, HARBOUR as TOWN, TALUS_FOOT, cliffCoast, coastBase, coastZ, fbm, quayZ, rimZ } from '../shared/open-world/worlds/catalunya'
import { STEP_M } from '../shared/open-world/world-map'
import { hills, peak, ridges, type BackdropLayer } from './painted-backdrop'
import type { OpenWorldApi } from './open-world-landscape'
import type { WaterColour } from '@terrae/engine/simulation'

export interface WorldKit {
  tarmac: string
  sea: boolean
  /** Ground colour at a point (slope = |gradient|) */
  ground: (x: number, z: number, y: number, slope: number, w: CompiledWorld, out: THREE.Color) => void
  /** Dress a square tile of the map */
  scatter: (x0: number, z0: number, size: number, api: OpenWorldApi) => void
  /** Build a set piece */
  place: (p: PlaceDef, api: OpenWorldApi) => void
  backdrop?: BackdropLayer[]
  backdropBase?: number
  /** Bound the main water grid to the basin to keep shallow colours close to shore. */
  lakeBounds?: { x0: number; z0: number; x1: number; z1: number }
  /** Boxes of fine water (harbours, coves): x0 z0 x1 z1 */
  fineWater?: { x0: number; z0: number; x1: number; z1: number }[]
  /** The water's colour class (water-palette.ts) */
  waterClass?: WaterColour
}

const tmp = new THREE.Color()
const mix = (out: THREE.Color, a: string, b: string, t: number) => out.copy(groundColour(a)).lerp(groundColour(b), Math.max(0, Math.min(1, t)))
const sm = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const cellHash = (i: number, j: number) => {
  const v = Math.sin(i * 91.7 + j * 47.3) * 15731.743
  return v - Math.floor(v)
}

// --- Catalunya -------------------------------------------------------------------------------------------------------
const FIELDS = ['#cdb465', '#9fb352', '#ddc888', '#88a348', '#bfa85c', '#a9b860']
/** The farming plain between the coast hills and the cingles */
const onPlain = (z: number, y: number) => z < -2350 && z > -3900 && y < 290

/** Inside the harbour town (its houses, not woods) */
const inTown = (x: number, z: number) => x > TOWN.from - 40 && x < TOWN.to + 40 && z > quayZ(x) - 330 && z < quayZ(x) + 5

const catalan: WorldKit = {
  tarmac: '#64606a',
  sea: true,
  waterClass: 'med-turquoise',
  ground(x, z, y, slope, w, out) {
    const b = fbm(x / 260, z / 260, 3)
    const e = rimZ(x) - z
    if (y < 2.5 && slope < 0.5) {
      out.copy(groundColour('#e4d1a0'))
      return
    }
    // Pine hills: deep umbrella-pine green, warm dry clearings
    mix(out, '#4f7337', '#8b8f4c', sm(0.5, 0.75, b))
    if (y < 40) out.lerp(groundColour('#a59a62'), sm(0.4, 0.9, slope) * 0.6)
    // The plain: a patchwork of fields, rotated cells of 140 x 90 m
    if (onPlain(z, y)) {
      const c = Math.cos(0.35)
      const s = Math.sin(0.35)
      const u = (x * c + z * s) / 140
      const v = (-x * s + z * c) / 90
      const f = FIELDS[Math.floor(cellHash(Math.floor(u), Math.floor(v)) * FIELDS.length)]
      const edge = Math.min(u - Math.floor(u), 1 - (u - Math.floor(u)), v - Math.floor(v), 1 - (v - Math.floor(v)))
      tmp.copy(groundColour(f))
      if (edge < 0.04) tmp.multiplyScalar(0.8)
      out.lerp(tmp, sm(-2350, -2600, z) * sm(290, 250, y))
    }
    // The talus under the cingles: red marl through the oak woods
    if (e < 0 && e > -560) out.lerp(groundColour(b > 0.55 ? '#c4825c' : '#506f35'), sm(-560, -260, e) * 0.85)
    // The plateau: a dry meadow with dark woods
    if (e > 25) mix(out, '#97a056', '#4a6a35', sm(0.52, 0.6, fbm(x / 500, z / 500, 3)))
    // Steep faces: pale limestone on the cingles, ochre on the sea cliffs
    const rock = e > -60 && e < 60 ? '#e0cfac' : '#d4ab7a'
    out.lerp(groundColour(rock), z > -2300 ? sm(0.42, 0.85, slope) : sm(0.75, 1.3, slope))
    // The Garraf: pale limestone cliffs banded with ochre, garrigue and pines on top
    const wc = cliffCoast(x)
    if (wc > 0 && z > -2300) {
      const band = (y / 9 + fbm(x / 70, z / 70, 2) * 0.8) % 1
      const lime = band < 0.22 ? '#dba667' : band < 0.3 ? '#e8c995' : '#ece3d2'
      out.lerp(groundColour(lime), sm(0.5, 0.95, slope) * wc)
    }
    if (vineReserve(x, z)) {
      const parcel = cellHash(Math.floor((x + z * .16) / 92), Math.floor(z / 143))
      out.lerp(groundColour(parcel > .5 ? '#a48659' : '#8b854c'), .37 + b * .23)
    }
    // The town's ground: warm dust and garden green between the houses
    if (inTown(x, z)) out.lerp(groundColour(b > 0.5 ? '#d8c39c' : '#9aa25a'), 0.75)
    // Roadsides: dusty verge
    const r = w.roadNear(x, z)
    if (r.d < 11) out.lerp(groundColour('#b8a77a'), sm(11, 6, r.d) * 0.6)
  },
  scatter(x0, z0, size, { prop, rand, H, w }) {
    const n = 430
    for (let i = 0; i < n; i++) {
      const x = x0 + rand() * size
      const z = z0 + rand() * size
      const y = H(x, z)
      if (y < 3) continue
      const road = w.roadNear(x, z)
      if (road.d < 8) continue
      if (inTown(x, z) || vineReserve(x, z) && road.d < 57) continue
      const slope = Math.hypot(H(x + 4, z) - y, H(x, z + 4) - y) / 4
      const e = rimZ(x) - z
      const b = fbm(x / 260, z / 260, 3)
      const k = 0.8 + rand() * 0.5
      const yaw = rand() * 6.3
      if (slope > 1.1) {
        if (rand() < 0.15) prop('boulder', x, y - 2, z, 3 + rand() * 5, 2 + rand() * 4, 3 + rand() * 5, '#d4bf98', yaw)
        continue
      }
      if (e > 25) {
        // Plateau: oak and pine woods in patches, shrubs on the meadow
        if (fbm(x / 500, z / 500, 3) > 0.55) prop(rand() < 0.5 ? 'holm-oak' : 'fir', x, y - 0.3, z, k, k, k, rand() < 0.5 ? '#3f6530' : '#4c7236', yaw)
        else if (rand() < 0.12) prop('garrigue', x, y - 0.1, z, k, k, k, '#8f9550', yaw)
        continue
      }
      if (e > -650) {
        // The wooded talus under the wall
        if (rand() < 0.8) prop('holm-oak', x, y - 0.3, z, k * 1.1, k * 1.1, k * 1.1, rand() < 0.5 ? '#3d6230' : '#557838', yaw)
        continue
      }
      if (onPlain(z, y)) {
        // Fields: olive orchards in some cells, a lone oak, cypress pairs by the lanes
        const c = Math.cos(0.35)
        const s = Math.sin(0.35)
        const u = (x * c + z * s) / 140
        const v = (-x * s + z * c) / 90
        const h = cellHash(Math.floor(u), Math.floor(v))
        if (h < 0.18) {
          // Snap onto orchard rows
          const fu = Math.floor(u) + (Math.round((u - Math.floor(u)) * 10) / 10)
          const fv = Math.floor(v) + (Math.round((v - Math.floor(v)) * 7) / 7)
          const ox = fu * 140 * c - fv * 90 * s
          const oz = fu * 140 * s + fv * 90 * c
          if (rand() < 0.5 && w.roadNear(ox, oz).d > 11) prop('olive', ox, H(ox, oz) - 0.2, oz, 0.8, 0.8, 0.8, '#7d8f58', yaw)
        } else if (rand() < 0.012) prop('broadleaf', x, y - 0.3, z, k, k, k, '#5d7f3a', yaw)
        else if (road.d < 20 && rand() < 0.05) prop('cypress', x, y - 0.3, z, k, k * 1.2, k, '#3b5a32', yaw)
        continue
      }
      // Coastal hills: umbrella pines, holm oaks, garrigue in the clearings; pale ochre rock breaking through the slopes
      if (slope > 0.4 && rand() < 0.05) {
        const r = 4 + rand() * 7
        prop('crag', x, y - r * 0.45, z, r * 1.3, r, r * 1.2, ['#dcb889', '#d2a676', '#e3c79d'][Math.floor(rand() * 3)], yaw)
        continue
      }
      const nearPort = x > 400 && x < 3400 && z > quayZ(Math.min(2350, Math.max(960, x))) - 1500
      if (b < (nearPort ? 0.72 : 0.55) || rand() < 0.15) {
        const pine = rand() < 0.65
        prop(pine ? 'parasol' : 'holm-oak', x, y - 0.3, z, k, k, k, pine ? (rand() < 0.5 ? '#6f9434' : '#86a83e') : '#5a7f36', yaw)
      } else if (rand() < 0.45) prop('garrigue', x, y - 0.1, z, k, k, k, '#9a9456', yaw)
    }
  },
  place(p, api) {
    const { prop, rand, H, w } = api
    const n = (p.n as number) ?? 20
    const r = (p.r as number) ?? 200
    if (p.kind === 'port') {
      port(p, api)
    } else if (p.kind === 'cliffroad') {
      cliffRoad(p, api)
      coveLookout(api)
    } else if (p.kind === 'monastery') {
      const y = H(p.x, p.z)
      prop('monastery', p.x, y - 1.5, p.z, 1.3, 1.3, 1.3, '#ffffff', Math.PI + 0.3)
      for (let i = 0; i < 14; i++) {
        const a = rand() * 6.3
        const d = 28 + rand() * 30
        const x = p.x + Math.cos(a) * d
        const z = p.z + Math.sin(a) * d
        prop('cypress', x, H(x, z) - 0.3, z, 1, 1.4 + rand() * 0.4, 1, '#3a5a30', 0)
      }
    } else if (p.kind === 'sails') {
      for (let i = 0; i < n; i++) {
        const x = p.x + (rand() - 0.5) * 2 * r
        const z = p.z + (rand() - 0.5) * r
        if (H(x, z) > -3) continue
        prop('sailboat', x, -0.3, z, 1.2, 1.2, 1.2, '#ffffff', rand() * 6.3)
      }
    } else if (p.kind === 'village') {
      const coast = p.style === 'coast'
      const wall = coast ? ['#f3ece0', '#efe4cf', '#e9d9bd'] : ['#d9c29c', '#cdb38b', '#e0cdaa']
      let placed = 0
      for (let i = 0; i < n * 4 && placed < n; i++) {
        const a = rand() * 6.3
        const d = Math.sqrt(rand()) * r
        const x = p.x + Math.cos(a) * d
        const z = p.z + Math.sin(a) * d
        const y = H(x, z)
        if (y < 2 || w.roadNear(x, z).d < 9) continue
        const slope = Math.hypot(H(x + 6, z) - y, H(x, z + 6) - y) / 6
        if (slope > 0.6) continue
        const k = 0.9 + rand() * 0.5
        prop('house', x, y - 1.2, z, k, k * (0.9 + rand() * 0.6), k, wall[Math.floor(rand() * wall.length)], Math.round(rand() * 4) * (Math.PI / 2) + (rand() - 0.5) * 0.2)
        placed++
      }
      const yc = H(p.x, p.z)
      if (yc > 2) prop('tower', p.x, yc - 1.5, p.z, 1.4, 1.5, 1.4, coast ? '#e8dcc4' : '#cdb48e', rand() * 6)
      for (let i = 0; i < 8; i++) {
        const a = rand() * 6.3
        const x = p.x + Math.cos(a) * (r + 20)
        const z = p.z + Math.sin(a) * (r + 20)
        const y = H(x, z)
        if (y > 2 && w.roadNear(x, z).d > 7) prop('cypress', x, y - 0.3, z, 1, 1.3, 1, '#3b5a32', 0)
      }
    } else if (p.kind === 'keep') {
      prop('tower', p.x, H(p.x, p.z) - 2, p.z, 2.2, 2.6, 2.2, '#cfb48c', 0.4)
    } else if (p.kind === 'lighthouse') {
      prop('beacon', p.x, H(p.x, p.z) - 0.5, p.z, 1.6, 1.6, 1.6, '#ffffff', 0)
    } else if (p.kind === 'boats') {
      for (let i = 0; i < n; i++) {
        const a = rand() * 6.3
        const d = Math.sqrt(rand()) * r
        const x = p.x + Math.cos(a) * d
        const z = p.z + Math.sin(a) * d
        if (H(x, z) > -1.5) continue
        prop('boat', x, 0, z, 1, 1, 1, '#ffffff', rand() * 6.3)
      }
    } else if (p.kind === 'cingles') {
      // The limestone wall along its rim: hero pieces every 480 m, their face to the plain (+z)
      const line = p.line as [number, number][]
      let acc = 0
      for (let i = 1; i < line.length; i++) {
        const [ax, az] = line[i - 1]
        const [bx, bz] = line[i]
        const seg = Math.hypot(bx - ax, bz - az)
        acc += seg
        if (acc < 480 && i < line.length - 1) continue
        acc = 0
        const yaw = Math.atan2(-(bz - az), bx - ax) + Math.PI
        // Seated on the talus foot, 170 m out; stretched so its rim meets the plateau behind
        const x = bx
        const z = bz + 3
        const base = Math.min(H(x, z + 170), TALUS_FOOT) - 6
        const top = H(x, z - 70)
        const k = 1.05 + rand() * 0.12
        prop('cingles', x, base, z, k, (top - base) / 190, k, '#ffffff', yaw + (rand() - 0.5) * 0.06)
      }
    } else if (p.kind === 'towers') {
      const k = (p.k as number) ?? 1
      prop('towers', p.x, H(p.x, p.z) - 30, p.z, k, k, k, '#ffffff', rand() * 6.3)
    }
  },
  fineWater: [{ x0: 880, z0: 840, x1: 2960, z1: 1720 }, { x0: -3000, z0: 700, x1: -2000, z1: 1500 }],
  backdrop: [
    // The Pyrenees to the north, snow on the tops; the Cap de Creus' blue ridges ahead along the coast (the concept frame's
    // far mountains); the Montseny's hills closer in; the islets off the bay (all inside the 30 km sky)
    { r: 27000, colour: '#8d9fbb', haze: 0.5, height: (a) => ridges(a, 1900, 1400, 6, 3) + peak(a, -1.75, 0.22, 700), snow: 2700, arc: [-Math.PI / 2 - 1.5, -Math.PI / 2 + 1.3] },
    { r: 11000, colour: '#5f86b8', haze: 0.22, height: (a) => (ridges(a, 820, 880, 14, 7) + peak(a, -0.35, 0.3, 450)) * sm(0.75, 0.15, a) * sm(-1.4, -1.15, a), arc: [-1.4, 0.75], foot: 300 },
    { r: 19000, colour: '#71876a', haze: 0.42, height: (a) => hills(a, 650, 650, 8, 11) + peak(a, -2.3, 0.2, 700), arc: [-Math.PI + 0.05, -1.3] },
    { r: 9000, colour: '#a39778', haze: 0.35, height: (a) => peak(a, 1.95, 0.025, 90, 0.7) + peak(a, 2.02, 0.012, 50, 0.7), arc: [1.9, 2.06], foot: 60 },
  ],
}


// --- The cliff road (the concept frame 'med-coast'): the rock cut on the hill side, a dry-stone parapet over the drop, pines
// leaning out from the bank, shrubs on the verge
function cliffRoad(p: PlaceDef, { prop, rand, w }: OpenWorldApi) {
  const t = w.roads.get(p.road as string)!.track
  const from = p.from as number
  const to = p.to as number
  // Break up the shadowed faces with pale outcrops and clustered pine silhouettes.
  for (let x = from; x < -3400; x += 16 + rand() * 15) {
    const edge = coastZ(x)
    const width = edge - coastBase(x)
    const y = w.heightAt(x, edge - 10)
    if (y < 0 || w.roadNear(x, edge - 10).d < 14) continue
    const r = 8 + rand() * 6
    prop('crag', x, -4, edge - 8, r, Math.min(41, y + 10), r, rand() < 0.5 ? '#ddac6f' : '#f1d8ac', rand() * 6)
    if (width < 45) continue
    for (let j = 0; j < 5; j++) {
      const px = x + rand() * 20
      const pz = edge - 22 - rand() * (width - 22)
      const h = w.heightAt(px, pz)
      if (h < 13 || w.roadNear(px, pz).d < 14) continue
      const k = 1 + rand()
      prop('parasol', px, h - 2, pz, k, k, k, '#718733', rand() * 6)
    }
  }
  let lastCut = -1e9
  let lastWall = -1e9
  let lastPine = -1e9
  for (let i = 2; i < t.n - 2; i++) {
    if (t.x[i] < from || t.x[i] > to) continue
    const l = Math.hypot(t.x[i + 2] - t.x[i - 2], t.z[i + 2] - t.z[i - 2]) || 1
    const tx = (t.x[i + 2] - t.x[i - 2]) / l
    const tz = (t.z[i + 2] - t.z[i - 2]) / l
    // The sea stays south of this eastbound road, even over rocky spurs.
    const lx = -tz
    const lz = tx
    const nx = lx
    const nz = lz
    const x = t.x[i]
    const z = t.z[i]
    const y = t.y[i]
    const s = t.s[i]
    // The model's front (+Y in Blender, -Z here) to the sea
    const toSea = Math.atan2(-nx, -nz)
    const raw = w.def.terrain
    if (s - lastWall >= 7.8) {
      if (Math.abs(s - COVE_M) > 7) prop('coast-parapet', x + nx * 4.81, y - 0.1, z + nz * 4.81, 0.86, 1, 1, '#ffffff', toSea, -Math.atan2(t.y[i + 1] - t.y[i - 1], 2 * STEP_M))
      lastWall = s
      if (Math.abs(s - COVE_M) < 14) continue
      // Shrubs on the strip between the parapet and the drop, now and then a pine leaning over the sea
      for (let k = 0; k < 2; k++) {
        const o = 6 + rand() * 9
        const sx = x + nx * o + tx * (rand() - 0.5) * 9
        const sz = z + nz * o + tz * (rand() - 0.5) * 9
        const sy = w.heightAt(sx, sz)
        if (sy > y - 12 && w.roadNear(sx, sz).d > 6.4) prop('garrigue', sx, Math.min(sy, y) - 0.4, sz, 0.9 + rand() * 0.6, 0.8 + rand() * 0.5, 0.9 + rand() * 0.6, '#6f9442', rand() * 6)
      }
    }
    const bank = raw(x - nx * 16, z - nz * 16) - y
    if (s - lastCut >= 15 && bank > 3 && rand() > 0.19) {
      const k = Math.max(0.27, Math.min(0.94, (bank + 2) / 18)) * (0.5 + rand() * 0.58)
      prop('rockcut', x - nx * 6.2, y - 0.6, z - nz * 6.2, 1.04, k, 0.8 + rand() * 0.4, '#ffffff', toSea + (rand() - 0.5) * 0.12)
      lastCut = s
      if (s - lastPine > 48 && rand() < 0.48) {
        const kp = 1.16 + rand() * 0.6
        const px = x - nx * 6.7
        const pz = z - nz * 6.7
        prop('parasol', px, y + k * 4, pz, kp, kp, kp, '#809432', Math.atan2(-nz, nx), -0.31)
        lastPine = s
      }
    }
    if (rand() < 0.08) {
      const o = 5.26 + rand() * .75
      prop('garrigue', x - nx * o, y - 0.2, z - nz * o, 0.6, 0.6, 0.6, '#7b9a46', rand() * 6)
    }
  }
}

// --- The harbour town (the concept frame 'default'): a row of white houses on a paved front, pines leaning over the
// road, the stone sea wall on the water side, the llaüts moored in the turquoise bay, the breakwater and the lighthouse
const WALLS = ['#fbf8f1', '#f7f1e4', '#fffdf8', '#f4ecdc', '#f9f3e8', '#efdcbc', '#f3e6cc']
const HOUSES = ['casa', 'casa-blue', 'casa', 'casa-red', 'casa-tall', 'casa', 'casa-blue'] as const
const HOUSE_W: Record<string, number> = { casa: 9, 'casa-blue': 9, 'casa-red': 8, 'casa-tall': 8.5 }
function port(p: PlaceDef, { prop, rand, H, w }: OpenWorldApi) {
  const t = w.roads.get(p.road as string)!.track
  const from = p.from as number
  const to = p.to as number
  const frame = (i: number) => {
    const a = Math.max(0, i - 2)
    const b = Math.min(t.n - 1, i + 2)
    const l = Math.hypot(t.x[b] - t.x[a], t.z[b] - t.z[a]) || 1
    const tx = (t.x[b] - t.x[a]) / l
    const tz = (t.z[b] - t.z[a]) / l
    // n: to the sea (right of travel, eastbound); yaw: a model's front (+Y in Blender, -Z here) turned to the sea
    return { x: t.x[i], z: t.z[i], y: t.y[i], tx, tz, nx: -tz, nz: tx, yaw: Math.atan2(tz, -tx), along: Math.atan2(-tz, tx), pitch: Math.atan2(t.y[b] - t.y[a], l) }
  }
  const i0 = t.x.findIndex((x) => x >= from)
  let i1 = i0
  while (i1 < t.n - 1 && t.x[i1] < to) i1++
  // The sea wall, every 10 m, and its lamps
  for (let i = i0; i < i1; i += 2) {
    const f = frame(i)
    prop('seawall', f.x + f.nx * 4.43, f.y - 0.05, f.z + f.nz * 4.43, 0.84, 1, 1, '#ffffff', f.yaw, -f.pitch)
  }
  for (let i = i0 + 3; i < i1; i += Math.round(26 / STEP_M)) {
    const f = frame(i)
    prop('lamp', f.x + f.nx * 4.59, f.y + .87, f.z + f.nz * 4.59, 0.8, 0.8, 0.8, '#ffffff', f.yaw)
  }
  // The paved front between the road and the houses
  for (let i = i0; i < i1; i++) {
    const f = frame(i)
    const c = ['#dcae86', '#d6a57c', '#e0b68f'][i % 3]
    prop('box', f.x - f.nx * 6.54, f.y - 0.06, f.z - f.nz * 6.54, STEP_M + .27, .3, 4.76, c, f.along, f.pitch)
  }
  // The front row: houses shoulder to shoulder, their faces to the sea; pots, bougainvillea, a pine leaning over now and then
  let k = 0
  let i = i0 + 2
  let pine = 0
  let lastMarket = -Infinity
  while (i < i1) {
    const f = frame(i)
    // An open fish market between two low boat sheds. Leave room for
    // awnings, walkers and a clear pedestrian strip along the promenade.
    const shed = (f.x > 1280 && f.x < 1400 || f.x > 1530 && f.x < 1650 || f.x > 1860 && f.x < 1990) && k % 3 !== 0
    const kind = shed ? 'llotja' : HOUSES[k % HOUSES.length]
    const hw = kind === 'llotja' ? 10 : HOUSE_W[kind]
    const cx = f.x - f.nx * (8.6 + 4.1)
    const cz = f.z - f.nz * (8.6 + 4.1)
    const y = Math.min(H(f.x - f.nx * 8.8, f.z - f.nz * 8.8), f.y + 0.4) - 0.35
    const tall = kind === 'casa-tall' || shed ? 1 : .9 + rand() * .23
    if (shed && t.s[i] - lastMarket > 32) {
      prop('stall', f.x - f.nx * 7.07, f.y + .1, f.z - f.nz * 7.07, 1, 1, .84, k % 2 ? '#a84e33' : '#277d7b', f.yaw)
      lastMarket = t.s[i]
    }
    prop(kind, cx, y, cz, 1, tall, 1, WALLS[Math.floor(rand() * WALLS.length)], f.yaw)
    // Pots and flowers on the pavement before it
    if (!shed) for (const side of [-1, 1]) {
      if (rand() < 0.7) {
        const ox = f.x - f.nx * 8.3 + f.tx * side * (hw / 2 - 0.6)
        const oz = f.z - f.nz * 8.3 + f.tz * side * (hw / 2 - 0.6)
        prop('pot', ox, f.y + 0.1, oz, 1 + rand() * 0.4, 1 + rand() * 0.4, 1 + rand() * 0.4, '#ffffff', rand() * 6)
      }
    }
    if (!shed && rand() < 0.35) {
      const side = rand() < 0.5 ? -1 : 1
      prop('bougainvillea', f.x - f.nx * 8.7 + f.tx * side * (hw / 2 - 0.3), f.y + 0.05, f.z - f.nz * 8.7 + f.tz * side * (hw / 2 - 0.3), 1, 1 + rand() * 0.3, 1, '#ffffff', f.yaw)
    }
    if (++pine % 4 === 1 && (!shed || t.s[i] - lastMarket > 10)) {
      const gap = hw / 2 + .75
      const px = f.x - f.nx * 7.65 + f.tx * gap
      const pz = f.z - f.nz * 7.65 + f.tz * gap
      const kp = 1.12 + rand() * .4
      // The pine grows along local +x, toward the water
      prop('parasol', px, f.y - .1, pz, kp, kp * 1.08, kp, '#74833e', Math.atan2(-f.nz, f.nx), -.075)
    }
    // Second row behind, a little up the slope
    if (rand() < 0.85) {
      const kind2 = HOUSES[(k + 3) % HOUSES.length]
      const bx = f.x - f.nx * (26 + rand() * 4) + f.tx * (rand() - 0.5) * 3
      const bz = f.z - f.nz * (26 + rand() * 4) + f.tz * (rand() - 0.5) * 3
      if (w.roadNear(bx, bz).d > 9) prop(kind2, bx, H(bx, bz) - 0.6, bz, 1, 0.95 + rand() * 0.25, 1, WALLS[Math.floor(rand() * WALLS.length)], f.yaw + (rand() - 0.5) * 0.15)
    }
    i += rand() < .16 ? 4 : 3
    k++
  }
  // The old town up the hill: houses in loose terraces facing the bay, pines and cypresses between
  for (let n = 0; n < 150; n++) {
    const x = from + 80 + rand() * (to - from - 80)
    const z = quayZ(x) - 45 - Math.pow(rand(), 1.4) * 260
    const y = H(x, z)
    if (y < 3 || w.roadNear(x, z).d < 10) continue
    const slope = Math.hypot(H(x + 6, z) - y, H(x, z + 6) - y) / 6
    if (slope > 0.55) continue
    const kind = HOUSES[Math.floor(rand() * HOUSES.length)]
    prop(kind, x, y - 0.8, z, 1, 0.9 + rand() * 0.3, 1, WALLS[Math.floor(rand() * WALLS.length)], Math.PI + (rand() - 0.5) * 0.3)
  }
  prop('tower', 1580, H(1580, quayZ(1580) - 120) - 1, quayZ(1580) - 120, 1.6, 1.7, 1.6, '#efe3cb', 0.3)
  // Dense pine crowns on the ridge, with openings for the white houses.
  for (let i = 0; i < 720; i++) {
    const x = 1550 + rand() * 1260
    const z = quayZ(Math.min(2350, x)) - 55 - rand() * 340
    if (w.roadNear(x, z).d < 21 || H(x, z) < 14) continue
    const k = 1.68 + rand() * 1.35
    prop('parasol', x, H(x, z) - 0.9, z, k, k, k, i % 2 ? '#728144' : '#526b3e', rand() * 6)
  }
  const fleet: [number, number][] = []
  const mooring = (x: number, z: number) => {
    if (inFairway(x, z) || z > 1360 || Math.hypot(x - FARO.x, z - FARO.z) < 55 ||
        fleet.some(([px, pz]) => Math.hypot(px - x, pz - z) < 14)) return false
    for (const u of [-6, 0, 6]) for (const v of [-6, 6]) if (H(x + u, z + v) > -.6) return false
    fleet.push([x, z])
    return true
  }
  // Moor a spaced row close to the quay, clear of the more distant fleet.
  for (let x = 1100; x < 2140; x += 30 + rand() * 12) {
    const z = quayZ(x) + 16 + rand() * 5
    if (!mooring(x, z)) continue
    prop('llaut', x, -0.13, z, 1.45, 1.45, 1.45, '#ffffff', -0.45 + rand() * 0.9)
  }
  // The bay: llaüts on their moorings, a buoy by each, a few yachts by the breakwater
  for (let n = 0; n < 135; n++) {
    const x = 1050 + rand() * 1350
    const z = quayZ(x) + 34 + Math.pow(rand(), 1.65) * 156
    if (!mooring(x, z)) continue
    const yaw = (rand() - 0.5) * 0.5 + (rand() < 0.5 ? 0 : Math.PI)
    if (n % 4 === 3) prop('yacht', x, -0.25, z, 1, 1, 1, '#ffffff', yaw)
    else prop('llaut', x, -0.2, z, 1, 1, 1, '#ffffff', yaw)
    prop('buoy', x + 5 * Math.sin(yaw), -0.1, z + 5 * Math.cos(yaw), 1, 1, 1, '#ffffff', 0)
  }
  // The breakwater: big pale blocks along a walkway, the lighthouse on the headland at its root
  for (let j = 1; j < BREAKWATER.length; j++) {
    const [ax, az] = BREAKWATER[j - 1]
    const [bx, bz] = BREAKWATER[j]
    const len = Math.hypot(bx - ax, bz - az)
    const ux = (bx - ax) / len
    const uz = (bz - az) / len
    for (let d = 0; d < len; d += 2.6) {
      const x = ax + ux * d
      const z = az + uz * d
      for (const side of [-1, 1]) {
        const o = side * (4 + rand() * 2.5)
        const r = 2.4 + rand() * 1.8
        prop('boulder', x - uz * o, -1.2 + rand() * 0.8, z + ux * o, r, r * 0.9, r, ['#e2d2b0', '#d6c29c', '#ebdcc0'][Math.floor(rand() * 3)], rand() * 6)
      }
    }
    prop('box', (ax + bx) / 2, 1.6, (az + bz) / 2, len + 1, 1.2, 6, '#e6d6b6', Math.atan2(-uz, ux))
  }
  for (let i = 0; i < 22; i++) {
    const a = i * Math.PI / 11
    const r = 6 + rand() * 5
    prop('boulder', FARO.x + 30 * Math.cos(a), -1, FARO.z + 24 * Math.sin(a), r, r, r, '#daa46d', a)
  }
  prop('faro', FARO.x, H(FARO.x, FARO.z) - 0.4, FARO.z, 1.96, 2.26, 1.96, '#ffffff', -Math.PI / 2 - 0.4)
  for (let n = 0; n < 40; n++) {
    const x = 2500 + rand() * 400
    const z = 1000 + rand() * 520
    const y = H(x, z)
    if (y < 4 || w.roadNear(x, z).d < 9 || Math.hypot(x - FARO.x, z - FARO.z) < 25) continue
    if (rand() < 0.4) prop('crag', x, y - 3, z, 6 + rand() * 6, 5 + rand() * 5, 6 + rand() * 6, '#dcb98a', rand() * 6)
    else prop('parasol', x, y - 0.3, z, 1 + rand() * 0.4, 1 + rand() * 0.4, 1 + rand() * 0.4, '#759a37', rand() * 6)
  }
}

export const OPEN_WORLD_KITS: Record<string, WorldKit> = { catalan, ...COUNTRY_KITS, ...HIGHLAND_KITS, ...JOURNEY_KITS, ...LATITUDE_KITS, ...HORIZON_KITS, ...CROSSING_KITS }
