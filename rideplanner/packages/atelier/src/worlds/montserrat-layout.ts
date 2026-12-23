import type {
  AtelierBridgeSpan,
  AtelierMapLines,
  AtelierProjection,
  AtelierRoadQuery,
  AtelierRoutePoint,
  AtelierSpireCluster,
  AtelierTown,
  AtelierTrack,
  AtelierVillage,
  AtelierWorldData,
} from '../types'

const ORIGIN_LNG = 1.844
const ORIGIN_LAT = 41.609
const TARGET_LENGTH_M = 12_050
const TRACK_STEP_M = 4
const BASE_ALT_M = 148
const COARSE_STRIDE = 20

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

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
  for (let pass = 0; pass < 40; pass++) {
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

interface SpineWaypoint {
  x: number
  z: number
  ele: number
}

// Front-Face Mountain Amphitheatre rising straight from Llobregat valley (Pont de Monistrol -> 6 visible switchbacks -> Monestir cliff plinth)
const SPINE_WAYPOINTS: SpineWaypoint[] = [
  // East bank approach -> Pont de Monistrol (s=70..206) -> Monistrol de Montserrat
  { x: 265, z: 95, ele: 16.0 },
  { x: 196, z: 78, ele: 16.7 },
  { x: 65, z: 42, ele: 18.2 },
  { x: -85, z: 16, ele: 24.0 },
  { x: -240, z: -15, ele: 32.0 },
  // Leg 1 (~0.5..2.4 km): forested foothill sweep North curving gracefully below the Cremallera viaduct
  { x: -395, z: -210, ele: 46.0 },
  { x: -460, z: -525, ele: 68.0 },
  { x: -355, z: -865, ele: 93.0 },
  { x: -515, z: -1135, ele: 116.0 },
  { x: -640, z: -1205, ele: 127.0 },
  { x: -735, z: -1070, ele: 138.0 },
  // Leg 2 (~2.4..4.9 km): sweeps South across the steep emerald front mountain face visible from Monistrol
  { x: -725, z: -570, ele: 172.0 },
  { x: -805, z: -70, ele: 206.0 },
  { x: -745, z: 455, ele: 243.0 },
  { x: -845, z: 990, ele: 279.0 },
  { x: -960, z: 1130, ele: 293.0 },
  { x: -1030, z: 960, ele: 306.0 },
  // Leg 3 (~4.9..7.4 km): mid-mountain terrace climbing North through Santa Cecília (~s=5650)
  { x: -955, z: 395, ele: 330.0 },
  { x: -990, z: -180, ele: 350.0 },
  { x: -1055, z: -650, ele: 374.0 },
  { x: -1130, z: -1060, ele: 394.0 },
  { x: -1255, z: -1235, ele: 405.0 },
  // Leg 4 (~7.4..10.4 km): rugged Cavall Bernat / Les Agulles northern & western amphitheatre loop
  { x: -1540, z: -1270, ele: 418.0 },
  { x: -2010, z: -1190, ele: 439.0 },
  { x: -2460, z: -870, ele: 464.0 },
  { x: -2720, z: -175, ele: 488.0 },
  { x: -2620, z: 560, ele: 512.0 },
  { x: -2280, z: 950, ele: 529.0 },
  // Leg 5 (~10.4..11.65 km): high panoramic south balcony returning East above the south gorge
  { x: -1840, z: 1010, ele: 542.0 },
  { x: -1520, z: 790, ele: 553.0 },
  { x: -1410, z: 460, ele: 562.0 },
  { x: -1365, z: 130, ele: 569.0 },
  // Final Sanctuary Promenade (~11.65..12.05 km): climbs west crest into Plaça de Santa Maria atop Cingle del Monestir
  { x: -1305, z: -45, ele: 573.8 },
  { x: -1252, z: -158, ele: 578.0 },
]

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

function sampleSpine(u: number): [number, number, number] {
  const m = SPINE_WAYPOINTS.length - 1
  const cl = clamp(u, 0, 1) * m
  const seg = Math.min(m - 1, Math.floor(cl))
  const t = cl - seg
  const w0 = SPINE_WAYPOINTS[Math.max(0, seg - 1)]
  const w1 = SPINE_WAYPOINTS[seg]
  const w2 = SPINE_WAYPOINTS[seg + 1]
  const w3 = SPINE_WAYPOINTS[Math.min(m, seg + 2)]
  return [
    catmullRom(w0.x, w1.x, w2.x, w3.x, t),
    catmullRom(w0.z, w1.z, w2.z, w3.z, t),
    catmullRom(w0.ele, w1.ele, w2.ele, w3.ele, t),
  ]
}

/** Meandering 24 km Llobregat river X centerline crossing cleanly beneath Pont de Monistrol (131, 60) */
function riverCenterX(z: number): number {
  const dz = z - 60
  const farZ = smooth(1100, 2600, Math.abs(dz))
  const farBend = farZ * (Math.sin(dz * 0.00055) * 340 + Math.cos(dz * 0.0011) * 110)
  return 132 + Math.sin(dz * 0.0042) * 52 + (Math.cos(dz * 0.0018) - 1) * 18 + farBend
}

function riverHalfWidth(z: number): number {
  return 21.5 + 2.5 * Math.sin(z * 0.0031 + 0.4) + smooth(1200, 3200, Math.abs(z - 60)) * 38
}

export function buildMontserratData(): AtelierWorldData {
  const proj = createProjection(ORIGIN_LNG, ORIGIN_LAT)

  const denseN = 4800
  const rx = new Float64Array(denseN)
  const rz = new Float64Array(denseN)
  const re = new Float64Array(denseN)
  const rs = new Float64Array(denseN)
  for (let i = 0; i < denseN; i++) {
    const [px, pz, pe] = sampleSpine(i / (denseN - 1))
    rx[i] = px
    rz[i] = pz
    re[i] = pe
    if (i > 0) rs[i] = rs[i - 1] + Math.hypot(px - rx[i - 1], pz - rz[i - 1])
  }
  const rawTotal = rs[denseN - 1]

  const n = Math.floor(TARGET_LENGTH_M / TRACK_STEP_M) + 1
  const s = new Float64Array(n)
  const x = new Float64Array(n)
  const z = new Float64Array(n)
  const rawEle = new Array<number>(n)

  let j = 0
  for (let i = 0; i < n; i++) {
    const ds = (i / (n - 1)) * rawTotal
    while (j < denseN - 2 && rs[j + 1] < ds) j++
    const span = Math.max(1e-6, rs[j + 1] - rs[j])
    const t = clamp((ds - rs[j]) / span, 0, 1)
    x[i] = rx[j] + (rx[j + 1] - rx[j]) * t
    z[i] = rz[j] + (rz[j + 1] - rz[j]) * t
    rawEle[i] = re[j] + (re[j + 1] - re[j]) * t
  }

  const sActual = new Float64Array(n)
  for (let i = 1; i < n; i++) {
    sActual[i] = sActual[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1])
  }
  const actualTotal = sActual[n - 1]
  const cleanEle = smoothCurvatureProfile(sActual, rawEle, 0.076, 0.011)
  const y = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    s[i] = sActual[i]
    y[i] = cleanEle[i]
  }

  const bridgeSpans: AtelierBridgeSpan[] = [{ sStart: 92, sEnd: 176, pierCount: 2 }]

  const track: AtelierTrack = {
    n,
    s,
    x,
    z,
    y,
    baseAlt: BASE_ALT_M,
    total: actualTotal,
    truncated: false,
    routeTotal: actualTotal,
  }

  const points: AtelierRoutePoint[] = new Array<AtelierRoutePoint>(n)
  for (let i = 0; i < n; i++) {
    const [lng, lat] = proj.toLngLat(x[i], z[i])
    points[i] = {
      distance: s[i],
      elevation: y[i] + BASE_ALT_M,
      lat,
      lng,
    }
  }

  interface DetailedRoadQuery extends AtelierRoadQuery {
    qx: number
    qz: number
  }

  const nearestRoadDetailed = (px: number, pz: number): DetailedRoadQuery => {
    let bestC = 0
    let bestD2 = Infinity
    for (let i = 0; i < n; i += COARSE_STRIDE) {
      const dx = px - x[i]
      const dz = pz - z[i]
      const d2 = dx * dx + dz * dz
      if (d2 < bestD2) {
        bestD2 = d2
        bestC = i
      }
    }
    const lo = Math.max(0, bestC - COARSE_STRIDE)
    const hi = Math.min(n - 2, bestC + COARSE_STRIDE)
    let minD2 = Infinity
    let bestS = 0
    let bestY = y[0]
    let bestSide = 0
    let bestQx = x[0]
    let bestQz = z[0]
    for (let i = lo; i <= hi; i++) {
      const ax = x[i]
      const az = z[i]
      const bx = x[i + 1]
      const bz = z[i + 1]
      const vx = bx - ax
      const vz = bz - az
      const len2 = vx * vx + vz * vz || 1
      const t = clamp(((px - ax) * vx + (pz - az) * vz) / len2, 0, 1)
      const qx = ax + vx * t
      const qz = az + vz * t
      const dx = px - qx
      const dz = pz - qz
      const d2 = dx * dx + dz * dz
      if (d2 < minD2) {
        minD2 = d2
        bestS = s[i] + (s[i + 1] - s[i]) * t
        bestY = y[i] + (y[i + 1] - y[i]) * t
        const len = Math.sqrt(len2)
        bestSide = (dx * -vz + dz * vx) / len
        bestQx = qx
        bestQz = qz
      }
    }
    return {
      s: bestS,
      dist: Math.sqrt(minD2),
      roadY: bestY,
      signedSide: bestSide,
      qx: bestQx,
      qz: bestQz,
    }
  }

  const nearestRoad = (px: number, pz: number): AtelierRoadQuery => {
    const rq = nearestRoadDetailed(px, pz)
    return { s: rq.s, dist: rq.dist, roadY: rq.roadY, signedSide: rq.signedSide }
  }

  const nearestRoadDist = (px: number, pz: number): number => nearestRoadDetailed(px, pz).dist

  const sampleTrackAt = (sM: number): { x: number; y: number; z: number } => {
    const cl = clamp(sM, 0, track.total)
    let lo = 0
    let hi = n - 1
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1
      if (s[mid] <= cl) lo = mid
      else hi = mid
    }
    const span = Math.max(1e-5, s[hi] - s[lo])
    const t = clamp((cl - s[lo]) / span, 0, 1)
    return {
      x: x[lo] + (x[hi] - x[lo]) * t,
      y: y[lo] + (y[hi] - y[lo]) * t,
      z: z[lo] + (z[hi] - z[lo]) * t,
    }
  }

  // High rear & flanking terrain pedestals kept strictly BELOW Zone 3/4 3D conglomerate cliffs (<= 635 m) so ZERO green domes poke through summits
  const massifPeaks: Array<[number, number, number, number]> = [
    [-1680, -140, 635, 340], // Support core under Sant Jeroni / Central Cathedral Wall
    [-1620, 240, 605, 290], // Support core under Gorra Frígia south-center shoulder
    [-1560, 560, 565, 260], // South gorge upper spur
    [-1590, -710, 580, 295], // Cavall Bernat support core
    [-1680, -1120, 565, 305], // Les Agulles support core
    [-1960, -400, 625, 410], // Central western massif core inside Leg 4 loop
    [-1880, 140, 610, 340], // Southwest upper core
    [-2540, -320, 520, 560], // Far western skyline backdrop behind Leg 4
  ]

  const monasteryPt = sampleTrackAt(track.total)
  const monasteryPos = {
    x: -1242,
    z: -242,
    yaw: Math.atan2(28, -44),
  }

  const santaCeciliaS = 5650
  const chapelPt = sampleTrackAt(santaCeciliaS)
  const chapelNext = sampleTrackAt(santaCeciliaS + 8)
  const cDx = chapelNext.x - chapelPt.x
  const cDz = chapelNext.z - chapelPt.z
  const cLen = Math.hypot(cDx, cDz) || 1
  const chapelPos = {
    x: chapelPt.x - (-cDz / cLen) * 26,
    z: chapelPt.z - (cDx / cLen) * 26,
    yaw: Math.atan2(-cDz, cDx),
  }

  // Concave amphitheatre slope rising cleanly from Llobregat (16 m) up to ~380..415 m below Monestir plinth, blending into a 360° Catalan panorama
  const farMassifHeight = (px: number, pz: number): number => {
    const rcx = riverCenterX(pz)
    const eastWingBoost = 1 - Math.exp(-Math.pow((pz - 60) / 520, 2))
    const eastValley = smooth(rcx + 25, rcx + 760, px) * (28 + 38 * eastWingBoost)

    const uFront = clamp((45 - px) / 1185, 0, 1)
    const concaveFront = uFront * uFront * (0.42 + 0.58 * uFront)
    const wingDrop = 0.58 + 0.42 * Math.exp(-Math.pow((pz + 200) / 1180, 2))
    const westDrop = 1 - 0.30 * smooth(-2250, -2950, px)
    const frontSlope = 385 * concaveFront * wingDrop * westDrop

    let h = 15 + eastValley + frontSlope
    for (const [mx, mz, mh, msig] of massifPeaks) {
      const g = Math.exp(-((px - mx) * (px - mx) + (pz - mz) * (pz - mz)) / (msig * msig))
      h = Math.max(h, mh * g)
    }

    const mountainT = smooth(100, -900, px)
    const micro =
      ridgeCrest(px * 0.0018, pz * 0.0018) * 38 * mountainT +
      (noise2(px * 0.009, pz * 0.009) - 0.5) * 8.5 * smooth(180, -420, px)
    const coreH = h + micro

    const boxOutX = Math.max(0, px - 680, -2850 - px)
    const boxOutZ = Math.max(0, pz - 1280, -1900 - pz)
    const outerDist = Math.hypot(boxOutX, boxOutZ)
    const outerT = smooth(0, 1450, outerDist)
    if (outerT <= 0) return coreH

    const riverOpen = smooth(240, 2100, Math.abs(px - rcx))
    const valleyBase =
      32 +
      riverOpen *
        (95 +
          ridgeCrest(px * 0.00042 + 1.3, pz * 0.00042 - 0.8) * 195 +
          (noise2(px * 0.0009, pz * 0.0009) - 0.5) * 90)
    const eastRange =
      smooth(2600, 6800, px) *
      (420 +
        560 * ridgeCrest(px * 0.00028 + 3.1, pz * 0.00028 + 1.4) +
        240 * Math.pow(ridgeCrest(px * 0.00052 + 0.7, pz * 0.00052 - 1.4), 1.5)) *
      (0.65 + 0.35 * Math.exp(-Math.pow((pz + 200) / 5800, 2)))
    const eastFar =
      smooth(10200, 15200, px) *
      (580 + 720 * ridgeCrest(px * 0.00022 - 2.4, pz * 0.00024 + 4.1))
    const northMid =
      smooth(-3200, -7800, pz) *
      (460 + 560 * ridgeCrest(px * 0.00025 + 5.2, pz * 0.00032 - 1.7)) *
      (0.45 + 0.55 * riverOpen)
    const northPyrenees =
      smooth(-8800, -13800, pz) *
      (780 +
        840 * ridgeCrest(px * 0.00036 + 2.1, pz * 0.00038 + 3.8) +
        540 * Math.pow(ridgeCrest(px * 0.00062 - 1.1, pz * 0.00058 + 2.3), 1.65) +
        210 * ridgeCrest(px * 0.00095, pz * 0.00095))
    const southMid =
      smooth(2400, 7200, pz) *
      (320 + 440 * ridgeCrest(px * 0.0003 - 1.9, pz * 0.0003 + 2.6)) *
      (0.42 + 0.58 * riverOpen)
    const southFar =
      smooth(8200, 14500, pz) *
      (540 + 680 * ridgeCrest(px * 0.00022 + 4.3, pz * 0.00024 - 3.2))
    const westRange =
      smooth(-6000, -13800, px) *
      (580 +
        880 * ridgeCrest(px * 0.00023 - 4.7, pz * 0.00025 + 1.8) +
        300 * Math.pow(ridgeCrest(px * 0.0005 - 2.2, pz * 0.0005 + 0.9), 1.5))

    const blendedFar = Math.max(valleyBase, eastRange, eastFar, northMid, northPyrenees, southMid, southFar, westRange)
    return coreH * (1 - outerT) + blendedFar * outerT
  }

  const riverBaseHeight = (px: number, pz: number, landY: number): number => {
    const rcx = riverCenterX(pz)
    const rhw = riverHalfWidth(pz)
    const dRiver = Math.abs(px - rcx)
    const riverBed = -2.65 + (noise2(px * 0.05, pz * 0.05) - 0.5) * 0.32
    const farZ = smooth(1200, 3200, Math.abs(pz - 60))
    const bankT = smooth(rhw - 2, rhw + 32 + farZ * 95, dRiver)
    const riverSpan = smooth(-6600, -4800, pz) * (1 - smooth(7200, 9600, pz))
    const carved = riverBed + (Math.max(2.0, landY) - riverBed) * bankT
    return landY + (carved - landY) * riverSpan
  }

  const naturalHeight = (px: number, pz: number): number => {
    const rq = nearestRoadDetailed(px, pz)
    const farH = farMassifHeight(px, pz)
    const farRoadH = farMassifHeight(rq.qx, rq.qz)
    const micro = (noise2(px * 0.012, pz * 0.012) - 0.5) * 3.6 * smooth(12, 75, rq.dist)
    const nearRoadH = rq.roadY + clamp(farH - farRoadH, -160, 195) + micro

    const blendFar =
      rq.s < 350
        ? smooth(45, 165, rq.dist)
        : rq.s > 11_350
          ? smooth(14, 56, rq.dist)
          : smooth(22, 82, rq.dist)
    const landH = nearRoadH + (farH - nearRoadH) * blendFar
    return riverBaseHeight(px, pz, landH)
  }

  const monistrolMid = sampleTrackAt(440)
  const santaCeciliaMid = sampleTrackAt(santaCeciliaS)
  const monestirShelfX = -1262
  const monestirShelfZ = -230
  const aeriTopX = monasteryPos.x - 10
  const aeriTopZ = monasteryPos.z - 80

  const groundHeight = (px: number, pz: number): number => {
    const rq = nearestRoadDetailed(px, pz)
    const onBridge = bridgeSpans.some((bs) => rq.s > bs.sStart + 2 && rq.s < bs.sEnd - 2)

    if (onBridge) {
      return riverBaseHeight(px, pz, 15.0)
    }

    let h = naturalHeight(px, pz)

    const dMon = Math.hypot(px - monistrolMid.x, pz - monistrolMid.z)
    if (dMon < 95) {
      const b = 1 - smooth(50, 95, dMon)
      h = h * (1 - b * 0.65) + monistrolMid.y * (b * 0.65)
    }
    const dSec = Math.hypot(px - santaCeciliaMid.x, pz - santaCeciliaMid.z)
    if (dSec < 80) {
      const b = 1 - smooth(42, 80, dSec)
      h = h * (1 - b * 0.7) + santaCeciliaMid.y * (b * 0.7)
    }
    const dBas = Math.hypot(px - monestirShelfX, pz - monestirShelfZ)
    if (dBas < 120) {
      const shelfY = track.y[n - 1] - 0.1
      // Drop smoothly directly east of Monestir retaining wall (px > -1232) while keeping Plaça entrance level
      const eastCut = 1 - smooth(-1232, -1196, px)
      const radB = 1 - smooth(50, 120, dBas)
      const b = radB * (px > -1232 ? Math.max(eastCut, smooth(-185, -130, pz) * 0.85) : 1)
      const targetH = px < -1345 && h > shelfY ? Math.max(h, shelfY) : shelfY
      h = h * (1 - b) + targetH * b
    }
    const dAeriTop = Math.hypot(px - aeriTopX, pz - aeriTopZ)
    if (dAeriTop < 54) {
      const eastCut = 1 - smooth(-1240, -1204, px)
      const b = (1 - smooth(18, 54, dAeriTop)) * eastCut
      h = h * (1 - b) + (track.y[n - 1] - 2.5) * b
    }

    // Wide flat road subgrade shelf (11.5 m each side) so terrain triangles NEVER poke over asphalt
    if (rq.dist < 32) {
      const roadSub = rq.roadY - 0.45
      if (rq.dist <= 11.5) {
        h = roadSub
      } else {
        const blend = smooth(11.5, 32, rq.dist)
        h = roadSub + (h - roadSub) * blend
      }
      if (rq.dist >= 11.5 && rq.dist < 17 && h > rq.roadY - 0.18) {
        h = rq.roadY - 0.18 - smooth(11.5, 17, rq.dist) * 0.15
      }
    }

    return h
  }

  const waterDepth = (px: number, pz: number): number => {
    if (pz < -6600 || pz > 9600) return 0
    const rcx = riverCenterX(pz)
    const rhw = riverHalfWidth(pz)
    const d = Math.abs(px - rcx)
    if (d > rhw + 5) return 0
    const gy = riverBaseHeight(px, pz, 16)
    return gy < 0 ? clamp(-gy, 0, 3.0) : 0
  }

  const shoreDist = (px: number, pz: number): number => {
    const rcx = riverCenterX(pz)
    const rhw = riverHalfWidth(pz)
    return Math.abs(px - rcx) - rhw
  }

  // Iconic Montserrat rock massif spires along high serrated crest behind & flanking Monestir (clear of green lower amphitheatre slopes)
  const rawSpires: Array<Omit<AtelierSpireCluster, 'baseY'>> = [
    { cx: -1620, cz: -140, radius: 185, count: 16, maxHeight: 195, seed: 606 },
    { cx: -1580, cz: -685, radius: 175, count: 15, maxHeight: 210, seed: 303, heroNeedle: true },
    { cx: -1675, cz: -1095, radius: 165, count: 14, maxHeight: 190, seed: 202 },
    { cx: -1575, cz: 250, radius: 175, count: 14, maxHeight: 175, seed: 101 },
    { cx: -1520, cz: 620, radius: 165, count: 13, maxHeight: 165, seed: 404 },
    { cx: -1920, cz: -420, radius: 195, count: 15, maxHeight: 185, seed: 505 },
  ]
  const spireClusters: AtelierSpireCluster[] = rawSpires.map((sp) => ({
    ...sp,
    baseY: groundHeight(sp.cx, sp.cz),
  }))

  const towns: AtelierTown[] = [
    { atM: 440, name: 'Monistrol de Montserrat' },
    { atM: 2250, name: 'Mirador del Cremallera' },
    { atM: santaCeciliaS, name: 'Santa Cecília de Montserrat' },
    { atM: 8100, name: 'Cavall Bernat' },
    { atM: 11_750, name: 'Monestir de Montserrat' },
  ]

  const villages: AtelierVillage[] = [
    {
      id: 'monistrol',
      name: 'Monistrol de Montserrat',
      centerX: monistrolMid.x,
      centerZ: monistrolMid.z,
      radius: 290,
      churchAt: [-145, -42],
    },
    {
      id: 'santa-cecilia',
      name: 'Santa Cecília de Montserrat',
      centerX: santaCeciliaMid.x,
      centerZ: santaCeciliaMid.z,
      radius: 190,
    },
    {
      id: 'monestir-montserrat',
      name: 'Monestir de Montserrat',
      centerX: monasteryPt.x,
      centerZ: monasteryPt.z,
      radius: 220,
    },
  ]

  // Northern Cremallera gorge viaduct tucked close to hillside contour and clear of all switchbacks
  const viaductPts: Array<[number, number, number]> = []
  for (let i = 0; i < 11; i++) {
    const u = i / 10
    const vx = -640 - 440 * u
    const vz = -1260 - 200 * u + Math.sin(u * Math.PI) * 35
    const vy = Math.max(groundHeight(vx, vz) + 12, 138 + 44 * u)
    viaductPts.push([vx, vy, vz])
  }

  const riverPoly: Array<[number, number]> = []
  for (let pz = -1950; pz <= 1350; pz += 75) {
    riverPoly.push([riverCenterX(pz), pz])
  }

  // Iconic Aeri de Montserrat cableway shifted north clear of Santa Cecília camera corridor
  const aeriLowX = -210
  const aeriLowZ = -480
  const aeriLowY = groundHeight(aeriLowX, aeriLowZ) + 12
  const aeriMidX = -890
  const aeriMidZ = -520
  const aeriMidY = groundHeight(aeriMidX, aeriMidZ) + 28
  const aeriPts: Array<[number, number, number]> = [
    [aeriLowX, aeriLowY, aeriLowZ],
    [aeriMidX, aeriMidY, aeriMidZ],
    [aeriTopX, track.y[n - 1] - 2, aeriTopZ],
  ]

  const majorRoad: Array<[number, number]> = []
  for (let k = 0; k < n; k += 6) majorRoad.push([x[k], z[k]])
  majorRoad.push([x[n - 1], z[n - 1]])

  const minimapLines: AtelierMapLines = {
    major: [majorRoad],
    minor: [],
    rivers: [riverPoly],
    lakes: [],
  }

  const bridgeMid = sampleTrackAt(138)

  return {
    id: 'montserrat-ghibli',
    worldKind: 'mountain',
    originLng: ORIGIN_LNG,
    originLat: ORIGIN_LAT,
    proj,
    track,
    points,
    towns,
    marinas: [],
    villages,
    minimapLines,
    bridgeSpans,
    spireClusters,
    monasteryAt: monasteryPos,
    chapelAt: chapelPos,
    viaduct: { pts: viaductPts },
    aeri: { pts: aeriPts },
    birdCenters: [
      [bridgeMid.x - 40, bridgeMid.y + 42, bridgeMid.z],
      [-940, 420, -210],
      [-1580, 740, -640],
      [monasteryPos.x + 80, 645, monasteryPos.z + 20],
    ],
    heroCamera: {
      camOffset: [165, 86, 215],
      lookAt: [-740, 275, -155],
      fadeDistM: 215,
    },
    terrainBounds: {
      xMin: -16_000,
      xSegs: [
        { end: -8_000, step: 280 },
        { end: -4_200, step: 220 },
        { end: -2_800, step: 140 },
        { end: -2_750, step: 16 },
        { end: -450, step: 8.5 },
        { end: 400, step: 6.0 },
        { end: 750, step: 35 },
        { end: 2_600, step: 135 },
        { end: 6_500, step: 260 },
        { end: 18_000, step: 680 },
      ],
      zMin: -16_000,
      zSegs: [
        { end: -11_500, step: 240 },
        { end: -7_500, step: 200 },
        { end: -3_400, step: 190 },
        { end: -1_950, step: 160 },
        { end: -1_550, step: 35 },
        { end: -120, step: 8.5 },
        { end: 240, step: 6.0 },
        { end: 1_180, step: 8.5 },
        { end: 1_350, step: 35 },
        { end: 3_200, step: 160 },
        { end: 7_200, step: 360 },
        { end: 16_000, step: 850 },
      ],
    },
    waterBounds: {
      xMin: -420,
      xSegs: [
        { end: 0, step: 24 },
        { end: 300, step: 5.5 },
        { end: 760, step: 24 },
      ],
      zMin: -6_800,
      zSegs: [
        { end: -2_000, step: 140 },
        { end: 1_400, step: 16 },
        { end: 9_400, step: 140 },
      ],
    },
    nearestRoad,
    groundHeight,
    waterDepth,
    nearestRoadDist,
    shoreDist,
    coastZ: (px) => px * 0 + 1800,
  }
}
