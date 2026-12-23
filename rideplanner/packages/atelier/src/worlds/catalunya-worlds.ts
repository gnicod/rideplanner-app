import { finishRoad } from './finish-road'
import type {
  AtelierBiomeMode,
  AtelierBridgeSpan,
  AtelierCliffFormationSpec,
  AtelierForestZone,
  AtelierGridBounds,
  AtelierHeroCamera,
  AtelierLandmarkSpec,
  AtelierLightOverride,
  AtelierMapLines,
  AtelierMarina,
  AtelierMasiaSpec,
  AtelierProjection,
  AtelierRegionStyle,
  AtelierRoadQuery,
  AtelierRoadStyle,
  AtelierRoutePoint,
  AtelierTerraceWallSpec,
  AtelierTown,
  AtelierTrack,
  AtelierVillage,
  AtelierVillageSpec,
  AtelierWaterfallSpec,
  AtelierWaterStyle,
  AtelierWorldData,
  AtelierWorldId,
} from '../types'

const TRACK_STEP_M = 4
const COARSE_STRIDE = 16

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123
  return n - Math.floor(n)
}

export function noise2(x: number, z: number): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = x - ix
  const fz = z - iz
  const ux = fx * fx * (3 - 2 * fx)
  const uz = fz * fz * (3 - 2 * fz)
  const a = hash2(ix, iz)
  const b = hash2(ix + 1, iz)
  const c = hash2(ix, iz + 1)
  const d = hash2(ix + 1, iz + 1)
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz
}

/** Stacked limestone cingles: flat benches broken by steep risers every `step` metres of height */
export function cingleBands(h: number, step: number, mix = 0.78): number {
  const t = h / step
  const f = t - Math.floor(t)
  const riser = f < 0.62 ? 0 : (f - 0.62) / 0.38
  const benched = (Math.floor(t) + riser * riser * (3 - 2 * riser)) * step
  return h + (benched - h) * mix
}

export function ridgeCrest(x: number, z: number): number {
  let sum = 0
  let amp = 0.56
  let freq = 1
  for (let i = 0; i < 3; i++) {
    const n = 1 - Math.abs((noise2(x * freq, z * freq) - 0.5) * 2)
    sum += Math.pow(n, 1.75) * amp
    freq *= 2.04
    amp *= 0.48
  }
  return sum
}

/** Sharp pyramidal & tetrahedral alpine ridges that slice boldly into the sky */
export function alpinePeakField(px: number, pz: number, freq = 0.00032): number {
  const warpX = px + (noise2(px * 0.00045, pz * 0.00045) - 0.5) * 420
  const warpZ = pz + (noise2(px * 0.00045 + 7.1, pz * 0.00045 - 3.4) - 0.5) * 420
  return Math.pow(ridgeCrest(warpX * freq, warpZ * freq), 2.15)
}

/** 180-deg curved glacial amphitheatre wall wrapping north/west/south behind high valley routes */
export function cirqueWallHeight(
  px: number,
  pz: number,
  cx: number,
  cz: number,
  rIn: number,
  rOut: number,
  hMax: number,
): number {
  const dx = px - cx
  const dz = pz - cz
  const r = Math.hypot(dx, dz)
  const westArc = smooth(cx + 120, cx - 780, px)
  const wallT = smooth(rIn, rOut, r) * westArc
  const couloir = 0.72 + 0.42 * ridgeCrest(px * 0.00075, pz * 0.00075)
  return wallT * hMax * couloir
}

/** Twin opposing V-canyon limestone walls flanking BOTH banks of a river gorge */
export function gorgeCanyonHeight(
  px: number,
  pz: number,
  riverCenterX: (z: number) => number,
  rimHalfW: number,
  plateauH: number,
  wallWidth = 420,
): number {
  const rx = riverCenterX(pz)
  const distFromRiver = Math.abs(px - rx)
  const canyonT = smooth(rimHalfW, rimHalfW + wallWidth, distFromRiver)
  const bench = Math.pow(canyonT, 0.85) * plateauH
  const strata = ridgeCrest(px * 0.00065, pz * 0.00065) * 34 * canyonT
  return bench + strata
}

/** Sculpted volcanic or limestone solitary pyramid cone (optional caldera rim dip) */
export function volcanicConeHeight(
  px: number,
  pz: number,
  peakX: number,
  peakZ: number,
  baseR: number,
  height: number,
  craterR = 0,
): number {
  const d = Math.hypot((px - peakX) * 1.0, (pz - peakZ) * 1.12)
  const slope = Math.pow(Math.max(0, 1 - d / baseR), 1.45) * height
  const ridge = (ridgeCrest(px * 0.0008, pz * 0.0008) - 0.35) * 42 * smooth(baseR * 0.9, baseR * 0.15, d)
  const crater = craterR > 0 ? Math.exp(-Math.pow(d / craterR, 2)) * (height * 0.16) : 0
  return Math.max(0, slope + ridge - crater)
}

function createProjection(lng0: number, lat0: number): AtelierProjection {
  const p = (lat0 * Math.PI) / 180
  const kx = 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p) + 0.118 * Math.cos(5 * p)
  const ky = 111132.92 - 559.82 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p) - 0.0023 * Math.cos(6 * p)
  return {
    lng0,
    lat0,
    kx,
    ky,
    toLocal: (lng, lat) => [(lng - lng0) * kx, -(lat - lat0) * ky],
    toLngLat: (x, z) => [lng0 + x / kx, lat0 - z / ky],
  }
}

function smoothCurvatureProfile(
  s: ArrayLike<number>,
  e: ArrayLike<number>,
  cap: number,
  maxChangePer10m: number,
): number[] {
  const n = e.length
  if (n < 3) return Array.from(e)
  const g = new Array<number>(n - 1)
  const ds = new Array<number>(n - 1)
  for (let i = 0; i < n - 1; i++) {
    ds[i] = Math.max(0.5, s[i + 1] - s[i])
    g[i] = clamp((e[i + 1] - e[i]) / ds[i], -cap, cap)
  }
  for (let pass = 0; pass < 40; pass++) {
    for (let i = 1; i < n - 1; i++) {
      const lim = maxChangePer10m * ((ds[i - 1] + ds[i]) * 0.05)
      if (g[i] - g[i - 1] > lim) g[i] = g[i - 1] + lim
      if (g[i - 1] - g[i] > lim) g[i - 1] = g[i] + lim
    }
  }
  const out = new Array<number>(n)
  out[0] = e[0]
  for (let i = 0; i < n - 1; i++) {
    out[i + 1] = out[i] + g[i] * ds[i]
  }
  return out
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t
  const t3 = t2 * t
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  )
}

