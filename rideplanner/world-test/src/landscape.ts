// Authentic Terrae World v2 topography, biome palettes & terrain shaders:
// Uses the exact `shadeTerrain` (PF2 Paper Facets + 3-step wrapRamp + rock strata + alpenglow + mown verge + dark forest floor),
// `paletteLook` + `terrainColor` from `biome-palette.ts` / `world-chunk.ts` (calibrated on Col du Tourmalet & Med Coast),
// plus a 13 km receding Pyrenean mountain backdrop ring (`bandWeights` + `paintBands` + `withMountFar` + 4-step painted air fog).
import * as THREE from 'three'
import { GROUND_CODE } from '@terrae/engine/tooling/shared/mvt-classes'
import { PALETTES, paletteLook, type BiomeId } from '@terrae/engine/tooling/shared/biome-palette'
import { seasonLook, type Season } from '@terrae/engine/tooling/shared/season'
import { SNOW, SAND } from '@terrae/engine/tooling/shared-scene/gouache'
import { withAlpenglow } from '@terrae/engine/tooling/shared-scene/alpenglow'
import { withBakedAO } from '@terrae/engine/tooling/shared-scene/baked-ao'
import { safeNormals } from '@terrae/engine/tooling/shared-scene/horizon-material'
import { withStrataLite } from '@terrae/engine/tooling/shared-scene/rock-strata'
import { PROMENADE_CODE, RIVERBED_CODE, terrainColor, type GroundLook } from '@terrae/engine/tooling/shared-scene/world-chunk'
import { wrapRamp } from '@terrae/engine/tooling/v2-scene/gouache-air'
import { facetFar, shadeTerrain, withGroundDetail, withWorldPos } from '@terrae/engine/tooling/v2-scene/terrain-look'
import { withWindWaves } from '@terrae/engine/tooling/v2-scene/wind-waves'
import { bandWeights, paintBands } from '@terrae/engine/tooling/v2-scene/backdrop-bands'
import { withMountFar } from '@terrae/engine/tooling/v2-scene/mountain-look'
import { createRoadMaterial } from '@terrae/engine/tooling/v2-scene/cell-road-mesh'
import { withFarSea } from '@terrae/engine/tooling/v2-scene/far-sea'
import type { ArtThemeId } from './themes'

export const WORLD_HALF_M = 2200
export const QUAY_X0 = 4
export const QUAY_X1 = 188
export const QUAY_WALL_Z = 16.5
export const QUAY_TOP_Y = 2.65

export type ShowcaseBiome = Exclude<BiomeId, 'temperate'>

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Smooth 2D value noise + low-frequency fBm so ridges read like real Terrarium z12 Pyrenean DEMs (Tourmalet), never spiky confetti */
function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123
  return n - Math.floor(n)
}
function noise2(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z)
  const fx = x - ix, fz = z - iz
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz)
  const a = hash2(ix, iz), b = hash2(ix + 1, iz)
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1)
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz
}
function fbm(x: number, z: number, octaves = 3): number {
  let sum = 0
  let amp = 0.5
  let freq = 1
  for (let i = 0; i < octaves; i++) {
    sum += (noise2(x * freq, z * freq) - 0.5) * 2 * amp
    freq *= 2.02
    amp *= 0.48
  }
  return sum
}
function alpineCrest(x: number, z: number): number {
  let sum = 0
  let amp = 0.58
  let freq = 1
  for (let i = 0; i < 3; i++) {
    // Crisp sculpted mountain arête spine (sharp ridge crest, smooth concave cirque flanks — like Tourmalet & Pic du Midi)
    const n = 1 - Math.abs((noise2(x * freq, z * freq) - 0.5) * 2)
    sum += Math.pow(n, 1.85) * amp
    freq *= 2.08
    amp *= 0.46
  }
  return sum
}

/** Coherent woodland grove mask (0..1): sets BOTH dark `aWood` forest-floor patches on terrain AND 3D conifer/broadleaf groves! */
export function forestPatchAt(x: number, z: number, y: number): number {
  if (y < 24 || y > 355) return 0
  // Keep town amphitheatre & lighthouse headland open
  if (x > -8 && x < 210 && z > -135 && z < 40) return 0
  const macro = noise2(x * 0.0038 + 7.4, z * 0.0038 - 3.2)
  const meso = noise2(x * 0.0095 - 2.1, z * 0.0095 + 5.6)
  const raw = macro * 0.68 + meso * 0.32
  const altBand = smooth(24, 62, y) * (1 - smooth(275, 355, y))
  return smooth(0.46, 0.6, raw) * altBand
}

/** River centreline x(z) winding down from the northern Pyrenean valley into the harbour estuary */
export function riverCenterX(z: number): number {
  return -64 + Math.sin(z * 0.0068) * 38 + Math.cos(z * 0.0028) * 22
}

/** River half-width: brisk mountain torrent up north, widening gracefully into the stone-bridge estuary */
export function riverHalfWidth(z: number): number {
  if (z > 42) return 0
  const mouth = smooth(-150, 22, z)
  return 7.0 + mouth * 16.5
}

/** Coastline z(x): indents into the river estuary, straight dressed-stone quay in port, rocky lighthouse headland on east */
export function shorelineZ(x: number): number {
  const headland = 112 * Math.exp(-Math.pow((x - 258) / 76, 2))
  const farEastCape = 165 * Math.exp(-Math.pow((x - 860) / 310, 2))
  const westCape = 145 * Math.exp(-Math.pow((x + 820) / 290, 2))
  const cove = -48 * Math.exp(-Math.pow((x - 94) / 138, 2))
  const estuaryMouth = -58 * Math.exp(-Math.pow((x + 56) / 46, 2))
  const westBeach = -22 * Math.exp(-Math.pow((x + 250) / 175, 2))
  let z = 64 + cove + estuaryMouth + headland + farEastCape + westCape + westBeach + Math.sin(x * 0.008) * 8
  const quayK = smooth(QUAY_X0 - 16, QUAY_X0 + 10, x) * (1 - smooth(QUAY_X1 - 12, QUAY_X1 + 18, x))
  z = z * (1 - quayK) + QUAY_WALL_Z * quayK
  return z
}

/** River water surface elevation y(z): blends smoothly into sea level (0 m) past the 4-arch estuary bridge */
export function riverWaterY(z: number): number {
  if (z >= 18) return 0
  const up = clamp((18 - z) / 1450, 0, 1)
  return 0.06 * smooth(18, 4, z) + Math.pow(up, 1.58) * 245
}

/**
 * Smooth sculptural Pyrenean-to-Mediterranean DEM y(x, z), calibrated on Col du Tourmalet's Terrarium z12 relief:
 * broad sweeping glacial valley flanks, rounded grassy shoulders, and clean steep upper cirque walls.
 */
