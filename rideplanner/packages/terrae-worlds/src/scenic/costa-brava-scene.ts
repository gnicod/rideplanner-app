import * as THREE from 'three'
import { addHouse, houseKind, resolveStyle, TriBuilder, type Rect } from '@terrae/engine/simulation'
import { addChurch, churchStyleFor } from '@terrae/engine/simulation'
import type { Season } from '@terrae/engine/simulation'
import type { Species } from '@terrae/engine/simulation'
import { HOUSE_STYLES } from '@terrae/engine/simulation'
import type { WorldTheme } from '@terrae/engine/simulation'
import {
  makeToon,
  seeded,
  setFxLightTints,
  setFxStyle,
  tintWhiteOnly,
  village,
  windy,
  type Light,
} from '@terrae/engine/scene-kit'
import { buildRoadEdges, type BarrierKit } from '@terrae/engine/scene-kit'
import { addRoadStrips, DASH, roadRows, rowPositions, SHOULDER, stripMesh, newBuf } from '@terrae/engine/scene-kit'
import { roadShading } from '@terrae/engine/scene-kit'
import { addBoat, type BoatSink } from '@terrae/engine/scene-kit'
import { speciesGeometry } from '@terrae/engine/scene-kit'
import { styleModeOf } from '@terrae/engine/scene-kit'
import { makeGhibliClouds } from './ghibli-clouds'
import { makeGhibliWaterMesh } from './ghibli-water'
import type { ScenicSceneHandle, ScenicWorldData } from './types'

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123
  return n - Math.floor(n)
}

function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = x - ix
  const fz = z - iz
  const ux = fx * fx * (3 - 2 * fx)
  const uz = fz * fz * (3 - 2 * fz)
  return lerp(
    lerp(hash2(ix, iz), hash2(ix + 1, iz), ux),
    lerp(hash2(ix, iz + 1), hash2(ix + 1, iz + 1), ux),
    uz,
  )
}

class MeshSink implements BoatSink {
  readonly P: number[] = []
  readonly C: number[] = []
  private readonly col = new THREE.Color()

  tri(a: number[], b: number[], c: number[], hex: string) {
    this.col.set(hex)
    this.P.push(...a, ...b, ...c)
    for (let k = 0; k < 3; k++) this.C.push(this.col.r, this.col.g, this.col.b)
  }

  quad(a: number[], b: number[], c: number[], d: number[], hex: string) {
    this.tri(a, b, c, hex)
    this.tri(a, c, d, hex)
  }

  box(x: number, z: number, y0: number, y1: number, hx: number, hz: number, yaw: number, hex: string, top = hex) {
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    const P = (u: number, y: number, v: number) => [x + u * c - v * s, y, z + u * s + v * c]
    this.quad(P(-hx, y0, hz), P(hx, y0, hz), P(hx, y1, hz), P(-hx, y1, hz), hex)
    this.quad(P(hx, y0, -hz), P(-hx, y0, -hz), P(-hx, y1, -hz), P(hx, y1, -hz), hex)
    this.quad(P(hx, y0, hz), P(hx, y0, -hz), P(hx, y1, -hz), P(hx, y1, hz), hex)
    this.quad(P(-hx, y0, -hz), P(-hx, y0, hz), P(-hx, y1, hz), P(-hx, y1, -hz), hex)
    this.quad(P(-hx, y1, hz), P(hx, y1, hz), P(hx, y1, -hz), P(-hx, y1, -hz), top)
  }

  prism(x: number, z: number, y0: number, y1: number, r0: number, r1: number, n: number, hex: string) {
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2
      const a1 = ((k + 1) / n) * Math.PI * 2
      this.quad(
        [x + Math.cos(a1) * r0, y0, z + Math.sin(a1) * r0],
        [x + Math.cos(a0) * r0, y0, z + Math.sin(a0) * r0],
        [x + Math.cos(a0) * r1, y1, z + Math.sin(a0) * r1],
        [x + Math.cos(a1) * r1, y1, z + Math.sin(a1) * r1],
        hex,
      )
    }
  }

  toGeometry(): THREE.BufferGeometry | null {
    if (!this.P.length) return null
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3))
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }
}

/** Sunlit Costa Brava village palette calibrated on the Ghibli coastal bay concept art */
const COSTA_BRAVA_STYLE = resolveStyle({
  ...HOUSE_STYLES['spain-med'],
  walls: ['#fbf7ee', '#f6efe0', '#f3e7cf', '#edd09c', '#e6c188'],
  roof: {
    shapes: [{ shape: 'gable', weight: 0.72 }, { shape: 'hip', weight: 0.28 }],
    pitch: 0.42,
    overhang: 0.36,
    colours: ['#d66b3c', '#c95c30', '#df7e4d', '#bf5328'],
  },
  shutters: { colours: ['#3e918a', '#52a398', '#2e6d7a'], share: 0.85 },
  plinth: { kind: 'stone', colour: '#c9ba9e' },
  balconies: true,
})

const C_GRASS_SUN = new THREE.Color('#6ca244')
const C_GRASS_WARM = new THREE.Color('#84b752')
const C_PINE_WOOD = new THREE.Color('#407036')
const C_TERRACE_WALL = new THREE.Color('#d6c08f')
const C_TERRACE_GREEN = new THREE.Color('#7db34c')
const C_ROCK_WARM = new THREE.Color('#dfc08c')
const C_ROCK_SHADE = new THREE.Color('#c39a65')
const C_SAND_BEACH = new THREE.Color('#f3e3b8')
const C_QUAY_STONE = new THREE.Color('#dfd4be')
const C_DISTANT_RIDGE = new THREE.Color('#568d68')