export interface AnalyticalWorldConfig {
  id: AtelierWorldId
  worldKind?: 'coastal' | 'mountain'
  regionStyle: AtelierRegionStyle
  biomeMode?: AtelierBiomeMode
  roadStyle?: AtelierRoadStyle
  festiveBanners?: boolean
  flatCorridor?: boolean
  waterStyle: AtelierWaterStyle
  /** Real-world altitude datum at waterSurfaceY (e.g. 196 m, 1244 m, 172 m); HUD shows baseAlt + track.y */
  baseAlt: number
  /** Internal Atelier water plane Y (always 0 so shaders & foliage work identically to Montserrat/Costa Brava) */
  waterSurfaceY?: number
  snowLineY?: number
  originLng: number
  originLat: number
  waypoints: Array<[number, number, number]>
  townStops: Array<{ sFraction: number; name: string }>
  bridgeSpans?: AtelierBridgeSpan[] | ((wpS: readonly number[]) => AtelierBridgeSpan[])
  villageSpecs?: AtelierVillageSpec[] | ((wpS: readonly number[]) => AtelierVillageSpec[])
  villages?: AtelierVillage[]
  marinas?: AtelierMarina[]
  cliffFormations?: AtelierCliffFormationSpec[]
  waterfalls?: AtelierWaterfallSpec[]
  signatureLandmarks?: AtelierLandmarkSpec[]
  masiaSpecs?: AtelierMasiaSpec[]
  terraceWallSpecs?: AtelierTerraceWallSpec[]
  forestZone?: AtelierForestZone
  lightOverride?: AtelierLightOverride
  heroCamera: AtelierHeroCamera
  birdCenters?: Array<[number, number, number]>
  riverCenterX?: (z: number) => number
  riverHalfWidth?: number
  lakeCenter?: [number, number]
  lakeRadiusFn?: (x: number, z: number) => number
  seaSouthOfZ?: (x: number) => number
  extraLandscapeHeight: (x: number, z: number) => number
  minimapRivers?: Array<Array<[number, number]>>
  minimapLakes?: Array<Array<[number, number]>>
  waterBounds?: AtelierGridBounds
  terrainBounds?: AtelierGridBounds
  viaduct?: AtelierWorldData['viaduct']
  aeri?: AtelierWorldData['aeri']
  moteStyle?: AtelierWorldData['moteStyle']
  skyBalloons?: AtelierWorldData['skyBalloons']
  skyAirships?: AtelierWorldData['skyAirships']
  spinningWindmills?: AtelierWorldData['spinningWindmills']
  customSailBoats?: AtelierWorldData['customSailBoats']
}

export const COASTAL_TERRAIN_BOUNDS: AtelierGridBounds = {
  xMin: -2800,
  xSegs: [
    { end: -400, step: 180 },
    { end: 1800, step: 14 },
    { end: 5200, step: 55 },
    { end: 12000, step: 95 },
    { end: 16000, step: 140 },
    { end: 19000, step: 450 },
  ],
  zMin: -4200,
  zSegs: [
    { end: -480, step: 42 },
    { end: -160, step: 14 },
    { end: 260, step: 10 },
    { end: 900, step: 65 },
    { end: 4200, step: 280 },
  ],
}

export const WEST_CORRIDOR_TERRAIN_BOUNDS: AtelierGridBounds = {
  xMin: -18000,
  xSegs: [
    { end: -15800, step: 350 },
    { end: -2600, step: 110 },
    { end: -450, step: 14 },
    { end: 620, step: 8 },
    { end: 2400, step: 140 },
    { end: 8500, step: 360 },
  ],
  zMin: -4500,
  zSegs: [
    { end: -1600, step: 180 },
    { end: -720, step: 32 },
    { end: 620, step: 9 },
    { end: 1160, step: 11 },
    { end: 3600, step: 220 },
  ],
}

const DEFAULT_MOUNTAIN_TERRAIN_BOUNDS: AtelierGridBounds = {
  xMin: -16_000,
  xSegs: [
    { end: -8_000, step: 280 },
    { end: -4_200, step: 220 },
    { end: -2_800, step: 140 },
    { end: -2_450, step: 18 },
    { end: -450, step: 9.5 },
    { end: 420, step: 7.5 },
    { end: 800, step: 35 },
    { end: 2_600, step: 140 },
    { end: 6_500, step: 270 },
    { end: 18_000, step: 700 },
  ],
  zMin: -16_000,
  zSegs: [
    { end: -11_500, step: 250 },
    { end: -7_500, step: 210 },
    { end: -3_400, step: 190 },
    { end: -1_950, step: 160 },
    { end: -1_450, step: 35 },
    { end: -120, step: 9.5 },
    { end: 240, step: 7.5 },
    { end: 1_280, step: 9.5 },
    { end: 1_550, step: 35 },
    { end: 3_200, step: 165 },
    { end: 7_200, step: 370 },
    { end: 16_000, step: 850 },
  ],
}

