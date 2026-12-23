import type { AtelierWorldData } from '../types'
import type {
  BeachPropSpot,
  BenchSpot,
  CafeTerraceSpot,
  LampSpot,
  LaundrySpan,
  MarketStallSpot,
  ParkedVehicleSpot,
  RoadCrosswalk,
  RoadJunction,
  TownCorridor,
  VillageHouseSlot,
  VillagePlan,
  VillagePlaza,
  VillageStreet,
  WalkPath,
} from './village-layout'

// Warm Catalan limestone, ochre, sand & terracotta indices into wallPalette
const CATALAN_WALL_IDXS = [0, 2, 3, 5, 0, 2, 3] as const

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pointToSegDist2(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax
  const vz = bz - az
  const len2 = vx * vx + vz * vz
  if (len2 < 1e-6) return (px - ax) * (px - ax) + (pz - az) * (pz - az)
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / len2))
  const dx = px - (ax + vx * t)
  const dz = pz - (az + vz * t)
  return dx * dx + dz * dz
}

function polylineLength(pts: Array<[number, number]>): number {
  let acc = 0
  for (let i = 1; i < pts.length; i++) {
    acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
  }
  return acc
}

function samplePolylineAt(pts: Array<[number, number]>, s: number): { x: number; z: number; tx: number; tz: number } {
  const cl = Math.max(0, s)
  let acc = 0
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    const dx = b[0] - a[0]
    const dz = b[1] - a[1]
    const seg = Math.hypot(dx, dz) || 1
    if (acc + seg >= cl || i === pts.length - 1) {
      const t = Math.max(0, Math.min(1, (cl - acc) / seg))
      return { x: a[0] + dx * t, z: a[1] + dz * t, tx: dx / seg, tz: dz / seg }
    }
    acc += seg
  }
  return { x: pts[0][0], z: pts[0][1], tx: 1, tz: 0 }
}

function isInsidePlazaBox(px: number, pz: number, plaza: VillagePlaza, pad = 0): boolean {
  const dx = px - plaza.cx
  const dz = pz - plaza.cz
  const c = Math.cos(plaza.yaw)
  const s = Math.sin(plaza.yaw)
  const lx = dx * c - dz * s
  const lz = dx * s + dz * c
  return Math.abs(lx) <= plaza.width * 0.5 + pad && Math.abs(lz) <= plaza.depth * 0.5 + pad
}

function trackFrameAt(
  data: AtelierWorldData,
  sM: number,
): { x: number; y: number; z: number; tx: number; tz: number; rx: number; rz: number; yaw: number } {
  const { track } = data
  const step = track.n > 1 ? track.total / (track.n - 1) : 4
  const idx = Math.max(0, Math.min(track.n - 2, Math.floor(sM / step)))
  const dx = track.x[idx + 1] - track.x[idx]
  const dz = track.z[idx + 1] - track.z[idx]
  const len = Math.hypot(dx, dz) || 1
  const tx = dx / len
  const tz = dz / len
  return {
    x: track.x[idx],
    y: track.y[idx],
    z: track.z[idx],
    tx,
    tz,
    rx: -tz,
    rz: tx,
    yaw: Math.atan2(-tz, tx),
  }
}

function pickHouseHeight(rng: () => number, minFloors: 2 | 3, maxFloors: 3 | 4): number {
  const floors = minFloors + Math.floor(rng() * (maxFloors - minFloors + 1))
  if (floors === 4) return 8.4 + rng() * 1.4
  if (floors === 3) return 6.4 + rng() * 1.3
  return 4.5 + rng() * 1.1
}

