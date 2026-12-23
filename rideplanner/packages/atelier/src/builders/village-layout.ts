import type { AtelierWorldData } from '../types'

export interface RoadJunction {
  id: string
  s: number
  side: 1 | -1
  width: number
  villageId: string
  roadX: number
  roadY: number
  roadZ: number
  tx: number
  tz: number
  nx: number
  nz: number
}

export interface VillageStreet {
  id: string
  villageId: string
  width: number
  kind: 'promenade' | 'street' | 'alley'
  pts: Array<[number, number]>
  startJunction?: RoadJunction
}

export interface VillagePlaza {
  id: string
  villageId: string
  cx: number
  cz: number
  width: number
  depth: number
  yaw: number
  hasFountain: boolean
}

export interface VillageHouseSlot {
  x: number
  z: number
  w: number
  h: number
  d: number
  yaw: number
  style: 0 | 1 | 2 | 3
  villageId: string
  attachedRow: boolean
  hasAwning: boolean
  hasFlowerBoxes: boolean
  hasPergola: boolean
  wallColorIdx: number
  roofColorIdx: number
  shutterColorIdx: number
  hasChimney: boolean
}

export interface CafeTerraceSpot {
  x: number
  z: number
  yaw: number
  tables: number
  villageId: string
}

export interface MarketStallSpot {
  x: number
  z: number
  yaw: number
  colorIdx: number
}

export interface LampSpot {
  x: number
  z: number
  yaw: number
}

export interface BenchSpot {
  x: number
  z: number
  yaw: number
}

export interface LaundrySpan {
  x0: number
  y0: number
  z0: number
  x1: number
  y1: number
  z1: number
  kind: 'laundry' | 'bunting'
}

export interface ParkedVehicleSpot {
  x: number
  z: number
  yaw: number
  kind: 'car' | 'scooter'
  colorIdx: number
}

export interface BeachPropSpot {
  x: number
  z: number
  yaw: number
  kind: 'rowboat' | 'umbrella'
}

export interface TownCorridor {
  id: string
  villageId: string
  sStart: number
  sEnd: number
  balconySeawardStart?: number
  balconySeawardEnd?: number
}

export interface RoadCrosswalk {
  s: number
  villageId: string
}

export interface WalkPath {
  pts: Array<[number, number]>
  closed: boolean
  villageId: string
}

export interface VillagePlan {
  junctions: RoadJunction[]
  townCorridors: TownCorridor[]
  roadCrosswalks: RoadCrosswalk[]
  streets: VillageStreet[]
  plazas: VillagePlaza[]
  houses: VillageHouseSlot[]
  cafeSpots: CafeTerraceSpot[]
  marketStalls: MarketStallSpot[]
  lamps: LampSpot[]
  benches: BenchSpot[]
  laundrySpans: LaundrySpan[]
  parkedVehicles: ParkedVehicleSpot[]
  beachProps: BeachPropSpot[]
  walkPaths: WalkPath[]
  drivePaths: WalkPath[]
  isOnStreetOrPlaza(x: number, z: number, pad?: number): boolean
  isInsideHouse(x: number, z: number, pad?: number): boolean
  urbanBlendAt(x: number, z: number): number
}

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
  const l2 = vx * vx + vz * vz
  const t = l2 > 1e-8 ? Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / l2)) : 0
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

function samplePolylineAt(
  pts: Array<[number, number]>,
  dist: number,
): { x: number; z: number; tx: number; tz: number } {
  let acc = 0
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0]
    const dz = pts[i][1] - pts[i - 1][1]
    const seg = Math.hypot(dx, dz) || 1
    if (acc + seg >= dist || i === pts.length - 1) {
      const t = Math.max(0, Math.min(1, (dist - acc) / seg))
      return {
        x: pts[i - 1][0] + dx * t,
        z: pts[i - 1][1] + dz * t,
        tx: dx / seg,
        tz: dz / seg,
      }
    }
    acc += seg
  }
  return { x: pts[0][0], z: pts[0][1], tx: 1, tz: 0 }
}

function isInsidePlazaBox(px: number, pz: number, plaza: VillagePlaza, pad: number): boolean {
  const dx = px - plaza.cx
  const dz = pz - plaza.cz
  const c = Math.cos(plaza.yaw)
  const s = Math.sin(plaza.yaw)
  const lx = dx * c - dz * s
  const lz = dx * s + dz * c
  return Math.abs(lx) <= plaza.width * 0.5 + pad && Math.abs(lz) <= plaza.depth * 0.5 + pad
}

/**
 * Generates connected, dense Catalan coastal villages for Port de Llançà, Barri del Port Est,
 * El Port de la Selva, and Far de Cap de Creus with real T-junctions opening directly off the
 * coastal highway, warm urban stone plazas, flat terrat & pitched houses, and market stalls.
 */
