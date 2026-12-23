import type { RoutePoint } from '@terrae/engine/simulation'
import { localProjection } from '@terrae/engine/simulation'
import { limitProfileCurvature } from '@terrae/engine/simulation'
import { TRACK_STEP_M, type Track } from '@terrae/engine/simulation'
import type { MapLines } from '@terrae/engine/scene-kit'
import type { RoadQuery, ScenicMarina, ScenicTown, ScenicVillage, ScenicWorldData } from './types'

const ORIGIN_LNG = 3.162
const ORIGIN_LAT = 42.368
const TARGET_LENGTH_M = 15_000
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

/**
 * Smooth coastal spine x(u), z(u) for u in [0..1].
 * - Starts on the sunlit bluff overlooking Port de Llançà (heading NNE so Llançà's crescent bay sits immediately ahead-right)
 * - Sweeps past Cales de Garbet & cliffside corniche
 * - Drops into the whitewashed harbour amphitheatre of El Port de la Selva
 * - Climbs smoothly inland up Coll de la Creu / Serra de Rodes
 * - Finishes along a dramatic ridge run out to Far de Cap de Creus lighthouse
 */
function rawSpine(u: number): [number, number] {
  // Advances steadily from Port de Llançà (-230, 145) past Cala Garbet & El Port de la Selva to Cap de Creus (~11,300, 210)
  // Path sinuosity adds ~3.7 km over ~11.5 km straight-line span => ~15,000 m natural arc length without scaling distortion
  const x =
    -230 +
    11_550 * u +
    140 * Math.sin(u * Math.PI * 2) -
    185 * gauss(u, 0.04, 0.055) +
    160 * gauss(u, 0.54, 0.045)
  const z =
    145 -
    320 * smooth(0.0, 0.075, u) -
    195 * gauss(u, 0.055, 0.042) + // Port de Llançà bay crescent loop
    150 * gauss(u, 0.145, 0.045) - // Cap Ras bluff
    180 * gauss(u, 0.28, 0.05) + // Cala Garbet crescent
    145 * gauss(u, 0.39, 0.045) - // headland before Port de la Selva
    255 * gauss(u, 0.49, 0.048) + // El Port de la Selva harbour sweep
    155 * gauss(u, 0.59, 0.045) - // Punta de la Creu headland
    610 * gauss(u, 0.74, 0.085) + // Serra de Rodes scenic climb sweeping inland with panoramic bay view
    145 * Math.sin(u * Math.PI * 14) * gauss(u, 0.74, 0.078) + // sweeping switchback bends on climb
    165 * gauss(u, 0.94, 0.055) + // Cap de Creus ridge promenade
    80 * u
  return [x, z]
}

/** Target road height above sea level (metres) as a function of exact road distance s (0..15000) */
function targetElevationAt(s: number): number {
  const base =
    19.5 -
    8.8 * smooth(0, 620, s) + // Llançà panoramic start bluff descending toward harbour corniche
    18.0 * smooth(820, 2100, s) - // gentle scenic rise onto Cap Ras headland
    14.0 * smooth(2350, 3900, s) + // dip toward Cala Garbet
    46.0 * smooth(4050, 5200, s) - // dramatic cliff corniche climb (60 m)
    51.0 * smooth(5350, 6750, s) + // glide down into El Port de la Selva waterfront (~9.5 m)
    16.0 * smooth(6950, 8150, s) + // exit rise from harbour
    161.0 * smooth(8300, 11850, s) - // Coll de la Creu / Serra de Rodes sustained climb (~186 m summit!)
    112.0 * smooth(12050, 13850, s) + // sweeping descent toward Cap de Creus peninsula
    18.0 * smooth(13950, 14850, s) // final punchy ramp to Far de Cap de Creus lighthouse (~92 m)
  return Math.max(7.5, base)
}

/** Analytical Costa Brava coastline z(x): stays seaward (+z) of the coastal road while curving deeply into crescent coves */
function computeCoastZ(x: number): number {
  let z = 65 + 0.009 * x
  // Southwestern headland bluff under the Llançà start corniche so the road perches dramatically on a coastal cliff
  z += 235 * gauss(x, -260, 165)
  // Major sheltered crescent bays curving inland toward the waterfronts
  z -= 235 * gauss(x, 155, 195) // Port de Llançà crescent bay
  z -= 210 * gauss(x, 3050, 290) // Cala Garbet bay
  z -= 265 * gauss(x, 5480, 265) // El Port de la Selva crescent bay & harbour
  z -= 200 * gauss(x, 10150, 250) // Cala Tavallera cove before Cap de Creus
  // Rocky golden-sienna promontories jutting out into the cerulean Mediterranean
  z += 205 * gauss(x, 960, 225) // Cap Ras promontory east of Llançà
  z += 165 * gauss(x, 4250, 210) // Punta de s'Arnella
  z += 210 * gauss(x, 6680, 230) // Punta de la Creu headland
  z += 235 * gauss(x, 11380, 295) // Cap de Creus dramatic eastern cape!
  // Fine organic coastal coves & rocky tooth modulation
  z += Math.sin(x * 0.0042) * 24 + Math.cos(x * 0.0115 + 0.8) * 12
  return z
}