function terrainColourAt(
  x: number,
  z: number,
  y: number,
  slope: number,
  data: ScenicWorldData,
  out: THREE.Color,
): THREE.Color {
  const cz = data.coastZ(x)
  const sd = z - cz
  const inland = Math.max(0, -sd)
  const patch = valueNoise(x * 0.008, z * 0.008)
  const fine = valueNoise(x * 0.032 + 5.1, z * 0.032 - 3.7)

  // Start with rich Ghibli meadow & sun-warmed Mediterranean pine hillside greens
  out.copy(C_GRASS_SUN).lerp(C_GRASS_WARM, patch * 0.7 + fine * 0.3)

  // Woodland hollow pockets on slopes
  const woodMask = smooth(0.56, 0.78, valueNoise(x * 0.0038 - 1.4, z * 0.0038 + 2.7)) * smooth(18, 65, y)
  out.lerp(C_PINE_WOOD, woodMask * 0.65)

  // Stepped olive/vineyard terrace bands behind Llançà & El Port de la Selva
  const llancaHill = Math.exp(-Math.pow((x - 95) / 360, 2)) * smooth(35, 95, inland) * (1 - smooth(240, 380, inland))
  const selvaHill = Math.exp(-Math.pow((x - 5460) / 390, 2)) * smooth(40, 105, inland) * (1 - smooth(250, 410, inland))
  const terraceZone = Math.max(llancaHill, selvaHill)
  if (terraceZone > 0.05) {
    const riser = smooth(0.76, 0.94, Math.abs(Math.sin(y * 0.42)))
    out.lerp(C_TERRACE_GREEN, terraceZone * 0.6)
    out.lerp(C_TERRACE_WALL, terraceZone * riser * 0.85)
  }

  // Far high Serra de Rodes ridges take cooler serene sage-pine tones
  const ridgeAlt = smooth(110, 260, y)
  out.lerp(C_DISTANT_RIDGE, ridgeAlt * 0.48)

  // Warm golden-ochre exposed limestone cliffs, uphill road cuts & promontories
  const rockyK = smooth(0.32, 0.64, slope) * smooth(1.5, 9, y)
  out.lerp(C_ROCK_WARM.clone().lerp(C_ROCK_SHADE, fine * 0.55), rockyK * 0.88)

  // Golden sandy beaches inside coves; stone harbour quay edges in town bays
  const llancaQuay = Math.exp(-Math.pow((x - 135) / 115, 2))
  const selvaQuay = Math.exp(-Math.pow((x - 5480) / 125, 2))
  const bayShore = Math.exp(-Math.pow(sd / 22, 2)) * (1 - smooth(3.4, 5.5, y))
  if (bayShore > 0.04) {
    const isQuay = Math.max(llancaQuay, selvaQuay)
    out.lerp(isQuay > 0.45 ? C_QUAY_STONE : C_SAND_BEACH, bayShore * 0.92)
  }

  return out
}

function buildTerrainTiles(data: ScenicWorldData, mat: THREE.Material): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = []
  const tileStarts = [-900, 50, 1000, 1950, 2900, 3850, 4800, 5750, 6700, 7650, 8600, 9550, 10_500, 11_450]
  const stepX = 8.0
  const tileW = 950

  // Asymmetric high-precision Z offsets centered around each tile's coastline & road corridor (covers high Serra de Rodes bends too)
  const zOffsets: number[] = []
  for (let d = -1260; d <= -780; d += 36) zOffsets.push(d)
  for (let d = -760; d <= 150; d += 8) zOffsets.push(d)
  for (let d = 174; d <= 360; d += 26) zOffsets.push(d)

  const col = new THREE.Color()

  for (let t = 0; t < tileStarts.length; t++) {
    const x0 = tileStarts[t]
    const x1 = x0 + tileW + stepX // tiny overlap with next tile prevents micro-seams
    const xs: number[] = []
    for (let px = x0; px <= x1; px += stepX) xs.push(px)

    const nx = xs.length
    const nz = zOffsets.length
    const count = nx * nz
    const pos = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)

    for (let ix = 0; ix < nx; ix++) {
      const px = xs[ix]
      const cz = data.coastZ(px)
      for (let iz = 0; iz < nz; iz++) {
        const idx = ix * nz + iz
        const pz = cz + zOffsets[iz]
        const h = data.groundHeight(px, pz)
        pos[idx * 3] = px
        pos[idx * 3 + 1] = h
        pos[idx * 3 + 2] = pz

        // Central finite difference slope estimation for rocky strata colouring
        const hx = data.groundHeight(px + 6, pz)
        const hz = data.groundHeight(px, pz + 6)
        const slope = Math.hypot(hx - h, hz - h) / 6

        terrainColourAt(px, pz, h, slope, data, col)
        colors[idx * 3] = col.r
        colors[idx * 3 + 1] = col.g
        colors[idx * 3 + 2] = col.b
      }
    }

    const indices: number[] = []
    for (let ix = 0; ix < nx - 1; ix++) {
      for (let iz = 0; iz < nz - 1; iz++) {
        const a = ix * nz + iz
        const b = (ix + 1) * nz + iz
        const c = ix * nz + (iz + 1)
        const d = (ix + 1) * nz + (iz + 1)
        indices.push(a, c, b, b, c, d)
      }
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    geo.computeBoundingSphere()

    const mesh = new THREE.Mesh(geo, mat)
    mesh.receiveShadow = true
    mesh.frustumCulled = true
    meshes.push(mesh)
  }

  return meshes
}