export function groundHeight(x: number, z: number): number {
  const coast = shorelineZ(x)
  const seaDist = z - coast
  const inland = Math.max(0, -seaDist)

  // Sweeping Pyrenean valley & sculpted arête peaks (sharp ridge crests + steep rocky cirque walls, never round domes!)
  const foothills = smooth(0, 310, inland) * 28
  const midMassif = Math.pow(clamp((-z - 230) / 940, 0, 1.25), 1.58) * 195
  const highAlps = Math.pow(clamp((-z - 960) / 1360, 0, 1.15), 1.48) * 165
  // Deep sunlit Tourmalet mountain pass (col saddle) separating the East & West Pyrenean massifs
  const colSaddle = -135 * Math.exp(-(Math.pow((x - 15) / 230, 2) + Math.pow((z + 1380) / 520, 2)))

  // Pyramidal / arête peaks (`pow(exp, 0.7)` + directional ridge spines instead of round Gaussian domes)
  const pyramid = (dx: number, dz: number, rx: number, rz: number) =>
    Math.exp(-Math.pow(Math.hypot(dx / rx, dz / rz), 1.32))
  const eastPeak = 185 * pyramid(x - 410, z + 890, 270, 250)
  const westPeak = 175 * pyramid(x + 425, z + 830, 285, 265)
  const picSummit = 225 * pyramid(x - 355, z + 1640, 340, 320)
  const westSummit = 205 * pyramid(x + 560, z + 1560, 360, 340)
  const eastFlank = 170 * pyramid(x - 860, z + 1560, 390, 370)

  const headlandPromontory = 25 * Math.exp(-(Math.pow((x - 256) / 58, 2) + Math.pow((z - 110) / 60, 2)))
  const westCliff = 62 * Math.exp(-(Math.pow((x + 790) / 230, 2) + Math.pow((z - 75) / 180, 2)))

  // Sculpted alpine arêtes & glacial cirque ribs (steep >35° upper rock faces + clean grassy spurs, zero tiny sawtooth noise)
  const mMask = smooth(130, 580, inland)
  const ridges = alpineCrest(x * 0.0026 + 2.3, z * 0.0026 - 1.1) * 112 * mMask
  const spurs = alpineCrest(x * 0.0052 - 1.4, z * 0.0052 + 3.1) * 34 * smooth(240, 820, inland)
  const rolling = fbm(x * 0.0034, z * 0.0034, 2) * (3.0 + 12 * mMask)

  let h =
    foothills +
    midMassif +
    highAlps +
    colSaddle +
    eastPeak +
    westPeak +
    picSummit +
    westSummit +
    eastFlank +
    headlandPromontory +
    westCliff +
    ridges +
    spurs +
    rolling

  // Fishing-town amphitheatre & flat cobblestone harbour esplanade
  const townMask = Math.exp(-(Math.pow((x - 96) / 128, 2) + Math.pow((z + 36) / 76, 2)))
  const townSlope = QUAY_TOP_Y + clamp((QUAY_WALL_Z - 6 - z) * 0.165, 0, 22)
  h = h * (1 - townMask * 0.78) + townSlope * (townMask * 0.78)

  const quayEsplanade =
    smooth(QUAY_X0 - 8, QUAY_X0 + 6, x) *
    (1 - smooth(QUAY_X1 - 6, QUAY_X1 + 10, x)) *
    smooth(-12, -1, z) *
    (1 - smooth(QUAY_WALL_Z - 1.2, QUAY_WALL_Z + 1.8, z))
  h = h * (1 - quayEsplanade * 0.92) + QUAY_TOP_Y * (quayEsplanade * 0.92)

  // Deep jewel-toned harbour basin, river estuary channel & outer sea shelf
  const isQuayFront = x > QUAY_X0 - 6 && x < QUAY_X1 + 8
  const isEstuaryMouth = x > -104 && x <= QUAY_X0 - 6 && z > 2
  if ((isQuayFront || isEstuaryMouth) && seaDist > -2.5) {
    const drop = smooth(-2.5, 4.5, seaDist)
    const basinDepth = -3.9 - smooth(0, 140, Math.max(0, seaDist)) * 14.5 - smooth(140, 750, Math.max(0, seaDist)) * 18
    h = h * (1 - drop) + basinDepth * drop
  } else if (seaDist > -18) {
    const seaBlend = smooth(-18, 28, seaDist)
    const seabed =
      -1.8 -
      smooth(0, 160, Math.max(0, seaDist)) * 15 -
      smooth(160, 800, Math.max(0, seaDist)) * 20 +
      fbm(x * 0.008, z * 0.008, 2) * 0.5
    h = h * (1 - seaBlend) + seabed * seaBlend
  }

  // Broad U-shaped glacial/riparian river valley & gorge channel (strictly inland)
  const inlandRiverMask = smooth(14, -8, seaDist)
  if (z < 36 && inlandRiverMask > 0.001) {
    const rx = riverCenterX(z)
    const rw = riverHalfWidth(z)
    const dRiver = Math.abs(x - rx)
    const gorgeWidth = 68 + smooth(-180, -1350, z) * 235
    const gorgeCut = Math.exp(-Math.pow(dRiver / gorgeWidth, 2)) * inlandRiverMask
    const rwY = riverWaterY(z)
    const valleyFloor = rwY + 2.2 + smooth(0, gorgeWidth, dRiver) * 26
    h = Math.min(h, h * (1 - gorgeCut * 0.82) + valleyFloor * (gorgeCut * 0.82))

    if (dRiver < rw + 10) {
      const bank = smooth(rw - 1.2, rw + 9.2, dRiver)
      const bedDepth = 2.2 + smooth(-80, 20, z) * 1.8
      const bedY = rwY - bedDepth * (1 - Math.pow(clamp(dRiver / (rw + 1.2), 0, 1), 2))
      const bankTop = Math.max(h, rwY + 0.65)
      const carved = bedY * (1 - bank) + bankTop * bank
      h = h * (1 - inlandRiverMask) + carved * inlandRiverMask
    }
  } else if (z >= 10 && z < 48) {
    const rx = riverCenterX(Math.min(z, 24))
    const dRiver = Math.abs(x - rx)
    if (dRiver < 32) {
      const chan = (1 - smooth(12, 32, dRiver)) * (1 - smooth(24, 48, z))
      h = Math.min(h, h * (1 - chan) + -4.4 * chan)
    }
  }

  return h
}

export interface RoadSample {
  s: number
  x: number
  y: number
  z: number
  tx: number
  tz: number
  bridge: boolean
}