export function buildAnalyticalWorld(cfg: AnalyticalWorldConfig): AtelierWorldData {
  const proj = createProjection(cfg.originLng, cfg.originLat)
  const waterY = cfg.waterSurfaceY ?? 0
  const wp = cfg.waypoints

  // 1. Sample Catmull-Rom spline finely & track exact arc-length at every control waypoint
  const rawX: number[] = []
  const rawY: number[] = []
  const rawZ: number[] = []
  const rawS: number[] = [0]
  const wpS: number[] = [0]
  const segSub = 48

  for (let i = 0; i < wp.length - 1; i++) {
    const p0 = wp[Math.max(0, i - 1)]
    const p1 = wp[i]
    const p2 = wp[i + 1]
    const p3 = wp[Math.min(wp.length - 1, i + 2)]
    for (let k = i === 0 ? 0 : 1; k <= segSub; k++) {
      const t = k / segSub
      const px = catmullRom(p0[0], p1[0], p2[0], p3[0], t)
      const py = catmullRom(p0[1], p1[1], p2[1], p3[1], t)
      const pz = catmullRom(p0[2], p1[2], p2[2], p3[2], t)
      if (rawX.length > 0) {
        const d = Math.hypot(
          px - rawX[rawX.length - 1],
          pz - rawZ[rawZ.length - 1],
        )
        rawS.push(rawS[rawS.length - 1] + d)
      }
      rawX.push(px)
      rawY.push(py)
      rawZ.push(pz)
    }
    wpS.push(rawS[rawS.length - 1])
  }

  const totalLen = rawS[rawS.length - 1]
  const n = Math.max(400, Math.round(totalLen / TRACK_STEP_M) + 1)
  const s = new Float64Array(n)
  const x = new Float64Array(n)
  const y = new Float64Array(n)
  const z = new Float64Array(n)

  let rawIdx = 0
  const rawElev = new Array<number>(n)
  for (let i = 0; i < n; i++) {
    const sm = (i / (n - 1)) * totalLen
    s[i] = sm
    while (rawIdx < rawS.length - 2 && rawS[rawIdx + 1] < sm) rawIdx++
    const span = Math.max(1e-4, rawS[rawIdx + 1] - rawS[rawIdx])
    const u = clamp((sm - rawS[rawIdx]) / span, 0, 1)
    x[i] = rawX[rawIdx] + (rawX[rawIdx + 1] - rawX[rawIdx]) * u
    z[i] = rawZ[rawIdx] + (rawZ[rawIdx + 1] - rawZ[rawIdx]) * u
    rawElev[i] = rawY[rawIdx] + (rawY[rawIdx + 1] - rawY[rawIdx]) * u
  }

  const smoothE = smoothCurvatureProfile(s, rawElev, 0.088, 0.022)
  for (let i = 0; i < n; i++) {
    y[i] = smoothE[i]
  }

  const track: AtelierTrack = {
    s,
    x,
    y,
    z,
    total: totalLen,
    n,
    baseAlt: cfg.baseAlt,
    truncated: false,
    routeTotal: totalLen,
  }
  const step = totalLen / (n - 1)

  const points: AtelierRoutePoint[] = []
  for (let i = 0; i < n; i += 4) {
    const [lng, lat] = proj.toLngLat(x[i], z[i])
    points.push({ lng, lat, elevation: cfg.baseAlt + y[i], distance: s[i] })
  }
  const last = points[points.length - 1]
  if (!last || Math.abs(last.distance - s[n - 1]) > 0.5) {
    const [lng, lat] = proj.toLngLat(x[n - 1], z[n - 1])
    points.push({ lng, lat, elevation: cfg.baseAlt + y[n - 1], distance: s[n - 1] })
  }

  const bridgeSpans =
    typeof cfg.bridgeSpans === 'function' ? cfg.bridgeSpans(wpS) : (cfg.bridgeSpans ?? [])
  const villageSpecs =
    typeof cfg.villageSpecs === 'function' ? cfg.villageSpecs(wpS) : (cfg.villageSpecs ?? [])

  const towns: AtelierTown[] = cfg.townStops.map((ts) => ({
    atM: Math.round(ts.sFraction * totalLen),
    name: ts.name,
  }))

  // Extrapolated 40 m backward tangent segment before s=0 so road ribbon back-skirt never trenches or clips
  const backDx = x[Math.min(n - 1, 2)] - x[0]
  const backDz = z[Math.min(n - 1, 2)] - z[0]
  const backDy = y[Math.min(n - 1, 2)] - y[0]
  const backLen = Math.hypot(backDx, backDz) || 1
  const backTx = backDx / backLen
  const backTz = backDz / backLen
  const backSlope = backDy / backLen

  const { nearestRoad, finishFrames } = finishRoad(track, queryRoad)
  function queryRoad(px: number, pz: number): AtelierRoadQuery {
    let bestCoarse = 0
    let bestCoarseD2 = Infinity
    for (let i = 0; i < n; i += COARSE_STRIDE) {
      const dx = px - x[i]
      const dz = pz - z[i]
      const d2 = dx * dx + dz * dz
      if (d2 < bestCoarseD2) {
        bestCoarseD2 = d2
        bestCoarse = i
      }
    }

    const lo = Math.max(0, bestCoarse - COARSE_STRIDE - 4)
    const hi = Math.min(n - 2, bestCoarse + COARSE_STRIDE + 4)
    let bestD2 = Infinity
    let bestS = s[bestCoarse]
    let bestY = y[bestCoarse]
    let bestSide = 0

    for (let i = lo; i <= hi; i++) {
      const ax = x[i]
      const az = z[i]
      const vx = x[i + 1] - ax
      const vz = z[i + 1] - az
      const len2 = vx * vx + vz * vz
      const t = len2 > 1e-6 ? clamp(((px - ax) * vx + (pz - az) * vz) / len2, 0, 1) : 0
      const cx = ax + vx * t
      const cz = az + vz * t
      const dx = px - cx
      const dz = pz - cz
      const d2 = dx * dx + dz * dz
      if (d2 < bestD2) {
        bestD2 = d2
        bestS = s[i] + (s[i + 1] - s[i]) * t
        bestY = y[i] + (y[i + 1] - y[i]) * t
        const len = Math.sqrt(len2) || 1
        const rx = -vz / len
        const rz = vx / len
        bestSide = dx * rx + dz * rz
      }
    }

    // Check backward extension [-40 m .. 0 m] near route start
    if (bestS < 20) {
      const ax = x[0] - backTx * 40
      const az = z[0] - backTz * 40
      const vx = backTx * 40
      const vz = backTz * 40
      const len2 = 1600
      const t = clamp(((px - ax) * vx + (pz - az) * vz) / len2, 0, 1)
      const cx = ax + vx * t
      const cz = az + vz * t
      const dx = px - cx
      const dz = pz - cz
      const d2 = dx * dx + dz * dz
      if (d2 < bestD2) {
        bestD2 = d2
        bestS = (t - 1) * 40
        bestY = y[0] + bestS * backSlope
        const rx = -backTz
        const rz = backTx
        bestSide = dx * rx + dz * rz
      }
    }

    return {
      s: bestS,
      dist: Math.sqrt(bestD2),
      roadY: bestY,
      signedSide: bestSide,
    }
  }

  const nearestRoadDist = (px: number, pz: number): number => nearestRoad(px, pz).dist

  const inBridgeSpan = (sm: number): boolean =>
    bridgeSpans.some((bs) => sm >= bs.sStart + 2 && sm <= bs.sEnd - 2)

  const inVillageCorridor = (sm: number): boolean =>
    villageSpecs.some((vs) => sm >= vs.sStart - 16 && sm <= vs.sEnd + 16)

  const riverHalfW = cfg.riverHalfWidth ?? 16
  const coastZ = cfg.seaSouthOfZ ?? ((px: number) => px * 0 + 1800)
  const shoreDist = (px: number, pz: number): number => {
    if (cfg.seaSouthOfZ) {
      return Math.abs(pz - cfg.seaSouthOfZ(px))
    }
    if (cfg.lakeCenter && cfg.lakeRadiusFn) {
      const [lx, lz] = cfg.lakeCenter
      const d = Math.hypot(px - lx, pz - lz)
      return Math.abs(d - cfg.lakeRadiusFn(px, pz))
    }
    if (cfg.riverCenterX) {
      const rd = Math.abs(px - cfg.riverCenterX(pz))
      return Math.abs(rd - riverHalfW)
    }
    return 120
  }

  const rawGroundHeight = (px: number, pz: number): number => {
    let h = cfg.extraLandscapeHeight(px, pz)
    if (cfg.seaSouthOfZ) {
      const cz = cfg.seaSouthOfZ(px)
      const seaDepthT = smooth(cz - 10, cz + 85, pz)
      if (seaDepthT > 0.001) {
        const seaBedY = waterY - clamp((pz - cz) * 0.14, 0.2, 16.0)
        h = h * (1 - seaDepthT) + seaBedY * seaDepthT
      }
    }
    if (cfg.riverCenterX) {
      const rx = cfg.riverCenterX(pz)
      const rd = Math.abs(px - rx)
      const zFade = 1 - smooth(1280, 1780, Math.abs(pz))
      const rw = Math.max(riverHalfW, 20)
      const bankW = cfg.flatCorridor ? rw + 28 : rw + 28
      const carveT = (1 - smooth(rw * 0.72, bankW, rd)) * zFade
      if (carveT > 0.001) {
        const bedY = waterY - 3.4 + noise2(px * 0.05, pz * 0.05) * 0.4
        h = h * (1 - carveT) + bedY * carveT
      }
    }
    if (cfg.lakeCenter && cfg.lakeRadiusFn) {
      const [lx, lz] = cfg.lakeCenter
      const rEdge = cfg.lakeRadiusFn(px, pz)
      const d = Math.hypot(px - lx, pz - lz)
      const basinT = 1 - smooth(rEdge - 14, rEdge + 64, d)
      if (basinT > 0.001) {
        const depthM = clamp((rEdge - d) * 0.06, 0.4, 9.5)
        const bedY = waterY - depthM
        h = h * (1 - basinT) + bedY * basinT
      }
    }
    return h
  }

  const groundHeight = (px: number, pz: number): number => {
    const raw = rawGroundHeight(px, pz)
    const rq = nearestRoad(px, pz)
    if (inBridgeSpan(rq.s)) return raw

    // A height profile may lose hundreds of metres when its grade is capped.
    // Taper excess land above the actual road into a hillside, even beyond
    // the old 112 m shelf. Let the outside of a bend open toward the valley.
    const rise = Math.max(0, rq.dist - 7.2)
    const bank = rq.signedSide < 0 ? 0.46 : 0.27
    const limit = rq.roadY + 2 + rise * (bank + 0.16 * smooth(140, 600, rise))
    const baseH = Math.min(raw, limit)

    const coreR = 7.2
    const isVillage = inVillageCorridor(rq.s)
    if (cfg.flatCorridor) {
      const flatInner = isVillage ? 28 : 14
      // Ease the transition on high embankments to avoid near-vertical walls beside flat stages.
      const shoulderW = (isVillage ? 48 : 34) + Math.min(230, Math.abs(baseH - rq.roadY) * 2.4)
      if (rq.dist <= flatInner) {
        const sd = shoreDist(px, pz)
        const waterRespect = rq.dist <= coreR ? 1 : sd < 18 ? smooth(4, 18, sd) : 1
        const targetY = Math.max(rq.roadY - 0.28, waterY + 0.9)
        return rq.dist <= coreR ? targetY : baseH * (1 - waterRespect) + targetY * waterRespect
      }
      if (rq.dist < shoulderW) {
        const blend = smooth(flatInner, shoulderW, rq.dist)
        const sd = shoreDist(px, pz)
        const waterRespect = sd < 20 ? smooth(5, 20, sd) : 1
        const targetY = Math.max(rq.roadY - 0.28, waterY + 0.9)
        const w = (1 - blend) * waterRespect
        return baseH * (1 - w) + targetY * w
      }
      return baseH
    }

    const shelfW = isVillage ? 68 : 112
    if (rq.dist <= coreR) {
      return Math.max(rq.roadY - 0.18, waterY + 0.9)
    }
    if (rq.dist < shelfW) {
      const d = rq.dist - coreR
      let shelfY = rq.roadY - 0.18
      if (isVillage && rq.dist <= 46) {
        shelfY += rq.signedSide < 0 ? d * 0.025 : -d * 0.025
      } else if (rq.signedSide < 0) {
        shelfY += Math.min(26, Math.max(0, d - 1.2) * 0.13 + d * d * 0.0011)
      } else {
        shelfY -= Math.min(32, d * 0.16 + d * d * 0.0008)
      }
      shelfY = Math.max(shelfY, waterY + 0.75)
      const outerBlur = smooth(coreR + 24, shelfW, rq.dist)
      const sd = shoreDist(px, pz)
      const waterRespect = sd < 24 ? smooth(6, 24, sd) : 1
      const w = (1 - outerBlur) * waterRespect
      return baseH * (1 - w) + shelfY * w
    }
    return baseH
  }

  const waterDepth = (px: number, pz: number): number => {
    const gh = groundHeight(px, pz)
    const d = waterY - gh
    return d > 0.02 ? d : 0
  }

  const majorRoad: Array<[number, number]> = []
  for (let i = 0; i < n; i += 14) {
    majorRoad.push([x[i], z[i]])
  }
  majorRoad.push([x[n - 1], z[n - 1]])

  const minimapLines: AtelierMapLines = {
    major: [majorRoad],
    minor: [],
    rivers: cfg.minimapRivers ?? [],
    lakes: cfg.minimapLakes ?? [],
  }

  const villages: AtelierVillage[] =
    cfg.villages ??
    villageSpecs.map((vs) => {
      const mid = clamp(Math.round(((vs.sStart + vs.sEnd) * 0.5) / step), 0, n - 1)
      return {
        id: vs.id,
        name: vs.name,
        centerX: x[mid],
        centerZ: z[mid],
        radius: Math.max(85, (vs.sEnd - vs.sStart) * 0.48),
      }
    })

  return {
    id: cfg.id,
    worldKind: cfg.worldKind ?? 'mountain',
    regionStyle: cfg.regionStyle,
    biomeMode: cfg.biomeMode,
    roadStyle: cfg.roadStyle,
    festiveBanners: cfg.festiveBanners,
    waterStyle: cfg.waterStyle,
    waterSurfaceY: waterY,
    snowLineY: cfg.snowLineY,
    lightOverride: cfg.lightOverride,
    cliffFormations: cfg.cliffFormations,
    waterfalls: cfg.waterfalls,
    signatureLandmarks: cfg.signatureLandmarks,
    villageSpecs,
    masiaSpecs: cfg.masiaSpecs,
    terraceWallSpecs: cfg.terraceWallSpecs,
    forestZone: cfg.forestZone,
    originLng: cfg.originLng,
    originLat: cfg.originLat,
    proj,
    track,
    points,
    towns,
    marinas: cfg.marinas ?? [],
    villages,
    minimapLines,
    bridgeSpans,
    heroCamera: cfg.heroCamera,
    viaduct: cfg.viaduct,
    aeri: cfg.aeri,
    birdCenters: cfg.birdCenters,
    moteStyle: cfg.moteStyle,
    skyBalloons: cfg.skyBalloons,
    skyAirships: cfg.skyAirships,
    spinningWindmills: cfg.spinningWindmills,
    customSailBoats: cfg.customSailBoats,
    terrainBounds: cfg.terrainBounds ?? DEFAULT_MOUNTAIN_TERRAIN_BOUNDS,
    waterBounds: cfg.waterBounds,
    nearestRoad,
    finishFrames,
    groundHeight,
    waterDepth,
    nearestRoadDist,
    shoreDist,
    coastZ,
  }
}