function buildDistantMountainBackdrop(data: ScenicWorldData, mat: THREE.Material): THREE.Mesh {
  const xs: number[] = []
  for (let px = -3200; px <= 16_800; px += 190) xs.push(px)
  const ds = [-5200, -4100, -3100, -2300, -1650, -1180]
  const nx = xs.length
  const nz = ds.length
  const pos = new Float32Array(nx * nz * 3)
  const col = new Float32Array(nx * nz * 3)
  const c = new THREE.Color()

  for (let ix = 0; ix < nx; ix++) {
    const px = xs[ix]
    const cz = data.coastZ(clamp(px, -900, 12_400))
    for (let iz = 0; iz < nz; iz++) {
      const idx = ix * nz + iz
      const pz = cz + ds[iz]
      const deepInland = Math.max(0, -ds[iz] - 1100)
      const crest =
        (95 + deepInland * 0.085) +
        135 * Math.pow(Math.max(0, valueNoise(px * 0.00075 + 1.2, pz * 0.00075 - 0.8)), 1.45) +
        58 * Math.sin(px * 0.0018 + pz * 0.0009)
      const h = ds[iz] > -1250 ? Math.max(data.groundHeight(clamp(px, -900, 12_400), pz), crest * 0.65) : crest
      pos[idx * 3] = px
      pos[idx * 3 + 1] = h
      pos[idx * 3 + 2] = pz

      c.set('#558d60').lerp(new THREE.Color('#7ca39c'), smooth(1200, 4800, deepInland) * 0.52)
      col[idx * 3] = c.r
      col[idx * 3 + 1] = c.g
      col[idx * 3 + 2] = c.b
    }
  }

  const indices: number[] = []
  for (let ix = 0; ix < nx - 1; ix++) {
    for (let iz = 0; iz < nz - 1; iz++) {
      const a = ix * nz + iz
      const b = (ix + 1) * nz + iz
      const c0 = ix * nz + (iz + 1)
      const d = (ix + 1) * nz + (iz + 1)
      indices.push(a, c0, b, b, c0, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  geo.computeBoundingSphere()

  const mesh = new THREE.Mesh(geo, mat)
  mesh.frustumCulled = false
  return mesh
}

function buildSculptedRocksAndStacks(data: ScenicWorldData, mat: THREE.Material): THREE.Mesh | null {
  const S = new MeshSink()
  const rand = seeded(91827)
  const addBoulders = (cx: number, cy: number, cz: number, r: number, h: number, hexTop: string, hexSide: string) => {
    const sides = 6
    const bot: number[][] = []
    const top: number[][] = []
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 + (rand() - 0.5) * 0.28
      const rb = r * (0.78 + rand() * 0.35)
      const rt = r * (0.38 + rand() * 0.25)
      bot.push([cx + Math.cos(a) * rb, cy - 1.6, cz + Math.sin(a) * rb])
      top.push([cx + Math.cos(a) * rt, cy + h * (0.75 + rand() * 0.35), cz + Math.sin(a) * rt])
    }
    const apex = [cx + (rand() - 0.5) * r * 0.2, cy + h * 1.12, cz + (rand() - 0.5) * r * 0.2]
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      S.quad(bot[i], bot[j], top[j], top[i], hexSide)
      S.tri(top[i], top[j], apex, hexTop)
    }
  }

  // Offshore golden-ochre headland rocks & sea stacks flanking capes and coves
  const headlandXs = [-160, 480, 740, 960, 1220, 2750, 3420, 4240, 5880, 6680, 7120, 10_450, 11_320, 11_640]
  for (const hx of headlandXs) {
    const cz = data.coastZ(hx)
    for (let k = 0; k < 4; k++) {
      const rx = hx + (rand() - 0.5) * 180
      const rz = cz + 8 + rand() * 58
      if (data.nearestRoadDist(rx, rz) < 12) continue
      const r = 3.6 + rand() * 6.8
      const h = 2.4 + rand() * 5.2
      addBoulders(rx, -0.4, rz, r, h, '#e8ce9c', '#cb9f6c')
    }
  }

  // Uphill limestone rock-cut ledges framing coastal curves cleanly outside road verge (>= 5.2 m from centre)
  const { track } = data
  for (let k = 8; k < track.n - 8; k += 14) {
    if (rand() > 0.45) continue
    const dx = track.x[k + 1] - track.x[k - 1]
    const dz = track.z[k + 1] - track.z[k - 1]
    const len = Math.hypot(dx, dz) || 1
    const lx = dz / len // left / uphill normal (-right)
    const lz = -dx / len
    const off = 5.4 + rand() * 2.8
    const bx = track.x[k] + lx * off
    const bz = track.z[k] + lz * off
    if (data.nearestRoadDist(bx, bz) < 4.9) continue
    const gy = data.groundHeight(bx, bz)
    addBoulders(bx, gy, bz, 1.4 + rand() * 2.0, 1.1 + rand() * 1.9, '#dec392', '#b9935f')
  }

  const geo = S.toGeometry()
  if (!geo) return null
  const mesh = new THREE.Mesh(geo, mat)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function buildCapDeCreusLighthouse(data: ScenicWorldData, mat: THREE.Material): THREE.Mesh | null {
  const lighthouse = data.villages.find((v) => v.lighthouseAt)?.lighthouseAt
  if (!lighthouse) return null
  const [lx, lz] = lighthouse
  if (data.nearestRoadDist(lx, lz) < 9) return null
  const gy = data.groundHeight(lx, lz)
  const S = new MeshSink()

  // Raised stone bastion courtyard platform
  S.box(lx, lz, gy - 3, gy + 1.4, 8.5, 8.5, 0.35, '#d6c7ac', '#e8dec9')
  // Keeper's attached whitewashed stone cottage
  S.box(lx - 5.2, lz - 1.2, gy + 1.4, gy + 5.8, 4.4, 3.6, 0.35, '#faf5ea', '#d66b3c')
  // Main whitewashed cylindrical lighthouse shaft
  S.prism(lx, lz, gy + 1.4, gy + 15.8, 2.35, 1.82, 12, '#fbf8ef')
  // Gallery balcony ring + terracotta accent collar
  S.prism(lx, lz, gy + 15.6, gy + 16.5, 2.25, 2.32, 12, '#d66b3c')
  // Dark iron lantern cage & glowing glass lens room
  S.prism(lx, lz, gy + 16.5, gy + 18.6, 1.45, 1.45, 10, '#fff2b8')
  // Red-copper conical cupola roof
  S.prism(lx, lz, gy + 18.6, gy + 20.5, 1.72, 0.14, 10, '#c85532')

  const geo = S.toGeometry()
  if (!geo) return null
  const mesh = new THREE.Mesh(geo, mat)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function buildMarinasAndBoats(
  data: ScenicWorldData,
  mat: THREE.Material,
  mobile: boolean,
): { staticMeshes: THREE.Mesh[]; sailingGroups: THREE.Group[]; mooredCount: number; sailingCount: number } {
  const staticMeshes: THREE.Mesh[] = []
  const sailingGroups: THREE.Group[] = []
  const rand = seeded(202607)
  let mooredCount = 0
  let sailingCount = 0

  const marinaSink = new MeshSink()
  const cablePts: number[] = []

  for (const m of data.marinas) {
    // 1. Stone breakwater mole segments & protective parapet wall
    for (let i = 0; i + 1 < m.breakwaterPts.length; i++) {
      const [x0, z0] = m.breakwaterPts[i]
      const [x1, z1] = m.breakwaterPts[i + 1]
      const mx = (x0 + x1) * 0.5
      const mz = (z0 + z1) * 0.5
      const len = Math.hypot(x1 - x0, z1 - z0)
      const yaw = Math.atan2(z1 - z0, x1 - x0)
      marinaSink.box(mx, mz, -2.8, 1.9, len * 0.54, 4.2, yaw, '#cec0a4', '#e5dac3')
      // Crisp outer breakwater parapet ridge
      const nx = -Math.sin(yaw) * 3.1
      const nz = Math.cos(yaw) * 3.1
      marinaSink.box(mx + nx, mz + nz, 1.9, 2.75, len * 0.53, 0.55, yaw, '#efe6d5', '#faf5ea')
    }

    // 2. Cylindrical white harbour entrance beacon tower at breakwater head
    marinaSink.prism(m.beaconX, m.beaconZ, 1.8, 6.2, 1.35, 1.05, 10, '#f8f5ec')
    marinaSink.prism(m.beaconX, m.beaconZ, 6.2, 7.1, 1.15, 1.15, 10, '#d8573a')
    marinaSink.prism(m.beaconX, m.beaconZ, 7.1, 7.8, 1.2, 0.1, 10, '#3a4654')

    // 3. Timber floating pontoons + moored sailboats & painted fishing boats in slips
    for (const pt of m.pontoons) {
      const px = (pt.x0 + pt.x1) * 0.5
      const pz = (pt.z0 + pt.z1) * 0.5
      const len = Math.hypot(pt.x1 - pt.x0, pt.z1 - pt.z0)
      const yaw = Math.atan2(pt.z1 - pt.z0, pt.x1 - pt.x0)
      marinaSink.box(px, pz, -1.6, 0.65, len * 0.5, 1.35, yaw, '#785a3b', '#caa16a')

      const nx = -Math.sin(yaw)
      const nz = Math.cos(yaw)
      const count = mobile ? Math.max(3, Math.floor(pt.slips * 0.6)) : pt.slips
      for (let s = 0; s < count; s++) {
        const u = (s + 0.5) / count
        const bxBase = lerp(pt.x0, pt.x1, u)
        const bzBase = lerp(pt.z0, pt.z1, u)
        for (const side of [-1, 1] as const) {
          if (rand() < 0.18) continue
          const off = 5.4 + rand() * 0.9
          const bx = bxBase + nx * off * side
          const bz = bzBase + nz * off * side
          const boatYaw = yaw + (Math.PI * 0.5) * side + (rand() - 0.5) * 0.08
          const isSail = rand() < 0.72
          addBoat(marinaSink, cablePts, {
            x: bx,
            z: bz,
            water: 0.06,
            yaw: boatYaw,
            len: isSail ? 7.8 + rand() * 2.6 : 6.4 + rand() * 2.0,
            sail: isSail,
            underSail: false,
            rnd: rand,
          })
          mooredCount++
        }
      }
    }
  }

  const marinaGeo = marinaSink.toGeometry()
  if (marinaGeo) {
    const mesh = new THREE.Mesh(marinaGeo, mat)
    mesh.castShadow = true
    mesh.receiveShadow = true
    staticMeshes.push(mesh)
  }

  // Subtle sailboat rigging stays
  if (cablePts.length >= 6) {
    const cg = new THREE.BufferGeometry()
    cg.setAttribute('position', new THREE.Float32BufferAttribute(cablePts, 3))
    const rig = new THREE.LineSegments(
      cg,
      new THREE.LineBasicMaterial({ color: '#8ea0b2', transparent: true, opacity: 0.55 }),
    )
    staticMeshes.push(rig as unknown as THREE.Mesh)
  }

  // 4. Open-sea animated sailboats gliding smoothly across Llançà, Garbet, El Port de la Selva & Cap de Creus bays
  const seaXs = [390, 520, 680, 1450, 2980, 3240, 4750, 5780, 5960, 6420, 8900, 10_350, 11_720, 11_980]
  const totalSeaBoats = mobile ? 8 : seaXs.length
  for (let b = 0; b < totalSeaBoats; b++) {
    const bx = seaXs[b]
    const cz = data.coastZ(bx)
    const bz = cz + 140 + rand() * 260
    const boatYaw = (rand() - 0.5) * Math.PI * 0.8
    const sink = new MeshSink()
    addBoat(sink, null, {
      x: 0,
      z: 0,
      water: 0.08,
      yaw: 0,
      len: 10.5 + rand() * 5.2,
      sail: true,
      underSail: true,
      rnd: rand,
    })
    const geo = sink.toGeometry()
    if (!geo) continue
    const mesh = new THREE.Mesh(geo, mat)
    mesh.castShadow = true
    mesh.receiveShadow = true

    const grp = new THREE.Group()
    grp.add(mesh)
    grp.position.set(bx, 0, bz)
    grp.rotation.y = boatYaw
    grp.userData.baseX = bx
    grp.userData.baseZ = bz
    grp.userData.yaw = boatYaw
    grp.userData.phase = rand() * Math.PI * 2
    sailingGroups.push(grp)
    sailingCount++
  }

  return { staticMeshes, sailingGroups, mooredCount, sailingCount }
}

function buildVillagesAndTerraces(
  data: ScenicWorldData,
  mat: THREE.Material,
): { houseMesh: THREE.Mesh | null; flowerMesh: THREE.Mesh | null; houseCount: number } {
  const G = new TriBuilder()
  const flowers = new MeshSink()
  const rand = seeded(1796902)
  const placed: Array<{ x: number; z: number; r: number }> = []
  let houseCount = 0

  // Add subtle rounded organic wildflower & bougainvillea bush tufts (instead of rectangular blocks)
  const addBush = (bx: number, by: number, bz: number, r: number, h: number, topHex: string, baseHex: string) => {
    const sides = 5
    const bot: number[][] = []
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2 + rand() * 0.35
      const rr = r * (0.8 + rand() * 0.35)
      bot.push([bx + Math.cos(a) * rr, by - 0.12, bz + Math.sin(a) * rr])
    }
    const peak = [bx + (rand() - 0.5) * r * 0.2, by + h, bz + (rand() - 0.5) * r * 0.2]
    for (let k = 0; k < sides; k++) {
      const n = (k + 1) % sides
      flowers.tri(bot[n], bot[k], peak, k % 2 === 0 ? topHex : baseHex)
    }
  }

  const placeHouseAt = (cx: number, cz: number, w: number, d: number, yaw: number, levels: number): boolean => {
    const halfDiag = Math.hypot(w, d) * 0.52
    const ux = Math.cos(yaw)
    const uz = Math.sin(yaw)
    const corners: Array<[number, number]> = [
      [cx - w * 0.5 * ux + d * 0.5 * uz, cz - w * 0.5 * uz - d * 0.5 * ux],
      [cx + w * 0.5 * ux + d * 0.5 * uz, cz + w * 0.5 * uz - d * 0.5 * ux],
      [cx + w * 0.5 * ux - d * 0.5 * uz, cz + w * 0.5 * uz + d * 0.5 * ux],
      [cx - w * 0.5 * ux - d * 0.5 * uz, cz - w * 0.5 * uz + d * 0.5 * ux],
      [cx, cz],
    ]

  // Cap slope across house footprint so buildings sit naturally on terraced plots without sinking
    let minRoad = Infinity
    const ground: number[] = []
    for (const [px, pz] of corners) {
      minRoad = Math.min(minRoad, data.nearestRoadDist(px, pz))
      const gy = data.groundHeight(px, pz)
      ground.push(gy)
    }
    if (minRoad < 7.2) return false
    const minG = Math.min(...ground)
    const maxG = Math.max(...ground)
    if (minG < 2.0) return false
    if (maxG - minG > 4.2) return false
    if (placed.some((p) => Math.hypot(p.x - cx, p.z - cz) < p.r + halfDiag + 1.6)) return false

    const rect: Rect = { cx, cz, w, d, ux, uz }
    addHouse(G, COSTA_BRAVA_STYLE, {
      rect,
      levels,
      kind: houseKind(rect, levels),
      ground,
      rnd: rand,
      details: true,
      frames: true,
    })
    placed.push({ x: cx, z: cz, r: halfDiag })
    houseCount++

    // Occasional vibrant magenta/pink bougainvillea splash beside garden walls
    if (rand() < 0.42) {
      const fx = cx + ux * (w * 0.48)
      const fz = cz + uz * (w * 0.48)
      if (data.nearestRoadDist(fx, fz) > 5.0) {
        const fy = data.groundHeight(fx, fz)
        addBush(fx, fy, fz, 1.05, 1.15 + rand() * 0.45, '#ea6ea2', '#c83476')
      }
    }
    return true
  }

  // Tiered Mediterranean amphitheatre towns at Port de Llançà & El Port de la Selva
  for (const v of data.villages) {
    if (v.lighthouseAt) {
      // Tiny cove cottages near Cap de Creus plateau
      for (let i = 0; i < 8; i++) {
        const ang = rand() * Math.PI * 2
        const dist = 24 + rand() * 48
        const hx = v.centerX + Math.cos(ang) * dist
        const hz = v.centerZ + Math.sin(ang) * dist
        placeHouseAt(hx, hz, 8.2 + rand() * 3.4, 6.4 + rand() * 2.4, rand() * 0.4, 1 + Math.floor(rand() * 2))
      }
      continue
    }

    // Catalan church anchoring the village skyline
    if (v.churchAt) {
      const [chX, chZ] = v.churchAt
      const chRect: Rect = { cx: chX, cz: chZ, w: 18, d: 11, ux: 0.98, uz: 0.16 }
      const gy = data.groundHeight(chX, chZ)
      const cStyle = churchStyleFor('provence', data.originLng, data.originLat)
      addChurch(G, cStyle, {
        rect: chRect,
        ground: [gy, gy, gy, gy, gy],
        towerH: 28,
        rnd: rand,
        details: true,
        towerEnd: -1,
      })
      placed.push({ x: chX, z: chZ, r: 12 })
      houseCount++
    }

    // Stepping rows climbing smoothly up the bay slope from waterfront quay toward hillside terraces
    const rowOffsets = [10, 26, 44, 64, 86, 110, 136]
    for (let ri = 0; ri < rowOffsets.length; ri++) {
      const xSpan = v.radius - ri * 12
      let hx = v.centerX - xSpan
      while (hx <= v.centerX + xSpan) {
        const cz = data.coastZ(hx)
        const hz = cz - rowOffsets[ri] + (rand() - 0.5) * 5.5
        const w = 9.0 + rand() * 4.5
        const d = 7.0 + rand() * 2.8
        const levels = ri === 0 ? 2 + Math.floor(rand() * 2) : ri < 3 ? 2 + Math.floor(rand() * 2) : 1 + Math.floor(rand() * 2)
        const yaw = (rand() - 0.5) * 0.24
        placeHouseAt(hx, hz, w, d, yaw, levels)
        hx += w + 4.0 + rand() * 4.2
      }
    }
  }

  // Handcrafted stone terrace walls stepping across the sunlit Llançà hillside slopes
  for (const xStart of [-140, -10, 130]) {
    for (const bandOff of [145, 175, 205]) {
      for (let seg = 0; seg < 6; seg++) {
        const wx0 = xStart + seg * 18
        const wx1 = wx0 + 18
        const wz0 = data.coastZ(wx0) - bandOff + Math.sin(wx0 * 0.015) * 8
        const wz1 = data.coastZ(wx1) - bandOff + Math.sin(wx1 * 0.015) * 8
        const mx = (wx0 + wx1) * 0.5
        const mz = (wz0 + wz1) * 0.5
        if (data.nearestRoadDist(mx, mz) < 9.5) continue
        const gy = data.groundHeight(mx, mz)
        if (gy < 6) continue
        flowers.box(mx, mz, gy - 1.2, gy + 1.05, 9.2, 0.45, Math.atan2(wz1 - wz0, wx1 - wx0), '#cbb792', '#dfd0b2')
      }
    }
  }

  // Scattered Cala Garbet cove villas & ridge farmhouses
  for (const xBase of [2950, 3040, 3140, 3220, 4120, 6950, 8150, 9200]) {
    const cz = data.coastZ(xBase)
    for (let k = 0; k < 3; k++) {
      placeHouseAt(
        xBase + (rand() - 0.5) * 90,
        cz - 28 - rand() * 90,
        9.4 + rand() * 3.8,
        7.2 + rand() * 2.6,
        (rand() - 0.5) * 0.4,
        1 + Math.floor(rand() * 2),
      )
    }
  }

  // Warm roadside dry-stone terrace walls behind Llançà slopes + subtle yellow/white wildflower tufts on uphill verge
  for (let i = 0; i < data.track.n - 8; i += 9) {
    const px = data.track.x[i]
    const pz = data.track.z[i]
    const dx = data.track.x[i + 1] - px
    const dz = data.track.z[i + 1] - pz
    const len = Math.hypot(dx, dz) || 1
    const lx = dz / len
    const lz = -dx / len
    const fx = px + lx * (4.8 + rand() * 1.8)
    const fz = pz + lz * (4.8 + rand() * 1.8)
    if (data.nearestRoadDist(fx, fz) < 4.5) continue
    const fy = data.groundHeight(fx, fz)
    if (fy < 2) continue
    const pick = rand()
    if (pick < 0.48) addBush(fx, fy, fz, 0.52, 0.42, '#f0d658', '#6da143')
    else if (pick < 0.82) addBush(fx, fy, fz, 0.48, 0.36, '#f6f3e6', '#72a648')
    else addBush(fx, fy, fz, 0.52, 0.40, '#e98eb2', '#649642')
  }

  let houseMesh: THREE.Mesh | null = null
  if (G.p.length) {
    const hGeo = new THREE.BufferGeometry()
    hGeo.setAttribute('position', new THREE.Float32BufferAttribute(G.p, 3))
    hGeo.setAttribute('normal', new THREE.Float32BufferAttribute(G.n, 3))
    hGeo.setAttribute('color', new THREE.Float32BufferAttribute(G.c, 3))
    hGeo.computeBoundingSphere()
    houseMesh = new THREE.Mesh(hGeo, mat)
    houseMesh.castShadow = true
    houseMesh.receiveShadow = true
  }

  let flowerMesh: THREE.Mesh | null = null
  const fGeo = flowers.toGeometry()
  if (fGeo) {
    flowerMesh = new THREE.Mesh(fGeo, mat)
    flowerMesh.castShadow = false
    flowerMesh.receiveShadow = true
  }

  return { houseMesh, flowerMesh, houseCount }
}

function buildFloraInstanced(
  data: ScenicWorldData,
  treeMat: THREE.Material,
  mobile: boolean,
): { meshes: THREE.InstancedMesh[]; count: number } {
  const rand = seeded(771199)
  const buckets = new Map<Species, Array<{ x: number; y: number; z: number; yaw: number; s: number; col: THREE.Color }>>()
  const pushTree = (sp: Species, x: number, y: number, z: number, yaw: number, s: number, hex: string) => {
    let arr = buckets.get(sp)
    if (!arr) {
      arr = []
      buckets.set(sp, arr)
    }
    arr.push({ x, y, z, yaw, s, col: new THREE.Color(hex) })
  }

  const stoneGreens = ['#689e43', '#75ad4c', '#5b8e3b']
  const oliveGreens = ['#88a567', '#7b9759', '#94ae74']
  const cypressGreens = ['#315f38', '#3c6e42', '#2b5431']
  const oakGreens = ['#5b8c3f', '#6ca149']

  const densitySkip = mobile ? 2 : 1
  const { track } = data

  // 1. Sculptural umbrella stone-pines & slender cypresses flanking coastal road bends and headlands
  for (let i = 3; i < track.n - 5; i += 5 * densitySkip) {
    const px = track.x[i]
    const pz = track.z[i]
    const dx = track.x[i + 1] - px
    const dz = track.z[i + 1] - pz
    const len = Math.hypot(dx, dz) || 1
    const lx = dz / len // uphill / left
    const lz = -dx / len

    // Overhanging Mediterranean umbrella pine framing left uphill edge
    if (rand() < 0.72) {
      const tx = px + lx * (7.2 + rand() * 8.5)
      const tz = pz + lz * (7.2 + rand() * 8.5)
      const gy = data.groundHeight(tx, tz)
      if (gy > 2.5 && data.nearestRoadDist(tx, tz) >= 6.4) {
        pushTree('stone-pine', tx, gy - 0.35, tz, rand() * Math.PI * 2, 0.85 + rand() * 0.45, stoneGreens[Math.floor(rand() * stoneGreens.length)])
      }
    }

    // Coastal pine or garrigue cushion down the seaward embankment (never obscuring the road)
    if (rand() < 0.42) {
      const tx = px - lx * (12 + rand() * 14)
      const tz = pz - lz * (12 + rand() * 14)
      const gy = data.groundHeight(tx, tz)
      if (gy > 2.5 && data.nearestRoadDist(tx, tz) >= 10) {
        const sp: Species = rand() < 0.55 ? 'stone-pine' : 'garrigue'
        pushTree(sp, tx, gy - 0.25, tz, rand() * Math.PI * 2, sp === 'stone-pine' ? 0.8 + rand() * 0.35 : 0.9 + rand() * 0.4, '#6aa247')
      }
    }
  }

  // 2. Terraced hillside olive groves, cypress avenues & coastal headland pines
  for (let px = -350; px <= 11_800; px += 34 * densitySkip) {
    const cz = data.coastZ(px)
    for (let k = 0; k < 4; k++) {
      const tx = px + (rand() - 0.5) * 26
      const tz = cz - 35 - rand() * 320
      if (data.nearestRoadDist(tx, tz) < 7.5) continue
      const gy = data.groundHeight(tx, tz)
      if (gy < 2.8) continue
      const r = rand()
      if (r < 0.28) {
        pushTree('olive', tx, gy - 0.2, tz, rand() * Math.PI * 2, 0.85 + rand() * 0.35, oliveGreens[Math.floor(rand() * oliveGreens.length)])
      } else if (r < 0.48) {
        pushTree('cypress', tx, gy - 0.2, tz, rand() * Math.PI * 2, 0.85 + rand() * 0.35, cypressGreens[Math.floor(rand() * cypressGreens.length)])
      } else if (r < 0.78) {
        pushTree('stone-pine', tx, gy - 0.3, tz, rand() * Math.PI * 2, 0.9 + rand() * 0.45, stoneGreens[Math.floor(rand() * stoneGreens.length)])
      } else {
        pushTree('holm-oak', tx, gy - 0.25, tz, rand() * Math.PI * 2, 0.8 + rand() * 0.35, oakGreens[Math.floor(rand() * oakGreens.length)])
      }
    }
  }

  // 3. Waterfront promenade palms lining Port de Llançà & El Port de la Selva crescent beaches
  for (const v of data.villages) {
    if (!v.waterfrontArc) continue
    const { x0, x1 } = v.waterfrontArc
    const count = 12
    for (let p = 0; p < count; p++) {
      const tx = lerp(x0, x1, p / (count - 1))
      const tz = data.coastZ(tx) - 7.5
      if (data.nearestRoadDist(tx, tz) < 6.0) continue
      const gy = data.groundHeight(tx, tz)
      if (gy > 1.2) pushTree('palm', tx, gy - 0.2, tz, rand() * Math.PI * 2, 0.82 + rand() * 0.2, '#629c46')
    }
  }

  const meshes: THREE.InstancedMesh[] = []
  let totalCount = 0
  const m4 = new THREE.Matrix4()
  const vPos = new THREE.Vector3()
  const quat = new THREE.Quaternion()
  const scl = new THREE.Vector3()
  const UP = new THREE.Vector3(0, 1, 0)

  for (const [sp, list] of buckets) {
    if (!list.length) continue
    const baseGeo = speciesGeometry(sp)
    // Smooth foliage shading under Ghibli theme
    baseGeo.computeVertexNormals()
    const inst = new THREE.InstancedMesh(baseGeo, treeMat, list.length)
    inst.castShadow = sp === 'stone-pine' || sp === 'cypress' || sp === 'holm-oak' || sp === 'palm'
    inst.receiveShadow = true
    for (let i = 0; i < list.length; i++) {
      const it = list[i]
      vPos.set(it.x, it.y, it.z)
      quat.setFromAxisAngle(UP, it.yaw)
      scl.set(it.s, it.s, it.s)
      m4.compose(vPos, quat, scl)
      inst.setMatrixAt(i, m4)
      inst.setColorAt(i, it.col)
    }
    inst.instanceMatrix.needsUpdate = true
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true
    meshes.push(inst)
    totalCount += list.length
  }

  return { meshes, count: totalCount }
}

function buildSeagulls(data: ScenicWorldData): { mesh: THREE.InstancedMesh; update(elapsed: number): void } {
  const S = new MeshSink()
  // Sculpted crisp white V-wing gull silhouette
  S.tri([0, 0, 0.35], [-0.9, 0.22, -0.05], [0, 0.05, -0.22], '#fafbfc')
  S.tri([0, 0, 0.35], [0, 0.05, -0.22], [0.9, 0.22, -0.05], '#eff4f7')
  const geo = S.toGeometry()!
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })

  const flocks = [
    { cx: 245, cz: data.coastZ(245) + 70, r: 95, y: 28, n: 10 },
    { cx: 5540, cz: data.coastZ(5540) + 75, r: 105, y: 32, n: 10 },
    { cx: data.track.x[data.track.n - 1] + 55, cz: data.track.z[data.track.n - 1] + 45, r: 85, y: 98, n: 8 },
  ]
  const total = flocks.reduce((acc, f) => acc + f.n, 0)
  const mesh = new THREE.InstancedMesh(geo, mat, total)
  mesh.frustumCulled = false

  const m4 = new THREE.Matrix4()
  const pos = new THREE.Vector3()
  const quat = new THREE.Quaternion()
  const scl = new THREE.Vector3(1, 1, 1)
  const eul = new THREE.Euler()

  const birds: Array<{ cx: number; cz: number; r: number; y: number; phase: number; speed: number }> = []
  const rand = seeded(55123)
  for (const f of flocks) {
    for (let i = 0; i < f.n; i++) {
      birds.push({
        cx: f.cx + (rand() - 0.5) * 40,
        cz: f.cz + (rand() - 0.5) * 40,
        r: f.r * (0.65 + rand() * 0.55),
        y: f.y + (rand() - 0.5) * 12,
        phase: rand() * Math.PI * 2,
        speed: 0.26 + rand() * 0.16,
      })
    }
  }

  const update = (elapsed: number) => {
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i]
      const a = b.phase + elapsed * b.speed
      const bx = b.cx + Math.cos(a) * b.r
      const bz = b.cz + Math.sin(a) * b.r
      const by = b.y + Math.sin(elapsed * 1.4 + b.phase) * 1.8
      pos.set(bx, by, bz)
      eul.set(0, -a + Math.PI, Math.sin(elapsed * 4.5 + b.phase) * 0.18)
      quat.setFromEuler(eul)
      m4.compose(pos, quat, scl)
      mesh.setMatrixAt(i, m4)
    }
    mesh.instanceMatrix.needsUpdate = true
  }
  update(0)

  return { mesh, update }
}