export function buildCoastalRoadSamples(): RoadSample[] {
  const ctrl: Array<[number, number]> = [
    [-760, 42],
    [-560, 30],
    [-380, 24],
    [-220, 18],
    [-128, 15],
    [-86, 14.5],
    [-32, 14.0],
    [22, 10.5],
    [96, 9.5],
    [168, 10.5],
    [214, 6],
    [244, -36],
    [228, -104],
    [286, -175],
    [385, -245],
    [515, -330],
  ]
  const curve = new THREE.CatmullRomCurve3(ctrl.map(([x, z]) => new THREE.Vector3(x, 0, z)))
  const N = 420
  const pts = curve.getPoints(N)
  const out: RoadSample[] = []
  let s = 0
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    if (i > 0) s += p.distanceTo(pts[i - 1])
    const prev = pts[Math.max(0, i - 1)]
    const next = pts[Math.min(pts.length - 1, i + 1)]
    const dx = next.x - prev.x
    const dz = next.z - prev.z
    const L = Math.hypot(dx, dz) || 1
    const tx = dx / L
    const tz = dz / L
    const rx = riverCenterX(p.z)
    const rw = riverHalfWidth(p.z)
    const dRiver = Math.abs(p.x - rx)
    const spanHalf = rw + 10.5
    const bridge = dRiver < spanHalf
    const nx = -tz, nz = tx
    const gMax = Math.max(
      groundHeight(p.x, p.z),
      groundHeight(p.x + nx * 4.2, p.z + nz * 4.2),
      groundHeight(p.x - nx * 4.2, p.z - nz * 4.2),
    )
    let y = Math.max(QUAY_TOP_Y + 0.08, gMax + 0.26)
    if (dRiver < spanHalf + 22) {
      const arch = Math.max(0, 1 - Math.pow(dRiver / (spanHalf + 16), 2))
      const deckY = QUAY_TOP_Y + 0.2 + arch * 3.1
      y = Math.max(y, deckY)
    }
    out.push({ s, x: p.x, y, z: p.z, tx, tz, bridge })
  }
  const sArr = out.map((q) => q.s)
  const rawY = out.map((q) => q.y)
  // Local-linear triangular smoothing (±48 m) + ground-clearance floor so the curved corniche road
  // follows real steep gorge relief and clears the stone bridge deck without ever dipping below terrain
  const sm = new Float64Array(out.length)
  const half = 48
  for (let i = 0; i < out.length; i++) {
    let W = 0, Sx = 0, Sy = 0, Sxx = 0, Sxy = 0
    for (let j = 0; j < out.length; j++) {
      const dx = sArr[j] - sArr[i]
      if (Math.abs(dx) >= half) continue
      const ds = ((j < out.length - 1 ? sArr[j + 1] - sArr[j] : 0) + (j > 0 ? sArr[j] - sArr[j - 1] : 0)) * 0.5 || 1
      const w = (1 - Math.abs(dx) / half) * ds
      W += w
      Sx += w * dx
      Sy += w * rawY[j]
      Sxx += w * dx * dx
      Sxy += w * dx * rawY[j]
    }
    const det = W * Sxx - Sx * Sx
    const fit = W > 0 && Math.abs(det) > 1e-9 * W * W ? (Sxx * Sy - Sx * Sxy) / det : rawY[i]
    sm[i] = Math.max(QUAY_TOP_Y + 0.08, fit, rawY[i] - 0.08)
  }
  // One final gentle ±18 m pass over the floored profile so vertical curves stay C1-smooth everywhere
  for (let i = 0; i < out.length; i++) {
    let W = 0, Sy = 0
    for (let j = 0; j < out.length; j++) {
      const dx = Math.abs(sArr[j] - sArr[i])
      if (dx >= 18) continue
      const w = 1 - dx / 18
      W += w
      Sy += w * sm[j]
    }
    out[i].y = Math.max(QUAY_TOP_Y + 0.08, rawY[i] - 0.04, W > 0 ? Sy / W : sm[i])
  }
  return out
}

export function nearestRoadPoint(
  road: readonly RoadSample[],
  x: number,
  z: number,
): { dist: number; y: number; bridge: boolean } {
  let bestD2 = Infinity
  let bestY = 0
  let bestBridge = false
  for (let i = 0; i + 1 < road.length; i++) {
    const a = road[i]
    const b = road[i + 1]
    const abx = b.x - a.x
    const abz = b.z - a.z
    const len2 = abx * abx + abz * abz || 1e-6
    const t = clamp(((x - a.x) * abx + (z - a.z) * abz) / len2, 0, 1)
    const px = a.x + abx * t
    const pz = a.z + abz * t
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz)
    if (d2 < bestD2) {
      bestD2 = d2
      bestY = a.y + (b.y - a.y) * t
      bestBridge = a.bridge || b.bridge
    }
  }
  return { dist: Math.sqrt(bestD2), y: bestY, bridge: bestBridge }
}

export function sampleRoadAt(road: readonly RoadSample[], s: number, wrap = true): RoadSample {
  const total = road[road.length - 1].s
  const w = wrap ? ((s % total) + total) % total : clamp(s, 0, total)
  let lo = 0
  let hi = road.length - 1
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1
    if (road[mid].s <= w) lo = mid
    else hi = mid
  }
  const a = road[lo]
  const b = road[hi]
  const t = (w - a.s) / Math.max(1e-4, b.s - a.s)
  const tx = a.tx + (b.tx - a.tx) * t
  const tz = a.tz + (b.tz - a.tz) * t
  const L = Math.hypot(tx, tz) || 1
  return {
    s: w,
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    tx: tx / L,
    tz: tz / L,
    bridge: a.bridge || b.bridge,
  }
}

/** The animation loops, but the road ends at two different elevations. */
export function roadGradeAt(road: readonly RoadSample[], s: number, span = 2.5): number {
  const a = sampleRoadAt(road, s - span / 2, false)
  const b = sampleRoadAt(road, s + span / 2, false)
  return b.s > a.s ? (b.y - a.y) / (b.s - a.s) : 0
}

/** Convert Terrae's `paletteLook(biome, season)` directly into `GroundLook` for `terrainColor(...)` */
function makeGroundLook(id: ShowcaseBiome, season: Season): GroundLook {
  const zone = id === 'med-coast' || id === 'garrigue' ? 'med' : 'alps'
  const bl = paletteLook(id, season, seasonLook(season, zone), { snowCover: season === 'winter' ? 0.85 : 0.25 })
  // FR1 dark leaf-litter forest floor (`ground-look.ts` lines 33-35)
  const floor = new THREE.Color(bl.grass.floor).multiplyScalar(0.62).lerp(new THREE.Color('#3b2f1d'), 0.25)
  return {
    low: new THREE.Color(bl.grass.low),
    high: new THREE.Color(bl.grass.high),
    floor,
    fields: bl.fieldsGround.map((h) => new THREE.Color(h)),
    // Authentic Tourmalet / Pyrenees snowline in virtualAlt metres (450 + y * 3.1 -> near summit ~2050 m):
    // ZERO snowcap on 2050 m green/rocky peaks in Summer (snowline 2680 m, matching real Col du Tourmalet!),
    // lingering high summit névé in Spring (1880 m) / Autumn (2150 m), and deep snow blanket in Winter (880 m)!
    snow: season === 'winter' ? 880 : season === 'spring' ? 1880 : season === 'autumn' ? 2180 : 2680,
    scree: new THREE.Color(bl.ground.scree),
    rock: new THREE.Color(bl.ground.rock),
    screeNy: bl.ground.screeNy,
    rockNy: bl.ground.rockNy,
    mottle: bl.ground.mottleAmt > 0 ? new THREE.Color(bl.ground.mottle) : undefined,
    mottleAmt: bl.ground.mottleAmt,
    bed: new THREE.Color(bl.ground.bed),
    beach: SAND.clone(),
    snowAspect: 1,
  }
}

function warpCoord(u: number): number {
  const s = u < 0 ? -1 : 1
  const a = Math.abs(u)
  return s * (0.44 * a + 0.56 * a * a) * WORLD_HALF_M
}