/** Smooth polyline + spatial acceleration for the Costa Brava 15 km scenic corridor */
export function buildCostaBravaData(): ScenicWorldData {
  const proj = localProjection(ORIGIN_LNG, ORIGIN_LAT)

  // 1. Dense oversample of rawSpline, compute arc length, then resample at exact 4 m step to 15,000 m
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

  // Smooth corners once softly so curvature is effortless across all turns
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

  // Recalculate exact arc distances s[k] after corner relaxation without shifting landmarks off computeCoastZ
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

  // Enforce C2 grade & curvature smoothness so smart-trainer FTMS and visual road pitch stay natural
  const cleanY = limitProfileCurvature(s, rawEle, { cap: 0.12, maxChangePer10m: 0.022 })
  const y = new Float64Array(n)
  for (let k = 0; k < n; k++) y[k] = Math.max(6.2, cleanY[k])

  const track: Track = {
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

  // Coarse spatial index every COARSE_STRIDE samples for fast nearestRoad lookup
  const coarseCount = Math.ceil(n / COARSE_STRIDE)
  const coarseIdx = new Int32Array(coarseCount)
  for (let c = 0; c < coarseCount; c++) coarseIdx[c] = Math.min(n - 1, c * COARSE_STRIDE)

  const nearestRoad = (px: number, pz: number): RoadQuery => {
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
          // Right-of-travel vector: (-tz, tx)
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
    const sd = pz - cz // + seaward, - inland
    const inland = Math.max(0, -sd)
    const rq = nearestRoad(px, pz)

    let h: number
    if (sd > 0) {
      // Seaward seabed sloping gently near beaches/marinas, deeper offshore
      const shelf = clamp(sd / 46, 0, 1)
      const deep = clamp((sd - 46) / 140, 0, 1)
      const rockLedge = Math.max(0, ridgeCrest(px * 0.008 + 1.1, pz * 0.008 - 0.5) - 0.52) * 3.8 * (1 - smooth(8, 55, sd))
      h = -0.35 - Math.pow(shelf, 1.15) * 4.2 - deep * 9.5 + rockLedge
      if (rq.dist < 18) {
        const drop = smooth(4.9, 17.5, rq.dist) * Math.max(4.0, rq.roadY + 2.5)
        h = lerp(h, rq.roadY - 0.34 - drop, 1 - smooth(5.0, 18, rq.dist))
      }
    } else {
      // Natural distant mountain relief far inland
      const llancaPeak = 95 * gauss(px + 80, 0, 340) * gauss(pz + 560, 0, 320)
      const rodesPeak = 240 * gauss(px - 5350, 0, 620) * gauss(pz + 1150, 0, 480)
      const creusMassif = 75 * gauss(px - 10950, 0, 440) * gauss(pz - 120, 0, 380)
      const ridges = ridgeCrest(px * 0.0022 + 3.4, pz * 0.0022 - 1.9) * 58 * smooth(80, 480, inland)
      const headlandRocky = 14 * smooth(0, 70, inland) * (gauss(px, 960, 240) + gauss(px, 6680, 240) + gauss(px, 11320, 260))

      if (rq.signedSide > 0) {
        // Seaward coastal slope anchored continuously from roadY down to sea level 0 m at shoreline (never blocks sea view or forms canyons!)
        const tCoast = clamp(inland / Math.max(14, rq.signedSide + inland), 0, 1)
        const ease = tCoast * tCoast * (3 - 2 * tCoast)
        const baseSlope = 0.25 + (rq.roadY - 0.55) * ease
        const quayFlat = Math.max(
          gauss(px - 135, 0, 125) * (1 - smooth(12, 70, inland)),
          gauss(px - 5480, 0, 140) * (1 - smooth(12, 80, inland)),
        )
        h = lerp(baseSlope, 2.4 + smooth(8, 60, inland) * 4.5, quayFlat * 0.65)
        h += headlandRocky * smooth(0, 18, rq.signedSide) * (1 - quayFlat) * 0.65
        // Gentle drop right past outer edge of road shoulder
        if (rq.dist < 14) {
          const drop = smooth(4.9, 13.5, rq.signedSide) * Math.min(3.2, Math.max(1.2, rq.roadY * 0.16))
          const nearTarget = rq.roadY - 0.34 - drop
          h = lerp(h, nearTarget, 1 - smooth(4.9, 14, rq.dist))
        }
      } else {
        // Landward / uphill side anchored smoothly to roadY (gentle berm for first 10 m so grid chords never clip asphalt)
        const uDist = Math.max(0, -rq.signedSide - 5.0)
        const berm = smooth(0, 6.0, uDist) * 0.95
        const hillRise =
          smooth(4.0, 55, uDist) * 14.0 +
          Math.pow(clamp(Math.max(0, uDist - 8) / 260, 0, 2.0), 1.32) * 68.0
        const mountainExtra = (llancaPeak + rodesPeak + creusMassif + ridges) * smooth(35, 220, uDist)
        h = rq.roadY - 0.34 + berm + hillRise + mountainExtra
      }

      // Far off the scenic corridor (>220 m beyond ends), blend smoothly to natural cape heights
      const farEnd = smooth(220, 650, rq.dist)
      if (farEnd > 0.01) {
        const farBase = smooth(0, 220, inland) * 32 + Math.pow(clamp(inland / 1100, 0, 1.5), 1.4) * 170 + ridges + headlandRocky
        h = lerp(h, farBase, farEnd)
      }
    }

    // Keep entire carriageway + shoulder + skirt recessed cleanly beneath road triangles so coarse terrain never pokes through
    if (rq.dist <= 5.2) {
      h = rq.roadY - 0.34
    }

    return h
  }

  const waterDepth = (px: number, pz: number): number => Math.max(0, -groundHeight(px, pz))

  const nearestRoadDist = (px: number, pz: number): number => nearestRoad(px, pz).dist

  // RoutePoints sampled every ~20 m for HUD, ElevationProfile, Store, and RouteOverlay
  const points: RoutePoint[] = []
  for (let k = 0; k < n; k += 5) {
    const [lng, lat] = proj.toLngLat(x[k], z[k])
    points.push({ lng, lat, elevation: y[k], distance: s[k] })
  }
  if ((n - 1) % 5 !== 0) {
    const [lng, lat] = proj.toLngLat(x[n - 1], z[n - 1])
    points.push({ lng, lat, elevation: y[n - 1], distance: s[n - 1] })
  }

  const towns: ScenicTown[] = [
    { atM: 60, name: 'Port de Llançà' },
    { atM: 6450, name: 'El Port de la Selva' },
    { atM: 14150, name: 'Far de Cap de Creus' },
  ]

  // Two full Mediterranean marinas inside the crescent coves + breakwater walls + beacons
  const llancaBayZ = computeCoastZ(185) + 115
  const selvaBayZ = computeCoastZ(5560) + 128

  const marinas: ScenicMarina[] = [
    {
      id: 'marina-llanca',
      centerX: 185,
      centerZ: llancaBayZ,
      basinRadius: 96,
      entranceAngle: -0.35,
      breakwaterPts: [
        [305, llancaBayZ - 62],
        [285, llancaBayZ + 14],
        [228, llancaBayZ + 62],
        [140, llancaBayZ + 68],
      ],
      beaconX: 140,
      beaconZ: llancaBayZ + 68,
      pontoons: [
        { x0: 110, z0: llancaBayZ - 32, x1: 180, z1: llancaBayZ + 22, slips: 8 },
        { x0: 150, z0: llancaBayZ - 46, x1: 220, z1: llancaBayZ + 8, slips: 8 },
        { x0: 192, z0: llancaBayZ - 54, x1: 254, z1: llancaBayZ - 4, slips: 7 },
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

  const llancaChurchZ = computeCoastZ(120) - 52
  const selvaChurchZ = computeCoastZ(5460) - 56
  const creusSpot = { x: x[n - 1], z: z[n - 1] }

  const villages: ScenicVillage[] = [
    {
      id: 'llanca',
      name: 'Port de Llançà',
      centerX: 110,
      centerZ: computeCoastZ(110) - 55,
      radius: 240,
      churchAt: [120, llancaChurchZ],
      waterfrontArc: { x0: -10, z0: computeCoastZ(-10) - 18, x1: 255, z1: computeCoastZ(255) - 18 },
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

  // Minimap polygons & coastal lines
  const seaPolygon: Array<[number, number]> = []
  for (let px = -900; px <= 12800; px += 120) seaPolygon.push([px, computeCoastZ(px)])
  seaPolygon.push([12800, 3200], [-900, 3200])

  const majorRoad: Array<[number, number]> = []
  for (let k = 0; k < n; k += 6) majorRoad.push([x[k], z[k]])
  majorRoad.push([x[n - 1], z[n - 1]])

  const minimapLines: MapLines = {
    major: [majorRoad],
    minor: marinas.map((m) => m.breakwaterPts),
    rivers: [],
    lakes: [seaPolygon],
  }

  return {
    id: 'costa-brava-ghibli',
    originLng: ORIGIN_LNG,
    originLat: ORIGIN_LAT,
    proj,
    track,
    points,
    towns,
    marinas,
    villages,
    minimapLines,
    nearestRoad,
    groundHeight,
    waterDepth,
    nearestRoadDist,
    shoreDist,
    coastZ,
  }
}