/**
 * Full 15 km Ghibli-styled Costa Brava 3D world:
 * - Sunlit terraced hills, sandy bays & golden headlands
 * - Turquoise-to-cerulean shimmering cove water + animated foam
 * - Monumental billowing Ghibli cumulus sky towers
 * - Pale coastal corniche tarmac + stone parapet walls + uphill rock cuts
 * - Port de Llançà & El Port de la Selva tiered villages, church towers, marinas & boats
 * - Far de Cap de Creus lighthouse headland + stone-pine & cypress groves + circling gulls
 */
export function buildCostaBravaScene(
  data: ScenicWorldData,
  light: Light,
  sunDir: THREE.Vector3,
  _season: Season,
  theme: WorldTheme = 'ghibli',
  mobile = false,
): ScenicSceneHandle {
  const group = new THREE.Group()
  const disposables: Array<{ dispose(): void }> = []
  const own = <T extends { dispose(): void }>(x: T): T => {
    disposables.push(x)
    return x
  }

  setFxStyle(styleModeOf(theme))
  setFxLightTints(light)

  const toon = makeToon()
  const makeToonMat = (o: THREE.MeshLambertMaterialParameters, rim = false) =>
    own(toon({ flatShading: false, ...o }, rim))
  const terrainMat = makeToonMat({ vertexColors: true })
  const archMat = village(makeToonMat({ vertexColors: true, side: THREE.DoubleSide }, true))
  const wallMat = village(makeToonMat({ vertexColors: true }))
  const roadMat = roadShading(makeToonMat({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3 }))
  const roadOverMat = makeToonMat({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -6 })
  // Use 'plant' wind mode so trees sway cleanly from root height without requiring bareCrowns' aCrown attribute
  const treeMat = windy(tintWhiteOnly(makeToonMat({ vertexColors: true }, true)), 0.0011, 'plant')

  // 1. Terrain tiles + distant coastal mountain capes
  const terrainTiles = buildTerrainTiles(data, terrainMat)
  for (const m of terrainTiles) group.add(m)
  const backdrop = buildDistantMountainBackdrop(data, terrainMat)
  group.add(backdrop)

  // 2. Sculpted Costa Brava coastal corniche road, white edge markings & honey-stone parapet walls
  const roadBase = newBuf()
  const roadOver = newBuf()
  const roadEdgesOnly = newBuf()
  const rows = rowPositions(data.track, roadRows(data.track, 0, data.track.n - 1, 10, 0.016))
  addRoadStrips(roadBase, roadOver, data.track, rows, {
    half: 3.2,
    asphalt: new THREE.Color('#c2bdb2'),
    shoulder: SHOULDER,
    dash: DASH,
    edgeLines: false,
    dashes: true,
    dashFreeStart: 8,
    dashFreeEnd: 8,
  })
  // Crisp warm cream-white outer edge lines along the sunlit corniche
  addRoadStrips(
    newBuf(),
    roadEdgesOnly,
    data.track,
    rows,
    { half: 3.12, asphalt: new THREE.Color('#c2bdb2'), edgeLines: true, dashes: false },
  )
  for (let i = 0; i < roadEdgesOnly.p.length / 3; i++) {
    roadOver.p.push(roadEdgesOnly.p[i * 3], roadEdgesOnly.p[i * 3 + 1], roadEdgesOnly.p[i * 3 + 2])
    roadOver.c.push(0.91, 0.89, 0.84)
    roadOver.r.push(roadEdgesOnly.r[i * 3], roadEdgesOnly.r[i * 3 + 1], roadEdgesOnly.r[i * 3 + 2])
    roadOver.sf.push(roadEdgesOnly.sf[i] ?? 0)
  }
  const baseVCount = (roadOver.p.length - roadEdgesOnly.p.length) / 3
  for (let i = 0; i < roadEdgesOnly.i.length; i++) {
    roadOver.i.push(roadEdgesOnly.i[i] + baseVCount)
  }
  const roadMesh = stripMesh(roadBase, roadMat)
  if (roadMesh) {
    roadMesh.receiveShadow = true
    group.add(roadMesh)
  }
  const roadOverMesh = stripMesh(roadOver, roadOverMat)
  if (roadOverMesh) {
    roadOverMesh.receiveShadow = true
    group.add(roadOverMesh)
  }

  const edges = buildRoadEdges({
    track: data.track,
    s0: 0,
    s1: data.track.total,
    groundY: data.groundHeight,
    skip: (_s, side) => side === -1,
    kitAt: (s): BarrierKit => (Math.floor(s / 180) % 5 === 3 ? 'wbeam' : 'coastal-wall'),
    force: (_s, side) => side === 1,
    half: 3.2,
  })
  if (edges.geometry) {
    const edgeMesh = new THREE.Mesh(edges.geometry, wallMat)
    edgeMesh.castShadow = true
    edgeMesh.receiveShadow = true
    group.add(edgeMesh)
  }

  // 3. Coastal water + Ghibli billowing clouds
  const water = makeGhibliWaterMesh(data, light, sunDir, theme)
  group.add(water.mesh)

  const clouds = makeGhibliClouds(data.track, light, sunDir, theme)
  group.add(clouds.mesh)

  // 4. Sculpted rock stacks, lighthouse, terraced villages, marinas & open-sea yachts
  const rocks = buildSculptedRocksAndStacks(data, wallMat)
  if (rocks) group.add(rocks)

  const lighthouse = buildCapDeCreusLighthouse(data, archMat)
  if (lighthouse) group.add(lighthouse)

  const { houseMesh, flowerMesh, houseCount } = buildVillagesAndTerraces(data, archMat)
  if (houseMesh) group.add(houseMesh)
  if (flowerMesh) group.add(flowerMesh)

  const { staticMeshes, sailingGroups, mooredCount, sailingCount } = buildMarinasAndBoats(data, archMat, mobile)
  for (const m of staticMeshes) group.add(m)
  for (const g of sailingGroups) group.add(g)

  // 5. Mediterranean trees & circling gulls
  const flora = buildFloraInstanced(data, treeMat, mobile)
  for (const m of flora.meshes) group.add(m)

  const gulls = buildSeagulls(data)
  group.add(gulls.mesh)

  const waterCam = (water.mesh.material as THREE.ShaderMaterial).uniforms.uCameraPos.value as THREE.Vector3

  return {
    group,
    update(dt: number, elapsed: number, camPos: THREE.Vector3) {
      waterCam.copy(camPos)
      water.update(elapsed)
      clouds.update(dt, elapsed, camPos)
      gulls.update(elapsed)
      for (const b of sailingGroups) {
        const ph = (b.userData.phase as number) ?? 0
        const yaw = (b.userData.yaw as number) ?? 0
        b.position.y = Math.sin(elapsed * 1.15 + ph) * 0.14
        b.rotation.z = Math.sin(elapsed * 0.9 + ph) * 0.032
        b.position.x = (b.userData.baseX as number) + Math.cos(yaw) * Math.sin(elapsed * 0.045 + ph) * 18
        b.position.z = (b.userData.baseZ as number) + Math.sin(yaw) * Math.sin(elapsed * 0.045 + ph) * 18
      }
    },
    setLight(nextLight: Light, nextSunDir: THREE.Vector3, nextTheme: WorldTheme) {
      setFxStyle(styleModeOf(nextTheme))
      setFxLightTints(nextLight)
      water.setLight(nextLight, nextSunDir, nextTheme)
      clouds.setLight(nextLight, nextSunDir, nextTheme)
    },
    setSeason() {
      // Eternal sunlit Mediterranean summer palette preserved unless seasonal lighting changes
    },
    stats() {
      return {
        trees: flora.count,
        houses: houseCount + (lighthouse ? 1 : 0),
        boats: mooredCount + sailingCount,
      }
    },
    dispose() {
      water.dispose()
      clouds.dispose()
      for (const m of terrainTiles) m.geometry.dispose()
      backdrop.geometry.dispose()
      roadMesh?.geometry.dispose()
      roadOverMesh?.geometry.dispose()
      edges.geometry?.dispose()
      rocks?.geometry.dispose()
      lighthouse?.geometry.dispose()
      houseMesh?.geometry.dispose()
      flowerMesh?.geometry.dispose()
      for (const m of flora.meshes) {
        m.geometry.dispose()
        m.dispose()
      }
      gulls.mesh.geometry.dispose()
      ;(gulls.mesh.material as THREE.Material).dispose()
      for (const d of disposables) d.dispose()
    },
  }
}