export function buildCostaBravaVillagePlan(data: AtelierWorldData, mobile: boolean): VillagePlan {
  const rng = mulberry32(94217)
  const junctions: RoadJunction[] = []
  const townCorridors: TownCorridor[] = [
    {
      id: 'llanca-main',
      villageId: 'llanca',
      sStart: 96,
      sEnd: 356,
      balconySeawardStart: 155,
      balconySeawardEnd: 225,
    },
    {
      id: 'selva-main',
      villageId: 'port-de-la-selva',
      sStart: 6840,
      sEnd: 7440,
    },
  ]
  const roadCrosswalks: RoadCrosswalk[] = [
    { s: 138, villageId: 'llanca' },
    { s: 236, villageId: 'llanca' },
    { s: 296, villageId: 'llanca' },
    { s: 6960, villageId: 'port-de-la-selva' },
    { s: 7160, villageId: 'port-de-la-selva' },
    { s: 7360, villageId: 'port-de-la-selva' },
  ]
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

  const pushSplitPolylines = (
    baseId: string,
    villageId: string,
    width: number,
    kind: VillageStreet['kind'],
    rawPts: Array<[number, number]>,
    minRoadClear: number,
  ): VillageStreet[] => {
    const added: VillageStreet[] = []
    let cur: Array<[number, number]> = []
    let sub = 0
    for (const [px, pz] of rawPts) {
      const dry = data.waterDepth(px, pz) === 0 && data.groundHeight(px, pz) >= 0.75
      const clearRoad = data.nearestRoadDist(px, pz) >= minRoadClear
      if (dry && clearRoad) {
        cur.push([px, pz])
      } else {
        if (cur.length >= 2 && polylineLength(cur) >= 10) {
          const st: VillageStreet = { id: `${baseId}-${sub++}`, villageId, width, kind, pts: cur }
          streets.push(st)
          added.push(st)
        }
        cur = []
      }
    }
    if (cur.length >= 2 && polylineLength(cur) >= 10) {
      const st: VillageStreet = { id: `${baseId}-${sub}`, villageId, width, kind, pts: cur }
      streets.push(st)
      added.push(st)
    }
    return added
  }

  const sampleCoastalStreet = (
    id: string,
    villageId: string,
    x0: number,
    x1: number,
    step: number,
    inlandOffset: number,
    width: number,
    kind: VillageStreet['kind'],
  ): VillageStreet[] => {
    const pts: Array<[number, number]> = []
    for (let px = x0; px <= x1; px += step) {
      pts.push([px, data.coastZ(px) - inlandOffset])
    }
    if (pts[pts.length - 1]?.[0] !== x1) {
      pts.push([x1, data.coastZ(x1) - inlandOffset])
    }
    return pushSplitPolylines(id, villageId, width, kind, pts, width * 0.5 + 4.3)
  }

  const sampleRoadOffsetStreet = (
    id: string,
    villageId: string,
    s0: number,
    s1: number,
    stepM: number,
    latOffset: number,
    width: number,
    kind: VillageStreet['kind'],
  ): VillageStreet[] => {
    const pts: Array<[number, number]> = []
    const t0x = data.track.x[1] - data.track.x[0]
    const t0z = data.track.z[1] - data.track.z[0]
    const l0 = Math.hypot(t0x, t0z) || 1
    const u0x = t0x / l0
    const u0z = t0z / l0
    for (let s = s0; s <= s1; s += stepM) {
      if (s < 0) {
        const rx = -u0z
        const rz = u0x
        pts.push([data.track.x[0] + u0x * s + rx * latOffset, data.track.z[0] + u0z * s + rz * latOffset])
      } else {
        const idx = Math.max(0, Math.min(data.track.n - 2, Math.floor(s / 4)))
        const dx = data.track.x[idx + 1] - data.track.x[idx]
        const dz = data.track.z[idx + 1] - data.track.z[idx]
        const len = Math.hypot(dx, dz) || 1
        const rx = -dz / len
        const rz = dx / len
        pts.push([data.track.x[idx] + rx * latOffset, data.track.z[idx] + rz * latOffset])
      }
    }
    return pushSplitPolylines(id, villageId, width, kind, pts, width * 0.5 + 4.2)
  }

  /** Creates an explicit road-connected T-junction & cobblestone entry avenue straight off the main highway */
  const addRoadConnectorStreet = (
    id: string,
    villageId: string,
    sAt: number,
    side: 1 | -1,
    width: number,
    targetPts: Array<[number, number]>,
  ): VillageStreet => {
    const idx = Math.max(0, Math.min(data.track.n - 2, Math.floor(sAt / 4)))
    const dx = data.track.x[idx + 1] - data.track.x[idx]
    const dz = data.track.z[idx + 1] - data.track.z[idx]
    const len = Math.hypot(dx, dz) || 1
    const tx = dx / len
    const tz = dz / len
    const nx = -tz * side
    const nz = tx * side
    const roadX = data.track.x[idx]
    const roadY = data.track.y[idx]
    const roadZ = data.track.z[idx]

    const junc: RoadJunction = {
      id: `j-${id}`,
      s: sAt,
      side,
      width,
      villageId,
      roadX,
      roadY,
      roadZ,
      tx,
      tz,
      nx,
      nz,
    }
    junctions.push(junc)

    const edgeX = roadX + nx * 3.85
    const edgeZ = roadZ + nz * 3.85
    const throatX = roadX + nx * 10.0
    const throatZ = roadZ + nz * 10.0
    const pts: Array<[number, number]> = [[edgeX, edgeZ], [throatX, throatZ], ...targetPts]
    const st: VillageStreet = { id, villageId, width, kind: 'street', pts, startJunction: junc }
    streets.push(st)
    drivePaths.push({ pts, closed: false, villageId })
    return st
  }

  // Reserve church & lighthouse hero footprints from house packing
  const landmarks: Array<[number, number, number]> = []
  for (const v of data.villages) {
    if (v.churchAt) landmarks.push([v.churchAt[0], v.churchAt[1], 11.5])
    if (v.lighthouseAt) landmarks.push([v.lighthouseAt[0], v.lighthouseAt[1], 11.5])
  }

  // =========================================================================
  // 1. PORT DE LLANÇÀ & BARRI DEL PORT EST — CONNECTED ROAD-TO-BAY NETWORK
  // =========================================================================
  const llancaChurch = data.villages[0].churchAt
  if (llancaChurch) {
    plazas.push({
      id: 'plaza-llanca',
      villageId: 'llanca',
      cx: llancaChurch[0] + 10,
      cz: llancaChurch[1] + 4,
      width: 22,
      depth: 15,
      yaw: 0.24,
      hasFountain: true,
    })
  }

  // Continuous inner horseshoe waterfront promenade connecting around West Cove -> Harbor -> Peninsula!
  const llancaProm = sampleCoastalStreet('llanca-prom', 'llanca', -78, 72, 4, 5.4, 6.2, 'promenade')
  const penProm = sampleCoastalStreet('pen-prom', 'llanca', 72, 176, 4, 6.2, 5.2, 'promenade')

  // Connected contour streets behind promenade + across peninsula
  const llancaLower = sampleCoastalStreet('llanca-barques', 'llanca', -92, 68, 4, 18.5, 4.2, 'street')
  const llancaUpper = sampleCoastalStreet('llanca-dalt', 'llanca', -96, 62, 4, 32.0, 4.0, 'street')
  const penLower = sampleCoastalStreet('pen-mar', 'llanca', 74, 168, 4, 20.0, 4.2, 'street')
  const penUpper = sampleCoastalStreet('pen-roca', 'llanca', 82, 160, 4, 34.5, 4.0, 'street')

  // Foreground terraced cottages beneath s=0..165m start road parapet
  const fgLane1 = sampleRoadOffsetStreet('llanca-fg-1', 'llanca', -24, 162, 6, 12.2, 3.1, 'alley')
  const fgLane2 = sampleRoadOffsetStreet('llanca-fg-2', 'llanca', -18, 168, 6, 26.8, 3.0, 'alley')
  // Left hillside Old Town contour streets above the highway (side = -1) in Port de Llançà
  const llancaUphill1 = sampleRoadOffsetStreet('llanca-uphill-1', 'llanca', 92, 348, 6, -21.5, 4.0, 'street')
  const llancaUphill2 = sampleRoadOffsetStreet('llanca-uphill-2', 'llanca', 110, 330, 6, -37.5, 3.8, 'street')

  // Radial stepped alleys knitting foreground & peninsula contours into promenades
  for (const [idx, ax] of [-62, -32, -4, 30, 56, 86, 118, 148].entries()) {
    const zStart = data.coastZ(ax) - 5.6
    const zEnd = data.coastZ(ax) - 38
    const pts: Array<[number, number]> = []
    for (let t = 0; t <= 8; t++) {
      pts.push([ax + Math.sin(t * 0.3) * 0.7, zStart + (zEnd - zStart) * (t / 8)])
    }
    pushSplitPolylines(`llanca-alley-${idx}`, 'llanca', 2.8, 'alley', pts, 5.2)
  }

  // Explicit 4-way & T-junctions opening directly off BOTH sides of Port de Llançà main street!
  addRoadConnectorStreet('conn-llanca-oldtown', 'llanca', 138, -1, 4.8, [
    [llancaChurch ? llancaChurch[0] + 10 : -76, llancaChurch ? llancaChurch[1] + 4 : -18],
  ])
  addRoadConnectorStreet('conn-llanca-upper-east', 'llanca', 268, -1, 4.4, (() => {
    const i = Math.floor(268 / 4)
    const dx = data.track.x[i + 1] - data.track.x[i]
    const dz = data.track.z[i + 1] - data.track.z[i]
    const l = Math.hypot(dx, dz) || 1
    const nx = dz / l
    const nz = -dx / l
    return [
      [data.track.x[i] + nx * 21.5, data.track.z[i] + nz * 21.5],
      [data.track.x[i] + nx * 37.5, data.track.z[i] + nz * 37.5],
    ]
  })())
  addRoadConnectorStreet('conn-llanca-west', 'llanca', 138, 1, 4.6, [
    [-34, data.coastZ(-34) - 20],
    [-34, data.coastZ(-34) - 5.6],
  ])
  addRoadConnectorStreet('conn-llanca-port', 'llanca', 236, 1, 5.0, [
    [40, data.coastZ(40) - 18],
    [36, data.coastZ(36) - 5.4],
  ])
  addRoadConnectorStreet('conn-llanca-peninsula', 'llanca', 296, 1, 4.8, [
    [98, data.coastZ(98) - 34],
    [104, data.coastZ(104) - 20],
    [108, data.coastZ(108) - 6.2],
  ])

  // =========================================================================
  // 2. EL PORT DE LA SELVA — ROAD THROUGH HEART OF TOWN + UPHILL OLD TOWN
  // =========================================================================
  const selvaChurch = data.villages[1].churchAt
  if (selvaChurch) {
    plazas.push({
      id: 'plaza-selva',
      villageId: 'port-de-la-selva',
      cx: selvaChurch[0] + 1,
      cz: selvaChurch[1] + 15.5,
      width: 24,
      depth: 17,
      yaw: 0.1,
      hasFountain: true,
    })
  }

  // Central uphill Plaça Major on left (inland) side of s=7160 crossroads
  {
    const idx = Math.floor(7160 / 4)
    const dx = data.track.x[idx + 1] - data.track.x[idx]
    const dz = data.track.z[idx + 1] - data.track.z[idx]
    const len = Math.hypot(dx, dz) || 1
    const tx = dx / len
    const tz = dz / len
    const inX = tz
    const inZ = -tx
    plazas.push({
      id: 'plaza-selva-major',
      villageId: 'port-de-la-selva',
      cx: data.track.x[idx] + inX * 20.5,
      cz: data.track.z[idx] + inZ * 20.5,
      width: 22,
      depth: 15,
      yaw: Math.atan2(-tz, tx),
      hasFountain: true,
    })
  }

  // Inland uphill streets (-1 side of cycling road) mirrored with coastal harbor town (+1 side)
  const selvaUphill1 = sampleRoadOffsetStreet('selva-uphill-1', 'port-de-la-selva', 6850, 7430, 6, -23.5, 4.2, 'street')
  const selvaUphill2 = sampleRoadOffsetStreet('selva-uphill-2', 'port-de-la-selva', 6890, 7390, 6, -39.5, 4.0, 'street')

  const selvaProm = sampleCoastalStreet('selva-prom', 'port-de-la-selva', 5240, 5760, 6, 8.5, 7.2, 'promenade')
  const selvaMajor = sampleCoastalStreet('selva-major', 'port-de-la-selva', 5265, 5710, 6, 25.0, 4.6, 'street')
  const selvaPescadors = sampleCoastalStreet('selva-pescadors', 'port-de-la-selva', 5285, 5680, 6, 44.0, 4.4, 'street')
  const selvaEsgl = sampleCoastalStreet('selva-esglesia', 'port-de-la-selva', 5310, 5650, 6, 65.0, 4.2, 'street')
  const selvaRondaMid = sampleCoastalStreet('selva-ronda-mid', 'port-de-la-selva', 5340, 5625, 6, 88.0, 4.0, 'street')
  const selvaRondaTop = sampleCoastalStreet('selva-ronda-top', 'port-de-la-selva', 5375, 5595, 6, 108.0, 3.8, 'street')

  // Transverse stepped cobblestone alleys knitting waterfront all the way into upper streets
  for (const [idx, ax] of [5312, 5365, 5416, 5462, 5510, 5558, 5608].entries()) {
    const zStart = data.coastZ(ax) - 8.5
    const climb = ax >= 5390 && ax <= 5540 ? 104.0 : 82.0
    const zEnd = data.coastZ(ax) - climb
    const pts: Array<[number, number]> = []
    for (let t = 0; t <= 12; t++) {
      pts.push([ax, zStart + (zEnd - zStart) * (t / 12)])
    }
    pushSplitPolylines(`selva-alley-${idx}`, 'port-de-la-selva', 2.8, 'alley', pts, 5.4)
  }

  // 6 paired road connectors forming 3 genuine 4-WAY TOWN CROSSROADS at s=6960, 7160, 7360!
  addRoadConnectorStreet('conn-selva-west', 'port-de-la-selva', 6960, 1, 5.2, [
    [5312, data.coastZ(5312) - 86],
    [5312, data.coastZ(5312) - 44],
    [5312, data.coastZ(5312) - 8.5],
  ])
  addRoadConnectorStreet('conn-selva-center', 'port-de-la-selva', 7160, 1, 5.2, [
    [5462, data.coastZ(5462) - 104],
    [5462, data.coastZ(5462) - 56],
    [5462, data.coastZ(5462) - 25],
    [5462, data.coastZ(5462) - 8.5],
  ])
  addRoadConnectorStreet('conn-selva-east', 'port-de-la-selva', 7360, 1, 5.0, [
    [5608, data.coastZ(5608) - 72],
    [5608, data.coastZ(5608) - 25],
    [5608, data.coastZ(5608) - 8.5],
  ])
  for (const [cid, sAt, w] of [
    ['conn-selva-uphill-west', 6960, 4.8],
    ['conn-selva-uphill-center', 7160, 5.2],
    ['conn-selva-uphill-east', 7360, 4.8],
  ] as Array<[string, number, number]>) {
    const i = Math.floor(sAt / 4)
    const dx = data.track.x[i + 1] - data.track.x[i]
    const dz = data.track.z[i + 1] - data.track.z[i]
    const l = Math.hypot(dx, dz) || 1
    const inX = dz / l
    const inZ = -dx / l
    addRoadConnectorStreet(cid, 'port-de-la-selva', sAt, -1, w, [
      [data.track.x[i] + inX * 23.5, data.track.z[i] + inZ * 23.5],
      [data.track.x[i] + inX * 39.5, data.track.z[i] + inZ * 39.5],
    ])
  }

  // =========================================================================
  // 3. FAR DE CAP DE CREUS — ROAD TURNAROUND COURT + BELVEDERE PLAZA
  // =========================================================================
  const endIdx = data.track.n - 1
  const endX = data.track.x[endIdx]
  const endZ = data.track.z[endIdx]
  const endTx = endX - data.track.x[endIdx - 2]
  const endTz = endZ - data.track.z[endIdx - 2]
  const endLen = Math.hypot(endTx, endTz) || 1
  const endYaw = Math.atan2(-(endTz / endLen), endTx / endLen)

  plazas.push({
    id: 'plaza-creus-turn',
    villageId: 'cap-de-creus',
    cx: endX + (endTx / endLen) * 5.0,
    cz: endZ + (endTz / endLen) * 5.0,
    width: 14,
    depth: 12,
    yaw: endYaw,
    hasFountain: false,
  })

  const creusLight = data.villages[2].lighthouseAt
  if (creusLight) {
    const cx = creusLight[0] - 8
    let cz = creusLight[1] - 6
    for (let step = 0; step < 6; step++) {
      if (data.waterDepth(cx + 8, cz + 6) === 0 && data.groundHeight(cx, cz) >= 3.0) break
      cz -= 3
    }
    plazas.push({
      id: 'plaza-creus',
      villageId: 'cap-de-creus',
      cx,
      cz,
      width: 15,
      depth: 11,
      yaw: 0.2,
      hasFountain: false,
    })
  }

  // =========================================================================
  // PACK VARIED ATTACHED ROWHOUSES ALONG CONNECTED STREETS & CONNECTORS
  // =========================================================================
  const canPlaceHouse = (hx: number, hz: number, w: number, d: number, yaw: number, streetId: string): boolean => {
    // Keep clear of cycling highway & stone parapet
    if (data.nearestRoadDist(hx, hz) < 5.5 + d * 0.48) return false

    // Keep road-junction throats wide open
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
    for (const [cx, cz] of testPts) {
      if (data.waterDepth(cx, cz) > 0 || data.groundHeight(cx, cz) < 0.85) return false
    }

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
    hMin: number
    hMax: number
    colonnadeChance: number
    flatTerratChance: number
    awningChance: number
    sidewalkPad: number
    blockSizeMin?: number
    blockSizeMax?: number
    alleyGap?: number
    whitewashBias?: number
  }

  const packRowhouseBlocksAlongStreet = (st: VillageStreet, opts: PackOpts) => {
    const totalLen = polylineLength(st.pts)
    if (totalLen < 9) return

    const blkMin = opts.blockSizeMin ?? 2
    const blkMax = opts.blockSizeMax ?? 4
    let inBlockCount = 0
    let blockTarget = blkMin + Math.floor(rng() * (blkMax - blkMin + 1))
    let sCursor = st.startJunction ? 12.5 : 2.6

    while (sCursor < totalLen - 3.0) {
      const w = opts.wMin + rng() * (opts.wMax - opts.wMin)
      const d = opts.dMin + rng() * (opts.dMax - opts.dMin)
      const h = opts.hMin + rng() * (opts.hMax - opts.hMin)

      const sampleS = Math.min(totalLen - 0.5, sCursor + w * 0.5)
      const pt = samplePolylineAt(st.pts, sampleS)
      const nx = -pt.tz * opts.side
      const nz = pt.tx * opts.side
      const setback = st.width * 0.5 + opts.sidewalkPad + d * 0.5
      const hx = pt.x + nx * setback
      const hz = pt.z + nz * setback
      const yaw = Math.atan2(-nx, -nz)

      if (canPlaceHouse(hx, hz, w, d, yaw, st.id)) {
        const roll = rng()
        const style: 0 | 1 | 2 | 3 =
          roll < opts.colonnadeChance
            ? 3
            : roll < opts.colonnadeChance + opts.flatTerratChance
              ? 2
              : (Math.floor(rng() * 2) as 0 | 1)
        const wallColorIdx =
          opts.whitewashBias && rng() < opts.whitewashBias ? Math.floor(rng() * 2) : Math.floor(rng() * 7)
        houses.push({
          x: hx,
          z: hz,
          w,
          h,
          d,
          yaw,
          style,
          villageId: st.villageId,
          attachedRow: true,
          hasAwning: style === 3 ? rng() < 0.78 : rng() < opts.awningChance,
          hasFlowerBoxes: rng() < 0.82,
          hasPergola: style === 2 ? rng() < 0.62 : rng() < 0.14,
          wallColorIdx,
          roofColorIdx: Math.floor(rng() * 4),
          shutterColorIdx: Math.floor(rng() * 4),
          hasChimney: style !== 2 && rng() < 0.68,
        })
        inBlockCount++
        if (inBlockCount >= blockTarget) {
          inBlockCount = 0
          blockTarget = blkMin + Math.floor(rng() * (blkMax - blkMin + 1))
          sCursor += w + (opts.alleyGap ?? 3.2) + rng() * 1.1
        } else {
          sCursor += w + 0.14 + rng() * 0.22
        }
      } else {
        sCursor += 3.8
        inBlockCount = 0
      }
    }
  }

  // Pack all Port de Llançà & peninsula blocks
  for (const st of [...llancaProm, ...penProm]) {
    packRowhouseBlocksAlongStreet(st, {
      side: -1,
      wMin: 5.4,
      wMax: 7.2,
      dMin: 4.5,
      dMax: 5.5,
      hMin: 3.9,
      hMax: 5.6,
      colonnadeChance: 0.68,
      flatTerratChance: 0.18,
      awningChance: 0.52,
      sidewalkPad: 0.55,
      blockSizeMin: 3,
      blockSizeMax: 5,
    })
  }
  for (const st of [...llancaLower, ...penLower]) {
    packRowhouseBlocksAlongStreet(st, {
      side: -1,
      wMin: 5.2,
      wMax: 7.0,
      dMin: 4.4,
      dMax: 5.4,
      hMin: 4.1,
      hMax: 6.2,
      colonnadeChance: 0.14,
      flatTerratChance: 0.24,
      awningChance: 0.28,
      sidewalkPad: 0.4,
    })
    packRowhouseBlocksAlongStreet(st, {
      side: 1,
      wMin: 5.0,
      wMax: 6.6,
      dMin: 4.2,
      dMax: 5.0,
      hMin: 3.6,
      hMax: 4.6,
      colonnadeChance: 0,
      flatTerratChance: 0.22,
      awningChance: 0.2,
      sidewalkPad: 0.4,
    })
  }
  for (const st of [...llancaUpper, ...penUpper]) {
    packRowhouseBlocksAlongStreet(st, {
      side: -1,
      wMin: 5.4,
      wMax: 7.2,
      dMin: 4.6,
      dMax: 5.6,
      hMin: 4.2,
      hMax: 6.4,
      colonnadeChance: 0.08,
      flatTerratChance: 0.22,
      awningChance: 0.2,
      sidewalkPad: 0.45,
    })
  }

  // Dense foreground terraced cottages beneath s=0..165m road parapet (kept <= 4.15m so harbor shines!)
  for (const st of fgLane1) {
    packRowhouseBlocksAlongStreet(st, {
      side: 1,
      wMin: 5.0,
      wMax: 6.6,
      dMin: 4.2,
      dMax: 5.0,
      hMin: 3.4,
      hMax: 4.0,
      colonnadeChance: 0,
      flatTerratChance: 0.26,
      awningChance: 0.24,
      sidewalkPad: 0.35,
      blockSizeMin: 2,
      blockSizeMax: 4,
    })
  }
  for (const st of fgLane2) {
    packRowhouseBlocksAlongStreet(st, {
      side: 1,
      wMin: 5.0,
      wMax: 6.8,
      dMin: 4.2,
      dMax: 5.0,
      hMin: 3.4,
      hMax: 4.15,
      colonnadeChance: 0.1,
      flatTerratChance: 0.24,
      awningChance: 0.24,
      sidewalkPad: 0.35,
      blockSizeMin: 2,
      blockSizeMax: 4,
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
      const h = opts.hMin + rng() * (opts.hMax - opts.hMin)
      const centerS = Math.min(data.track.total - 4, sCursor + w * 0.5)

      const blockedByJunc = junctions.some((j) => j.side === side && Math.abs(centerS - j.s) < j.width * 0.8 + w * 0.52)
      if (blockedByJunc) {
        sCursor += 3.6
        inBlockCount = 0
        continue
      }

      const idx = Math.max(0, Math.min(data.track.n - 2, Math.floor(centerS / 4)))
      const dx = data.track.x[idx + 1] - data.track.x[idx]
      const dz = data.track.z[idx + 1] - data.track.z[idx]
      const len = Math.hypot(dx, dz) || 1
      const rx = (-dz / len) * side
      const rz = (dx / len) * side
      const lat = 6.55 + d * 0.5
      const hx = data.track.x[idx] + rx * lat
      const hz = data.track.z[idx] + rz * lat
      const yaw = Math.atan2(-rx, -rz)

      if (canPlaceHouse(hx, hz, w, d, yaw, `main-${villageId}`)) {
        const roll = rng()
        const style: 0 | 1 | 2 | 3 =
          roll < opts.colonnadeChance
            ? 3
            : roll < opts.colonnadeChance + opts.flatTerratChance
              ? 2
              : (Math.floor(rng() * 2) as 0 | 1)
        const wallColorIdx =
          opts.whitewashBias && rng() < opts.whitewashBias ? Math.floor(rng() * 2) : Math.floor(rng() * 7)
        houses.push({
          x: hx,
          z: hz,
          w,
          h,
          d,
          yaw,
          style,
          villageId,
          attachedRow: true,
          hasAwning: style === 3 ? rng() < 0.82 : rng() < opts.awningChance,
          hasFlowerBoxes: rng() < 0.88,
          hasPergola: style === 2 ? rng() < 0.65 : rng() < 0.14,
          wallColorIdx,
          roofColorIdx: Math.floor(rng() * 4),
          shutterColorIdx: Math.floor(rng() * 4),
          hasChimney: style !== 2 && rng() < 0.72,
        })
        inBlockCount++
        if (inBlockCount >= blockTarget) {
          inBlockCount = 0
          blockTarget = blkMin + Math.floor(rng() * (blkMax - blkMin + 1))
          sCursor += w + (opts.alleyGap ?? 3.2) + rng() * 1.1
        } else {
          sCursor += w + 0.14 + rng() * 0.22
        }
      } else {
        sCursor += 3.6
        inBlockCount = 0
      }
    }
  }

  // Main-street building frontages framing BOTH left (-1) and right (+1) of the cycling road!
  packMainStreetFrontage('llanca', 98, 354, -1, {
    wMin: 5.8,
    wMax: 7.6,
    dMin: 4.8,
    dMax: 5.6,
    hMin: 4.6,
    hMax: 6.9,
    colonnadeChance: 0.48,
    flatTerratChance: 0.22,
    awningChance: 0.58,
    blockSizeMin: 3,
    blockSizeMax: 5,
  })
  packMainStreetFrontage('llanca', 98, 152, 1, {
    wMin: 5.4,
    wMax: 7.0,
    dMin: 4.4,
    dMax: 5.0,
    hMin: 3.5,
    hMax: 4.3,
    colonnadeChance: 0.35,
    flatTerratChance: 0.24,
    awningChance: 0.45,
    blockSizeMin: 2,
    blockSizeMax: 3,
  })
  packMainStreetFrontage('llanca', 228, 354, 1, {
    wMin: 5.6,
    wMax: 7.4,
    dMin: 4.6,
    dMax: 5.4,
    hMin: 4.2,
    hMax: 6.0,
    colonnadeChance: 0.45,
    flatTerratChance: 0.24,
    awningChance: 0.52,
    blockSizeMin: 2,
    blockSizeMax: 4,
  })

  packMainStreetFrontage('port-de-la-selva', 6845, 7435, -1, {
    wMin: 5.8,
    wMax: 7.8,
    dMin: 4.8,
    dMax: 5.8,
    hMin: 4.5,
    hMax: 7.2,
    colonnadeChance: 0.55,
    flatTerratChance: 0.22,
    awningChance: 0.65,
    blockSizeMin: 3,
    blockSizeMax: 5,
    whitewashBias: 0.5,
  })
  packMainStreetFrontage('port-de-la-selva', 6845, 7435, 1, {
    wMin: 5.8,
    wMax: 7.6,
    dMin: 4.8,
    dMax: 5.6,
    hMin: 4.3,
    hMax: 6.8,
    colonnadeChance: 0.52,
    flatTerratChance: 0.22,
    awningChance: 0.62,
    blockSizeMin: 3,
    blockSizeMax: 5,
    whitewashBias: 0.52,
  })

  for (const st of [...llancaUphill1, ...llancaUphill2]) {
    packRowhouseBlocksAlongStreet(st, {
      side: -1,
      wMin: 5.6,
      wMax: 7.4,
      dMin: 4.6,
      dMax: 5.6,
      hMin: 4.4,
      hMax: 6.4,
      colonnadeChance: 0.14,
      flatTerratChance: 0.22,
      awningChance: 0.25,
      sidewalkPad: 0.5,
      blockSizeMin: 2,
      blockSizeMax: 4,
      alleyGap: 3.6,
    })
    packRowhouseBlocksAlongStreet(st, {
      side: 1,
      wMin: 5.2,
      wMax: 6.8,
      dMin: 4.4,
      dMax: 5.0,
      hMin: 4.0,
      hMax: 5.8,
      colonnadeChance: 0.1,
      flatTerratChance: 0.22,
      awningChance: 0.22,
      sidewalkPad: 0.45,
      blockSizeMin: 2,
      blockSizeMax: 3,
      alleyGap: 4.0,
    })
  }

  for (const st of [...selvaUphill1, ...selvaUphill2]) {
    packRowhouseBlocksAlongStreet(st, {
      side: -1,
      wMin: 5.6,
      wMax: 7.4,
      dMin: 4.6,
      dMax: 5.6,
      hMin: 4.4,
      hMax: 6.6,
      colonnadeChance: 0.16,
      flatTerratChance: 0.24,
      awningChance: 0.26,
      sidewalkPad: 0.5,
      blockSizeMin: 2,
      blockSizeMax: 4,
      alleyGap: 3.6,
      whitewashBias: 0.5,
    })
    packRowhouseBlocksAlongStreet(st, {
      side: 1,
      wMin: 5.4,
      wMax: 7.0,
      dMin: 4.4,
      dMax: 5.2,
      hMin: 4.0,
      hMax: 6.0,
      colonnadeChance: 0.1,
      flatTerratChance: 0.22,
      awningChance: 0.24,
      sidewalkPad: 0.45,
      blockSizeMin: 2,
      blockSizeMax: 4,
      alleyGap: 3.8,
      whitewashBias: 0.52,
    })
  }

  // Pack all El Port de la Selva blocks on BOTH sides of interior streets for cozy Mediterranean corridors
  for (const st of selvaProm) {
    packRowhouseBlocksAlongStreet(st, {
      side: -1,
      wMin: 6.0,
      wMax: 8.0,
      dMin: 4.8,
      dMax: 5.8,
      hMin: 4.4,
      hMax: 6.6,
      colonnadeChance: 0.72,
      flatTerratChance: 0.16,
      awningChance: 0.58,
      sidewalkPad: 0.6,
      blockSizeMin: 3,
      blockSizeMax: 5,
      whitewashBias: 0.55,
    })
  }
  for (const st of [
    ...selvaMajor,
    ...selvaPescadors,
    ...selvaEsgl,
    ...selvaRondaMid,
    ...selvaRondaTop,
  ]) {
    packRowhouseBlocksAlongStreet(st, {
      side: -1,
      wMin: 5.4,
      wMax: 7.4,
      dMin: 4.6,
      dMax: 5.6,
      hMin: 4.2,
      hMax: 6.8,
      colonnadeChance: 0.16,
      flatTerratChance: 0.24,
      awningChance: 0.24,
      sidewalkPad: 0.5,
      blockSizeMin: 2,
      blockSizeMax: 4,
      alleyGap: 3.4,
      whitewashBias: 0.52,
    })
    packRowhouseBlocksAlongStreet(st, {
      side: 1,
      wMin: 5.2,
      wMax: 7.0,
      dMin: 4.4,
      dMax: 5.2,
      hMin: 3.8,
      hMax: 5.8,
      colonnadeChance: 0.08,
      flatTerratChance: 0.22,
      awningChance: 0.22,
      sidewalkPad: 0.5,
      blockSizeMin: 2,
      blockSizeMax: 4,
      alleyGap: 3.8,
      whitewashBias: 0.52,
    })
  }

  // Pack townhouses right along the 3 wide Selva road-connector avenues so highway transitions feel bustling!
  for (const st of streets.filter((s) => s.id.startsWith('conn-'))) {
    packRowhouseBlocksAlongStreet(st, {
      side: 1,
      wMin: 5.6,
      wMax: 7.2,
      dMin: 4.6,
      dMax: 5.4,
      hMin: 3.9,
      hMax: 5.5,
      colonnadeChance: 0.22,
      flatTerratChance: 0.25,
      awningChance: 0.35,
      sidewalkPad: 0.5,
      blockSizeMin: 2,
      blockSizeMax: 3,
      alleyGap: 3.8,
    })
    packRowhouseBlocksAlongStreet(st, {
      side: -1,
      wMin: 5.6,
      wMax: 7.2,
      dMin: 4.6,
      dMax: 5.4,
      hMin: 3.9,
      hMax: 5.5,
      colonnadeChance: 0.22,
      flatTerratChance: 0.25,
      awningChance: 0.35,
      sidewalkPad: 0.5,
      blockSizeMin: 2,
      blockSizeMax: 3,
      alleyGap: 3.8,
    })
  }

  // =========================================================================
  // 4. VILLAGE LIFE PROPS: CAFÉS, MARKET STALLS, LAMPS, BENCHES, LAUNDRY
  // =========================================================================
  for (const st of streets) {
    const len = polylineLength(st.pts)
    if (st.kind === 'promenade') {
      drivePaths.push({ pts: st.pts, closed: false, villageId: st.villageId })
      for (let d = 5; d < len - 3; d += 13) {
        const pt = samplePolylineAt(st.pts, d)
        const snx = -pt.tz
        const snz = pt.tx
        const lx = pt.x + snx * (st.width * 0.44)
        const lz = pt.z + snz * (st.width * 0.44)
        if (data.waterDepth(lx, lz) === 0) {
          lamps.push({ x: lx, z: lz, yaw: Math.atan2(-snx, -snz) })
        }
        if (d + 6.5 < len - 3) {
          const bPt = samplePolylineAt(st.pts, d + 6.5)
          const bnx = -bPt.tz
          const bnz = bPt.tx
          const bx = bPt.x + bnx * (st.width * 0.38)
          const bz = bPt.z + bnz * (st.width * 0.38)
          if (data.waterDepth(bx, bz) === 0) {
            benches.push({ x: bx, z: bz, yaw: Math.atan2(bnx, bnz) })
          }
        }
      }

      for (let d = 12; d < len - 10; d += 22) {
        const pt = samplePolylineAt(st.pts, d)
        const nx = pt.tz
        const nz = -pt.tx
        const cx = pt.x + nx * 1.15
        const cz = pt.z + nz * 1.15
        if (data.waterDepth(cx, cz) === 0 && data.nearestRoadDist(cx, cz) > 4.6) {
          cafeSpots.push({
            x: cx,
            z: cz,
            yaw: Math.atan2(-pt.tz, pt.tx),
            tables: st.villageId === 'port-de-la-selva' ? 4 : 3,
            villageId: st.villageId,
          })
        }
      }

      for (let d = 9; d < len - 9; d += 15) {
        const pt = samplePolylineAt(st.pts, d)
        const bnx = -pt.tz
        const bnz = pt.tx
        const bx = pt.x + bnx * (st.width * 0.5 + 3.2)
        const bz = pt.z + bnz * (st.width * 0.5 + 3.2)
        const gy = data.groundHeight(bx, bz)
        if (gy > 0.15 && gy < 2.2) {
          beachProps.push({
            x: bx,
            z: bz,
            yaw: Math.atan2(-bnz, bnx) + (rng() - 0.5) * 0.6,
            kind: rng() < 0.56 ? 'rowboat' : 'umbrella',
          })
        }
      }
    } else if (st.kind === 'street') {
      if (st.width >= 4.2 && len >= 35) {
        drivePaths.push({ pts: st.pts, closed: false, villageId: st.villageId })
      }
      for (let d = 8; d < len - 6; d += 18) {
        const pt = samplePolylineAt(st.pts, d)
        lamps.push({
          x: pt.x + -pt.tz * (st.width * 0.45),
          z: pt.z + pt.tx * (st.width * 0.45),
          yaw: Math.atan2(pt.tz, -pt.tx),
        })
      }
      for (let d = 14; d < len - 10; d += 26) {
        const pt = samplePolylineAt(st.pts, d)
        const pnx = -pt.tz
        const pnz = pt.tx
        const vx = pt.x + pnx * (st.width * 0.22)
        const vz = pt.z + pnz * (st.width * 0.22)
        const slopeAhead = Math.abs(
          data.groundHeight(vx + pt.tx * 1.8, vz + pt.tz * 1.8) - data.groundHeight(vx - pt.tx * 1.8, vz - pt.tz * 1.8),
        )
        if (slopeAhead < 0.34 && data.groundHeight(vx, vz) > 1.0 && data.nearestRoadDist(vx, vz) > 5.5) {
          parkedVehicles.push({
            x: vx,
            z: vz,
            yaw: Math.atan2(-pt.tz, pt.tx),
            kind: rng() < 0.64 ? 'car' : 'scooter',
            colorIdx: Math.floor(rng() * 5),
          })
        }
      }
    } else if (st.kind === 'alley' && !st.id.startsWith('llanca-fg') && len > 16) {
      for (let d = 7; d < len - 6; d += 14) {
        const pt = samplePolylineAt(st.pts, d)
        const rx = -pt.tz
        const rz = pt.tx
        const halfSpan = st.width * 0.5 + 1.35
        const x0 = pt.x - rx * halfSpan
        const z0 = pt.z - rz * halfSpan
        const x1 = pt.x + rx * halfSpan
        const z1 = pt.z + rz * halfSpan
        let hasLeftWall = false
        let hasRightWall = false
        for (const h of houses) {
          if (Math.hypot(h.x - (pt.x - rx * 4.8), h.z - (pt.z - rz * 4.8)) < 6.5) hasLeftWall = true
          if (Math.hypot(h.x - (pt.x + rx * 4.8), h.z - (pt.z + rz * 4.8)) < 6.5) hasRightWall = true
        }
        if (!hasLeftWall || !hasRightWall) continue
        const yBase = Math.max(data.groundHeight(x0, z0), data.groundHeight(x1, z1)) + 3.85
        laundrySpans.push({ x0, y0: yBase, z0, x1, y1: yBase, z1, kind: 'laundry' })
      }
    }
  }

  // Main-street sidewalk lamps, benches & overhead festival bunting strung directly above the cycling road!
  for (const tc of townCorridors) {
    for (let s = tc.sStart + 8; s <= tc.sEnd - 8; s += 16) {
      const idx = Math.max(0, Math.min(data.track.n - 2, Math.floor(s / 4)))
      const dx = data.track.x[idx + 1] - data.track.x[idx]
      const dz = data.track.z[idx + 1] - data.track.z[idx]
      const len = Math.hypot(dx, dz) || 1
      const rx = -dz / len
      const rz = dx / len
      for (const side of [-1, 1] as Array<-1 | 1>) {
        if (junctions.some((j) => j.side === side && Math.abs(s - j.s) < j.width * 0.7)) continue
        const lx = data.track.x[idx] + rx * side * 6.0
        const lz = data.track.z[idx] + rz * side * 6.0
        lamps.push({ x: lx, z: lz, yaw: Math.atan2(-rx * side, -rz * side) })
        if ((Math.floor(s / 16) + (side > 0 ? 1 : 0)) % 2 === 0) {
          const bx = data.track.x[idx] + rx * side * 5.6
          const bz = data.track.z[idx] + rz * side * 5.6
          benches.push({ x: bx, z: bz, yaw: Math.atan2(-rx * side, -rz * side) })
        }
      }
    }
    const swL: Array<[number, number]> = []
    const swR: Array<[number, number]> = []
    for (let s = tc.sStart + 2; s <= tc.sEnd - 2; s += 8) {
      const idx = Math.max(0, Math.min(data.track.n - 2, Math.floor(s / 4)))
      const dx = data.track.x[idx + 1] - data.track.x[idx]
      const dz = data.track.z[idx + 1] - data.track.z[idx]
      const len = Math.hypot(dx, dz) || 1
      const rx = -dz / len
      const rz = dx / len
      swL.push([data.track.x[idx] - rx * 5.15, data.track.z[idx] - rz * 5.15])
      swR.push([data.track.x[idx] + rx * 5.15, data.track.z[idx] + rz * 5.15])
    }
    walkPaths.push({ pts: swL, closed: false, villageId: tc.villageId })
    walkPaths.push({ pts: swR, closed: false, villageId: tc.villageId })
  }

  for (const sBunt of [116, 252, 282, 326, 6900, 7010, 7110, 7210, 7310, 7390]) {
    const idx = Math.max(0, Math.min(data.track.n - 2, Math.floor(sBunt / 4)))
    const dx = data.track.x[idx + 1] - data.track.x[idx]
    const dz = data.track.z[idx + 1] - data.track.z[idx]
    const len = Math.hypot(dx, dz) || 1
    const rx = -dz / len
    const rz = dx / len
    const ySpan = data.track.y[idx] + 5.95
    laundrySpans.push({
      x0: data.track.x[idx] - rx * 6.5,
      y0: ySpan,
      z0: data.track.z[idx] - rz * 6.5,
      x1: data.track.x[idx] + rx * 6.5,
      y1: ySpan,
      z1: data.track.z[idx] + rz * 6.5,
      kind: 'bunting',
    })
  }

  // Plaza Cafés, Colorful Outdoor Market Stalls, Benches, Lamps & Overhead Festival Bunting
  for (const p of plazas) {
    const c = Math.cos(p.yaw)
    const s = Math.sin(p.yaw)
    const toW = (lx: number, lz: number): [number, number] => [p.cx + lx * c + lz * s, p.cz - lx * s + lz * c]
    const py = data.groundHeight(p.cx, p.cz) + 0.14

    if (p.hasFountain) {
      for (const [lx, lz, yawOff] of [
        [-p.width * 0.3, p.depth * 0.14, 0],
        [p.width * 0.3, -p.depth * 0.12, Math.PI],
      ] as Array<[number, number, number]>) {
        const [tx, tz] = toW(lx, lz)
        cafeSpots.push({ x: tx, z: tz, yaw: p.yaw + yawOff, tables: 3, villageId: p.villageId })
      }
      // Colorful Catalan market produce & flower stalls framing church plazas
      for (let m = 0; m < 3; m++) {
        const [mx, mz] = toW((m - 1) * 4.2, -p.depth * 0.32)
        marketStalls.push({ x: mx, z: mz, yaw: p.yaw, colorIdx: m })
      }
      for (const [lx, lz, bYaw] of [
        [-p.width * 0.38, p.depth * 0.36, Math.PI],
        [p.width * 0.38, p.depth * 0.36, Math.PI],
      ] as Array<[number, number, number]>) {
        const [bx, bz] = toW(lx, lz)
        benches.push({ x: bx, z: bz, yaw: p.yaw + bYaw })
      }
      const [a0x, a0z] = toW(-p.width * 0.44, -p.depth * 0.42)
      const [a1x, a1z] = toW(p.width * 0.44, p.depth * 0.42)
      const [b0x, b0z] = toW(-p.width * 0.44, p.depth * 0.42)
      const [b1x, b1z] = toW(p.width * 0.44, -p.depth * 0.42)
      laundrySpans.push(
        { x0: a0x, y0: py + 5.2, z0: a0z, x1: a1x, y1: py + 5.2, z1: a1z, kind: 'bunting' },
        { x0: b0x, y0: py + 5.4, z0: b0z, x1: b1x, y1: py + 5.4, z1: b1z, kind: 'bunting' },
      )
    } else if (p.id === 'plaza-creus-turn') {
      const [mx, mz] = toW(0, p.depth * 0.3)
      marketStalls.push({ x: mx, z: mz, yaw: p.yaw, colorIdx: 2 })
      const [bx, bz] = toW(-3.6, -p.depth * 0.34)
      benches.push({ x: bx, z: bz, yaw: p.yaw })
    } else {
      const [tx, tz] = toW(-2.2, 0.5)
      cafeSpots.push({ x: tx, z: tz, yaw: p.yaw, tables: 3, villageId: p.villageId })
      const [bx, bz] = toW(4.5, 4.0)
      benches.push({ x: bx, z: bz, yaw: p.yaw + 0.4 })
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
  }

  for (const st of streets) {
    if (st.kind === 'promenade' || st.kind === 'street') {
      const cleanPts = st.pts.filter(([wx, wz]) => data.waterDepth(wx, wz) === 0 && data.groundHeight(wx, wz) >= 0.7)
      if (cleanPts.length >= 2 && polylineLength(cleanPts) >= 18) {
        walkPaths.push({ pts: cleanPts, closed: false, villageId: st.villageId })
      }
    }
  }
  for (const p of plazas) {
    const c = Math.cos(p.yaw)
    const s = Math.sin(p.yaw)
    const toW = (lx: number, lz: number): [number, number] => [p.cx + lx * c + lz * s, p.cz - lx * s + lz * c]
    const rx = p.width * 0.28
    const rz = p.depth * 0.26
    const pts = [toW(-rx, -rz), toW(rx, -rz), toW(rx, rz), toW(-rx, rz)].filter(
      ([wx, wz]) => data.waterDepth(wx, wz) === 0 && data.groundHeight(wx, wz) >= 0.75,
    )
    if (pts.length >= 2) {
      walkPaths.push({
        pts,
        closed: pts.length >= 3,
        villageId: p.villageId,
      })
    }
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

  // Fast coarse bounding boxes covering BOTH sides of each through-town corridor
  const urbanZones = [
    { xMin: -185, xMax: 235, zMin: -155, zMax: 145 },
    { xMin: 5180, xMax: 5830, zMin: -465, zMax: -140 },
    { xMin: endX - 45, xMax: endX + 65, zMin: endZ - 45, zMax: endZ + 65 },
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
        if (rq.s >= tc.sStart - 4 && rq.s <= tc.sEnd + 4 && rq.dist < 20) {
          const t = rq.dist <= 11.5 ? 1.0 : Math.max(0, Math.min(1, 1 - (rq.dist - 11.5) / 8.5))
          if (t > best) best = t
          if (best >= 0.99) return 1.0
        }
      }
      for (const p of urbanPlazasByZone[zi]) {
        if (isInsidePlazaBox(px, pz, p, 4.5)) return 1.0
      }
      for (const st of urbanStreetsByZone[zi]) {
        const inner = st.width * 0.5 + 3.2
        const outer = st.width * 0.5 + 10.5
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
        const inner = Math.max(h.w, h.d) * 0.55 + 2.4
        const outer = inner + 8.5
        if (dist < outer) {
          const t = Math.max(0, Math.min(1, 1 - (dist - inner) / (outer - inner)))
          if (t > best) best = t
          if (best >= 0.99) return 1.0
        }
      }
    }
    return best
  }

  void (mobile && urbanBlendAt)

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