export function buildMontserratVillagePlan(data: AtelierWorldData, mobile: boolean): VillagePlan {
  const rng = mulberry32(84217)
  const streets: VillageStreet[] = []
  const plazas: VillagePlaza[] = []
  const houses: VillageHouseSlot[] = []
  const cafeSpots: CafeTerraceSpot[] = []
  const marketStalls: MarketStallSpot[] = []
  const lamps: LampSpot[] = []
  const benches: BenchSpot[] = []
  const laundrySpans: LaundrySpan[] = []
  const parkedVehicles: ParkedVehicleSpot[] = []
  const beachProps: BeachPropSpot[] = []
  const walkPaths: WalkPath[] = []
  const drivePaths: WalkPath[] = []
  const junctions: RoadJunction[] = []
  const roadCrosswalks: RoadCrosswalk[] = []

  const monestirStart = Math.max(11_680, Math.round(data.track.total - 250))
  const monestirEnd = Math.max(monestirStart + 180, Math.round(data.track.total - 35))

  // Road passes straight through the heart of Monistrol & Santa Cecília, arriving at Monestir sanctuary court
  const townCorridors: TownCorridor[] = [
    { id: 'corr-monistrol', villageId: 'monistrol', sStart: 235, sEnd: 730 },
    { id: 'corr-santa-cecilia', villageId: 'santa-cecilia', sStart: 5560, sEnd: 5745 },
    {
      id: 'corr-monestir',
      villageId: 'monestir-montserrat',
      sStart: monestirStart + 80,
      sEnd: monestirEnd,
      balconySeawardStart: monestirStart + 85,
      balconySeawardEnd: monestirEnd - 30,
    },
  ]

  const crossList: Array<{ s: number; villageId: string }> = [
    { s: 262, villageId: 'monistrol' },
    { s: 315, villageId: 'monistrol' },
    { s: 360, villageId: 'monistrol' },
    { s: 460, villageId: 'monistrol' },
    { s: 520, villageId: 'monistrol' },
    { s: 575, villageId: 'monistrol' },
    { s: 688, villageId: 'monistrol' },
    { s: monestirStart + 95, villageId: 'monestir-montserrat' },
    { s: monestirEnd - 45, villageId: 'monestir-montserrat' },
  ]
  for (const cw of crossList) roadCrosswalks.push(cw)

  const registerJunction = (
    id: string,
    sM: number,
    side: 1 | -1,
    width: number,
    villageId: string,
  ): RoadJunction => {
    const f = trackFrameAt(data, sM)
    const j: RoadJunction = {
      id,
      s: sM,
      side,
      width,
      villageId,
      roadX: f.x,
      roadY: f.y,
      roadZ: f.z,
      tx: f.tx,
      tz: f.tz,
      nx: f.rx * side,
      nz: f.rz * side,
    }
    junctions.push(j)
    return j
  }

  const addRoadConnectedStreet = (
    id: string,
    villageId: string,
    sM: number,
    side: 1 | -1,
    width: number,
    kind: 'promenade' | 'street' | 'alley',
    offsets: Array<[number, number]>,
  ): VillageStreet | null => {
    const j = registerJunction(`junc-${id}`, sM, side, width, villageId)
    const pts: Array<[number, number]> = [[j.roadX + j.nx * 3.7, j.roadZ + j.nz * 3.7]]
    for (const [fwd, out] of offsets) {
      const px = j.roadX + j.tx * fwd + j.nx * out
      const pz = j.roadZ + j.tz * fwd + j.nz * out
      if (data.waterDepth(px, pz) === 0) pts.push([px, pz])
    }
    if (pts.length < 2) return null
    const st: VillageStreet = { id, villageId, width, kind, pts, startJunction: j }
    streets.push(st)
    return st
  }

  // Keep churches/Monastery/chapel/Aeri stations free of house overlap
  const landmarks: Array<[number, number, number]> = []
  for (const v of data.villages) {
    if (v.churchAt) landmarks.push([v.churchAt[0], v.churchAt[1], 21])
  }
  if (data.monasteryAt) landmarks.push([data.monasteryAt.x, data.monasteryAt.z, 72])
  if (data.chapelAt) landmarks.push([data.chapelAt.x, data.chapelAt.z, 22])
  if (data.aeri && data.aeri.pts.length >= 2) {
    const low = data.aeri.pts[0]
    const high = data.aeri.pts[data.aeri.pts.length - 1]
    landmarks.push([low[0], low[2], 20], [high[0], high[2], 20])
  }

  // =========================================================================
  // 1. MONISTROL DE MONTSERRAT — EAST-BANK BRIDGEHEAD & WEST-BANK MAIN STREET
  // =========================================================================
  // East-bank riverside streets beside Pont de Monistrol (trimmed cleanly to built lots)
  const monEastRiver = addRoadConnectedStreet('mon-ribera-oriental', 'monistrol', 36, -1, 4.4, 'street', [
    [0, 18],
    [10, 32],
  ])
  const monEastSouth = addRoadConnectedStreet('mon-camino-est-sud', 'monistrol', 42, 1, 4.4, 'alley', [
    [0, 18],
    [-10, 28],
  ])

  // West-bank main village streets & stepped terraces (tucked cleanly inside house clusters)
  const monL1 = addRoadConnectedStreet('mon-carrer-pont', 'monistrol', 280, -1, 5.0, 'street', [
    [0, 24],
    [28, 42],
    [68, 48],
  ])
  const monL2 = addRoadConnectedStreet('mon-carrer-sant-joan', 'monistrol', 460, -1, 5.2, 'street', [
    [0, 26],
    [-22, 46],
    [-64, 52],
  ])
  const monL3 = addRoadConnectedStreet('mon-carrer-esglesia', 'monistrol', 660, -1, 4.6, 'street', [
    [0, 22],
    [-28, 36],
  ])
  const monR1 = addRoadConnectedStreet('mon-ribera-est', 'monistrol', 305, 1, 4.8, 'street', [
    [0, 22],
    [34, 30],
    [72, 34],
  ])
  const monR2 = addRoadConnectedStreet('mon-plaza-nord', 'monistrol', 510, 1, 5.0, 'street', [
    [0, 22],
    [40, 32],
    [78, 36],
  ])
  const monR3 = addRoadConnectedStreet('mon-baixada-llobregat', 'monistrol', 675, 1, 4.4, 'street', [
    [0, 18],
    [-22, 28],
  ])

  // Parallel Old-Town upper stepped terrace & church-spire lane
  const fL1 = trackFrameAt(data, 295)
  const fL2 = trackFrameAt(data, 465)
  const fL3 = trackFrameAt(data, 645)
  const monUpperLane: VillageStreet = {
    id: 'mon-upper-terrace',
    villageId: 'monistrol',
    width: 3.8,
    kind: 'alley',
    pts: [
      [fL1.x - fL1.rx * 30, fL1.z - fL1.rz * 30],
      [fL2.x - fL2.rx * 32, fL2.z - fL2.rz * 32],
      [fL3.x - fL3.rx * 30, fL3.z - fL3.rz * 30],
    ],
  }
  streets.push(monUpperLane)

  const monPlazaFrame = trackFrameAt(data, 410)
  const monPlazaCx = monPlazaFrame.x + monPlazaFrame.rx * 22
  const monPlazaCz = monPlazaFrame.z + monPlazaFrame.rz * 22
  plazas.push({
    id: 'plaza-font-gran',
    villageId: 'monistrol',
    cx: monPlazaCx,
    cz: monPlazaCz,
    width: 24,
    depth: 18,
    yaw: monPlazaFrame.yaw,
    hasFountain: true,
  })
  landmarks.push([monPlazaCx, monPlazaCz, 15])

  // Stepped stone stair-alley connecting riverfront plaza to Monistrol church spire
  const monChurch = data.villages[0]?.churchAt
  if (monChurch) {
    const monChurchSteps: VillageStreet = {
      id: 'mon-esglesia-steps',
      villageId: 'monistrol',
      width: 3.6,
      kind: 'alley',
      pts: [
        [monPlazaCx, monPlazaCz],
        [(monPlazaCx + monChurch[0]) * 0.5, (monPlazaCz + monChurch[1]) * 0.5],
        [monChurch[0] + 6, monChurch[1] + 9],
      ],
    }
    streets.push(monChurchSteps)
  }

  // =========================================================================
  // 2. SANTA CECÍLIA DE MONTSERRAT COMPACT MOUNTAIN HAMLET (s ≈ 5650 m)
  // =========================================================================
  const secL1 = addRoadConnectedStreet('sec-camino-nord', 'santa-cecilia', 5590, -1, 4.6, 'street', [
    [0, 20],
    [32, 28],
  ])
  const secL2 = addRoadConnectedStreet('sec-camino-esglesia', 'santa-cecilia', 5710, -1, 4.6, 'street', [
    [0, 20],
    [-28, 28],
  ])
  const secR1 = addRoadConnectedStreet('sec-mirador-vall', 'santa-cecilia', 5635, 1, 4.6, 'street', [
    [0, 18],
    [22, 22],
  ])
  const secFrame = trackFrameAt(data, 5650)
  plazas.push({
    id: 'plaza-santa-cecilia',
    villageId: 'santa-cecilia',
    cx: secFrame.x + secFrame.rx * 20,
    cz: secFrame.z + secFrame.rz * 20,
    width: 20,
    depth: 15,
    yaw: secFrame.yaw,
    hasFountain: true,
  })
  landmarks.push([secFrame.x + secFrame.rx * 20, secFrame.z + secFrame.rz * 20, 13])

  // =========================================================================
  // 3. MONESTIR DE MONTSERRAT SANCTUARY PROMENADE & PLAÇA DE SANTA MARIA
  // =========================================================================
  const monestirL1 = addRoadConnectedStreet('monestir-claustre', 'monestir-montserrat', monestirStart + 65, -1, 5.2, 'street', [
    [0, 22],
    [32, 30],
  ])
  const monestirL2 = addRoadConnectedStreet('monestir-degotalls', 'monestir-montserrat', monestirEnd - 60, -1, 5.0, 'street', [
    [0, 22],
    [-28, 30],
  ])
  const endFrame = trackFrameAt(data, data.track.total - 12)
  plazas.push({
    id: 'plaza-santa-maria',
    villageId: 'monestir-montserrat',
    cx: endFrame.x + endFrame.tx * 20,
    cz: endFrame.z + endFrame.tz * 20,
    width: 30,
    depth: 22,
    yaw: endFrame.yaw,
    hasFountain: true,
  })

  // =========================================================================
  // HOUSE PLACEMENT HELPERS
  // =========================================================================
  const canPlaceHouse = (hx: number, hz: number, w: number, d: number, yaw: number, streetId: string): boolean => {
    const rq = data.nearestRoad(hx, hz)
    if (rq.dist < 5.5 + d * 0.48) return false

    // Keep Pont de Monistrol stone bridge approaches unobstructed
    for (const bs of data.bridgeSpans ?? []) {
      if (rq.s >= bs.sStart - 8 && rq.s <= bs.sEnd + 8) return false
    }

    for (const j of junctions) {
      const throatX = j.roadX + j.nx * 7.5
      const throatZ = j.roadZ + j.nz * 7.5
      if (Math.hypot(hx - throatX, hz - throatZ) < j.width * 0.5 + d * 0.5 + 2.2) return false
    }

    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    const hw = w * 0.46
    const hd = d * 0.46
    const testPts: Array<[number, number]> = [
      [hx, hz],
      [hx + c * hw + s * hd, hz - s * hw + c * hd],
      [hx - c * hw + s * hd, hz + s * hw + c * hd],
      [hx + c * hw - s * hd, hz - s * hw - c * hd],
      [hx - c * hw - s * hd, hz + s * hw - c * hd],
    ]
    let minG = Infinity
    let maxG = -Infinity
    for (const [cx, cz] of testPts) {
      if (data.waterDepth(cx, cz) > 0) return false
      const gy = data.groundHeight(cx, cz)
      if (gy < 1.2) return false
      if (gy < minG) minG = gy
      if (gy > maxG) maxG = gy
    }
    if (maxG - minG > 4.8) return false

    for (const [lx, lz, lr] of landmarks) {
      if (Math.hypot(hx - lx, hz - lz) < lr + Math.max(w, d) * 0.45) return false
    }
    for (const p of plazas) {
      if (isInsidePlazaBox(hx, hz, p, Math.max(w, d) * 0.46 + 1.0)) return false
    }

    for (const st of streets) {
      if (st.id === streetId) continue
      let best2 = Infinity
      for (let i = 1; i < st.pts.length; i++) {
        const d2 = pointToSegDist2(hx, hz, st.pts[i - 1][0], st.pts[i - 1][1], st.pts[i][0], st.pts[i][1])
        if (d2 < best2) best2 = d2
      }
      if (Math.sqrt(best2) < st.width * 0.5 + d * 0.44 + 0.35) return false
    }

    const rad = Math.hypot(w, d) * 0.36
    for (const h of houses) {
      const otherRad = Math.hypot(h.w, h.d) * 0.36
      if (Math.hypot(hx - h.x, hz - h.z) < rad + otherRad) return false
    }
    return true
  }

  interface PackOpts {
    side: 1 | -1
    wMin: number
    wMax: number
    dMin: number
    dMax: number
    minFloors: 2 | 3
    maxFloors: 3 | 4
    colonnadeChance: number
    flatTerratChance: number
    awningChance: number
    sidewalkPad: number
    blockSizeMin?: number
    blockSizeMax?: number
    alleyGap?: number
  }

  const pushHouseSlot = (
    hx: number,
    hz: number,
    w: number,
    h: number,
    d: number,
    yaw: number,
    villageId: string,
    opts: Omit<PackOpts, 'side' | 'sidewalkPad'>,
    attachedRow = true,
  ) => {
    const roll = rng()
    const style: 0 | 1 | 2 | 3 =
      roll < opts.colonnadeChance
        ? 3
        : roll < opts.colonnadeChance + opts.flatTerratChance
          ? 2
          : (Math.floor(rng() * 2) as 0 | 1)
    const wallColorIdx = CATALAN_WALL_IDXS[Math.floor(rng() * CATALAN_WALL_IDXS.length)]
    houses.push({
      x: hx,
      z: hz,
      w,
      h,
      d,
      yaw,
      style,
      villageId,
      attachedRow,
      hasAwning: style === 3 ? rng() < 0.8 : rng() < opts.awningChance,
      hasFlowerBoxes: rng() < 0.88,
      hasPergola: style === 2 ? rng() < 0.58 : rng() < 0.14,
      wallColorIdx,
      roofColorIdx: Math.floor(rng() * 4),
      shutterColorIdx: Math.floor(rng() * 4),
      hasChimney: style !== 2 && rng() < 0.78,
    })
  }

  const packMainStreetFrontage = (
    villageId: string,
    sStart: number,
    sEnd: number,
    side: 1 | -1,
    opts: Omit<PackOpts, 'side' | 'sidewalkPad'>,
  ) => {
    let sCursor = sStart + 1.5
    let inBlockCount = 0
    const blkMin = opts.blockSizeMin ?? 2
    const blkMax = opts.blockSizeMax ?? 4
    let blockTarget = blkMin + Math.floor(rng() * (blkMax - blkMin + 1))

    while (sCursor < sEnd - 3.0) {
      const w = opts.wMin + rng() * (opts.wMax - opts.wMin)
      const d = opts.dMin + rng() * (opts.dMax - opts.dMin)
      const h = pickHouseHeight(rng, opts.minFloors, opts.maxFloors)
      const centerS = Math.min(data.track.total - 4, sCursor + w * 0.5)

      if (junctions.some((j) => j.side === side && Math.abs(centerS - j.s) < j.width * 0.8 + w * 0.52)) {
        sCursor += 3.6
        inBlockCount = 0
        continue
      }

      const f = trackFrameAt(data, centerS)
      const rx = f.rx * side
      const rz = f.rz * side
      const lat = 6.6 + d * 0.5
      const hx = f.x + rx * lat
      const hz = f.z + rz * lat
      const yaw = Math.atan2(-rx, -rz)

      if (canPlaceHouse(hx, hz, w, d, yaw, `main-${villageId}`)) {
        pushHouseSlot(hx, hz, w, h, d, yaw, villageId, opts, inBlockCount > 0)
        inBlockCount++
        if (inBlockCount >= blockTarget) {
          inBlockCount = 0
          blockTarget = blkMin + Math.floor(rng() * (blkMax - blkMin + 1))
          sCursor += w + (opts.alleyGap ?? 4.2) + rng() * 1.6
        } else {
          sCursor += w + 0.35 + rng() * 0.45
        }
      } else {
        sCursor += 3.6
        inBlockCount = 0
      }
    }
  }

  const packStreetHouses = (st: VillageStreet | null, opts: PackOpts) => {
    if (!st) return
    const totalLen = polylineLength(st.pts)
    if (totalLen < 10) return
    const blkMin = opts.blockSizeMin ?? 2
    const blkMax = opts.blockSizeMax ?? 4
    let inBlockCount = 0
    let blockTarget = blkMin + Math.floor(rng() * (blkMax - blkMin + 1))
    let sCursor = st.startJunction ? 12.5 : 2.6

    while (sCursor < totalLen - 3.0) {
      const w = opts.wMin + rng() * (opts.wMax - opts.wMin)
      const d = opts.dMin + rng() * (opts.dMax - opts.dMin)
      const h = pickHouseHeight(rng, opts.minFloors, opts.maxFloors)
      const pt = samplePolylineAt(st.pts, Math.min(totalLen - 0.5, sCursor + w * 0.5))
      const nx = -pt.tz * opts.side
      const nz = pt.tx * opts.side
      const setback = st.width * 0.5 + opts.sidewalkPad + d * 0.5
      const hx = pt.x + nx * setback
      const hz = pt.z + nz * setback
      const yaw = Math.atan2(-nx, -nz)

      if (canPlaceHouse(hx, hz, w, d, yaw, st.id)) {
        pushHouseSlot(hx, hz, w, h, d, yaw, st.villageId, opts, inBlockCount > 0)
        inBlockCount++
        if (inBlockCount >= blockTarget) {
          inBlockCount = 0
          blockTarget = blkMin + Math.floor(rng() * (blkMax - blkMin + 1))
          sCursor += w + (opts.alleyGap ?? 4.2) + rng() * 1.6
        } else {
          sCursor += w + 0.35 + rng() * 0.45
        }
      } else {
        sCursor += 3.8
        inBlockCount = 0
      }
    }
  }

  // East-bank riverside stone cottages flanking Pont de Monistrol (s=18..60)
  packMainStreetFrontage('monistrol', 18, 60, -1, {
    wMin: 5.6,
    wMax: 7.4,
    dMin: 4.5,
    dMax: 5.3,
    minFloors: 2,
    maxFloors: 3,
    colonnadeChance: 0.22,
    flatTerratChance: 0.12,
    awningChance: 0.35,
    blockSizeMin: 2,
    blockSizeMax: 3,
  })
  packMainStreetFrontage('monistrol', 18, 58, 1, {
    wMin: 5.5,
    wMax: 7.0,
    dMin: 4.4,
    dMax: 5.2,
    minFloors: 2,
    maxFloors: 3,
    colonnadeChance: 0.2,
    flatTerratChance: 0.14,
    awningChance: 0.32,
    blockSizeMin: 2,
    blockSizeMax: 3,
  })

  // Main-street frontages framing BOTH sides of the cycling road in Monistrol & Santa Cecília, plus upper abbey cloisters in Monestir
  packMainStreetFrontage('monistrol', 238, 725, -1, {
    wMin: 6.4,
    wMax: 8.8,
    dMin: 4.9,
    dMax: 5.9,
    minFloors: 2,
    maxFloors: 4,
    colonnadeChance: 0.45,
    flatTerratChance: 0.0,
    awningChance: 0.0,
    blockSizeMin: 2,
    blockSizeMax: 3,
    alleyGap: 6.4,
  })
  packMainStreetFrontage('monistrol', 238, 725, 1, {
    wMin: 6.2,
    wMax: 8.6,
    dMin: 4.7,
    dMax: 5.6,
    minFloors: 2,
    maxFloors: 4,
    colonnadeChance: 0.42,
    flatTerratChance: 0.0,
    awningChance: 0.0,
    blockSizeMin: 2,
    blockSizeMax: 3,
    alleyGap: 6.4,
  })

  packMainStreetFrontage('santa-cecilia', 5565, 5735, -1, {
    wMin: 6.2,
    wMax: 8.2,
    dMin: 4.7,
    dMax: 5.5,
    minFloors: 2,
    maxFloors: 3,
    colonnadeChance: 0.36,
    flatTerratChance: 0.0,
    awningChance: 0.0,
    blockSizeMin: 2,
    blockSizeMax: 3,
    alleyGap: 6.2,
  })
  packMainStreetFrontage('santa-cecilia', 5605, 5695, 1, {
    wMin: 6.0,
    wMax: 7.8,
    dMin: 4.5,
    dMax: 5.2,
    minFloors: 2,
    maxFloors: 3,
    colonnadeChance: 0.25,
    flatTerratChance: 0.0,
    awningChance: 0.0,
    blockSizeMin: 1,
    blockSizeMax: 2,
    alleyGap: 7.2,
  })

  // Historic cloister annex framing only Plaça de Santa Maria (leaving final cliff parapet & cypresses open!)
  packMainStreetFrontage('monestir-montserrat', monestirStart + 105, monestirEnd - 25, -1, {
    wMin: 7.4,
    wMax: 9.6,
    dMin: 5.2,
    dMax: 6.0,
    minFloors: 3,
    maxFloors: 4,
    colonnadeChance: 0.85,
    flatTerratChance: 0.0,
    awningChance: 0.0,
    blockSizeMin: 2,
    blockSizeMax: 3,
    alleyGap: 5.0,
  })

  const sideStreetOpts: Omit<PackOpts, 'side'> = {
    wMin: 6.0,
    wMax: 8.0,
    dMin: 4.6,
    dMax: 5.5,
    minFloors: 2,
    maxFloors: 4,
    colonnadeChance: 0.16,
    flatTerratChance: 0.0,
    awningChance: 0.0,
    sidewalkPad: 0.55,
    blockSizeMin: 2,
    blockSizeMax: 3,
    alleyGap: 5.8,
  }
  for (const st of [
    monEastRiver,
    monEastSouth,
    monL1,
    monL2,
    monL3,
    monR1,
    monR2,
    monR3,
    monUpperLane,
    secL1,
    secL2,
    secR1,
  ]) {
    packStreetHouses(st, { side: -1, ...sideStreetOpts })
    packStreetHouses(st, { side: 1, ...sideStreetOpts })
  }
  void monestirL1
  void monestirL2

  // =========================================================================
  // SIDEWALK PROPS, CAFÉS, MARKET STALLS, BUNTING, LAMPS & WALK PATHS
  // =========================================================================
  for (const tc of townCorridors) {
    const isMonestir = tc.villageId === 'monestir-montserrat'
    for (let s = tc.sStart + 8; s <= tc.sEnd - 8; s += isMonestir ? 22 : 16) {
      const f = trackFrameAt(data, s)
      for (const side of (isMonestir ? [-1] : [-1, 1]) as Array<-1 | 1>) {
        if (junctions.some((j) => j.side === side && Math.abs(s - j.s) < j.width * 0.7)) continue
        const lx = f.x + f.rx * side * 5.8
        const lz = f.z + f.rz * side * 5.8
        if (data.waterDepth(lx, lz) === 0) {
          lamps.push({ x: lx, z: lz, yaw: Math.atan2(-f.rx * side, -f.rz * side) })
        }
        if (!isMonestir && (Math.floor(s / 16) + (side > 0 ? 1 : 0)) % 2 === 0) {
          const bx = f.x + f.rx * side * 5.6
          const bz = f.z + f.rz * side * 5.6
          if (data.waterDepth(bx, bz) === 0) {
            benches.push({ x: bx, z: bz, yaw: Math.atan2(-f.rx * side, -f.rz * side) })
          }
        }
      }
    }
    const swL: Array<[number, number]> = []
    const swR: Array<[number, number]> = []
    for (let s = tc.sStart + 2; s <= tc.sEnd - 2; s += 8) {
      const f = trackFrameAt(data, s)
      swL.push([f.x - f.rx * 5.15, f.z - f.rz * 5.15])
      if (!isMonestir) swR.push([f.x + f.rx * 5.15, f.z + f.rz * 5.15])
    }
    walkPaths.push({ pts: swL, closed: false, villageId: tc.villageId })
    if (swR.length >= 2) walkPaths.push({ pts: swR, closed: false, villageId: tc.villageId })
  }

  // Festive town bunting kept strictly inside old-town Monistrol streets (never on mountain highway or Monestir cliffs)
  for (const sBunt of [280, 385, 495, 610]) {
    const f = trackFrameAt(data, sBunt)
    const ySpan = f.y + 5.95
    laundrySpans.push({
      x0: f.x - f.rx * 6.5,
      y0: ySpan,
      z0: f.z - f.rz * 6.5,
      x1: f.x + f.rx * 6.5,
      y1: ySpan,
      z1: f.z + f.rz * 6.5,
      kind: 'bunting',
    })
  }

  for (const st of streets) {
    const len = polylineLength(st.pts)
    if (st.kind === 'street' && len >= 24) {
      drivePaths.push({ pts: st.pts, closed: false, villageId: st.villageId })
      walkPaths.push({ pts: st.pts, closed: false, villageId: st.villageId })
      for (let d = 10; d < len - 6; d += 18) {
        const pt = samplePolylineAt(st.pts, d)
        const lx = pt.x - pt.tz * (st.width * 0.44)
        const lz = pt.z + pt.tx * (st.width * 0.44)
        if (data.waterDepth(lx, lz) === 0) {
          lamps.push({ x: lx, z: lz, yaw: Math.atan2(pt.tz, -pt.tx) })
        }
      }
      for (let d = 16; d < len - 10; d += 26) {
        const pt = samplePolylineAt(st.pts, d)
        const vx = pt.x - pt.tz * (st.width * 0.22)
        const vz = pt.z + pt.tx * (st.width * 0.22)
        const flatAlong =
          Math.abs(data.groundHeight(vx + pt.tx * 2, vz + pt.tz * 2) - data.groundHeight(vx - pt.tx * 2, vz - pt.tz * 2)) <
          0.75
        const flatAcross =
          Math.abs(data.groundHeight(vx - pt.tz * 1.5, vz + pt.tx * 1.5) - data.groundHeight(vx + pt.tz * 1.5, vz - pt.tx * 1.5)) <
          0.65
        if (data.waterDepth(vx, vz) === 0 && data.nearestRoadDist(vx, vz) > 5.8 && flatAlong && flatAcross) {
          parkedVehicles.push({
            x: vx,
            z: vz,
            yaw: Math.atan2(-pt.tz, pt.tx),
            kind: rng() < 0.65 ? 'car' : 'scooter',
            colorIdx: Math.floor(rng() * 5),
          })
        }
      }
    } else if (st.kind === 'alley' && len >= 16) {
      const safePts = st.pts.filter(([wx, wz]) => data.waterDepth(wx, wz) === 0)
      if (safePts.length >= 2) walkPaths.push({ pts: safePts, closed: false, villageId: st.villageId })
    }
  }

  for (const p of plazas) {
    const c = Math.cos(p.yaw)
    const s = Math.sin(p.yaw)
    const toW = (lx: number, lz: number): [number, number] => [p.cx + lx * c + lz * s, p.cz - lx * s + lz * c]
    const py = data.groundHeight(p.cx, p.cz) + 0.14

    for (const [lx, lz, yawOff] of [
      [-p.width * 0.3, p.depth * 0.15, 0],
      [p.width * 0.3, -p.depth * 0.12, Math.PI],
    ] as Array<[number, number, number]>) {
      const [tx, tz] = toW(lx, lz)
      cafeSpots.push({ x: tx, z: tz, yaw: p.yaw + yawOff, tables: 3, villageId: p.villageId })
    }
    const stallCount = p.id === 'plaza-santa-maria' ? 4 : 3
    for (let m = 0; m < stallCount; m++) {
      const [mx, mz] = toW((m - (stallCount - 1) * 0.5) * 4.4, -p.depth * 0.32)
      marketStalls.push({ x: mx, z: mz, yaw: p.yaw, colorIdx: m })
    }
    for (const [lx, lz, bYaw] of [
      [-p.width * 0.38, p.depth * 0.36, Math.PI],
      [p.width * 0.38, p.depth * 0.36, Math.PI],
    ] as Array<[number, number, number]>) {
      const [bx, bz] = toW(lx, lz)
      benches.push({ x: bx, z: bz, yaw: p.yaw + bYaw })
    }
    if (p.villageId === 'monistrol') {
      const [a0x, a0z] = toW(-p.width * 0.44, -p.depth * 0.42)
      const [a1x, a1z] = toW(p.width * 0.44, p.depth * 0.42)
      const [b0x, b0z] = toW(-p.width * 0.44, p.depth * 0.42)
      const [b1x, b1z] = toW(p.width * 0.44, -p.depth * 0.42)
      laundrySpans.push(
        { x0: a0x, y0: py + 5.2, z0: a0z, x1: a1x, y1: py + 5.2, z1: a1z, kind: 'bunting' },
        { x0: b0x, y0: py + 5.4, z0: b0z, x1: b1x, y1: py + 5.4, z1: b1z, kind: 'bunting' },
      )
    }
    for (const [lx, lz] of [
      [-p.width * 0.44, -p.depth * 0.44],
      [p.width * 0.44, -p.depth * 0.44],
      [-p.width * 0.44, p.depth * 0.44],
      [p.width * 0.44, p.depth * 0.44],
    ] as Array<[number, number]>) {
      const [wx, wz] = toW(lx, lz)
      lamps.push({ x: wx, z: wz, yaw: p.yaw })
    }

    const rx = p.width * 0.28
    const rz = p.depth * 0.26
    const pts = [toW(-rx, -rz), toW(rx, -rz), toW(rx, rz), toW(-rx, rz)].filter(
      ([wx, wz]) => data.waterDepth(wx, wz) === 0 && data.groundHeight(wx, wz) >= 1.2,
    )
    if (pts.length >= 2) walkPaths.push({ pts, closed: pts.length >= 3, villageId: p.villageId })
  }

  const isOnStreetOrPlaza = (px: number, pz: number, pad = 0): boolean => {
    const rq = data.nearestRoad(px, pz)
    if (rq.dist <= 6.6 + pad) {
      for (const tc of townCorridors) {
        if (rq.s >= tc.sStart - 2 && rq.s <= tc.sEnd + 2) return true
      }
    }
    for (const p of plazas) {
      if (isInsidePlazaBox(px, pz, p, pad)) return true
    }
    for (const st of streets) {
      const half = st.width * 0.5 + pad
      const half2 = half * half
      for (let i = 1; i < st.pts.length; i++) {
        if (pointToSegDist2(px, pz, st.pts[i - 1][0], st.pts[i - 1][1], st.pts[i][0], st.pts[i][1]) <= half2) {
          return true
        }
      }
    }
    return false
  }

  const isInsideHouse = (px: number, pz: number, pad = 0): boolean => {
    for (const h of houses) {
      const dx = px - h.x
      const dz = pz - h.z
      if (Math.abs(dx) > h.w + h.d + pad || Math.abs(dz) > h.w + h.d + pad) continue
      const c = Math.cos(h.yaw)
      const s = Math.sin(h.yaw)
      const lx = dx * c - dz * s
      const lz = dx * s + dz * c
      if (Math.abs(lx) <= h.w * 0.5 + pad && Math.abs(lz) <= h.d * 0.5 + pad) return true
    }
    return false
  }

  const monB = trackFrameAt(data, 440)
  const monEastB = trackFrameAt(data, 36)
  const secB = trackFrameAt(data, 5650)
  const monestirB = trackFrameAt(data, Math.round((monestirStart + monestirEnd) * 0.5))
  const urbanZones = [
    {
      xMin: Math.min(monB.x, monEastB.x) - 290,
      xMax: Math.max(monB.x, monEastB.x) + 120,
      zMin: Math.min(monB.z, monEastB.z) - 220,
      zMax: Math.max(monB.z, monEastB.z) + 220,
    },
    { xMin: secB.x - 240, xMax: secB.x + 240, zMin: secB.z - 220, zMax: secB.z + 220 },
    { xMin: monestirB.x - 280, xMax: monestirB.x + 280, zMin: monestirB.z - 240, zMax: monestirB.z + 240 },
  ]
  const urbanHousesByZone = urbanZones.map((z) =>
    houses.filter((h) => h.x >= z.xMin - 20 && h.x <= z.xMax + 20 && h.z >= z.zMin - 20 && h.z <= z.zMax + 20),
  )
  const urbanStreetsByZone = urbanZones.map((z) =>
    streets.filter((st) =>
      st.pts.some(([px, pz]) => px >= z.xMin - 25 && px <= z.xMax + 25 && pz >= z.zMin - 25 && pz <= z.zMax + 25),
    ),
  )
  const urbanPlazasByZone = urbanZones.map((z) =>
    plazas.filter((p) => p.cx >= z.xMin - 25 && p.cx <= z.xMax + 25 && p.cz >= z.zMin - 25 && p.cz <= z.zMax + 25),
  )

  const urbanBlendAt = (px: number, pz: number): number => {
    let best = 0
    for (let zi = 0; zi < urbanZones.length; zi++) {
      const z = urbanZones[zi]
      if (px < z.xMin || px > z.xMax || pz < z.zMin || pz > z.zMax) continue
      const rq = data.nearestRoad(px, pz)
      for (const tc of townCorridors) {
        if (rq.s >= tc.sStart - 4 && rq.s <= tc.sEnd + 4) {
          const skipSeawardDrop =
            (tc.villageId === 'monestir-montserrat' || tc.villageId === 'santa-cecilia') &&
            rq.signedSide > 0 &&
            rq.dist > 5.2
          if (!skipSeawardDrop && rq.dist < 10.0) {
            const t = rq.dist <= 5.2 ? 1.0 : Math.max(0, Math.min(1, 1 - (rq.dist - 5.2) / 4.8))
            if (t > best) best = t
            if (best >= 0.99) return 1.0
          }
        }
      }
      for (const p of urbanPlazasByZone[zi]) {
        if (isInsidePlazaBox(px, pz, p, 3.0)) return 1.0
      }
      for (const st of urbanStreetsByZone[zi]) {
        const inner = st.width * 0.5 + 1.5
        const outer = st.width * 0.5 + 4.0
        const outer2 = outer * outer
        for (let i = 1; i < st.pts.length; i++) {
          const d2 = pointToSegDist2(px, pz, st.pts[i - 1][0], st.pts[i - 1][1], st.pts[i][0], st.pts[i][1])
          if (d2 < outer2) {
            const d = Math.sqrt(d2)
            const t = Math.max(0, Math.min(1, 1 - (d - inner) / (outer - inner)))
            if (t > best) best = t
            if (best >= 0.99) return 1.0
          }
        }
      }
      for (const h of urbanHousesByZone[zi]) {
        const dist = Math.hypot(px - h.x, pz - h.z)
        const inner = Math.max(h.w, h.d) * 0.52 + 1.4
        const outer = inner + 3.0
        if (dist < outer) {
          const t = Math.max(0, Math.min(1, 1 - (dist - inner) / (outer - inner)))
          if (t > best) best = t
          if (best >= 0.99) return 1.0
        }
      }
    }
    return best
  }

  void mobile

  return {
    junctions,
    townCorridors,
    roadCrosswalks,
    streets,
    plazas,
    houses,
    cafeSpots,
    marketStalls,
    lamps,
    benches,
    laundrySpans,
    parkedVehicles,
    beachProps,
    walkPaths,
    drivePaths,
    isOnStreetOrPlaza,
    isInsideHouse,
    urbanBlendAt,
  }
}