// =========================================================================
// STAGE 2 (Catalunya): Cingles de Berti & Sant Miquel del Fai (~11.6 km)
// =========================================================================
export function buildCinglesBertiData(): AtelierWorldData {
  const riverCenterX = (z: number): number => 240 + Math.sin(z * 0.0038) * 48

  // 10 wide east-west switchbacks (~280-340 m apart, ~11.6 km total, baseAlt = 196 m -> summit ~745 m real)
  const waypoints: Array<[number, number, number]> = [
    [410, 14, 1180], // 0: Start east valley approach
    [335, 16, 920], // 1: Valley approach
    [245, 18, 660], // 2: Crosses Riu Tenes arch bridge!
    [130, 26, 440], // 3: Riells del Fai south street
    [20, 38, 120], // 4: Riells del Fai north plaza
    [-120, 74, -680], // 5: Leg 1 north cove
    [-260, 115, -1180], // 6: Hairpin 1 north
    [-410, 178, -560], // 7: Leg 2 heading south overlooking valley & bridge
    [-435, 245, 680], // 8: Leg 2 south bend
    [-585, 285, 1080], // 9: Hairpin 2 south
    [-725, 345, 340], // 10: Leg 3 climbing facing ochre Cingles & twin waterfalls!
    [-750, 398, -760], // 11: Hairpin 3 north
    [-965, 442, -1080], // 12: Turn toward Sant Miquel terrace
    [-1085, 488, -180], // 13: Sant Miquel del Fai sanctuary terrace!
    [-1130, 524, 620], // 14: Hairpin 4 south
    [-1360, 550, 860], // 15: High rim switchback
    [-1490, 566, 80], // 16: Cingles upper corniche
    [-1740, 580, -760], // 17: Rim traverse north
    [-2040, 592, -320], // 18: Cingles de Berti plateau overlook
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1400; z <= 1400; z += 140) {
    riverLine.push([riverCenterX(z), z])
  }

  return buildAnalyticalWorld({
    id: 'cingles-berti-ghibli',
    worldKind: 'mountain',
    regionStyle: 'catalan-limestone',
    biomeMode: 'catalan-cingles',
    waterStyle: 'river',
    baseAlt: 196,
    waterSurfaceY: 0,
    originLng: 2.192,
    originLat: 41.714,
    waypoints,
    townStops: [
      { sFraction: 0.08, name: 'Riells del Fai' },
      { sFraction: 0.72, name: 'Sant Miquel del Fai' },
      { sFraction: 0.97, name: 'Cingles de Berti' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[2] - 42), sEnd: wpS[2] + 42, pierCount: 2 }],
    villageSpecs: (wpS) => [
      {
        id: 'riells-del-fai',
        name: 'Riells del Fai',
        sStart: wpS[2] + 95,
        sEnd: wpS[4] - 20,
        side: 0,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: true,
      },
      {
        id: 'sant-miquel-fai',
        name: 'Sant Miquel del Fai',
        sStart: wpS[13] - 110,
        sEnd: wpS[13] + 110,
        side: -1,
        hasPlaza: true,
        density: 'hamlet',
        mountainStyle: true,
      },
    ],
    // Cliffs offset cleanly uphill west of the final road rim (x = -1260 .. -2150) so they frame the sky without intersecting the climb!
    cliffFormations: [
      { x: -1350, z: -220, rx: 165, rz: 120, botY: 180, topY: 640, yaw: 0.25, leanX: -12, leanZ: 8, kind: 'fortress', phase: 0.4, ribFreq: 6, steps: 9, tintHex: '#e2c5a2' },
      { x: -1620, z: -560, rx: 185, rz: 130, botY: 220, topY: 710, yaw: 0.42, leanX: -14, leanZ: 10, kind: 'cliff-wall', phase: 1.3, ribFreq: 7, steps: 10, tintHex: '#dcb993' },
      { x: -1950, z: -180, rx: 170, rz: 120, botY: 280, topY: 745, yaw: 0.28, leanX: -10, leanZ: 14, kind: 'fortress', phase: 2.1, ribFreq: 6, steps: 9, tintHex: '#e5cab0' },
      { x: -2150, z: -640, rx: 190, rz: 130, botY: 320, topY: 800, yaw: -0.22, leanX: 12, leanZ: 16, kind: 'fortress', phase: 3.0, ribFreq: 7, steps: 9, tintHex: '#dec09d' },
      { x: -2260, z: 120, rx: 185, rz: 125, botY: 310, topY: 765, yaw: 0.38, leanX: 14, leanZ: -12, kind: 'gorra', phase: 4.1, ribFreq: 6, steps: 10, tintHex: '#d5b89a' },
      { x: -2280, z: -980, rx: 210, rz: 140, botY: 380, topY: 880, yaw: 0.2, leanX: 0, leanZ: 0, kind: 'fortress', phase: 5.2, ribFreq: 6, steps: 9, tintHex: '#d8c2aa' },
    ],
    waterfalls: [
      { topX: -1275, topY: 545, topZ: -185, botX: -1220, botY: 245, botZ: -165, width: 15, tintHex: '#d8f1fa' },
      { topX: -1565, topY: 615, topZ: -515, botX: -1510, botY: 285, botZ: -475, width: 13, tintHex: '#def4fc' },
    ],
    signatureLandmarks: [
      { kind: 'sanctuary', x: -1185, z: -165, yaw: -0.35, scale: 0.92, wallHex: '#ebd6b6', roofHex: '#b26749' },
      { kind: 'chapel', x: -2010, z: -290, yaw: 0.55, scale: 1.05, wallHex: '#e6d4b8', roofHex: '#a95d40' },
    ],
    masiaSpecs: [
      { x: 350, z: 740, yaw: 0.35, w: 12, h: 6.2, d: 9.5, wallHex: '#ecdbb8', roofHex: '#b56c4d', pergola: true },
      { x: -160, z: 140, yaw: -0.25, w: 13, h: 6.5, d: 10, wallHex: '#e4cca4', roofHex: '#aa5f43', pergola: true },
      { x: -580, z: 110, yaw: 0.85, w: 11.5, h: 5.8, d: 9, wallHex: '#eddcc0', roofHex: '#bc7556' },
    ],
    terraceWallSpecs: [
      { x0: 95, z0: 310, x1: 145, z1: 230, height: 2.2 },
      { x0: -260, z0: -120, x1: -210, z1: -215, height: 2.4 },
    ],
    // Holm-oak (alzina) maquis on the benches, few cypresses
    forestZone: { oakRatio: 0.86, cypressRatio: 0.14, pineRatio: 0.0, valleyClusterTarget: 240, palette: 'holm-oak' },
    // Dry Vallès afternoon: warm low sun raking across the cliff bands
    lightOverride: {
      sunAzDeg: 238,
      sunElDeg: 27,
      sunColor: '#ffd9a2',
      sunIntensity: 1.6,
      bounceTint: '#e8b878',
      fogColor: '#eadcc0',
      skyTop: '#3a72c0',
      skyMid: '#8ab6de',
      skyBot: '#f3dcb2',
    },
    heroCamera: {
      camOffset: [145, 118, 240],
      lookAt: [-1260, 410, -240],
      fadeDistM: 225,
    },
    birdCenters: [
      [-1150, 560, -240],
      [-1600, 680, -360],
      [210, 120, 480],
    ],
    riverCenterX,
    riverHalfWidth: 16,
    minimapRivers: [riverLine],
    waterBounds: {
      xMin: -220,
      xSegs: [
        { end: 90, step: 24 },
        { end: 410, step: 6.5 },
        { end: 720, step: 24 },
      ],
      zMin: -3_600,
      zSegs: [
        { end: -1_200, step: 130 },
        { end: 1_300, step: 16 },
        { end: 3_600, step: 140 },
      ],
    },
    // Smooth regional slope aligned with East->West hairpin climb so roads never trench
    extraLandscapeHeight: (px, pz) => {
      const distOut = Math.hypot(px - 240, pz - 180)
      const smoothHillside = 8 + smooth(260, -1750, px) * 542 + ridgeCrest(px * 0.00055, pz * 0.00055) * 42
      const cliffRise = smooth(-1220, -2100, px) * 145
      const farRing = smooth(1850, 6400, distOut) * (410 + ridgeCrest(px * 0.00028, pz * 0.00028) * 620)
      // The cingles: the whole escarpment steps up in pale limestone benches (the road shelf flattens its own corridor)
      return cingleBands(smoothHillside + cliffRise, 58) + farRing
    },
  })
}

