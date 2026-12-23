import type { AtelierVillageSpec, AtelierWorldData } from '../types'
import type {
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

function buildFallbackSpecs(data: AtelierWorldData): AtelierVillageSpec[] {
  return data.villages.map((v) => {
    const rq = data.nearestRoad(v.centerX, v.centerZ)
    const span = Math.max(85, Math.min(190, v.radius * 1.4))
    return {
      id: v.id,
      name: v.name,
      sStart: Math.max(18, rq.s - span * 0.5),
      sEnd: Math.min(data.track.total - 25, rq.s + span * 0.5),
      side: 0,
      hasPlaza: true,
      churchAtSide: rq.signedSide >= 0 ? 1 : -1,
      density: v.radius > 105 ? 'town' : 'hamlet',
      mountainStyle: data.worldKind === 'mountain',
    }
  })
}

export function buildScenicVillagePlan(data: AtelierWorldData, mobile: boolean): VillagePlan {
  const specs = data.villageSpecs && data.villageSpecs.length > 0 ? data.villageSpecs : buildFallbackSpecs(data)
  const isJura = data.regionStyle?.startsWith('jura') ?? false
  const rng = mulberry32(
    data.id.split('').reduce((acc, ch, i) => (acc * 31 + ch.charCodeAt(0) * (i + 7)) >>> 0, 9137),
  )

  const junctions: RoadJunction[] = []
  const townCorridors: TownCorridor[] = []
  const roadCrosswalks: RoadCrosswalk[] = []
  const streets: VillageStreet[] = []
  const plazas: VillagePlaza[] = []
  const houses: VillageHouseSlot[] = []
  const cafeSpots: CafeTerraceSpot[] = []
  const marketStalls: MarketStallSpot[] = []
  const lamps: LampSpot[] = []
  const benches: BenchSpot[] = []
  const laundrySpans: LaundrySpan[] = []
  const parkedVehicles: ParkedVehicleSpot[] = []
  const walkPaths: WalkPath[] = []
  const drivePaths: WalkPath[] = []

  const landmarks: Array<[number, number, number]> = []
  for (const v of data.villages) {
    if (v.churchAt) landmarks.push([v.churchAt[0], v.churchAt[1], 20])
  }
  for (const lm of data.signatureLandmarks ?? []) {
    landmarks.push([lm.x, lm.z, 24 * (lm.scale ?? 1)])
  }

  const canPlaceHouse = (x: number, z: number, halfSpan: number): boolean => {
    const rq = data.nearestRoad(x, z)
    if (rq.dist < halfSpan + 4.8) return false
    if (data.waterDepth(x, z) > 0) return false
    if (data.shoreDist(x, z) < halfSpan + 2.0) return false
    for (const [lx, lz, lr] of landmarks) {
      if (Math.hypot(x - lx, z - lz) < lr + halfSpan) return false
    }
    for (const p of plazas) {
      if (isInsidePlazaBox(x, z, p, halfSpan + 1.8)) return false
    }
    for (const h of houses) {
      const minD = Math.max(h.w, h.d) * 0.48 + halfSpan + 1.4
      if (Math.hypot(x - h.x, z - h.z) < minD) return false
    }
    return true
  }

  for (const spec of specs) {
    const s0 = Math.max(16, spec.sStart)
    const s1 = Math.min(data.track.total - 20, spec.sEnd)
    if (s1 <= s0 + 24) continue
    const sMid = (s0 + s1) * 0.5
    const town = spec.density === 'town'

    townCorridors.push({
      id: `corr-${spec.id}`,
      villageId: spec.id,
      sStart: s0,
      sEnd: s1,
    })

    const cwStep = town ? 54 : 70
    for (let s = s0 + 22; s < s1 - 16; s += cwStep) {
      roadCrosswalks.push({ s, villageId: spec.id })
    }

    const landSide: 1 | -1 = spec.side === 0 ? -1 : spec.side
    const sideStreetOffsets: number[] = town
      ? [s0 + (s1 - s0) * 0.24, s0 + (s1 - s0) * 0.52, s0 + (s1 - s0) * 0.78]
      : [sMid]

    for (let si = 0; si < sideStreetOffsets.length; si++) {
      const sm = sideStreetOffsets[si]
      const side: 1 | -1 = spec.side === 0 ? (si % 2 === 0 ? -1 : 1) : spec.side
      const f = trackFrameAt(data, sm)
      const nx = f.rx * side
      const nz = f.rz * side
      const stPts: Array<[number, number]> = [[f.x + nx * 3.8, f.z + nz * 3.8]]
      const segs: Array<[number, number]> = town
        ? [
            [4, 24],
            [24, 48],
            [48, 62],
          ]
        : [
            [4, 22],
            [22, 36],
          ]
      for (const [fwd, out] of segs) {
        const px = f.x + f.tx * fwd + nx * out
        const pz = f.z + f.tz * fwd + nz * out
        if (data.waterDepth(px, pz) === 0 && Math.abs(data.groundHeight(px, pz) - f.y) < 12) {
          stPts.push([px, pz])
        }
      }
      if (stPts.length >= 2) {
        const junc: RoadJunction = {
          id: `j-${spec.id}-${si}`,
          s: sm,
          side,
          width: town ? 4.8 : 4.2,
          villageId: spec.id,
          roadX: f.x,
          roadY: f.y,
          roadZ: f.z,
          tx: f.tx,
          tz: f.tz,
          nx,
          nz,
        }
        junctions.push(junc)
        streets.push({
          id: `st-${spec.id}-${si}`,
          villageId: spec.id,
          width: junc.width,
          kind: 'street',
          pts: stPts,
          startJunction: junc,
        })
      }
    }

    // Plaza off main road if enabled
    if (spec.hasPlaza) {
      const f = trackFrameAt(data, sMid)
      const pSide = spec.churchAtSide ?? landSide
      const px = f.x + f.rx * pSide * 20
      const pz = f.z + f.rz * pSide * 20
      if (data.waterDepth(px, pz) === 0 && Math.abs(data.groundHeight(px, pz) - f.y) < 8) {
        plazas.push({
          id: `plaza-${spec.id}`,
          villageId: spec.id,
          cx: px,
          cz: pz,
          width: town ? 22 : 16,
          depth: town ? 18 : 14,
          yaw: f.yaw,
          hasFountain: Boolean(town),
        })
        cafeSpots.push({
          x: px - f.tx * 5.2,
          z: pz - f.tz * 5.2,
          yaw: f.yaw,
          tables: town ? 3 : 2,
          villageId: spec.id,
        })
        if (town) {
          marketStalls.push({
            x: px + f.tx * 4.5,
            z: pz + f.tz * 4.5,
            yaw: f.yaw + Math.PI * 0.5,
            colorIdx: Math.floor(rng() * 5),
          })
        }
        benches.push({
          x: px + f.tx * 2.5,
          z: pz + f.tz * 2.5,
          yaw: f.yaw + Math.PI,
        })
      }
    }

    // Multi-tier organic village cluster behind frontage (replaces flat single-row Monopoly strips!)
    const houseStep = town ? 12.0 : 14.5
    const wallPaletteCount = 8
    const roofPaletteCount = isJura ? 2 : 3
    const maxTier = town ? 2 : 1
    for (let s = s0 + 6; s <= s1 - 6; s += houseStep) {
      const f = trackFrameAt(data, s)
      const sidesToTry: Array<1 | -1> = spec.side === 0 ? [-1, 1] : [spec.side]
      for (const sd of sidesToTry) {
        for (let tier = 0; tier <= maxTier; tier++) {
          if (tier === 0 && !town && rng() > 0.8) continue
          if (tier === 1 && rng() > (town ? 0.62 : 0.34)) continue
          if (tier === 2 && rng() > 0.44) continue
          const w = (town ? 8.2 : 7.4) + rng() * 3.2
          const d = (town ? 7.0 : 6.4) + rng() * 2.4
          const tierBase = tier === 0 ? 6.8 + d * 0.48 + rng() * 1.8 : tier === 1 ? 21.5 + rng() * 6.5 : 35.5 + rng() * 8.5
          const sStagger = tier > 0 ? (rng() - 0.5) * houseStep * 0.75 : 0
          const hx = f.x + f.rx * sd * tierBase + f.tx * sStagger
          const hz = f.z + f.rz * sd * tierBase + f.tz * sStagger
          const groundY = data.groundHeight(hx, hz)
          if (Math.abs(groundY - f.y) > (tier === 0 ? 10.5 : 13.5)) continue
          if (
            tier > 0 &&
            (Math.abs(data.groundHeight(hx + 2.4, hz) - data.groundHeight(hx - 2.4, hz)) > 2.6 ||
              Math.abs(data.groundHeight(hx, hz + 2.4) - data.groundHeight(hx, hz - 2.4)) > 2.6)
          ) {
            continue
          }
          if (!canPlaceHouse(hx, hz, Math.max(w, d) * 0.5)) continue

          const floors = town ? 2 + Math.floor(rng() * 2) : 2
          const h = (floors === 3 ? 6.6 + rng() * 1.1 : 4.6 + rng() * 1.1) + (tier > 0 ? rng() * 0.8 : 0)
          const yaw = Math.atan2(-f.rz * sd, f.rx * sd) + Math.PI * 0.5 + (rng() - 0.5) * (tier > 0 ? 0.22 : 0.08)
          houses.push({
            x: hx,
            z: hz,
            w,
            h,
            d,
            yaw,
            style: Math.floor(rng() * 4) as 0 | 1 | 2 | 3,
            villageId: spec.id,
            attachedRow: tier === 0 && town && rng() > 0.38,
            hasAwning: tier === 0 && rng() > 0.58,
            hasFlowerBoxes: rng() > 0.35,
            hasPergola: rng() > 0.76,
            wallColorIdx: Math.floor(rng() * wallPaletteCount),
            roofColorIdx: Math.floor(rng() * roofPaletteCount),
            shutterColorIdx: Math.floor(rng() * 5),
            hasChimney: spec.mountainStyle || isJura || rng() > 0.45,
          })
        }
      }

      if ((Math.round(s) % 30) < houseStep) {
        const sd: 1 | -1 = spec.side === 0 ? -1 : spec.side
        lamps.push({
          x: f.x + f.rx * sd * 4.9,
          z: f.z + f.rz * sd * 4.9,
          yaw: f.yaw,
        })
      }
    }

    // Side-street houses
    for (const st of streets) {
      if (st.villageId !== spec.id) continue
      const totalL = polylineLength(st.pts)
      for (let d = 14; d <= totalL - 4; d += 14) {
        const sp = samplePolylineAt(st.pts, d)
        const nx = -sp.tz
        const nz = sp.tx
        for (const sd of [-1, 1] as const) {
          if (rng() > 0.68) continue
          const w = 7.4 + rng() * 2.8
          const dep = 6.8 + rng() * 2.2
          const hx = sp.x + nx * sd * (st.width * 0.5 + dep * 0.5 + 2.2)
          const hz = sp.z + nz * sd * (st.width * 0.5 + dep * 0.5 + 2.2)
          if (!canPlaceHouse(hx, hz, Math.max(w, dep) * 0.54)) continue
          houses.push({
            x: hx,
            z: hz,
            w,
            h: 4.8 + rng() * 2.2,
            d: dep,
            yaw: Math.atan2(-nz * sd, nx * sd) + Math.PI * 0.5,
            style: Math.floor(rng() * 4) as 0 | 1 | 2 | 3,
            villageId: spec.id,
            attachedRow: false,
            hasAwning: rng() > 0.65,
            hasFlowerBoxes: rng() > 0.4,
            hasPergola: false,
            wallColorIdx: Math.floor(rng() * wallPaletteCount),
            roofColorIdx: Math.floor(rng() * roofPaletteCount),
            shutterColorIdx: Math.floor(rng() * 5),
            hasChimney: spec.mountainStyle || isJura || rng() > 0.5,
          })
        }
      }

      if (st.pts.length >= 2 && !mobile) {
        walkPaths.push({ pts: st.pts, closed: false, villageId: spec.id })
      }
    }

    // Main-road sidewalk walk loop & parked car near plaza/entrance
    const fStart = trackFrameAt(data, s0 + 16)
    if (data.waterDepth(fStart.x + fStart.rx * 5.2, fStart.z + fStart.rz * 5.2) === 0) {
      parkedVehicles.push({
        x: fStart.x + fStart.rx * landSide * 4.5,
        z: fStart.z + fStart.rz * landSide * 4.5,
        yaw: fStart.yaw,
        kind: rng() > 0.3 ? 'car' : 'scooter',
        colorIdx: Math.floor(rng() * 6),
      })
    }

    if (town && !mobile) {
      const fMid = trackFrameAt(data, sMid)
      const sideH = houses.filter((h) => h.villageId === spec.id)
      if (sideH.length >= 2) {
        const a = sideH[0]
        const b = sideH[1]
        if (Math.hypot(a.x - b.x, a.z - b.z) < 22) {
          laundrySpans.push({
            x0: a.x,
            y0: data.groundHeight(a.x, a.z) + a.h * 0.72,
            z0: a.z,
            x1: b.x,
            y1: data.groundHeight(b.x, b.z) + b.h * 0.72,
            z1: b.z,
            kind: isJura ? 'bunting' : 'laundry',
          })
        }
      }
      void fMid
    }
  }

  // O(1) fast spatial queries over built corridors/plazas/streets/houses
  const isOnStreetOrPlaza = (x: number, z: number, pad = 0): boolean => {
    for (const p of plazas) {
      if (isInsidePlazaBox(x, z, p, pad)) return true
    }
    for (const st of streets) {
      const r2 = (st.width * 0.5 + pad) * (st.width * 0.5 + pad)
      for (let i = 1; i < st.pts.length; i++) {
        if (pointToSegDist2(x, z, st.pts[i - 1][0], st.pts[i - 1][1], st.pts[i][0], st.pts[i][1]) <= r2) return true
      }
    }
    return false
  }

  const isInsideHouse = (x: number, z: number, pad = 0): boolean => {
    for (const h of houses) {
      const r = Math.max(h.w, h.d) * 0.52 + pad
      if ((x - h.x) * (x - h.x) + (z - h.z) * (z - h.z) <= r * r) return true
    }
    return false
  }

  const urbanBlendAt = (x: number, z: number): number => {
    let best = 0
    const rq = data.nearestRoad(x, z)
    for (const tc of townCorridors) {
      if (rq.s >= tc.sStart - 4 && rq.s <= tc.sEnd + 4 && rq.dist < 10.5) {
        const t = rq.dist <= 5.2 ? 1.0 : Math.max(0, Math.min(1, 1 - (rq.dist - 5.2) / 5.3))
        if (t > best) best = t
        if (best >= 0.99) return 1.0
      }
    }
    for (const p of plazas) {
      if (isInsidePlazaBox(x, z, p, 3.0)) return 1.0
    }
    for (const st of streets) {
      const inner = st.width * 0.5 + 1.5
      const outer = st.width * 0.5 + 4.0
      const outer2 = outer * outer
      for (let i = 1; i < st.pts.length; i++) {
        const d2 = pointToSegDist2(x, z, st.pts[i - 1][0], st.pts[i - 1][1], st.pts[i][0], st.pts[i][1])
        if (d2 < outer2) {
          const t = Math.max(0, Math.min(1, 1 - (Math.sqrt(d2) - inner) / (outer - inner)))
          if (t > best) best = t
          if (best >= 0.99) return 1.0
        }
      }
    }
    for (const h of houses) {
      const dist = Math.hypot(x - h.x, z - h.z)
      const inner = Math.max(h.w, h.d) * 0.52 + 1.4
      const outer = inner + 3.0
      if (dist < outer) {
        const t = Math.max(0, Math.min(1, 1 - (dist - inner) / (outer - inner)))
        if (t > best) best = t
        if (best >= 0.99) return 1.0
      }
    }
    return best
  }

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
    beachProps: [],
    walkPaths,
    drivePaths,
    isOnStreetOrPlaza,
    isInsideHouse,
    urbanBlendAt,
  }
}
