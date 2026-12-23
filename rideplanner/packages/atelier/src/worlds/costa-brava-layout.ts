import { finishRoad } from './finish-road'
import type {
  AtelierMarina,
  AtelierMapLines,
  AtelierProjection,
  AtelierRoadQuery,
  AtelierRoutePoint,
  AtelierTown,
  AtelierTrack,
  AtelierVillage,
  AtelierWorldData,
} from '../types'

const ORIGIN_LNG = 3.162
const ORIGIN_LAT = 42.368
const TARGET_LENGTH_M = 15_000
const TRACK_STEP_M = 4
const COARSE_STRIDE = 25

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const gauss = (x: number, mu: number, sigma: number) => Math.exp(-Math.pow((x - mu) / sigma, 2))

function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123
  return n - Math.floor(n)
}

function noise2(x: number, z: number): number {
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

function ridgeCrest(x: number, z: number): number {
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
  for (let pass = 0; pass < 36; pass++) {
    for (let i = 1; i < n - 1; i++) {
      const lim = maxChangePer10m * ((ds[i - 1] + ds[i]) * 0.05)
      if (g[i] - g[i - 1] > lim) g[i] = g[i - 1] + lim
      else if (g[i - 1] - g[i] > lim) g[i] = g[i - 1] - lim
    }
    for (let i = n - 2; i >= 1; i--) {
      const lim = maxChangePer10m * ((ds[i - 1] + ds[i]) * 0.05)
      if (g[i - 1] - g[i] > lim) g[i - 1] = g[i] + lim
      else if (g[i] - g[i - 1] > lim) g[i - 1] = g[i] - lim
    }
  }
  const out = new Array<number>(n)
  out[0] = e[0]
  for (let i = 0; i < n - 1; i++) {
    out[i + 1] = clamp(out[i] + clamp(g[i], -cap, cap) * ds[i], e[i + 1] - 6, e[i + 1] + 6)
  }
  return out
}

/**
 * East-looking Costa Brava coastal spine:
 * - Starts on Port de Llançà southwestern bluff (-120, +58) overlooking horseshoe marina (12, +14)
 * - Curves NNE then East behind waterfront promenade (-22, -56) -> (+140, -64)
 * - Keeps mountains strictly inland (-Z) so looking East (+X) reveals open Mediterranean capes & sky!
 */
function rawSpine(u: number): [number, number] {
  const x =
    -120 +
    11_480 * u -
    48 * Math.sin(smooth(0.0, 0.022, u) * Math.PI) +
    105 * Math.sin(u * Math.PI * 2) +
    160 * gauss(u, 0.54, 0.045)
  const z =
    58 -
    132 * smooth(0.0, 0.024, u) -
    45 * smooth(0.02, 0.08, u) +
    125 * gauss(u, 0.135, 0.045) - // Cap Ras headland
    190 * gauss(u, 0.28, 0.05) + // Cala Garbet crescent
    140 * gauss(u, 0.39, 0.045) - // Punta de s'Arnella
    265 * gauss(u, 0.49, 0.048) + // El Port de la Selva harbour amphitheatre
    155 * gauss(u, 0.59, 0.045) - // Punta de la Creu
    620 * gauss(u, 0.74, 0.085) + // Serra de Rodes scenic climb
    145 * Math.sin(u * Math.PI * 14) * gauss(u, 0.74, 0.078) +
    165 * gauss(u, 0.94, 0.055) + // Cap de Creus ridge promenade
    60 * u
  return [x, z]
}

function targetElevationAt(s: number): number {
  const base =
    19.8 -
    9.8 * smooth(0, 420, s) +
    18.5 * smooth(680, 1980, s) -
    14.0 * smooth(2350, 3900, s) +
    46.0 * smooth(4050, 5200, s) -
    51.0 * smooth(5350, 6750, s) +
    16.0 * smooth(6950, 8150, s) +
    161.0 * smooth(8300, 11850, s) -
    112.0 * smooth(12050, 13850, s) +
    18.0 * smooth(13950, 14850, s)
  return Math.max(7.2, base)
}

/** Analytical Costa Brava coastline z(x): horseshoe start bay + foreground terrace shelf + receding capes */
function computeCoastZ(x: number): number {
  let z = 22 + 0.004 * x
  // Southwestern cliff bluff cradling s=0 road (-120, +58) safely inland
  z += 98 * gauss(x, -152, 68)
  // Western foreground village shelf below start road parapet (-110..-35) for terraced cottages
  z += 52 * gauss(x, -72, 46)
  // Deep turquoise Port de Llançà horseshoe bay centered at (22, -4), leaving 28–58 m waterfront town amphitheatre below highway!
  z -= 34 * gauss(x, 22, 48)
  // Right-hand pine-and-villa headland peninsula framing east mouth of bay
  z += 80 * gauss(x, 134, 48)

  // Downstream bays & receding rocky Mediterranean capes visible stepping across East sea horizon!
  z -= 210 * gauss(x, 3050, 290) // Cala Garbet bay
  z -= 265 * gauss(x, 5480, 265) // El Port de la Selva harbour
  z -= 200 * gauss(x, 10150, 250) // Cala Tavallera

  z += 145 * gauss(x, 560, 125) // Cape 1 visible past Llançà mouth
  z += 220 * gauss(x, 1450, 240) // Cap Ras promontory (keeps headland road safely dry!)
  z += 180 * gauss(x, 4250, 210) // Punta de s'Arnella
  z += 215 * gauss(x, 6680, 230) // Punta de la Creu
  z += 235 * gauss(x, 11380, 295) // Far de Cap de Creus

  const quietBay = 1 - gauss(x, 10, 95) * 0.78
  z += (Math.sin(x * 0.0044) * 18 + Math.cos(x * 0.012 + 0.7) * 9) * quietBay
  return z
}

export function buildCostaBravaData(): AtelierWorldData {
  const proj = createProjection(ORIGIN_LNG, ORIGIN_LAT)

  const denseN = 4500
  const rx = new Float64Array(denseN)
  const rz = new Float64Array(denseN)
  const rs = new Float64Array(denseN)
  for (let i = 0; i < denseN; i++) {
    const [px, pz] = rawSpine(i / (denseN - 1))
    rx[i] = px
    rz[i] = pz
    if (i > 0) rs[i] = rs[i - 1] + Math.hypot(px - rx[i - 1], pz - rz[i - 1])
  }
  const rawTotal = rs[denseN - 1]

  const n = Math.floor(TARGET_LENGTH_M / TRACK_STEP_M) + 1
  const s = new Float64Array(n)
  const x = new Float64Array(n)
  const z = new Float64Array(n)
  const rawEle = new Array<number>(n)

  let j = 0
  for (let k = 0; k < n; k++) {
    const dist = k === n - 1 ? TARGET_LENGTH_M : k * TRACK_STEP_M
    const mappedS = (dist / TARGET_LENGTH_M) * rawTotal
    while (j < denseN - 2 && rs[j + 1] < mappedS) j++
    const span = rs[j + 1] - rs[j]
    const t = span > 1e-6 ? clamp((mappedS - rs[j]) / span, 0, 1) : 0
    s[k] = dist
    x[k] = lerp(rx[j], rx[j + 1], t)
    z[k] = lerp(rz[j], rz[j + 1], t)
    rawEle[k] = targetElevationAt(dist)
  }

  for (let pass = 0; pass < 2; pass++) {
    const ox = Float64Array.from(x)
    const oz = Float64Array.from(z)
    for (let k = 1; k < n - 1; k++) {
      const r = Math.min(3, k, n - 1 - k)
      let sx = 0
      let sz = 0
      for (let q = -r; q <= r; q++) {
        sx += ox[k + q]
        sz += oz[k + q]
      }
      x[k] = sx / (2 * r + 1)
      z[k] = sz / (2 * r + 1)
    }
  }

  let acc = 0
  const postS = new Float64Array(n)
  for (let k = 1; k < n; k++) {
    acc += Math.hypot(x[k] - x[k - 1], z[k] - z[k - 1])
    postS[k] = acc
  }
  const sScale = TARGET_LENGTH_M / acc
  for (let k = 0; k < n; k++) {
    s[k] = postS[k] * sScale
    rawEle[k] = targetElevationAt(s[k])
  }

  const cleanY = smoothCurvatureProfile(s, rawEle, 0.1, 0.022)
  const y = new Float64Array(n)
  for (let k = 0; k < n; k++) y[k] = Math.max(6.2, cleanY[k])

  const track: AtelierTrack = {
    n,
    s,
    x,
    z,
    y,
    baseAlt: 0,
    total: s[n - 1],
    truncated: false,
    routeTotal: s[n - 1],
  }

  const coarseCount = Math.ceil(n / COARSE_STRIDE)
  const coarseIdx = new Int32Array(coarseCount)
  for (let c = 0; c < coarseCount; c++) coarseIdx[c] = Math.min(n - 1, c * COARSE_STRIDE)

  const { nearestRoad, finishFrames } = finishRoad(track, queryRoad)
  function queryRoad(px: number, pz: number): AtelierRoadQuery {
    let bestC = 0
    let secondC = 0
    let bestD2 = Infinity
    let secondD2 = Infinity
    for (let c = 0; c < coarseCount; c++) {
      const idx = coarseIdx[c]
      const dx = px - x[idx]
      const dz = pz - z[idx]
      const d2 = dx * dx + dz * dz
      if (d2 < bestD2) {
        secondD2 = bestD2
        secondC = bestC
        bestD2 = d2
        bestC = c
      } else if (d2 < secondD2) {
        secondD2 = d2
        secondC = c
      }
    }

    let bestDist2 = Infinity
    let bestS = 0
    let bestY = y[0]
    let bestSide = 1

    const scanWindow = (centerIdx: number) => {
      const i0 = Math.max(0, centerIdx - COARSE_STRIDE - 2)
      const i1 = Math.min(n - 2, centerIdx + COARSE_STRIDE + 1)
      for (let i = i0; i <= i1; i++) {
        const ax = x[i]
        const az = z[i]
        const bx = x[i + 1]
        const bz = z[i + 1]
        const vx = bx - ax
        const vz = bz - az
        const len2 = vx * vx + vz * vz
        const t = len2 > 1e-8 ? clamp(((px - ax) * vx + (pz - az) * vz) / len2, 0, 1) : 0
        const qx = ax + vx * t
        const qz = az + vz * t
        const dx = px - qx
        const dz = pz - qz
        const d2 = dx * dx + dz * dz
        if (d2 < bestDist2) {
          bestDist2 = d2
          bestS = s[i] + (s[i + 1] - s[i]) * t
          bestY = y[i] + (y[i + 1] - y[i]) * t
          const len = Math.sqrt(len2) || 1
          bestSide = (dx * -vz + dz * vx) / len
        }
      }
    }

    scanWindow(coarseIdx[bestC])
    if (secondC !== bestC && secondD2 < bestD2 * 2.2) scanWindow(coarseIdx[secondC])

    return {
      s: bestS,
      dist: Math.sqrt(bestDist2),
      roadY: bestY,
      signedSide: bestSide,
    }
  }

  const coastZ = (px: number) => computeCoastZ(px)
  const shoreDist = (px: number, pz: number) => pz - computeCoastZ(px)

  const groundHeight = (px: number, pz: number): number => {
    const cz = computeCoastZ(px)
    const sd = pz - cz
    const inland = Math.max(0, -sd)
    const rq = nearestRoad(px, pz)

    let h: number
    if (sd > 0) {
      const shelf = clamp(sd / 42, 0, 1)
      const deep = clamp((sd - 42) / 135, 0, 1)
      const rockLedge = Math.max(0, ridgeCrest(px * 0.008 + 1.1, pz * 0.008 - 0.5) - 0.52) * 3.8 * (1 - smooth(8, 55, sd))
      h = -0.35 - Math.pow(shelf, 1.12) * 4.2 - deep * 9.5 + rockLedge
      if (rq.dist < 17) {
        const drop = smooth(4.9, 17, rq.dist) * Math.max(4.0, rq.roadY + 2.5)
        h = lerp(h, rq.roadY - 0.36 - drop, 1 - smooth(5.0, 17, rq.dist))
      }
    } else {
      // Mountains sit cleanly in upper-left (-X / deep -Z) while eastern coastal capes stay low & dramatic!
      const llancaPeak = 78 * gauss(px + 210, 0, 230) * gauss(pz + 320, 0, 240)
      const rodesPeak = 240 * gauss(px - 5350, 0, 620) * gauss(pz + 1150, 0, 480)
      const creusMassif = 75 * gauss(px - 10950, 0, 440) * gauss(pz - 120, 0, 380)
      const eastCapeReliefDamp = 1.0 - 0.68 * smooth(120, 450, px) * (1.0 - smooth(2400, 3800, px))
      const ridges = ridgeCrest(px * 0.0022 + 3.4, pz * 0.0022 - 1.9) * 44 * smooth(130, 560, inland) * eastCapeReliefDamp
      const headlandRocky =
        13 *
        smooth(0, 60, inland) *
        (gauss(px, 128, 52) + gauss(px, 560, 120) + gauss(px, 1450, 220) + gauss(px, 6680, 240) + gauss(px, 11320, 260))

      if (rq.signedSide > 0) {
        // Gentle inhabitable terrace slope between road and beach so cascading tiers of cottages step smoothly below parapet
        const tCoast = clamp(inland / Math.max(12, rq.signedSide + inland), 0, 1)
        const ease = tCoast * tCoast * (3 - 2 * tCoast)
        const llancaShelf = gauss(px + 55, 0, 125)
        const baseSlope = lerp(0.25, 0.45, llancaShelf) + (rq.roadY - lerp(0.52, 0.65, llancaShelf)) * ease
        const quayFlat = Math.max(
          gauss(px - 18, 0, 68) * (1 - smooth(8, 44, inland)),
          gauss(px - 5480, 0, 140) * (1 - smooth(12, 80, inland)),
        )
        h = lerp(baseSlope, 1.8 + smooth(8, 46, inland) * 3.4, quayFlat * 0.72)
        h += headlandRocky * smooth(0, 16, rq.signedSide) * (1 - quayFlat) * 0.72
        if (rq.dist < 14) {
          const drop = smooth(4.9, 14, rq.signedSide) * Math.min(2.8, Math.max(1.0, rq.roadY * 0.14))
          const nearTarget = rq.roadY - 0.38 - drop
          h = lerp(h, nearTarget, 1 - smooth(4.9, 14, rq.dist))
        }
      } else {
        // Left uphill cliff cut beside s=0..145m + coastal mountains tucked cleanly inland-left
        const uDist = Math.max(0, -rq.signedSide - 6.8)
        const startCliffBoost = gauss(px + 108, 0, 64) * gauss(pz - 12, 0, 66) * smooth(0.5, 11, uDist) * 6.5
        const berm = smooth(0, 6.2, uDist) * 1.15
        const hillRise =
          (smooth(3.5, 55, uDist) * 10.5 + Math.pow(clamp(Math.max(0, uDist - 7) / 310, 0, 2.0), 1.25) * 44.0) * eastCapeReliefDamp
        const mountainExtra = (llancaPeak + rodesPeak + creusMassif + ridges) * smooth(45, 240, uDist)
        h = rq.roadY - 0.36 + berm + hillRise + startCliffBoost + mountainExtra
      }

      const farEnd = smooth(210, 620, rq.dist)
      if (farEnd > 0.01) {
        const farBase =
          (smooth(0, 220, inland) * 24 + Math.pow(clamp(inland / 1150, 0, 1.5), 1.38) * 135) * eastCapeReliefDamp +
          ridges +
          headlandRocky
        h = lerp(h, farBase, farEnd)
      }
    }

    if (rq.dist <= 7.2) {
      h = rq.roadY - 0.44
    }
    return h
  }

  const waterDepth = (px: number, pz: number): number => Math.max(0, -groundHeight(px, pz))
  const nearestRoadDist = (px: number, pz: number): number => nearestRoad(px, pz).dist

  const points: AtelierRoutePoint[] = []
  for (let k = 0; k < n; k += 5) {
    const [lng, lat] = proj.toLngLat(x[k], z[k])
    points.push({ lng, lat, elevation: y[k], distance: s[k] })
  }
  if ((n - 1) % 5 !== 0) {
    const [lng, lat] = proj.toLngLat(x[n - 1], z[n - 1])
    points.push({ lng, lat, elevation: y[n - 1], distance: s[n - 1] })
  }

  const towns: AtelierTown[] = [
    { atM: 45, name: 'Port de Llançà' },
    { atM: 6450, name: 'El Port de la Selva' },
    { atM: 14150, name: 'Far de Cap de Creus' },
  ]

  // Marina centered right inside Port de Llançà's crystal turquoise horseshoe harbor
  const llancaBayZ = computeCoastZ(22) + 46
  const selvaBayZ = computeCoastZ(5560) + 125

  const marinas: AtelierMarina[] = [
    {
      id: 'marina-llanca',
      centerX: 22,
      centerZ: llancaBayZ,
      basinRadius: 68,
      entranceAngle: -0.3,
      breakwaterPts: [
        [104, computeCoastZ(104) + 2],
        [92, llancaBayZ + 18],
        [62, llancaBayZ + 28],
        [24, llancaBayZ + 28],
      ],
      beaconX: 24,
      beaconZ: llancaBayZ + 28,
      pontoons: [
        { x0: -14, z0: llancaBayZ - 4, x1: 36, z1: llancaBayZ + 14, slips: 9 },
        { x0: 4, z0: llancaBayZ - 16, x1: 54, z1: llancaBayZ + 4, slips: 9 },
        { x0: 20, z0: llancaBayZ - 24, x1: 62, z1: llancaBayZ - 4, slips: 7 },
      ],
    },
    {
      id: 'marina-selva',
      centerX: 5560,
      centerZ: selvaBayZ,
      basinRadius: 102,
      entranceAngle: -0.3,
      breakwaterPts: [
        [5688, selvaBayZ - 62],
        [5666, selvaBayZ + 18],
        [5606, selvaBayZ + 68],
        [5515, selvaBayZ + 72],
      ],
      beaconX: 5515,
      beaconZ: selvaBayZ + 72,
      pontoons: [
        { x0: 5488, z0: selvaBayZ - 30, x1: 5556, z1: selvaBayZ + 24, slips: 8 },
        { x0: 5532, z0: selvaBayZ - 44, x1: 5600, z1: selvaBayZ + 10, slips: 8 },
        { x0: 5576, z0: selvaBayZ - 52, x1: 5636, z1: selvaBayZ - 4, slips: 7 },
      ],
    },
  ]

  const llancaChurchZ = -22
  const selvaChurchZ = computeCoastZ(5460) - 56
  const creusSpot = { x: x[n - 1], z: z[n - 1] }

  const villages: AtelierVillage[] = [
    {
      id: 'llanca',
      name: 'Port de Llançà',
      centerX: 6,
      centerZ: computeCoastZ(6) - 24,
      radius: 185,
      churchAt: [-86, llancaChurchZ],
      waterfrontArc: { x0: -48, z0: computeCoastZ(-48) - 5, x1: 58, z1: computeCoastZ(58) - 5 },
    },
    {
      id: 'port-de-la-selva',
      name: 'El Port de la Selva',
      centerX: 5470,
      centerZ: computeCoastZ(5470) - 60,
      radius: 190,
      churchAt: [5460, selvaChurchZ],
      waterfrontArc: { x0: 5340, z0: computeCoastZ(5340) - 18, x1: 5590, z1: computeCoastZ(5590) - 18 },
    },
    {
      id: 'cap-de-creus',
      name: 'Far de Cap de Creus',
      centerX: creusSpot.x + 18,
      centerZ: creusSpot.z + 28,
      radius: 95,
      lighthouseAt: [creusSpot.x + 28, creusSpot.z + 32],
    },
  ]

  const seaPolygon: Array<[number, number]> = []
  for (let px = -900; px <= 12800; px += 120) seaPolygon.push([px, computeCoastZ(px)])
  seaPolygon.push([12800, 3200], [-900, 3200])

  const majorRoad: Array<[number, number]> = []
  for (let k = 0; k < n; k += 6) majorRoad.push([x[k], z[k]])
  majorRoad.push([x[n - 1], z[n - 1]])

  const minimapLines: AtelierMapLines = {
    major: [majorRoad],
    minor: marinas.map((m) => m.breakwaterPts),
    rivers: [],
    lakes: [seaPolygon],
  }

  return {
    id: 'costa-brava-ghibli',
    worldKind: 'coastal',
    originLng: ORIGIN_LNG,
    originLat: ORIGIN_LAT,
    proj,
    track,
    points,
    towns,
    marinas,
    villages,
    minimapLines,
    heroCamera: {
      camOffset: [-18, 15.8, 30],
      lookAt: [24, 9.2, 6],
      fadeDistM: 180,
    },
    nearestRoad,
    finishFrames,
    groundHeight,
    waterDepth,
    nearestRoadDist,
    shoreDist,
    coastZ,
  }
}