// =========================================================================
// STAGE 5 (Catalunya): Vallter 2000 · Alt Ter Pyrenees (~12.2 km)
// =========================================================================
export function buildVallterData(): AtelierWorldData {
  const riverCenterX = (z: number): number => 245 + Math.cos(z * 0.0036) * 42

  // 10 wide alpine switchbacks climbing 12 m -> 795 m above river (~12.2 km total, HUD shows 1256 m -> 2039 m real altitude)
  const waypoints: Array<[number, number, number]> = [
    [400, 12, 1180],
    [325, 14, 900],
    [235, 16, 620],
    [115, 28, -860],
    [-20, 48, -1320],
    [-170, 115, -920],
    [-310, 178, -210],
    [-460, 255, 740],
    [-490, 332, 1090],
    [-650, 398, 440],
    [-780, 468, -420],
    [-820, 538, -850],
    [-1050, 602, -270],
    [-1180, 662, 690],
    [-1240, 712, 1120],
    [-1470, 745, 440],
    [-1600, 766, -610],
    [-1780, 782, -1160],
    [-2020, 795, 90],
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1500; z <= 1400; z += 150) {
    riverLine.push([riverCenterX(z), z])
  }

  return buildAnalyticalWorld({
    id: 'vallter-ghibli',
    worldKind: 'mountain',
    regionStyle: 'catalan-pyrenees',
    biomeMode: 'pyrenees-alpine',
    waterStyle: 'river',
    baseAlt: 1244,
    waterSurfaceY: 0,
    snowLineY: 690, // 1244 + 690 = 1934 m: late-lying snow in the cirque, black pine up to ~1860 m
    originLng: 2.266,
    originLat: 42.392,
    waypoints,
    townStops: [
      { sFraction: 0.09, name: 'Setcases' },
      { sFraction: 0.69, name: "Mirador d'Ull de Ter" },
      { sFraction: 0.97, name: 'Vallter 2000' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[2] - 42), sEnd: wpS[2] + 42, pierCount: 2 }],
    villageSpecs: (wpS) => [
      {
        id: 'setcases',
        name: 'Setcases',
        sStart: wpS[2] + 95,
        sEnd: wpS[4] - 25,
        side: 0,
        hasPlaza: true,
        density: 'town',
        mountainStyle: true,
      },
    ],
    // Granite cirque amphitheatre walls carved in terrain + Bastiments spire rock
    cliffFormations: [
      { x: -1820, z: -1150, rx: 240, rz: 150, botY: 440, topY: 1220, yaw: -0.35, leanX: 8, leanZ: 12, kind: 'agulla', phase: 1.9, ribFreq: 6, steps: 10, tintHex: '#b4bcc6' },
    ],
    waterfalls: [
      { topX: -1345, topY: 880, topZ: -1120, botX: -1295, botY: 575, botZ: -985, width: 11, tintHex: '#e3f7ff' },
    ],
    signatureLandmarks: [
      { kind: 'chalet-refuge', x: -1260, z: -220, yaw: -0.45, scale: 1.0, roofHex: '#4b525c' },
      { kind: 'ski-lodge', x: -1995, z: -210, yaw: 0.55, scale: 1.25, roofHex: '#3f4752' },
      { kind: 'ski-lift', x: -2075, z: -330, yaw: Math.PI, scale: 1.1 },
      { kind: 'ski-lift', x: -2010, z: -620, yaw: Math.PI + 0.35, scale: 0.9 },
    ],
    // Black pine to the treeline, then bare pasture, scree and snow
    forestZone: { oakRatio: 0.06, cypressRatio: 0.0, pineRatio: 0.94, valleyClusterTarget: 80, palette: 'alpine-pine' },
    // Thin, cold high-mountain air: white sun, cobalt sky, little haze
    lightOverride: {
      sunAzDeg: 132,
      sunElDeg: 38,
      sunColor: '#fff8ec',
      sunIntensity: 1.72,
      shadowTint: '#4a64a8',
      bounceTint: '#c8d8e8',
      fogColor: '#a9c2de',
      skyTop: '#1b56b2',
      skyMid: '#62a0e2',
      skyBot: '#d4e4f4',
    },
    heroCamera: {
      camOffset: [-65, 92, 235],
      lookAt: [-1350, 560, -480],
      fadeDistM: 225,
    },
    birdCenters: [
      [-1150, 760, -440],
      [-1650, 920, -680],
    ],
    riverCenterX,
    riverHalfWidth: 14,
    minimapRivers: [riverLine],
    waterBounds: {
      xMin: -180,
      xSegs: [
        { end: 90, step: 24 },
        { end: 410, step: 6.5 },
        { end: 720, step: 24 },
      ],
      zMin: -3_600,
      zSegs: [
        { end: -1_200, step: 140 },
        { end: 1_300, step: 16 },
        { end: 3_600, step: 140 },
      ],
    },
    // Glacial cirque amphitheatre walls + sharp Pyrenees peaks behind Setcases valley
    extraLandscapeHeight: (px, pz) => {
      const distOut = Math.hypot(px - 220, pz - 150)
      const pyreneesSlope = 8 + smooth(260, -1820, px) * 785 + ridgeCrest(px * 0.00055, pz * 0.00055) * 48
      const cirqueWall = cirqueWallHeight(px, pz, -750, -320, 1450, 2250, 560)
      const farAlps = smooth(1900, 6800, distOut) * (420 + alpinePeakField(px, pz, 0.00028) * 1150)
      return pyreneesSlope + cirqueWall + farAlps
    },
  })
}