export interface TerrainHandle {
  mesh: THREE.Mesh
  backdropMesh: THREE.Mesh
  facetedMat: THREE.MeshLambertMaterial
  smoothMat: THREE.MeshLambertMaterial
  farFacetedMat: THREE.MeshLambertMaterial
  farSmoothMat: THREE.MeshLambertMaterial
  setSmoothShading(smooth: boolean): void
  repaint(season: Season, biome: ShowcaseBiome, theme: ArtThemeId): void
}

/** Smooth velvety watercolor/serigraph terrain shader: same World v2 wrapRamp + strata + alpenglow + AO + wind waves, with smooth normals! */
function buildSmoothPainterlyTerrainMat(): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: false })
  withWorldPos(m)
  withStrataLite(m)
  withGroundDetail(m, { noise: false, speckle: false, mown: true, slope: true, crease: false })
  withWindWaves(m)
  return withAlpenglow(withBakedAO(wrapRamp(safeNormals(m))))
}

/**
 * Near terrain mesh supporting BOTH World v2's authentic `shadeTerrain` (Painted Facets) AND smooth sculptural
 * Aquarelle/Serigraph shading, plus a 13.5 km Far Pyrenean Backdrop Ring for 4-step atmospheric horizon layering.
 */
export function buildTerrainMesh(
  road: readonly RoadSample[],
  season0: Season,
  biome0: ShowcaseBiome,
  theme0: ArtThemeId = 'aquarelle',
  paintedRelief = false,
): TerrainHandle {
  const N = 216
  const geo = new THREE.PlaneGeometry(2, 2, N, N)
  geo.rotateX(-Math.PI / 2)

  const pos = geo.getAttribute('position') as THREE.BufferAttribute
  const count = pos.count
  const mown = new Float32Array(count)
  const wood = new Float32Array(count)
  const ao = new Float32Array(count)
  const codes = new Uint8Array(count)

  for (let i = 0; i < count; i++) {
    const x = warpCoord(pos.getX(i))
    const z = warpCoord(pos.getZ(i))
    let y = groundHeight(x, z)
    let rDist = Infinity
    if (z > -430 && z < 120 && x > -860 && x < 620) {
      const nr = nearestRoadPoint(road, x, z)
      rDist = nr.dist
      if (!nr.bridge && nr.dist < 34) {
        const targetY = nr.y - 0.38
        const cutK = 1 - smooth(18, 34, nr.dist)
        y = y * (1 - cutK) + Math.min(y, targetY) * cutK
        if (nr.dist < 18) {
          const fillK = 1 - smooth(6.5, 18, nr.dist)
          y = y * (1 - fillK) + Math.max(y, targetY) * fillK
        }
        if (nr.dist < 7.2) y = Math.min(y, nr.y - 0.34)
      }
    }
    pos.setXYZ(i, x, y, z)

    // Mown roadside verge strip (`aMown` for PF2 mown crease!)
    if (rDist < 10.5) mown[i] = 1 - smooth(5.5, 10.5, rDist)

    // Valley & gorge ambient occlusion (`aAO`)
    const avg36 =
      (groundHeight(x + 36, z) + groundHeight(x - 36, z) + groundHeight(x, z + 36) + groundHeight(x, z - 36)) * 0.25
    ao[i] = 1 - clamp((avg36 - y) / 26, 0, 1) * 0.28

    // Assign real Terrae OSM ground codes (`GROUND_CODE.wood`, `PROMENADE_CODE`, `GROUND_CODE.residential`, `RIVERBED_CODE`, etc.)
    const coast = shorelineZ(x)
    const isQuay = x > QUAY_X0 - 4 && x < QUAY_X1 + 4
    const rx = riverCenterX(z)
    const rw = riverHalfWidth(z)
    const rwY = z < 38 ? riverWaterY(z) : 0
    const wPatch = forestPatchAt(x, z, y)
    wood[i] = wPatch * 0.88

    if (!isQuay && y < 1.5 && z > coast - 20) {
      codes[i] = GROUND_CODE.sand
    } else if (z < 30 && Math.abs(x - rx) < rw + 6.5 && y < rwY + 1.6) {
      codes[i] = RIVERBED_CODE
    } else if (x > QUAY_X0 - 2 && x < QUAY_X1 + 2 && z > -14 && z < QUAY_WALL_Z + 1) {
      codes[i] = PROMENADE_CODE
    } else if (x > 2 && x < 196 && z > -115 && z <= -14 && y < 26) {
      codes[i] = GROUND_CODE.residential
    } else if (wPatch > 0.38) {
      codes[i] = GROUND_CODE.wood
    } else if (y < 32 && x < -115 && x > -460 && z < 8 && z > -180) {
      // Valley pasture & patchwork fields around the grazing herds
      codes[i] = noise2(x * 0.008, z * 0.008) > 0.62 ? GROUND_CODE.farmland : GROUND_CODE.grass
    } else {
      codes[i] = GROUND_CODE.grass
    }
  }

  geo.computeVertexNormals()
  geo.setAttribute('aAO', new THREE.BufferAttribute(ao, 1))
  geo.setAttribute('aMown', new THREE.BufferAttribute(mown, 1))
  geo.setAttribute('aWood', new THREE.BufferAttribute(wood, 1))
  const colAttr = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
  geo.setAttribute('color', colAttr)

  // ---------- Far Receding Pyrenean Mountain Backdrop Ring (2.1 km .. 13.5 km north, east & west!) ----------
  // Sits past `fogNearM = 650 m` so `patchAirFog`'s 4 painted gouache haze steps (0.25 / 0.5 / 0.75 / 1.0) layer the distant ranges!
  const FN = 112
  const farGeo = new THREE.PlaneGeometry(27000, 14500, FN, 72)
  farGeo.rotateX(-Math.PI / 2)
  farGeo.translate(0, 0, -8100) // spans z: -850 .. -15350 behind the near valley!
  const fPos = farGeo.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < fPos.count; i++) {
    const fx = fPos.getX(i)
    const fz = fPos.getZ(i)
    // Mask out inside the near terrain square (`|x| < 2120, z > -2120`) so it tucks cleanly underneath the near border
    const insideNear =
      (1 - smooth(1920, 2240, Math.abs(fx))) * (1 - smooth(-1920, -2260, fz))
    const distBack = Math.max(0, -fz - 1600)
    // Dramatic jagged distant Pyrenean chains rising to 1,600 - 2,750 m at 4.5 km, 8 km, and 12 km distance
    const crests = alpineCrest(fx * 0.00075 + 4.1, fz * 0.00075 - 2.3)
    const fineCrests = alpineCrest(fx * 0.0016 - 1.7, fz * 0.0016 + 0.9)
    const range1 = (420 + crests * 480) * Math.exp(-Math.pow((fz + 3900) / 1100, 2))
    const range2 = (680 + crests * 760 + fineCrests * 220) * Math.exp(-Math.pow((fz + 7500) / 1550, 2))
    const range3 = (980 + crests * 1050 + fineCrests * 280) * Math.exp(-Math.pow((fz + 11800) / 2100, 2))
    const baseClimb = smooth(0, 11000, distBack) * 260
    const seaTaper = 1 - smooth(-350, 120, fz)
    const rawY = (baseClimb + range1 + range2 + range3) * seaTaper
    const nearY = Math.abs(fx) <= WORLD_HALF_M && fz >= -WORLD_HALF_M ? groundHeight(fx, fz) - 8 : rawY
    fPos.setY(i, rawY * (1 - insideNear) + Math.min(nearY, rawY) * insideNear)
  }
  farGeo.computeVertexNormals()
  const fColAttr = new THREE.BufferAttribute(new Float32Array(fPos.count * 3), 3)
  farGeo.setAttribute('color', fColAttr)

  const C1 = new THREE.Color()
  const C2 = new THREE.Color()
  const norm = geo.getAttribute('normal') as THREE.BufferAttribute
  const fNorm = farGeo.getAttribute('normal') as THREE.BufferAttribute

  const repaint = (season: Season, primaryBiome: ShowcaseBiome, theme: ArtThemeId) => {
    // Coastal strip blends naturally from Mediterranean coast at sea level into the chosen Pyrenean/Alpine biome up the slopes
    const coastLook = makeGroundLook('med-coast', season)
    const valleyLook = makeGroundLook(primaryBiome, season)
    const highLook = makeGroundLook(primaryBiome === 'med-coast' ? 'alpine-valley' : 'alpine-high', season)

    if (theme === 'aquarelle') {
      // Miyazaki botanical watercolor greens (deeper viridian-sage grass & warm travertine limestone rock)
      valleyLook.low.lerp(new THREE.Color('#6ca248'), 0.34)
      valleyLook.high.lerp(new THREE.Color('#86ad56'), 0.28)
      valleyLook.floor.lerp(new THREE.Color('#1d4b38'), 0.35)
      valleyLook.rock?.lerp(new THREE.Color('#c8c1be'), 0.28)
      valleyLook.scree?.lerp(new THREE.Color('#d8cebc'), 0.3)
    } else if (theme === 'serigraph') {
      // Roger Broders Riviera travel-poster warm golden-olive hills & sun-baked ochre rock
      valleyLook.low.lerp(new THREE.Color('#7fa348'), 0.32)
      valleyLook.high.lerp(new THREE.Color('#b6a85c'), 0.36)
      valleyLook.floor.lerp(new THREE.Color('#234c3e'), 0.38)
      valleyLook.rock?.lerp(new THREE.Color('#cbb69e'), 0.38)
      valleyLook.scree?.lerp(new THREE.Color('#dfd0b6'), 0.38)
    } else if (theme === 'real') {
      // Natural Pyrenean chlorophyll meadows, dark pine litter & neutral weathered granite/limestone
      valleyLook.low.lerp(new THREE.Color('#4f7d36'), 0.34)
      valleyLook.high.lerp(new THREE.Color('#6f8f45'), 0.3)
      valleyLook.floor.lerp(new THREE.Color('#263d28'), 0.36)
      valleyLook.rock?.lerp(new THREE.Color('#8c8c8e'), 0.36)
      valleyLook.scree?.lerp(new THREE.Color('#a8a296'), 0.34)
    } else if (theme === 'ukiyoe') {
      // Mineral malachite & pine-needle greens with warm woodblock sandstone cliffs
      valleyLook.low.lerp(new THREE.Color('#5f8c58'), 0.38)
      valleyLook.high.lerp(new THREE.Color('#88a169'), 0.34)
      valleyLook.floor.lerp(new THREE.Color('#20453a'), 0.4)
      valleyLook.rock?.lerp(new THREE.Color('#b6aa96'), 0.38)
      valleyLook.scree?.lerp(new THREE.Color('#cfc2ab'), 0.38)
    } else if (theme === 'pleinair') {
      // Cézanne Montagne Sainte-Victoire emerald-ochre slopes & warm Provençal limestone
      valleyLook.low.lerp(new THREE.Color('#669c46'), 0.32)
      valleyLook.high.lerp(new THREE.Color('#a4a652'), 0.34)
      valleyLook.floor.lerp(new THREE.Color('#1f503f'), 0.34)
      valleyLook.rock?.lerp(new THREE.Color('#c8b8a8'), 0.34)
      valleyLook.scree?.lerp(new THREE.Color('#dccbb2'), 0.34)
    }

    for (let i = 0; i < count; i++) {
      const x = pos.getX(i)
      const y = pos.getY(i)
      const z = pos.getZ(i)
      const ny = clamp(norm.getY(i), 0, 1)
      const nz = norm.getZ(i)
      const code = codes[i]

      const virtualAlt = 450 + Math.max(0, y) * 3.1
      terrainColor(C1, valleyLook, virtualAlt, ny, x, z, code, nz)

      if (primaryBiome !== 'med-coast' && y < 65 && z > -180) {
        const medK = (1 - smooth(15, 65, y)) * (1 - smooth(-40, -180, z)) * 0.55
        if (medK > 0.01) {
          terrainColor(C2, coastLook, virtualAlt, ny, x, z, code, nz)
          C1.lerp(C2, medK)
        }
      } else if (y > 210) {
        const highK = smooth(210, 360, y) * 0.65
        terrainColor(C2, highLook, virtualAlt, ny, x, z, code, nz)
        C1.lerp(C2, highK)
      }
      // Subtle bare-rock & scree accent on steep upper alpine arêtes so sculptural ridges read crisply even on smooth meshes
      const steepArête = smooth(0.84, 0.72, ny) * smooth(120, 230, y)
      if (steepArête > 0.01 && valleyLook.rock) {
        C1.lerp(valleyLook.rock, steepArête * 0.72)
      }
      colAttr.setXYZ(i, C1.r, C1.g, C1.b)
    }
    colAttr.needsUpdate = true

    const row = PALETTES[primaryBiome]
    const highRow = PALETTES['alpine-high']
    const baseMeadow = new THREE.Color(row.meadow).lerp(new THREE.Color(highRow.meadow), 0.35)
    if (theme === 'aquarelle') baseMeadow.lerp(new THREE.Color('#73a450'), 0.3)
    else if (theme === 'serigraph') baseMeadow.lerp(new THREE.Color('#98a658'), 0.32)
    else if (theme === 'real') baseMeadow.lerp(new THREE.Color('#587e3d'), 0.34)
    else if (theme === 'ukiyoe') baseMeadow.lerp(new THREE.Color('#688e60'), 0.36)
    else if (theme === 'pleinair') baseMeadow.lerp(new THREE.Color('#7ea24e'), 0.32)
    const bandCols = {
      forest: new THREE.Color(row.conifer).multiplyScalar(0.9),
      rock: new THREE.Color(theme === 'serigraph' ? '#c2b09c' : highRow.rock),
      snow: SNOW.clone(),
    }
    const farSnowLine = season === 'winter' ? 520 : season === 'spring' ? 1250 : season === 'autumn' ? 1480 : 1780
    for (let i = 0; i < fPos.count; i++) {
      const fy = fPos.getY(i)
      const fny = clamp(fNorm.getY(i), 0, 1)
      const fnz = fNorm.getZ(i)
      const out = { r: baseMeadow.r, g: baseMeadow.g, b: baseMeadow.b }
      const shadyShift = clamp(-fnz, 0, 1) * 180
      const w = bandWeights({
        alt: fy + 420,
        ny: fny,
        treelineM: 1550,
        snowLineM: farSnowLine - shadyShift,
        cover: 'unknown',
        dry: primaryBiome === 'med-coast' || primaryBiome === 'garrigue',
      })
      paintBands(out, w, bandCols)
      fColAttr.setXYZ(i, out.r, out.g, out.b)
    }
    fColAttr.needsUpdate = true
  }

  repaint(season0, biome0, theme0)

  const facetedMat = shadeTerrain(new THREE.MeshLambertMaterial({ vertexColors: true }), false, false)
  const smoothMat = paintedRelief
    ? shadeTerrain(new THREE.MeshLambertMaterial({ vertexColors: true }), false, false)
    : buildSmoothPainterlyTerrainMat()
  const farFacetedMat = withMountFar(facetFar(new THREE.MeshLambertMaterial({ vertexColors: true })))
  const farSmoothMat = paintedRelief
    ? withMountFar(facetFar(new THREE.MeshLambertMaterial({ vertexColors: true })))
    : withMountFar(wrapRamp(safeNormals(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: false }))))

  const startSmooth = theme0 !== 'facets'
  const mesh = new THREE.Mesh(geo, startSmooth ? smoothMat : facetedMat)
  mesh.receiveShadow = true
  mesh.userData.kind = 'terrain'
  mesh.userData.lookGround = true

  const backdropMesh = new THREE.Mesh(farGeo, startSmooth ? farSmoothMat : farFacetedMat)
  backdropMesh.name = 'far rings'
  backdropMesh.userData.noShadow = true

  return {
    mesh,
    backdropMesh,
    facetedMat,
    smoothMat,
    farFacetedMat,
    farSmoothMat,
    setSmoothShading(smoothShading: boolean) {
      mesh.material = smoothShading ? smoothMat : facetedMat
      backdropMesh.material = smoothShading ? farSmoothMat : farFacetedMat
    },
    repaint,
  }
}