// =========================================================================
// STAGE 3 (Catalunya): Estany de Banyoles & Rocacorba (~12.0 km)
// =========================================================================
export function buildRocacorbaData(): AtelierWorldData {
  // Lake basin east of x ~ 85 centered around (380, 140)
  const lakeCenter: [number, number] = [380, 140]
  const lakeRadiusFn = (px: number, pz: number): number => {
    const dx = px - lakeCenter[0]
    const dz = pz - lakeCenter[1]
    const ang = Math.atan2(dz, dx)
    return 285 + 58 * Math.cos(ang * 2 - 0.5) + 28 * Math.sin(ang * 3 + 0.4)
  }

  const lakePoly: Array<[number, number]> = []
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2
    const tx = lakeCenter[0] + Math.cos(a) * 290
    const tz = lakeCenter[1] + Math.sin(a) * 290
    const r = lakeRadiusFn(tx, tz)
    lakePoly.push([lakeCenter[0] + Math.cos(a) * r, lakeCenter[1] + Math.sin(a) * r])
  }

  // Starts hugging Banyoles lakeside boulevard past stilt pesqueres -> Porqueres -> 9 forested switchbacks -> Pujarnol -> Rocacorba (~12.0 km)
  const waypoints: Array<[number, number, number]> = [
    [130, 4, 860], // 0: South lakefront promenade
    [55, 4, 430], // 1: Passing wooden stilt pesqueres & crystal water!
    [45, 5, 40], // 2: Estany north waterfront
    [-65, 18, -280], // 3: Porqueres Romanesque square entry
    [-210, 38, -360], // 4: Porqueres village west
    [-345, 92, -1120], // 5: Hairpin 1 north
    [-510, 168, -420], // 6: Leg 2 south balcony looking back at turquoise Lake Banyoles!
    [-545, 245, 720], // 7: Hairpin 2 south
    [-735, 295, 1080], // 8: Hairpin turn
    [-885, 362, 260], // 9: Leg 3 Pujarnol valley climb
    [-945, 428, -920], // 10: Hairpin 3 north
    [-1185, 476, -1040], // 11: Leg 4 near Pujarnol bell-gable hamlet
    [-1285, 520, -160], // 12: Pujarnol terrace
    [-1335, 558, 660], // 13: Hairpin 4 panoramic turn
    [-1565, 586, 820], // 14: South balcony overlooking Garrotxa plain
    [-1680, 598, -20], // 15: Upper volcanic spur
    [-1860, 608, -940], // 16: North volcanic crest
    [-2030, 615, -160], // 17: Crest balcony turn
    [-2080, 620, -680], // 18: Santuari de Rocacorba rocky prow finish
  ]

  return buildAnalyticalWorld({
    id: 'rocacorba-ghibli',
    worldKind: 'mountain',
    regionStyle: 'catalan-volcanic',
    biomeMode: 'catalan-forest',
    waterStyle: 'lake',
    baseAlt: 172,
    waterSurfaceY: 0,
    originLng: 2.752,
    originLat: 42.126,
    waypoints,
    townStops: [
      { sFraction: 0.06, name: 'Estany de Banyoles' },
      { sFraction: 0.16, name: 'Porqueres' },
      { sFraction: 0.67, name: 'Pujarnol' },
      { sFraction: 0.97, name: 'Rocacorba' },
    ],
    villageSpecs: (wpS) => [
      {
        id: 'porqueres',
        name: 'Porqueres',
        sStart: wpS[3] - 40,
        sEnd: wpS[4] + 120,
        side: 0,
        hasPlaza: true,
        density: 'town',
        mountainStyle: true,
      },
      {
        id: 'pujarnol',
        name: 'Pujarnol',
        sStart: wpS[12] - 110,
        sEnd: wpS[12] + 110,
        side: 0,
        hasPlaza: false,
        density: 'hamlet',
        mountainStyle: true,
      },
    ],
    cliffFormations: [
      { x: -2220, z: -560, rx: 165, rz: 105, botY: 360, topY: 820, yaw: 0.42, leanX: 16, leanZ: 12, kind: 'cliff-wall', phase: 0.5, ribFreq: 6, steps: 10, tintHex: '#8c7e72' },
      { x: -2320, z: -240, rx: 145, rz: 90, botY: 420, topY: 790, yaw: -0.25, leanX: 8, leanZ: 14, kind: 'fortress', phase: 1.8, ribFreq: 7, steps: 9, tintHex: '#7e7268' },
      { x: -2180, z: -860, rx: 175, rz: 110, botY: 390, topY: 860, yaw: 0.15, leanX: 10, leanZ: -10, kind: 'fortress', phase: 2.6, ribFreq: 6, steps: 10, tintHex: '#96887a' },
    ],
    signatureLandmarks: [
      { kind: 'boathouse', x: 105, z: 365, yaw: 0.05, scale: 1.0, roofHex: '#b25e42' },
      { kind: 'boathouse', x: 96, z: 225, yaw: -0.05, scale: 0.95, roofHex: '#a9583c' },
      { kind: 'boathouse', x: 98, z: 85, yaw: 0.12, scale: 1.05, roofHex: '#ba684a' },
      { kind: 'chapel', x: -145, z: -275, yaw: -0.4, scale: 1.15, wallHex: '#e6d6bc', roofHex: '#aa5b3e' },
      { kind: 'sanctuary', x: -2060, z: -640, yaw: 0.45, scale: 0.92, wallHex: '#e8d7be', roofHex: '#ad5e40' },
      // The relay masts that crown Rocacorba, visible from the whole climb
      { kind: 'radio-mast', x: -2150, z: -775, yaw: 0.3, scale: 1.0 },
      { kind: 'radio-mast', x: -2185, z: -690, yaw: -0.2, scale: 0.72 },
    ],
    masiaSpecs: [
      { x: -115, z: 160, yaw: 0.2, w: 12.5, h: 6.4, d: 9.8, wallHex: '#ead8b8', roofHex: '#b46949', pergola: true },
      { x: -690, z: 140, yaw: -0.35, w: 12, h: 6.0, d: 9.2, wallHex: '#e2cca8', roofHex: '#aa5f42' },
      { x: -1310, z: -65, yaw: 0.65, w: 11.5, h: 5.8, d: 9, wallHex: '#ecdbb8', roofHex: '#b87051', pergola: true },
    ],
    terraceWallSpecs: [
      { x0: 10, z0: 360, x1: 5, z1: 120, height: 1.8 },
      { x0: -1200, z0: -180, x1: -1280, z1: -260, height: 2.2 },
    ],
    // Deep humid oak and chestnut forest closing over the climb
    forestZone: { oakRatio: 0.9, cypressRatio: 0.04, pineRatio: 0.06, valleyClusterTarget: 420, palette: 'chestnut' },
    // Soft damp Garrotxa morning: mist off the lake, green-grey haze
    lightOverride: {
      sunAzDeg: 98,
      sunElDeg: 24,
      sunColor: '#fff0cf',
      sunIntensity: 1.42,
      bounceTint: '#b8d0a8',
      fogColor: '#c8d8cc',
      skyTop: '#5288c4',
      skyMid: '#9ec4de',
      skyBot: '#e0ecdc',
    },
    heroCamera: {
      camOffset: [-32, 34, 96],
      lookAt: [115, 8, 255],
      fadeDistM: 225,
    },
    birdCenters: [
      [210, 58, 160],
      [-1050, 460, -180],
      [-1780, 680, -480],
    ],
    lakeCenter,
    lakeRadiusFn,
    minimapLakes: [lakePoly],
    waterBounds: {
      xMin: -60,
      xSegs: [
        { end: 780, step: 8.5 },
        { end: 1_200, step: 65 },
      ],
      zMin: -320,
      zSegs: [{ end: 740, step: 8.5 }],
    },
    extraLandscapeHeight: (px, pz) => {
      const dLake = Math.hypot(px - lakeCenter[0], pz - lakeCenter[1])
      const hillside = 5 + smooth(40, -1850, px) * 615 + ridgeCrest(px * 0.00055, pz * 0.00055) * 38
      const cragRim = smooth(-1820, -2300, px) * 110
      const farRing = smooth(1950, 6400, dLake) * (360 + ridgeCrest(px * 0.00028, pz * 0.00028) * 560)
      return hillside + cragRim + farRing
    },
  })
}