/** Unified World v2 sea bay + deep harbour cove + cascading mountain river mesh */
export function buildWaterMesh(): THREE.BufferGeometry {
  const P: number[] = []
  const depthA: number[] = []
  const seaA: number[] = []
  const shoreA: number[] = []
  const flowA: number[] = []
  const clsA: number[] = []
  const reflA: number[] = []

  const pushVert = (
    x: number, y: number, z: number,
    depth: number, sea: number, shore: number,
    fx: number, fz: number,
    reflAmt: number, reflTone: number,
  ) => {
    P.push(x, y, z)
    depthA.push(depth)
    seaA.push(sea)
    shoreA.push(shore)
    flowA.push(fx, fz, sea > 0.5 ? 0 : 1)
    clsA.push(0)
    reflA.push(reflAmt, reflTone)
  }

  const NX = 164
  const NZ = 108
  const seaX = (ix: number) => warpCoord((ix / NX) * 2 - 1)
  const seaZ = (iz: number) => {
    const t = iz / NZ
    return -18 + (0.28 * t + 0.72 * t * t) * (WORLD_HALF_M + 18)
  }

  const seaV = (ix: number, iz: number) => {
    const x = seaX(ix)
    const z = seaZ(iz)
    const g = groundHeight(x, z)
    const coast = shorelineZ(x)
    const isQuay = x > QUAY_X0 - 4 && x < QUAY_X1 + 4
    const inEstuary = x >= -96 && x <= QUAY_X0 - 4
    const d = Math.max(0.15, -g)
    const rawShore = z - coast
    const shore = isQuay || inEstuary ? Math.max(5.5, rawShore + 5.5) : Math.max(0, rawShore + Math.max(0, -g) * 0.45)
    // `air.state.tones` indices from `biome-air.ts` line 105: [0: wood, 1: meadow, 2: rock, 3: pale facade]
    const harbourRefl = isQuay ? (1 - smooth(12, 105, rawShore)) * 0.75 : (1 - smooth(8, 75, rawShore)) * 0.42
    const toneIdx = isQuay ? 3 : x > 190 ? 2 : 0
    return { x, z, g, d, shore, refl: clamp(harbourRefl, 0, 1), tone: toneIdx }
  }

  for (let iz = 0; iz < NZ; iz++) {
    for (let ix = 0; ix < NX; ix++) {
      const a = seaV(ix, iz), b = seaV(ix + 1, iz), c = seaV(ix + 1, iz + 1), d = seaV(ix, iz + 1)
      if (a.g > 0.45 && b.g > 0.45 && c.g > 0.45 && d.g > 0.45) continue
      for (const v of [a, d, c, a, c, b]) {
        pushVert(v.x, 0, v.z, v.d, 1, v.shore, 0, 0, v.refl, v.tone)
      }
    }
  }

  const RSTEPS = 185
  const RBANKS = 8
  const rz0 = -1420
  const rz1 = 24
  const rivPt = (si: number, bi: number) => {
    const z = rz0 + ((rz1 - rz0) * si) / RSTEPS
    const zNext = z + 4
    const cx = riverCenterX(z)
    const cxNext = riverCenterX(zNext)
    const dx = cxNext - cx
    const dz = 4
    const L = Math.hypot(dx, dz) || 1
    const hw = riverHalfWidth(z) + 2.6
    const u = (bi / RBANKS) * 2 - 1
    const x = cx + u * hw
    const mouthBlend = smooth(10, 24, z)
    const wy = riverWaterY(z) - mouthBlend * 0.1
    const depth = Math.max(0.35, (1 - u * u) * (2.2 + mouthBlend * 2.4))
    const shore = (1 - Math.abs(u)) * hw + mouthBlend * 4.5
    const speed = (1.55 + smooth(-60, -680, z) * 1.45) * (1 - mouthBlend * 0.78)
    const seaMix = mouthBlend
    return { x, y: wy, z, depth, seaMix, shore, fx: (dx / L) * speed, fz: (dz / L) * speed }
  }
  for (let si = 0; si < RSTEPS; si++) {
    for (let bi = 0; bi < RBANKS; bi++) {
      const a = rivPt(si, bi), b = rivPt(si, bi + 1), c = rivPt(si + 1, bi + 1), d = rivPt(si + 1, bi)
      for (const v of [a, d, c, a, c, b]) {
        pushVert(v.x, v.y, v.z, v.depth, v.seaMix, v.shore, v.fx, v.fz, 0.25, 0)
      }
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  geo.setAttribute('wDepth', new THREE.Float32BufferAttribute(depthA, 1))
  geo.setAttribute('wSea', new THREE.Float32BufferAttribute(seaA, 1))
  geo.setAttribute('wShore', new THREE.Float32BufferAttribute(shoreA, 1))
  geo.setAttribute('wFlow', new THREE.Float32BufferAttribute(flowA, 3))
  geo.setAttribute('wClass', new THREE.Float32BufferAttribute(clsA, 1))
  geo.setAttribute('wRefl', new THREE.Float32BufferAttribute(reflA, 2))
  geo.computeBoundingSphere()
  return geo
}

export function buildFarSeaSkirt(): THREE.Mesh {
  const FAR = 26000
  const IN = WORLD_HALF_M - 30
  const P: number[] = []
  const quad = (x0: number, z0: number, x1: number, z1: number) => {
    P.push(x0, -0.08, z0, x0, -0.08, z1, x1, -0.08, z1, x0, -0.08, z0, x1, -0.08, z1, x1, -0.08, z0)
  }
  quad(-FAR, IN, FAR, FAR)
  quad(-FAR, 140, -IN, IN)
  quad(IN, 160, FAR, IN)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  geo.computeVertexNormals()
  const mat = withFarSea(new THREE.MeshLambertMaterial({ color: '#4C9CBC' }))
  const mesh = new THREE.Mesh(geo, mat)
  mesh.userData.kind = 'far-sea'
  mesh.userData.noShadow = true
  return mesh
}

export function buildRoadAndBridge(road: readonly RoadSample[]): { roadMesh: THREE.Mesh; bridgeMesh: THREE.Mesh } {
  const HALF = 3.65
  const SH = 0.9
  const P: number[] = []
  const C: number[] = []
  const R: number[] = []
  const S: number[] = []
  const ASPHALT = new THREE.Color('#474b54')
  const SHOULDER = new THREE.Color('#d0c9ba')
  const SKIRT = new THREE.Color('#a29a8a')

  const prof = [
    { off: -(HALF + SH + 0.55), dy: -1.35, col: SKIRT, rOff: -(HALF + SH + 0.55) },
    { off: -(HALF + SH), dy: -0.01, col: SHOULDER, rOff: -(HALF + SH) },
    { off: -HALF, dy: 0.06, col: ASPHALT, rOff: -HALF },
    { off: 0, dy: 0.09, col: ASPHALT, rOff: 0 },
    { off: HALF, dy: 0.06, col: ASPHALT, rOff: HALF },
    { off: HALF + SH, dy: -0.01, col: SHOULDER, rOff: HALF + SH },
    { off: HALF + SH + 0.55, dy: -1.35, col: SKIRT, rOff: HALF + SH + 0.55 },
  ]

  const vAt = (rs: RoadSample, pi: number) => {
    const pr = prof[pi]
    const nx = -rs.tz
    const nz = rs.tx
    const dy = rs.bridge && (pi === 0 || pi === prof.length - 1) ? -0.28 : pr.dy
    return { x: rs.x + nx * pr.off, y: rs.y + dy, z: rs.z + nz * pr.off, col: pr.col, rOff: pr.rOff, s: rs.s }
  }
  const pushV = (v: ReturnType<typeof vAt>) => {
    P.push(v.x, v.y, v.z)
    C.push(v.col.r, v.col.g, v.col.b)
    R.push(v.rOff, v.s, HALF)
    S.push(0)
  }

  for (let i = 0; i + 1 < road.length; i++) {
    for (let pi = 0; pi + 1 < prof.length; pi++) {
      const a = vAt(road[i], pi), b = vAt(road[i], pi + 1)
      const c = vAt(road[i + 1], pi + 1), d = vAt(road[i + 1], pi)
      // The positive lateral offset is (-tz, tx). Cross it with the tangent for an upward face.
      for (const v of [a, b, c, a, c, d]) pushV(v)
    }
  }

  const rGeo = new THREE.BufferGeometry()
  rGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  rGeo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3))
  rGeo.setAttribute('aRoad', new THREE.Float32BufferAttribute(R, 3))
  rGeo.setAttribute('aSurf', new THREE.Float32BufferAttribute(S, 1))
  rGeo.computeVertexNormals()
  const roadMat = createRoadMaterial()
  roadMat.polygonOffset = true
  roadMat.polygonOffsetFactor = -1
  roadMat.polygonOffsetUnits = -1
  const roadMesh = new THREE.Mesh(rGeo, roadMat)
  roadMesh.receiveShadow = true
  roadMesh.userData.kind = 'road'

  const BP: number[] = []
  const BC: number[] = []
  const STONE = new THREE.Color('#c2b9aa')
  const STONE_WARM = new THREE.Color('#cdc4b4')
  const STONE_DARK = new THREE.Color('#989184')
  const COPING = new THREE.Color('#ded7ca')
  const ESPLANADE = new THREE.Color('#cfc7b8')
  const BOLLARD = new THREE.Color('#343840')

  const pushQuad = (a: number[], b: number[], c: number[], d: number[], col: THREE.Color) => {
    BP.push(...a, ...b, ...c, ...a, ...c, ...d)
    for (let k = 0; k < 6; k++) BC.push(col.r, col.g, col.b)
  }
  const addBox = (
    cx: number, cy: number, cz: number,
    ux: number, uz: number,
    hu: number, hy: number, hv: number,
    col: THREE.Color, top = col,
  ) => {
    const nx = -uz, nz = ux
    const pt = (su: number, sy: number, sv: number) => [
      cx + ux * hu * su + nx * hv * sv,
      cy + hy * sy,
      cz + uz * hu * su + nz * hv * sv,
    ]
    pushQuad(pt(-1, -1, 1), pt(1, -1, 1), pt(1, 1, 1), pt(-1, 1, 1), col)
    pushQuad(pt(1, -1, -1), pt(-1, -1, -1), pt(-1, 1, -1), pt(1, 1, -1), col)
    pushQuad(pt(1, -1, 1), pt(1, -1, -1), pt(1, 1, -1), pt(1, 1, 1), col)
    pushQuad(pt(-1, -1, -1), pt(-1, -1, 1), pt(-1, 1, 1), pt(-1, 1, -1), col)
    pushQuad(pt(-1, 1, 1), pt(1, 1, 1), pt(1, 1, -1), pt(-1, 1, -1), top)
  }

  const bridgePts = road.filter((q) => q.bridge)
  if (bridgePts.length >= 2) {
    const bStart = bridgePts[0]
    const bEnd = bridgePts[bridgePts.length - 1]
    const bx0 = bStart.x, bz0 = bStart.z
    const bx1 = bEnd.x, bz1 = bEnd.z
    const bdx = bx1 - bx0, bdz = bz1 - bz0
    const bLen = Math.hypot(bdx, bdz) || 1
    const ux = bdx / bLen, uz = bdz / bLen
    const nx = -uz, nz = ux
    const bHalfW = HALF + SH + 0.42

    // Sweep each section on the road frame. Level boxes per segment
    // left steps through the asphalt and gaps in the parapets on climbs.
    const beam = (rows: readonly RoadSample[], offset: number, half: number, bottom: number, top: number, col: THREE.Color) => {
      const row = (r: RoadSample) => {
        const at = (d: number, h: number) => [r.x - r.tz * d, r.y + h, r.z + r.tx * d]
        return [at(offset - half, bottom), at(offset + half, bottom), at(offset + half, top), at(offset - half, top)]
      }
      let a = row(rows[0])
      pushQuad(a[0], a[1], a[2], a[3], col)
      for (let i = 1; i < rows.length; i++) {
        const b = row(rows[i])
        for (let k = 0; k < 4; k++) {
          const next = (k + 1) % 4
          pushQuad(a[k], b[k], b[next], a[next], col)
        }
        a = b
      }
      pushQuad(a[3], a[2], a[1], a[0], col)
    }
    const approach = road.filter(r => r.s >= bStart.s - 16 && r.s <= bStart.s)
    if (approach.length > 1) beam(approach, 0, HALF + SH + .35, -bStart.y - 3, -.10, STONE)
    beam(bridgePts, 0, bHalfW + 0.14, -0.62, -0.06, COPING)
    for (const sd of [-1, 1]) {
      const off = (bHalfW - 0.18) * sd
      beam(bridgePts, off, 0.22, -0.07, 0.87, STONE_WARM)
      beam(bridgePts, off, 0.28, 0.87, 1.01, COPING)
    }

    const ARCHES = 4
    const deckAtT = (t: number) => sampleRoadAt(road, bStart.s + t * (bEnd.s - bStart.s)).y
    for (let a = 0; a <= ARCHES; a++) {
      const t = a / ARCHES
      const px = bx0 + bdx * t
      const pz = bz0 + bdz * t
      const deckY = deckAtT(t)
      const pierW = a === 0 || a === ARCHES ? 2.1 : 1.35
      const topY = deckY - 0.45
      const botY = -4.2
      addBox(px, (topY + botY) / 2, pz, ux, uz, pierW, (topY - botY) / 2, bHalfW + 0.22, STONE_DARK, STONE)
      if (a > 0 && a < ARCHES) {
        const cwTop = 2.15
        for (const sd of [-1, 1]) {
          const baseL = [px - ux * pierW + nx * bHalfW * sd, botY, pz - uz * pierW + nz * bHalfW * sd]
          const baseR = [px + ux * pierW + nx * bHalfW * sd, botY, pz + uz * pierW + nz * bHalfW * sd]
          const tipB = [px + nx * (bHalfW + 1.55) * sd, botY, pz + nz * (bHalfW + 1.55) * sd]
          const topL = [baseL[0], cwTop, baseL[2]]
          const topR = [baseR[0], cwTop, baseR[2]]
          const tipT = [tipB[0], cwTop - 0.35, tipB[2]]
          if (sd > 0) {
            pushQuad(baseL, tipB, tipT, topL, STONE_DARK)
            pushQuad(tipB, baseR, topR, tipT, STONE)
            pushQuad(topL, tipT, topR, topL, COPING)
          } else {
            pushQuad(tipB, baseL, topL, tipT, STONE_DARK)
            pushQuad(baseR, tipB, tipT, topR, STONE)
            pushQuad(topR, tipT, topL, topR, COPING)
          }
        }
        for (const sd of [-1, 1]) {
          addBox(px + nx * (bHalfW + 0.16) * sd, (cwTop + deckY + 0.85) / 2, pz + nz * (bHalfW + 0.16) * sd, ux, uz, 0.58, (deckY + 0.85 - cwTop) / 2, 0.24, STONE, COPING)
        }
      }
    }

    const SEG = 10
    for (let a = 0; a < ARCHES; a++) {
      const t0 = a / ARCHES
      const t1 = (a + 1) / ARCHES
      const tMid = (t0 + t1) / 2
      const pierClear0 = t0 + (a === 0 ? 2.0 : 1.3) / bLen
      const pierClear1 = t1 - (a === ARCHES - 1 ? 2.0 : 1.3) / bLen
      const springY = 0.85
      const crownDeckY = deckAtT(tMid) - 0.55
      const archRise = Math.max(1.8, crownDeckY - springY - 0.48)

      for (let s = 0; s < SEG; s++) {
        const ang0 = (s / SEG) * Math.PI
        const ang1 = ((s + 1) / SEG) * Math.PI
        const u0 = pierClear0 + ((1 - Math.cos(ang0)) * 0.5) * (pierClear1 - pierClear0)
        const u1 = pierClear0 + ((1 - Math.cos(ang1)) * 0.5) * (pierClear1 - pierClear0)
        const y0 = springY + Math.sin(ang0) * archRise
        const y1 = springY + Math.sin(ang1) * archRise
        const top0 = deckAtT(u0) - 0.52
        const top1 = deckAtT(u1) - 0.52

        const pAt = (u: number, y: number, side: number) => [
          bx0 + bdx * u + nx * bHalfW * side,
          y,
          bz0 + bdz * u + nz * bHalfW * side,
        ]
        pushQuad(pAt(u0, y0, 1), pAt(u1, y1, 1), pAt(u1, top1, 1), pAt(u0, top0, 1), STONE)
        pushQuad(pAt(u1, y1, -1), pAt(u0, y0, -1), pAt(u0, top0, -1), pAt(u1, top1, -1), STONE_WARM)
        pushQuad(pAt(u1, y1, 1), pAt(u0, y0, 1), pAt(u0, y0, -1), pAt(u1, y1, -1), STONE_DARK)
      }
    }
  }

  const QSEG = 26
  for (let i = 0; i < QSEG; i++) {
    const xA = QUAY_X0 + ((QUAY_X1 - QUAY_X0) * i) / QSEG
    const xB = QUAY_X0 + ((QUAY_X1 - QUAY_X0) * (i + 1)) / QSEG
    const mx = (xA + xB) / 2
    const hw = (xB - xA) / 2 + 0.04
    const stoneCol = i % 2 === 0 ? STONE : STONE_WARM
    addBox(mx, (QUAY_TOP_Y - 3.8) / 2, QUAY_WALL_Z - 0.55, 1, 0, hw, (QUAY_TOP_Y + 3.8) / 2, 0.65, stoneCol, COPING)
    addBox(mx, QUAY_TOP_Y + 0.08, QUAY_WALL_Z - 0.25, 1, 0, hw, 0.12, 0.42, COPING, COPING)
    addBox(mx, QUAY_TOP_Y - 0.26, 5.5, 1, 0, hw, 0.28, 10.6, STONE_DARK, ESPLANADE)
    if (i % 2 === 1) {
      addBox(mx, QUAY_TOP_Y + 0.34, QUAY_WALL_Z - 0.25, 1, 0, 0.16, 0.2, 0.16, BOLLARD)
      addBox(mx, QUAY_TOP_Y + 0.52, QUAY_WALL_Z - 0.25, 1, 0, 0.24, 0.06, 0.2, BOLLARD)
    }
  }
  addBox(-11, (QUAY_TOP_Y - 3.2) / 2, 15.2, 0.98, 0.18, 15.5, (QUAY_TOP_Y + 3.2) / 2, 0.75, STONE_DARK, COPING)

  const bGeo = new THREE.BufferGeometry()
  bGeo.setAttribute('position', new THREE.Float32BufferAttribute(BP, 3))
  bGeo.setAttribute('color', new THREE.Float32BufferAttribute(BC, 3))
  bGeo.computeVertexNormals()
  const bridgeMesh = new THREE.Mesh(bGeo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }))
  bridgeMesh.castShadow = true
  bridgeMesh.receiveShadow = true
  bridgeMesh.userData.kind = 'buildings'
  return { roadMesh, bridgeMesh }
}
