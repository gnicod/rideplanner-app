import { roundRoadRows } from '@terrae/engine/content'
import type { ScenicPlacement } from './placement'
import * as THREE from 'three'
import type { AtelierWorldData } from '../types'
import { StaticMeshAcc, sampleTrackPoint } from './mesh-acc'
import { addMontserratLandmarks } from './montserrat-landmarks'
import { addRegionalLandmarks } from './regional-landmarks'
import type {
  CafeTerraceSpot,
  LaundrySpan,
  MarketStallSpot,
  RoadCrosswalk,
  RoadJunction,
  TownCorridor,
  VillagePlan,
  VillagePlaza,
  VillageStreet,
} from './village-layout'

interface ArchitectureOptions {
  mobile: boolean
  villagePlan: VillagePlan
  placement: ScenicPlacement
  roadMat: THREE.ShaderMaterial
  stoneMat: THREE.ShaderMaterial
  cliffMat: THREE.ShaderMaterial
  stuccoMat: THREE.ShaderMaterial
  roofMat: THREE.ShaderMaterial
  solidMat: THREE.ShaderMaterial
}

export interface ArchitectureBuildResult {
  group: THREE.Group
  houseCount: number
  boatCount: number
  streetCount: number
  dispose(): void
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

interface RoadFrame {
  s: number
  x: number
  y: number
  z: number
  tx: number
  tz: number
  rx: number
  rz: number
}

export function buildRoadFrames(data: AtelierWorldData, townCorridors: TownCorridor[]): RoadFrame[] {
  const frames: RoadFrame[] = []
  const p0 = sampleTrackPoint(data, 0)
  const p1 = sampleTrackPoint(data, 8)
  const dx0 = p1.x - p0.x
  const dz0 = p1.z - p0.z
  const dy0 = (p1.y - p0.y) / 8
  const len0 = Math.hypot(dx0, dz0) || 1
  const tx0 = dx0 / len0
  const tz0 = dz0 / len0
  for (const sBack of [-32, -24, -16, -8, -3]) {
    frames.push({
      s: sBack,
      x: p0.x + tx0 * sBack,
      y: p0.y + dy0 * sBack,
      z: p0.z + tz0 * sBack,
      tx: tx0,
      tz: tz0,
      rx: -tz0,
      rz: tx0,
    })
  }

  let s = 0
  while (s < data.track.total) {
    const p = sampleTrackPoint(data, s)
    const pa = sampleTrackPoint(data, Math.max(0, s - 2))
    const pb = sampleTrackPoint(data, Math.min(data.track.total, s + 2))
    const dx = pb.x - pa.x
    const dz = pb.z - pa.z
    const len = Math.hypot(dx, dz) || 1
    const tx = dx / len
    const tz = dz / len
    frames.push({ s, x: p.x, y: p.y, z: p.z, tx, tz, rx: -tz, rz: tx })
    const inTownOrBridge =
      townCorridors.some((tc) => s >= tc.sStart - 16 && s <= tc.sEnd + 16) ||
      (data.bridgeSpans ?? []).some((bs) => s >= bs.sStart - 12 && s <= bs.sEnd + 12)
    const step =
      data.worldKind === 'mountain'
        ? inTownOrBridge
          ? 2.5
          : 4.0
        : s < 480 || (s > 5150 && s < 6850) || s > 13_800
          ? 2.5
          : 4.0
    s += step
  }
  const pEnd = sampleTrackPoint(data, data.track.total)
  const prev = frames[frames.length - 1]
  frames.push({ s: data.track.total, x: pEnd.x, y: pEnd.y, z: pEnd.z, tx: prev.tx, tz: prev.tz, rx: prev.rx, rz: prev.rz })
  if (data.finishFrames) frames.push(...data.finishFrames)
  return roundRoadRows(frames, (_, p, tx, tz) => ({ ...p, tx, tz, rx: -tz, rz: tx }),
    (a, b) => a.s >= 0 && b.s <= data.track.total &&
      !data.bridgeSpans?.some(span => a.s < span.sEnd && b.s > span.sStart),
    f => f)
}

function addRoadRibbonAndWalls(
  data: AtelierWorldData,
  stone: StaticMeshAcc,
  solid: StaticMeshAcc,
  junctions: RoadJunction[],
  townCorridors: TownCorridor[],
  roadCrosswalks: RoadCrosswalk[],
): THREE.BufferGeometry {
  const frames = buildRoadFrames(data, townCorridors)
  const halfW = 3.9
  const crown = 0.065

  const pos: number[] = []
  const norm: number[] = []
  const uv: number[] = []
  const idx: number[] = []

  for (let i = 0; i < frames.length; i++) {
    const f = frames[i]
    const vCoord = f.s / 11.0
    const pts: Array<[number, number, number, number]> = [
      [f.x - f.rx * halfW, f.y - 0.02, f.z - f.rz * halfW, 0.0],
      [f.x, f.y + crown, f.z, 0.5],
      [f.x + f.rx * halfW, f.y - 0.02, f.z + f.rz * halfW, 1.0],
    ]
    for (const pt of pts) {
      pos.push(pt[0], pt[1], pt[2])
      norm.push(0, 1, 0)
      uv.push(pt[3], vCoord)
    }
    if (i > 0) {
      const b0 = (i - 1) * 3
      const b1 = i * 3
      idx.push(b0, b0 + 1, b1 + 1, b0, b1 + 1, b1)
      idx.push(b0 + 1, b0 + 2, b1 + 2, b0 + 1, b1 + 2, b1 + 1)
    }
  }

  const roadGeo = new THREE.BufferGeometry()
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3))
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  roadGeo.setIndex(idx)

  const sprays = data.biomeMode === 'santorini-caldera' ? new THREE.IcosahedronGeometry(1, 0) : null
  const stoneTint = new THREE.Color('#f0e5d3')
  const copingTint = new THREE.Color('#f7efe1')
  const sidewalkTint = new THREE.Color('#e6dbc5')
  const sidewalkCurbTint = new THREE.Color('#efe6d4')
  const sidewalkSkirtTint = new THREE.Color('#cabaa1')
  const swW = 2.5
  const up = new THREE.Vector3(0, 1, 0)

  const bridgeSpans = data.bridgeSpans ?? []
  const getCorridor = (sM: number) => townCorridors.find((c) => sM >= c.sStart && sM <= c.sEnd)

  for (let i = 0; i < frames.length - 1; i++) {
    const a = frames[i]
    const b = frames[i + 1]
    const midS = (a.s + b.s) * 0.5
    if (bridgeSpans.some((bs) => midS >= bs.sStart - 1 && midS <= bs.sEnd + 1)) continue
    const tc = getCorridor(midS)
    const ax = a.x + a.rx * (halfW + 0.24)
    const az = a.z + a.rz * (halfW + 0.24)
    const bx = b.x + b.rx * (halfW + 0.24)
    const bz = b.z + b.rz * (halfW + 0.24)

    const groundSeaward = data.groundHeight(ax + a.rx * 2.5, az + a.rz * 2.5)
    const openRight = junctions.some((j) => j.side === 1 && Math.abs(midS - j.s) < j.width * 0.68)
    const openLeft = junctions.some((j) => j.side === -1 && Math.abs(midS - j.s) < j.width * 0.68)

    if (tc) {
      const swLocal = tc.villageId === 'santa-cecilia' ? 1.4 : swW
      // Town Main-Street Sidewalks on BOTH sides of the cycling road!
      if (!openLeft) {
        const sInA = new THREE.Vector3(a.x - a.rx * halfW, a.y + 0.14, a.z - a.rz * halfW)
        const sInB = new THREE.Vector3(b.x - b.rx * halfW, b.y + 0.14, b.z - b.rz * halfW)
        const sOutA = new THREE.Vector3(a.x - a.rx * (halfW + swLocal), a.y + 0.14, a.z - a.rz * (halfW + swLocal))
        const sOutB = new THREE.Vector3(b.x - b.rx * (halfW + swLocal), b.y + 0.14, b.z - b.rz * (halfW + swLocal))
        const cBotA = new THREE.Vector3(a.x - a.rx * halfW, a.y - 0.04, a.z - a.rz * halfW)
        const cBotB = new THREE.Vector3(b.x - b.rx * halfW, b.y - 0.04, b.z - b.rz * halfW)
        const oBotA = new THREE.Vector3(sOutA.x, a.y - 1.5, sOutA.z)
        const oBotB = new THREE.Vector3(sOutB.x, b.y - 1.5, sOutB.z)
        stone.addQuad(sOutA, sInA, sInB, sOutB, up, 0, 0, 1, 1, sidewalkTint)
        // Bougainvillea trained up the outside edge of the village pavement.
        if (sprays && swLocal > 1.5 && Math.floor((a.s - 5) / 28) !== Math.floor((b.s - 5) / 28)) {
          const mx = new THREE.Matrix4()
          const x = sOutA.x + a.rx * 0.46
          const z = sOutA.z + a.rz * 0.46
          solid.addBox(x, a.y + 0.44, z, 0.61, 0.6, 0.61, 0, new THREE.Color('#bf6a4b'))
          solid.addBox(x, a.y + 1.54, z, 0.11, 1.82, 0.11, 0, new THREE.Color('#815242'))
          for (let j = 0; j < 20; j++) {
            const arc = j * 2.4 + i
            const width = 0.36 + 0.25 * Math.sin(j * 3.17 + i)
            mx.makeScale(width, 0.46, 0.39)
            mx.setPosition(x + a.tx * Math.cos(arc) * 0.88, a.y + 1.21 + j * 0.099, z + a.tz * Math.cos(arc) * 0.88 + 0.2 * Math.sin(arc))
            solid.addGeo(sprays, mx, new THREE.Color(j % 4 === 0 || j < 6 ? '#527535' : j % 3 ? '#dc1969' : '#f64e99'), 1)
          }
        }
        stone.addQuad(cBotA, cBotB, sInB, sInA, new THREE.Vector3(a.rx, 0, a.rz), 0, 0, 1, 0.25, sidewalkCurbTint)
        stone.addQuad(oBotB, oBotA, sOutA, sOutB, new THREE.Vector3(-a.rx, 0, -a.rz), 0, 0, 1, 0.8, sidewalkSkirtTint)
      }
      if (!openRight) {
        const swWR = tc.villageId === 'monestir-montserrat' ? 1.0 : swLocal
        const sInA = new THREE.Vector3(a.x + a.rx * halfW, a.y + 0.14, a.z + a.rz * halfW)
        const sInB = new THREE.Vector3(b.x + b.rx * halfW, b.y + 0.14, b.z + b.rz * halfW)
        const sOutA = new THREE.Vector3(a.x + a.rx * (halfW + swWR), a.y + 0.14, a.z + a.rz * (halfW + swWR))
        const sOutB = new THREE.Vector3(b.x + b.rx * (halfW + swWR), b.y + 0.14, b.z + b.rz * (halfW + swWR))
        const cBotA = new THREE.Vector3(a.x + a.rx * halfW, a.y - 0.04, a.z + a.rz * halfW)
        const cBotB = new THREE.Vector3(b.x + b.rx * halfW, b.y - 0.04, b.z + b.rz * halfW)
        const botY = Math.min(a.y - 1.5, groundSeaward - 2.0)
        const botYB = Math.min(b.y - 1.5, data.groundHeight(bx + b.rx * 2.5, bz + b.rz * 2.5) - 2.0)
        const oBotA = new THREE.Vector3(sOutA.x, botY, sOutA.z)
        const oBotB = new THREE.Vector3(sOutB.x, botYB, sOutB.z)
        stone.addQuad(sInA, sOutA, sOutB, sInB, up, 0, 0, 1, 1, sidewalkTint)
        stone.addQuad(cBotB, cBotA, sInA, sInB, new THREE.Vector3(-a.rx, 0, -a.rz), 0, 0, 1, 0.25, sidewalkCurbTint)
        stone.addQuad(oBotA, oBotB, sOutB, sOutA, new THREE.Vector3(a.rx, 0, a.rz), 0, 0, 1, 0.8, sidewalkSkirtTint)

        const isBalcony =
          tc.balconySeawardStart !== undefined &&
          tc.balconySeawardEnd !== undefined &&
          midS >= tc.balconySeawardStart &&
          midS <= tc.balconySeawardEnd
        if (isBalcony || data.biomeMode === 'santorini-caldera') {
          const bTopA = a.y + 0.78
          const bTopB = b.y + 0.78
          const pInA = new THREE.Vector3(sOutA.x - a.rx * 0.28, a.y + 0.14, sOutA.z - a.rz * 0.28)
          const pInB = new THREE.Vector3(sOutB.x - b.rx * 0.28, b.y + 0.14, sOutB.z - b.rz * 0.28)
          const pInTA = new THREE.Vector3(pInA.x, bTopA, pInA.z)
          const pInTB = new THREE.Vector3(pInB.x, bTopB, pInB.z)
          const pOutTA = new THREE.Vector3(sOutA.x, bTopA, sOutA.z)
          const pOutTB = new THREE.Vector3(sOutB.x, bTopB, sOutB.z)
          stone.addQuad(pInB, pInA, pInTA, pInTB, new THREE.Vector3(-a.rx, 0, -a.rz), 0, 0, 1, 0.5, stoneTint)
          stone.addQuad(sOutA, sOutB, pOutTB, pOutTA, new THREE.Vector3(a.rx, 0, a.rz), 0, 0, 1, 0.5, stoneTint)
          stone.addQuad(pInTA, pOutTA, pOutTB, pInTB, up, 0, 0, 1, 0.4, copingTint)
        }
      }
      continue
    }

    if (
      !openRight &&
      (data.worldKind === 'mountain'
        ? groundSeaward < a.y - 0.65
        : data.biomeMode === 'santorini-caldera' || groundSeaward < a.y - 0.5 || a.s < 700 || (a.s > 5150 && a.s < 6900) || a.s > 13_800)
    ) {
      const topA = a.y + 0.78
      const topB = b.y + 0.78
      const botA = Math.min(a.y - 1.2, groundSeaward - 2.6)
      const botB = Math.min(b.y - 1.2, data.groundHeight(bx + b.rx * 2.5, bz + b.rz * 2.5) - 2.6)

      const nxIn = -a.rx
      const nzIn = -a.rz
      const nxOut = a.rx
      const nzOut = a.rz

      const pInA0 = new THREE.Vector3(ax - a.rx * 0.22, a.y - 0.1, az - a.rz * 0.22)
      const pInB0 = new THREE.Vector3(bx - b.rx * 0.22, b.y - 0.1, bz - b.rz * 0.22)
      const pInA1 = new THREE.Vector3(ax - a.rx * 0.22, topA, az - a.rz * 0.22)
      const pInB1 = new THREE.Vector3(bx - b.rx * 0.22, topB, bz - b.rz * 0.22)
      stone.addQuad(pInB0, pInA0, pInA1, pInB1, new THREE.Vector3(nxIn, 0, nzIn), 0, 0, 1, 1, stoneTint)

      const pOutA0 = new THREE.Vector3(ax + a.rx * 0.24, botA, az + a.rz * 0.24)
      const pOutB0 = new THREE.Vector3(bx + b.rx * 0.24, botB, bz + b.rz * 0.24)
      const pOutA1 = new THREE.Vector3(ax + a.rx * 0.24, topA, az + a.rz * 0.24)
      const pOutB1 = new THREE.Vector3(bx + b.rx * 0.24, topB, bz + b.rz * 0.24)
      stone.addQuad(pOutA0, pOutB0, pOutB1, pOutA1, new THREE.Vector3(nxOut, 0, nzOut), 0, 0, 1, 1, stoneTint)

      stone.addQuad(pInA1, pOutA1, pOutB1, pInB1, up, 0, 0, 1, 1, copingTint)
    }

    if (!openLeft) {
      const lx0 = a.x - a.rx * (halfW + 0.14)
      const lz0 = a.z - a.rz * (halfW + 0.14)
      const lx1 = b.x - b.rx * (halfW + 0.14)
      const lz1 = b.z - b.rz * (halfW + 0.14)
      stone.addQuad(
        new THREE.Vector3(lx0, a.y - 0.05, lz0),
        new THREE.Vector3(lx1, b.y - 0.05, lz1),
        new THREE.Vector3(lx1, b.y + 0.22, lz1),
        new THREE.Vector3(lx0, a.y + 0.22, lz0),
        new THREE.Vector3(a.rx, 0.2, a.rz).normalize(),
        0,
        0,
        1,
        0.3,
        copingTint,
      )
    }
  }

  sprays?.dispose()
  // Painted white zebra crosswalk bars directly across cycling road at town intersections
  const cwTint = new THREE.Color('#f6f1e4')
  for (const cw of roadCrosswalks) {
    const idx = Math.max(0, Math.min(data.track.n - 2, Math.floor(cw.s / 4)))
    const dx = data.track.x[idx + 1] - data.track.x[idx]
    const dz = data.track.z[idx + 1] - data.track.z[idx]
    const len = Math.hypot(dx, dz) || 1
    const tx = dx / len
    const tz = dz / len
    const rx = -tz
    const rz = tx
    const yawRoad = Math.atan2(-tz, tx)
    const cx = data.track.x[idx]
    const cy = data.track.y[idx]
    const cz = data.track.z[idx]
    for (const lat of [-2.4, -1.2, 0.0, 1.2, 2.4]) {
      const roadSurfY = cy + (1 - Math.abs(lat) / halfW) * crown + 0.015
      solid.addBox(cx + rx * lat, roadSurfY, cz + rz * lat, 1.65, 0.03, 0.52, yawRoad, cwTint)
    }
  }

  // The forest straight has short stretches of timber fencing outside the
  // cobble shoulders. Break the line at junctions and the village approach.
  if (data.regionStyle === 'flanders-pave') {
    const timber = new THREE.Color('#986340')
    for (let i = 1; i < frames.length; i++) {
      const a = frames[i - 1]
      const b = frames[i]
      if (a.s < 2400 || b.s > 6000 || getCorridor(a.s) || a.s % 152 > 120) continue
      for (const sign of [-1, 1]) {
        if (junctions.some(j => j.side === sign && Math.abs(j.s - a.s) < 12)) continue
        const x = a.x + a.rx * 5.3 * sign
        const z = a.z + a.rz * 5.3 * sign
        const dx = b.x + b.rx * 5.3 * sign - x
        const dz = b.z + b.rz * 5.3 * sign - z
        const yaw = Math.atan2(-dz, dx)
        solid.addBox(x, a.y + 0.18, z, 0.16, 1.5, 0.16, yaw, timber)
        solid.addBox(x + dx / 2, (a.y + b.y) / 2 + 0.55, z + dz / 2, Math.hypot(dx, dz) + 0.03, 0.18, 0.12, yaw, timber)
      }
    }
  }

  const railTint = new THREE.Color('#c7cfd6')
  const postTint = new THREE.Color('#8c969f')
  for (let i = 0; i < frames.length - 1; i++) {
    const a = frames[i]
    const b = frames[i + 1]
    if (bridgeSpans.some((bs) => a.s >= bs.sStart - 2 && a.s <= bs.sEnd + 2)) continue
    if (getCorridor(a.s)) continue
    const openRight = junctions.some((j) => j.side === 1 && Math.abs(a.s - j.s) < j.width * 0.68)
    const showRail =
      !openRight &&
      (data.worldKind === 'mountain'
        ? data.groundHeight(a.x + a.rx * 6.5, a.z + a.rz * 6.5) < a.y - 3.5
        : (a.s >= 1100 && a.s <= 1750) || (a.s >= 4250 && a.s <= 5150))
    if (!showRail) continue

    const ax = a.x + a.rx * (halfW - 0.16)
    const az = a.z + a.rz * (halfW - 0.16)
    const bx = b.x + b.rx * (halfW - 0.16)
    const bz = b.z + b.rz * (halfW - 0.16)
    const segLen = Math.hypot(bx - ax, bz - az)
    const midX = (ax + bx) * 0.5
    const midY = (a.y + b.y) * 0.5 + 0.58
    const midZ = (az + bz) * 0.5
    const yaw = Math.atan2(-(bz - az), bx - ax)
    solid.addBox(midX, midY, midZ, segLen + 0.08, 0.22, 0.09, yaw, railTint)
    if (Math.floor(a.s / 7) !== Math.floor(b.s / 7)) {
      solid.addBox(ax, a.y + 0.34, az, 0.09, 0.72, 0.09, yaw, postTint)
    }
  }

  return roadGeo
}

interface CatalanHouseExtras {
  attachedRow?: boolean
  hasAwning?: boolean
  hasFlowerBoxes?: boolean
  hasPergola?: boolean
  mountainStyle?: boolean
  parisHaussmann?: boolean
}

/**
 * Hand-crafted Catalan house builder with genuine 3D relief:
 * - Dressed masonry foundation plinth + warm paved terrace stone apron
 * - Brushed plaster stucco body with clean sealed gables
 * - Projected terracotta roof + 3D curved ridge cap + exposed wood rafter eaves + chimney
 * - Real 3D recessed window glass + 3D angled wooden louvered shutters + stone sills + iron balconies
 * - Waterfront Colonnade houses feature 3D arcade piers, striped awnings, flower boxes & rooftop pergolas
 */
function addDetailedCatalanHouse(
  stucco: StaticMeshAcc,
  roof: StaticMeshAcc,
  stone: StaticMeshAcc,
  solid: StaticMeshAcc,
  x: number,
  groundY: number,
  z: number,
  w: number,
  h: number,
  d: number,
  yaw: number,
  wallTint: THREE.Color,
  roofTint: THREE.Color,
  shutterCol: THREE.Color,
  hasChimney: boolean,
  style: 0 | 1 | 2 | 3,
  extras: CatalanHouseExtras = {},
): void {
  const effStyle: 0 | 1 | 2 | 3 = extras.mountainStyle && style === 2 ? 0 : style
  const rotY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
  const houseM = new THREE.Matrix4().compose(new THREE.Vector3(x, groundY, z), rotY, new THREE.Vector3(1, 1, 1))

  // Dressed stone foundation + warm paved terrace court slab (deep hillside anchor so slopes never expose bare undersides)
  const plinthH = 5.4
  stone.addBox(x, groundY - plinthH * 0.5 + 0.28, z, w + 0.24, plinthH, d + 0.24, yaw, new THREE.Color('#d8cab2'), 1)
  const apronPadX = extras.mountainStyle ? 0.55 : extras.attachedRow ? 0.36 : 2.2
  const apronPadZ = extras.mountainStyle ? 0.65 : extras.attachedRow ? 1.1 : 2.2
  stone.addBox(x, groundY - 0.18, z, w + apronPadX, 0.36, d + apronPadZ, yaw, new THREE.Color('#cfc0a6'), 1)

  const wallRecessZ = effStyle === 3 ? 0.65 : 0
  const bodyCenterY = groundY + 0.28 + h * 0.5
  stucco.addBox(x, bodyCenterY, z, w, h, d, yaw, wallTint, 1)

  // Raised Catalan masonry ground-floor base plinth & stone corner quoin pilasters (skip on Paris Haussmann!)
  if (extras.mountainStyle && !extras.parisHaussmann) {
    const quoinCol = new THREE.Color('#cbb899')
    stone.addTransformedBox(houseM, 0, 1.0, 0, w + 0.14, 1.65, d + 0.14, 0, quoinCol, 0.85)
    for (const sx of [-w * 0.5 + 0.1, w * 0.5 - 0.1]) {
      for (const sz of [-d * 0.5 + 0.1, d * 0.5 - 0.1]) {
        stone.addTransformedBox(houseM, sx, 0.28 + h * 0.5, sz, 0.36, h + 0.16, 0.36, 0, quoinCol, 0.7)
      }
    }
  }
  if (extras.parisHaussmann) {
    const trimCol = new THREE.Color('#efe7d6')
    stone.addTransformedBox(houseM, 0, 1.25, 0, w + 0.18, 2.2, d + 0.18, 0, trimCol, 0.9)
    stone.addTransformedBox(houseM, 0, 0.28 + h * 0.42, 0, w + 0.22, 0.26, d + 0.22, 0, trimCol, 0.85)
    stone.addTransformedBox(houseM, 0, 0.28 + h * 0.96, 0, w + 0.34, 0.38, d + 0.34, 0, trimCol, 0.9)
  }

  // Roof geometry: Paris uses slate-zinc mansard roofs; effStyle === 2 renders flat parapet; others pitched gables!
  const roofH = Math.max(1.25, Math.min(2.2, d * 0.3))
  const eaveY = groundY + 0.28 + h
  const ridgeY = eaveY + roofH
  const eaveOverX = w * 0.5 + 0.44
  const eaveOverZ = d * 0.5 + 0.44

  if (extras.parisHaussmann) {
    const zincSlate = new THREE.Color('#4c5e72')
    const zincTop = new THREE.Color('#6f8296')
    solid.addTransformedBox(houseM, 0, eaveY - groundY + 1.05, 0, w + 0.14, 2.1, d + 0.14, 0, zincSlate)
    solid.addTransformedBox(houseM, 0, eaveY - groundY + 2.35, 0, w - 0.72, 0.75, d - 0.72, 0, zincTop)
    stone.addTransformedBox(houseM, 0, eaveY - groundY + 0.95, d * 0.5 + 0.12, Math.min(2.4, w * 0.28), 1.15, 0.35, 0, new THREE.Color('#efe6d2'), 0.85)
  } else if (effStyle === 2) {
    // Recessed terracotta tile terrat floor + low stucco-coped terrace parapet around all 4 edges
    roof.addTransformedBox(houseM, 0, eaveY - groundY + 0.04, 0, w - 0.32, 0.1, d - 0.32, 0, roofTint, 1)
    const pCol = wallTint.clone().multiplyScalar(0.98)
    stucco.addTransformedBox(houseM, 0, eaveY - groundY + 0.44, d * 0.5 - 0.16, w, 0.85, 0.32, 0, pCol, 0.5)
    stucco.addTransformedBox(houseM, 0, eaveY - groundY + 0.44, -d * 0.5 + 0.16, w, 0.85, 0.32, 0, pCol, 0.5)
    stucco.addTransformedBox(houseM, -w * 0.5 + 0.16, eaveY - groundY + 0.44, 0, 0.32, 0.85, d - 0.64, 0, pCol, 0.5)
    stucco.addTransformedBox(houseM, w * 0.5 - 0.16, eaveY - groundY + 0.44, 0, 0.32, 0.85, d - 0.64, 0, pCol, 0.5)
    stone.addTransformedBox(houseM, 0, eaveY - groundY + 0.9, d * 0.5 - 0.16, w + 0.08, 0.1, 0.4, 0, new THREE.Color('#e8dcc6'), 0.5)
    stone.addTransformedBox(houseM, 0, eaveY - groundY + 0.9, -d * 0.5 + 0.16, w + 0.08, 0.1, 0.4, 0, new THREE.Color('#e8dcc6'), 0.5)
    stone.addTransformedBox(houseM, -w * 0.5 + 0.16, eaveY - groundY + 0.9, 0, 0.4, 0.1, d, 0, new THREE.Color('#e8dcc6'), 0.5)
    stone.addTransformedBox(houseM, w * 0.5 - 0.16, eaveY - groundY + 0.9, 0, 0.4, 0.1, d, 0, new THREE.Color('#e8dcc6'), 0.5)

    // Potted rooftop terrace planter
    solid.addTransformedBox(houseM, -w * 0.25, eaveY - groundY + 0.28, -d * 0.18, 0.46, 0.4, 0.46, 0, new THREE.Color('#c2623c'))
    solid.addTransformedBox(houseM, -w * 0.25, eaveY - groundY + 0.66, -d * 0.18, 0.7, 0.55, 0.7, 0, new THREE.Color('#4d8341'))
  } else {
    const worldPt = (lx: number, ly: number, lz: number) =>
      new THREE.Vector3(lx, ly, lz).applyQuaternion(rotY).add(new THREE.Vector3(x, 0, z))
    const worldNorm = (nx: number, ny: number, nz: number) =>
      new THREE.Vector3(nx, ny, nz).applyQuaternion(rotY).normalize()

    const fl = worldPt(-eaveOverX, eaveY - 0.08, eaveOverZ)
    const fr = worldPt(eaveOverX, eaveY - 0.08, eaveOverZ)
    const bl = worldPt(-eaveOverX, eaveY - 0.08, -eaveOverZ)
    const br = worldPt(eaveOverX, eaveY - 0.08, -eaveOverZ)
    const rl = worldPt(-eaveOverX, ridgeY, 0)
    const rr = worldPt(eaveOverX, ridgeY, 0)

    const slopeLen = Math.hypot(eaveOverZ, roofH)
    const uTile = Math.max(1, Math.round(w / 3.6))
    const vTile = Math.max(1, Math.round(slopeLen / 2.2))

    roof.addQuad(fl, fr, rr, rl, worldNorm(0, eaveOverZ, roofH), 0, 0, uTile, vTile, roofTint)
    roof.addQuad(br, bl, rl, rr, worldNorm(0, eaveOverZ, -roofH), 0, 0, uTile, vTile, roofTint)

    // 3D curved ridge cap beam + tucked timber eave trim seated cleanly under the pitched roof slopes
    roof.addTransformedBox(houseM, 0, ridgeY - groundY + 0.04, 0, w + 0.88, 0.18, 0.28, 0, roofTint.clone().multiplyScalar(0.92), 0.5)
    solid.addTransformedBox(houseM, 0, eaveY - groundY - 0.16, 0, w + 0.18, 0.14, d + 0.18, 0, new THREE.Color('#6a4a35'))

    // Cleanly sealed gable triangles with verified outward normals (-X on left, +X on right)
    const gPos = [
      -w * 0.5, eaveY - 0.06, d * 0.5, -w * 0.5, ridgeY, 0, -w * 0.5, eaveY - 0.06, -d * 0.5,
      w * 0.5, eaveY - 0.06, -d * 0.5, w * 0.5, ridgeY, 0, w * 0.5, eaveY - 0.06, d * 0.5,
    ]
    const gNorm = [-1, 0, 0, -1, 0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]
    const gGeo = new THREE.BufferGeometry()
    gGeo.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3))
    gGeo.setAttribute('normal', new THREE.Float32BufferAttribute(gNorm, 3))
    gGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0.2, 0.2, 0.5, 0.6, 0.8, 0.2, 0.2, 0.2, 0.5, 0.6, 0.8, 0.2], 2))
    const xm = new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), rotY, new THREE.Vector3(1, 1, 1))
    stucco.addGeo(gGeo, xm, wallTint, 1)
    gGeo.dispose()

    if (hasChimney) {
      stucco.addTransformedBox(houseM, w * 0.24, ridgeY - groundY + 0.35, -d * 0.15, 0.64, 1.1, 0.64, 0, new THREE.Color('#f4ead8'), 0.4)
      roof.addTransformedBox(houseM, w * 0.24, ridgeY - groundY + 0.92, -d * 0.15, 0.82, 0.14, 0.82, 0, roofTint, 0.3)
    }
  }

  const glassCol = new THREE.Color('#203950')
  const frameCol = new THREE.Color('#f4ede0')
  const sillCol = new THREE.Color('#ded1b9')
  const ironCol = new THREE.Color('#27303c')
  const doorCol = new THREE.Color('#63432d')
  const bloomCols = [new THREE.Color('#d84844'), new THREE.Color('#e26b8c'), new THREE.Color('#ea7a38')]
  const leafDark = new THREE.Color('#4d8341')

  const addWindow3d = (lx: number, ly: number, lz: number, faceYaw: number, winW: number, winH: number, balcony: boolean, flowers: boolean) => {
    const wfM = new THREE.Matrix4().multiplyMatrices(
      houseM,
      new THREE.Matrix4().makeTranslation(lx, ly, lz).multiply(new THREE.Matrix4().makeRotationY(faceYaw)),
    )
    // Cream outer surround + reflective blue-slate glass + cross mullions
    solid.addTransformedBox(wfM, 0, 0, 0.03, winW + 0.1, winH + 0.1, 0.06, 0, frameCol)
    solid.addTransformedBox(wfM, 0, 0, 0.055, winW - 0.06, winH - 0.06, 0.05, 0, glassCol)
    solid.addTransformedBox(wfM, 0, 0, 0.08, 0.05, winH - 0.04, 0.03, 0, frameCol)
    solid.addTransformedBox(wfM, 0, 0.05, 0.08, winW - 0.04, 0.05, 0.03, 0, frameCol)
    // Protruding honey-stone sill
    solid.addTransformedBox(wfM, 0, -winH * 0.5 - 0.06, 0.1, winW + 0.24, 0.1, 0.18, 0, sillCol)
    // Twin angled 3D wooden louvered shutters (skipped on Paris Haussmann stone facades!)
    if (!extras.parisHaussmann) {
      const sw = winW * 0.52
      solid.addTransformedBox(wfM, -winW * 0.5 - sw * 0.5 - 0.02, 0, 0.08, sw, winH + 0.02, 0.055, -0.22, shutterCol)
      solid.addTransformedBox(wfM, winW * 0.5 + sw * 0.5 + 0.02, 0, 0.08, sw, winH + 0.02, 0.055, 0.22, shutterCol)
    }

    if (balcony) {
      solid.addTransformedBox(wfM, 0, -winH * 0.5 + 0.22, 0.24, winW + 0.34, 0.06, 0.28, 0, ironCol)
      solid.addTransformedBox(wfM, -winW * 0.5 - 0.14, -winH * 0.5 + 0.42, 0.36, 0.05, 0.4, 0.05, 0, ironCol)
      solid.addTransformedBox(wfM, winW * 0.5 + 0.14, -winH * 0.5 + 0.42, 0.36, 0.05, 0.4, 0.05, 0, ironCol)
      solid.addTransformedBox(wfM, 0, -winH * 0.5 + 0.62, 0.36, winW + 0.32, 0.05, 0.05, 0, ironCol)
    }

    if (flowers) {
      const boxZ = balcony ? 0.34 : 0.16
      const boxY = -winH * 0.5 + (balcony ? 0.58 : 0.05)
      solid.addTransformedBox(wfM, 0, boxY, boxZ, winW * 0.78, 0.15, 0.18, 0, new THREE.Color('#c2623c'))
      solid.addTransformedBox(wfM, 0, boxY + 0.11, boxZ + 0.02, winW * 0.72, 0.16, 0.2, 0, leafDark)
      const bCol = bloomCols[Math.abs(Math.floor(x * 7 + lx * 3 + ly)) % bloomCols.length]
      solid.addTransformedBox(wfM, -winW * 0.2, boxY + 0.17, boxZ + 0.06, 0.14, 0.12, 0.14, 0.3, bCol)
      solid.addTransformedBox(wfM, 0.04, boxY + 0.19, boxZ + 0.05, 0.16, 0.13, 0.14, -0.2, bCol)
      solid.addTransformedBox(wfM, winW * 0.22, boxY + 0.16, boxZ + 0.07, 0.13, 0.12, 0.13, 0.4, bCol)
    }
  }

  const stories = extras.parisHaussmann ? Math.min(5, Math.max(3, Math.floor(h / 2.4))) : h > 5.0 ? 2 : 1
  const winW = extras.parisHaussmann ? 1.02 : 0.92
  const winH = extras.parisHaussmann ? 1.38 : 1.15
  const frontZ = d * 0.5
  const backZ = -d * 0.5

  // Front (+Z) bays facing harbor / street
  const bayOffsets = extras.parisHaussmann && w > 8.0 ? [-w * 0.32, 0, w * 0.32] : w > 6.4 ? [-w * 0.27, w * 0.27] : [0]
  const wyStep = extras.parisHaussmann ? Math.min(2.35, Math.max(1.85, (h - 2.2) / stories)) : 1.95
  for (let st = 0; st < stories; st++) {
    const wy = 0.28 + h - 1.15 - st * wyStep
    if (wy < 1.15) continue
    if (extras.parisHaussmann && (st === 1 || st === stories - 2)) {
      solid.addTransformedBox(houseM, 0, wy - winH * 0.48, frontZ + 0.16, w * 0.92, 0.12, 0.24, 0, ironCol)
      solid.addTransformedBox(houseM, 0, wy - winH * 0.22, frontZ + 0.24, w * 0.92, 0.07, 0.07, 0, ironCol)
    }
    for (const bx of bayOffsets) {
      addWindow3d(bx, wy, frontZ, 0, winW, winH, st === 1 && effStyle !== 1 && !extras.parisHaussmann, !!extras.hasFlowerBoxes && st === 0 && !extras.parisHaussmann)
    }
  }
  // Back (-Z) bay facing uphill / lane
  for (const bx of bayOffsets) {
    const wy = 0.28 + h - 1.05
    if (wy > 1.2) addWindow3d(bx, wy, backZ, Math.PI, winW, winH, false, false)
  }
  // Side (+X, -X) gable windows: full Haussmann grid on Paris blocks, or charming single gable window on mountain townhouses
  if (extras.parisHaussmann && d >= 4.8) {
    for (let st = 0; st < Math.min(4, stories); st++) {
      const sy = 0.28 + h - 1.2 - st * wyStep
      if (sy < 1.4) continue
      for (const szOff of [-d * 0.25, d * 0.25]) {
        addWindow3d(w * 0.5, sy, szOff, Math.PI * 0.5, 0.96, 1.32, st === 1, false)
        addWindow3d(-w * 0.5, sy, szOff, -Math.PI * 0.5, 0.96, 1.32, st === 1, false)
      }
    }
  } else if (d >= 4.8 && (!extras.attachedRow || (extras.mountainStyle && h > 5.2))) {
    const sy = 0.28 + h * 0.6
    addWindow3d(w * 0.5, sy, 0, Math.PI * 0.5, 0.82, 1.02, false, false)
    addWindow3d(-w * 0.5, sy, 0, -Math.PI * 0.5, 0.82, 1.02, false, false)
  }

  // Ground-floor 3D Arched Waterfront Promenade Colonnade OR timber doorway!
  if (effStyle === 3) {
    const archCols = 3
    const pierStep = w / archCols
    // Deep dark recessed arcade backing
    solid.addTransformedBox(houseM, 0, 1.38, frontZ + 0.01, w - 0.5, 2.1, 0.08, 0, new THREE.Color('#272322'))
    // Stone colonnade piers + entablature beam projecting proud of wall
    for (let k = 0; k <= archCols; k++) {
      const px = -w * 0.5 + 0.22 + k * ((w - 0.44) / archCols)
      stone.addTransformedBox(houseM, px, 1.4, frontZ + 0.26, 0.44, 2.35, 0.52, 0, new THREE.Color('#e6dbc6'), 0.4)
    }
    stone.addTransformedBox(houseM, 0, 2.55, frontZ + 0.26, w + 0.12, 0.34, 0.56, 0, new THREE.Color('#ded0b7'), 0.6)
    void pierStep
    void wallRecessZ
  } else {
    // Crisp dark timber doorway + stone lintel on ground floor
    solid.addTransformedBox(houseM, effStyle === 1 ? -w * 0.22 : 0, 1.05, frontZ + 0.04, 0.94, 1.65, 0.08, 0, doorCol)
    solid.addTransformedBox(houseM, effStyle === 1 ? -w * 0.22 : 0, 1.92, frontZ + 0.07, 1.12, 0.14, 0.12, 0, sillCol)
  }

  // Striped café / shop canvas awning projecting over sidewalk (coastal boardwalk towns only)
  if (extras.hasAwning && !extras.mountainStyle) {
    const awnCols = [new THREE.Color('#c8503c'), new THREE.Color('#2d648c'), new THREE.Color('#467c5c'), new THREE.Color('#d29434')]
    const aStripe = awnCols[Math.abs(Math.floor(x * 3 + z * 5)) % awnCols.length]
    const creamCol = new THREE.Color('#faf3e4')
    const aM = new THREE.Matrix4().multiplyMatrices(
      houseM,
      new THREE.Matrix4().makeTranslation(0, 2.52, frontZ + 0.72).multiply(new THREE.Matrix4().makeRotationX(0.38)),
    )
    const strips = 6
    const stripW = (w * 0.74) / strips
    for (let s = 0; s < strips; s++) {
      const sx = -w * 0.37 + (s + 0.5) * stripW
      solid.addTransformedBox(aM, sx, 0, 0, stripW + 0.01, 0.07, 1.38, 0, s % 2 === 0 ? aStripe : creamCol)
    }
    solid.addTransformedBox(aM, 0, -0.04, 0.69, w * 0.75, 0.14, 0.04, 0, aStripe)
    solid.addTransformedBox(houseM, -w * 0.34, 2.25, frontZ + 0.36, 0.05, 0.05, 0.72, 0, ironCol)
    solid.addTransformedBox(houseM, w * 0.34, 2.25, frontZ + 0.36, 0.05, 0.05, 0.72, 0, ironCol)
  }

  // Timber vine-draped pergola (on upper terrat sun roof for style 2, OR ground patio otherwise!)
  if (extras.hasPergola && !extras.mountainStyle) {
    const pCol = new THREE.Color('#7a5338')
    if (effStyle === 2) {
      const pBaseY = eaveY - groundY + 0.06
      const pw = w * 0.65
      const pd = d * 0.65
      solid.addTransformedBox(houseM, -pw * 0.45, pBaseY + 1.05, -pd * 0.45, 0.11, 2.0, 0.11, 0, pCol)
      solid.addTransformedBox(houseM, pw * 0.45, pBaseY + 1.05, -pd * 0.45, 0.11, 2.0, 0.11, 0, pCol)
      solid.addTransformedBox(houseM, -pw * 0.45, pBaseY + 1.05, pd * 0.45, 0.11, 2.0, 0.11, 0, pCol)
      solid.addTransformedBox(houseM, pw * 0.45, pBaseY + 1.05, pd * 0.45, 0.11, 2.0, 0.11, 0, pCol)
      for (let r = -2; r <= 2; r++) {
        solid.addTransformedBox(houseM, r * (pw * 0.22), pBaseY + 2.06, 0, 0.08, 0.08, pd + 0.3, 0, pCol)
      }
      solid.addTransformedBox(houseM, 0, pBaseY + 2.15, 0, pw * 0.88, 0.14, pd * 0.88, 0, leafDark)
    } else {
      const pZ = frontZ + 1.05
      solid.addTransformedBox(houseM, -w * 0.32, 1.35, pZ + 0.6, 0.12, 2.4, 0.12, 0, pCol)
      solid.addTransformedBox(houseM, w * 0.32, 1.35, pZ + 0.6, 0.12, 2.4, 0.12, 0, pCol)
      solid.addTransformedBox(houseM, 0, 2.58, pZ + 0.6, w * 0.72, 0.12, 0.12, 0, pCol)
      for (let r = -2; r <= 2; r++) {
        solid.addTransformedBox(houseM, r * (w * 0.14), 2.66, frontZ + 0.85, 0.08, 0.08, 1.75, 0, pCol)
      }
      solid.addTransformedBox(houseM, 0, 2.74, frontZ + 0.9, w * 0.62, 0.14, 1.4, 0, leafDark)
    }
  }
}

function addRoadJunctionAprons(
  data: AtelierWorldData,
  junctions: RoadJunction[],
  stone: StaticMeshAcc,
  solid: StaticMeshAcc,
): void {
  const apronTint = new THREE.Color('#e6dac3')
  const curbTint = new THREE.Color('#f4ebd8')
  const stripeCol = new THREE.Color('#f6f1e4')
  const bollardCol = new THREE.Color('#343c44')
  const up = new THREE.Vector3(0, 1, 0)

  for (const j of junctions) {
    const hw = j.width * 0.55
    const d0 = 3.8
    const d1 = 10.2
    const y0 = j.roadY + 0.015
    const y1 = Math.max(j.roadY - 0.85, data.groundHeight(j.roadX + j.nx * d1, j.roadZ + j.nz * d1) + 0.07)

    const wL0 = new THREE.Vector3(
      j.roadX + j.nx * d0 - j.tx * (hw + 1.4),
      y0,
      j.roadZ + j.nz * d0 - j.tz * (hw + 1.4),
    )
    const wR0 = new THREE.Vector3(
      j.roadX + j.nx * d0 + j.tx * (hw + 1.4),
      y0,
      j.roadZ + j.nz * d0 + j.tz * (hw + 1.4),
    )
    const wL1 = new THREE.Vector3(j.roadX + j.nx * d1 - j.tx * hw, y1, j.roadZ + j.nz * d1 - j.tz * hw)
    const wR1 = new THREE.Vector3(j.roadX + j.nx * d1 + j.tx * hw, y1, j.roadZ + j.nz * d1 + j.tz * hw)

    if (j.side === 1) {
      stone.addQuad(wL0, wL1, wR1, wR0, up, 0, 0, 1, 1, apronTint)
    } else {
      stone.addQuad(wR0, wR1, wL1, wL0, up, 0, 0, 1, 1, apronTint)
    }

    // Foundation skirts under junction apron edges so slopes seal tight
    stone.addBox(
      (wL0.x + wL1.x) * 0.5,
      (y0 + y1) * 0.5 - 0.75,
      (wL0.z + wL1.z) * 0.5,
      0.45,
      1.65,
      7.2,
      Math.atan2(-j.nz, j.nx) + Math.PI * 0.5,
      curbTint,
      0.5,
    )
    stone.addBox(
      (wR0.x + wR1.x) * 0.5,
      (y0 + y1) * 0.5 - 0.75,
      (wR0.z + wR1.z) * 0.5,
      0.45,
      1.65,
      7.2,
      Math.atan2(-j.nz, j.nx) + Math.PI * 0.5,
      curbTint,
      0.5,
    )

    // Crisp white painted zebra crosswalk bars across junction entry (skip modern highway stripes outside Monistrol in mountain mode)
    const yawRoad = Math.atan2(-j.tz, j.tx)
    if (data.worldKind !== 'mountain' || j.villageId === 'monistrol') {
      for (let k = -2; k <= 2; k++) {
        const cx = j.roadX + j.nx * 4.9 + j.tx * k * 1.15
        const cz = j.roadZ + j.nz * 4.9 + j.tz * k * 1.15
        solid.addBox(cx, y0 + 0.03, cz, 0.52, 0.04, 1.45, yawRoad, stripeCol)
      }
    }
    solid.addBox(wL0.x + j.tx * 0.35, y0 + 0.45, wL0.z + j.tz * 0.35, 0.26, 0.85, 0.26, yawRoad, bollardCol)
    solid.addBox(wR0.x - j.tx * 0.35, y0 + 0.45, wR0.z - j.tz * 0.35, 0.26, 0.85, 0.26, yawRoad, bollardCol)
  }
}

function addVillageStreetMesh(data: AtelierWorldData, st: VillageStreet, stone: StaticMeshAcc): void {
  const halfW = st.width * 0.5
  const isMtn = data.worldKind === 'mountain'
  const streetTint =
    st.kind === 'promenade'
      ? new THREE.Color(isMtn ? '#d8ccb4' : '#eae0cc')
      : st.kind === 'street'
        ? new THREE.Color(isMtn ? '#d0c3ac' : '#dfd4be')
        : new THREE.Color(isMtn ? '#c5b8a0' : '#d4c7af')
  const curbTint = new THREE.Color('#f0e7d4')
  const skirtTint = new THREE.Color('#cbbba2')
  const up = new THREE.Vector3(0, 1, 0)

  // Resample polyline to <= 2.4 m segments so pavement hugs natural slopes flush
  const dense: Array<[number, number]> = []
  for (let i = 0; i < st.pts.length - 1; i++) {
    const [ax, az] = st.pts[i]
    const [bx, bz] = st.pts[i + 1]
    const segLen = Math.hypot(bx - ax, bz - az)
    const steps = Math.max(1, Math.ceil(segLen / 2.4))
    for (let k = 0; k < steps; k++) {
      const t = k / steps
      dense.push([ax + (bx - ax) * t, az + (bz - az) * t])
    }
  }
  dense.push(st.pts[st.pts.length - 1])

  const frames: Array<{ x: number; z: number; y: number; rx: number; rz: number }> = []
  let distAcc = 0
  for (let i = 0; i < dense.length; i++) {
    const [px, pz] = dense[i]
    if (i > 0) distAcc += Math.hypot(px - dense[i - 1][0], pz - dense[i - 1][1])
    const [ax, az] = dense[Math.max(0, i - 1)]
    const [bx, bz] = dense[Math.min(dense.length - 1, i + 1)]
    const dx = bx - ax
    const dz = bz - az
    const len = Math.hypot(dx, dz) || 1
    const tx = dx / len
    const tz = dz / len

    let baseY = data.groundHeight(px, pz) + 0.07
    if (st.startJunction && distAcc < 14) {
      const blend = 1 - Math.max(0, Math.min(1, distAcc / 14))
      const e = blend * blend * (3 - 2 * blend)
      baseY = baseY * (1 - e) + (st.startJunction.roadY + 0.015) * e
    }
    frames.push({
      x: px,
      z: pz,
      y: baseY,
      rx: -tz,
      rz: tx,
    })
  }

  for (let i = 0; i < frames.length - 1; i++) {
    const a = frames[i]
    const b = frames[i + 1]
    const segLen = Math.hypot(b.x - a.x, b.z - a.z) || 1

    const pL0 = new THREE.Vector3(a.x - a.rx * halfW, a.y, a.z - a.rz * halfW)
    const pC0 = new THREE.Vector3(a.x, a.y + 0.03, a.z)
    const pR0 = new THREE.Vector3(a.x + a.rx * halfW, a.y, a.z + a.rz * halfW)
    const pL1 = new THREE.Vector3(b.x - b.rx * halfW, b.y, b.z - b.rz * halfW)
    const pC1 = new THREE.Vector3(b.x, b.y + 0.03, b.z)
    const pR1 = new THREE.Vector3(b.x + b.rx * halfW, b.y, b.z + b.rz * halfW)

    // Flush crowned cobblestone street
    stone.addQuad(pL0, pC0, pC1, pL1, up, 0, 0, 1, 1, streetTint)
    stone.addQuad(pC0, pR0, pR1, pC1, up, 0, 0, 1, 1, streetTint)

    // Tidy 1.2m toe skirts keeping hillsides sealed without looking like tall aqueducts
    const skirtL0 = new THREE.Vector3(pL0.x, a.y - 1.2, pL0.z)
    const skirtL1 = new THREE.Vector3(pL1.x, b.y - 1.2, pL1.z)
    const skirtR0 = new THREE.Vector3(pR0.x, a.y - 1.2, pR0.z)
    const skirtR1 = new THREE.Vector3(pR1.x, b.y - 1.2, pR1.z)
    stone.addQuad(skirtL1, skirtL0, pL0, pL1, new THREE.Vector3(-a.rx, 0, -a.rz), 0, 0, 1, 1, skirtTint)
    stone.addQuad(skirtR0, skirtR1, pR1, pR0, new THREE.Vector3(a.rx, 0, a.rz), 0, 0, 1, 1, skirtTint)

    // Stepped stone treads on steeply sloping alleys OR neat sidewalks/curbs on promenade/streets
    if (st.kind === 'alley' && Math.abs(b.y - a.y) / segLen > 0.1) {
      const yaw = Math.atan2(-(b.z - a.z), b.x - a.x)
      stone.addBox((a.x + b.x) * 0.5, (a.y + b.y) * 0.5 + 0.04, (a.z + b.z) * 0.5, 0.45, 0.14, st.width * 0.92, yaw, curbTint, 0.5)
    } else if (st.kind !== 'alley') {
      const curbTopL0 = new THREE.Vector3(pL0.x, a.y + 0.1, pL0.z)
      const curbTopL1 = new THREE.Vector3(pL1.x, b.y + 0.1, pL1.z)
      const curbInL0 = new THREE.Vector3(a.x - a.rx * (halfW - 0.22), a.y + 0.1, a.z - a.rz * (halfW - 0.22))
      const curbInL1 = new THREE.Vector3(b.x - b.rx * (halfW - 0.22), b.y + 0.1, b.z - b.rz * (halfW - 0.22))
      stone.addQuad(curbTopL0, curbInL0, curbInL1, curbTopL1, up, 0, 0, 1, 0.3, curbTint)

      const curbTopR0 = new THREE.Vector3(pR0.x, a.y + 0.1, pR0.z)
      const curbTopR1 = new THREE.Vector3(pR1.x, b.y + 0.1, pR1.z)
      const curbInR0 = new THREE.Vector3(a.x + a.rx * (halfW - 0.22), a.y + 0.1, a.z + a.rz * (halfW - 0.22))
      const curbInR1 = new THREE.Vector3(b.x + b.rx * (halfW - 0.22), b.y + 0.1, b.z + b.rz * (halfW - 0.22))
      stone.addQuad(curbInR0, curbTopR0, curbTopR1, curbInR1, up, 0, 0, 1, 0.3, curbTint)
    }
  }
}

function addMarketStalls(
  data: AtelierWorldData,
  stalls: MarketStallSpot[],
  solid: StaticMeshAcc,
  stone: StaticMeshAcc,
): void {
  const stallWood = new THREE.Color('#8e603d')
  const canopyCols = [new THREE.Color('#cf533d'), new THREE.Color('#2f6d94'), new THREE.Color('#4c8760')]
  const creamCol = new THREE.Color('#faf3e4')
  const crateCols = [new THREE.Color('#e6822e'), new THREE.Color('#e8c33c'), new THREE.Color('#c8444b'), new THREE.Color('#7a5ba8')]

  for (const st of stalls) {
    const gy = data.groundHeight(st.x, st.z) + 0.16
    const rot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), st.yaw)
    const sm = new THREE.Matrix4().compose(new THREE.Vector3(st.x, gy, st.z), rot, new THREE.Vector3(1, 1, 1))
    const colA = canopyCols[st.colorIdx % canopyCols.length]

    // Timber counter + corner posts
    solid.addTransformedBox(sm, 0, 0.44, 0, 2.7, 0.84, 1.05, 0, stallWood)
    solid.addTransformedBox(sm, -1.25, 1.15, -0.45, 0.08, 2.25, 0.08, 0, stallWood)
    solid.addTransformedBox(sm, 1.25, 1.15, -0.45, 0.08, 2.25, 0.08, 0, stallWood)
    solid.addTransformedBox(sm, -1.25, 1.1, 0.45, 0.08, 2.1, 0.08, 0, stallWood)
    solid.addTransformedBox(sm, 1.25, 1.1, 0.45, 0.08, 2.1, 0.08, 0, stallWood)

    // Striped market canvas roof
    for (let s = 0; s < 5; s++) {
      const sx = -1.12 + s * 0.56
      solid.addTransformedBox(sm, sx, 2.24, 0.06, 0.56, 0.07, 1.6, 0, s % 2 === 0 ? colA : creamCol)
    }
    // Stacked colorful Mediterranean fruit & flower crates
    for (let c = 0; c < 4; c++) {
      const cx = -0.9 + c * 0.6
      stone.addTransformedBox(sm, cx, 0.96, 0.15, 0.48, 0.2, 0.42, 0, stallWood, 0.4)
      solid.addTransformedBox(sm, cx, 1.09, 0.15, 0.4, 0.12, 0.34, 0, crateCols[(st.colorIdx + c) % crateCols.length])
    }
  }
}

function addVillagePlazaMesh(data: AtelierWorldData, plaza: VillagePlaza, stone: StaticMeshAcc, solid: StaticMeshAcc): void {
  const py = data.groundHeight(plaza.cx, plaza.cz) + 0.16
  // Deep dressed stone plaza slab + retaining plinth
  stone.addBox(plaza.cx, py - 2.35, plaza.cz, plaza.width, 4.9, plaza.depth, plaza.yaw, new THREE.Color('#dfd3be'), 1)
  stone.addBox(plaza.cx, py + 0.12, plaza.cz, plaza.width - 0.6, 0.08, plaza.depth - 0.6, plaza.yaw, new THREE.Color('#eee4d2'), 1)

  if (plaza.hasFountain) {
    const fy = py + 0.16
    const basin = new THREE.CylinderGeometry(2.1, 2.25, 0.65, 8)
    basin.translate(plaza.cx, fy + 0.32, plaza.cz)
    stone.addGeo(basin, new THREE.Matrix4(), new THREE.Color('#ece2cf'), 0.8)
    basin.dispose()

    const waterDisk = new THREE.CylinderGeometry(1.78, 1.78, 0.12, 8)
    waterDisk.translate(plaza.cx, fy + 0.56, plaza.cz)
    solid.addGeo(waterDisk, new THREE.Matrix4(), new THREE.Color('#42b6cc'), 1)
    waterDisk.dispose()

    const ped = new THREE.CylinderGeometry(0.32, 0.44, 1.4, 8)
    ped.translate(plaza.cx, fy + 1.0, plaza.cz)
    stone.addGeo(ped, new THREE.Matrix4(), new THREE.Color('#e6dac5'), 0.6)
    ped.dispose()

    const upperBowl = new THREE.CylinderGeometry(0.95, 0.4, 0.28, 8)
    upperBowl.translate(plaza.cx, fy + 1.7, plaza.cz)
    stone.addGeo(upperBowl, new THREE.Matrix4(), new THREE.Color('#efe5d3'), 0.6)
    upperBowl.dispose()

    const finial = new THREE.ConeGeometry(0.24, 0.65, 8)
    finial.translate(plaza.cx, fy + 2.15, plaza.cz)
    stone.addGeo(finial, new THREE.Matrix4(), new THREE.Color('#f2ead8'), 0.6)
    finial.dispose()
  }
}

function addCafeTerraces(
  data: AtelierWorldData,
  spots: CafeTerraceSpot[],
  solid: StaticMeshAcc,
  stone: StaticMeshAcc,
  rng: () => number,
): void {
  const tableTopCol = new THREE.Color('#f7f0e2')
  const poleCol = new THREE.Color('#394048')
  const chairCol = new THREE.Color('#c8844c')
  const paraCols = [new THREE.Color('#cf5842'), new THREE.Color('#316a91'), new THREE.Color('#4d8560'), new THREE.Color('#d89a38')]
  const creamCol = new THREE.Color('#fbf5e8')

  for (const spot of spots) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spot.yaw)
    const spread = 2.55
    for (let t = 0; t < spot.tables; t++) {
      const lx = (t - (spot.tables - 1) * 0.5) * spread
      const worldOff = new THREE.Vector3(lx, 0, 0).applyQuaternion(q)
      const tx = spot.x + worldOff.x
      const tz = spot.z + worldOff.z
      const ty = data.groundHeight(tx, tz) + 0.16

      // Bistro pedestal + round top
      const leg = new THREE.CylinderGeometry(0.05, 0.24, 0.74, 7)
      leg.translate(tx, ty + 0.37, tz)
      solid.addGeo(leg, new THREE.Matrix4(), poleCol, 1)
      leg.dispose()

      const top = new THREE.CylinderGeometry(0.55, 0.55, 0.06, 10)
      top.translate(tx, ty + 0.76, tz)
      solid.addGeo(top, new THREE.Matrix4(), tableTopCol, 1)
      top.dispose()

      // Bistro chairs around table
      for (let c = 0; c < 3; c++) {
        const ang = (c / 3) * Math.PI * 2 + rng() * 0.4
        const cx = tx + Math.cos(ang) * 0.72
        const cz = tz + Math.sin(ang) * 0.72
        const cy = data.groundHeight(cx, cz) + 0.16
        solid.addBox(cx, cy + 0.43, cz, 0.38, 0.06, 0.38, -ang, chairCol)
        solid.addBox(cx + Math.cos(ang) * 0.16, cy + 0.66, cz + Math.sin(ang) * 0.16, 0.06, 0.46, 0.38, -ang, chairCol)
      }

      // Striped market parasol over first & third table
      if (t % 2 === 0 || spot.tables <= 2) {
        const pCol = paraCols[Math.floor(rng() * paraCols.length)]
        const pole = new THREE.CylinderGeometry(0.035, 0.04, 2.35, 6)
        pole.translate(tx, ty + 1.2, tz)
        solid.addGeo(pole, new THREE.Matrix4(), poleCol, 1)
        pole.dispose()

        const canopy = new THREE.ConeGeometry(1.32, 0.46, 8)
        canopy.translate(tx, ty + 2.35, tz)
        solid.addGeo(canopy, new THREE.Matrix4(), t % 4 === 0 ? pCol : creamCol, 1)
        canopy.dispose()
      }
      void stone
    }
  }
}

function addStreetLampsAndBenches(
  data: AtelierWorldData,
  plan: VillagePlan,
  solid: StaticMeshAcc,
): void {
  const ironCol = new THREE.Color('#27313b')
  const globeCol = new THREE.Color('#fff2c4')
  const woodCol = new THREE.Color('#b67d4e')

  for (const l of plan.lamps) {
    const gy = data.groundHeight(l.x, l.z) + 0.14
    const baseCollar = new THREE.CylinderGeometry(0.11, 0.15, 0.42, 7)
    baseCollar.translate(l.x, gy + 0.21, l.z)
    solid.addGeo(baseCollar, new THREE.Matrix4(), ironCol, 1)
    baseCollar.dispose()

    const post = new THREE.CylinderGeometry(0.045, 0.08, 3.25, 7)
    post.translate(l.x, gy + 1.62, l.z)
    solid.addGeo(post, new THREE.Matrix4(), ironCol, 1)
    post.dispose()

    // Tapered hexagonal wrought-iron Catalan street lantern
    const lanternGlass = new THREE.CylinderGeometry(0.18, 0.12, 0.34, 6)
    lanternGlass.translate(l.x, gy + 3.42, l.z)
    solid.addGeo(lanternGlass, new THREE.Matrix4(), globeCol, 1)
    lanternGlass.dispose()

    const lanternCap = new THREE.ConeGeometry(0.24, 0.16, 6)
    lanternCap.translate(l.x, gy + 3.67, l.z)
    solid.addGeo(lanternCap, new THREE.Matrix4(), ironCol, 1)
    lanternCap.dispose()
  }

  for (const b of plan.benches) {
    const gy = data.groundHeight(b.x, b.z) + 0.14
    const rot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.yaw)
    const bm = new THREE.Matrix4().compose(new THREE.Vector3(b.x, gy, b.z), rot, new THREE.Vector3(1, 1, 1))
    solid.addTransformedBox(bm, 0, 0.45, 0, 1.55, 0.08, 0.48, 0, woodCol)
    solid.addTransformedBox(bm, 0, 0.74, -0.2, 1.55, 0.34, 0.07, 0, woodCol)
    solid.addTransformedBox(bm, -0.66, 0.24, 0, 0.08, 0.48, 0.44, 0, ironCol)
    solid.addTransformedBox(bm, 0.66, 0.24, 0, 0.08, 0.48, 0.44, 0, ironCol)
  }
}

function addLaundryAndBunting(spans: LaundrySpan[], solid: StaticMeshAcc, rng: () => number): void {
  const ropeCol = new THREE.Color('#8e7e6c')
  const flagCols = [
    new THREE.Color('#de5648'),
    new THREE.Color('#eab43d'),
    new THREE.Color('#3b79a8'),
    new THREE.Color('#faf4e6'),
    new THREE.Color('#53946c'),
  ]
  const clothCols = [
    new THREE.Color('#faf5ec'),
    new THREE.Color('#7aaed1'),
    new THREE.Color('#e68e78'),
    new THREE.Color('#f0cf7b'),
    new THREE.Color('#87b392'),
  ]

  for (const sp of spans) {
    const dx = sp.x1 - sp.x0
    const dy = sp.y1 - sp.y0
    const dz = sp.z1 - sp.z0
    const len = Math.hypot(dx, dy, dz) || 1
    const yaw = Math.atan2(-dz, dx)
    solid.addBox((sp.x0 + sp.x1) * 0.5, (sp.y0 + sp.y1) * 0.5 - 0.12, (sp.z0 + sp.z1) * 0.5, len, 0.035, 0.035, yaw, ropeCol)

    const items = sp.kind === 'bunting' ? Math.floor(len / 1.1) : Math.max(4, Math.floor(len / 1.35))
    const palette = sp.kind === 'bunting' ? flagCols : clothCols
    for (let i = 1; i < items; i++) {
      const u = i / items
      const sag = Math.sin(u * Math.PI) * 0.35
      const ix = sp.x0 + dx * u
      const iy = sp.y0 + dy * u - sag
      const iz = sp.z0 + dz * u
      const col = palette[(i + Math.floor(rng() * 5)) % palette.length]
      if (sp.kind === 'bunting') {
        solid.addBox(ix, iy - 0.18, iz, 0.34, 0.36, 0.04, yaw, col)
      } else {
        const w = 0.42 + rng() * 0.26
        const h = 0.52 + rng() * 0.32
        solid.addBox(ix, iy - h * 0.5, iz, w, h, 0.05, yaw, col)
      }
    }
  }
}

function addParkedVehiclesAndHarborProps(
  vehicles: StaticMeshAcc,
  data: AtelierWorldData,
  plan: VillagePlan,
  solid: StaticMeshAcc,
  stone: StaticMeshAcc,
  rng: () => number,
): void {
  const carCols = [
    new THREE.Color('#efe7d3'),
    new THREE.Color('#7ea8c2'),
    new THREE.Color('#d97056'),
    new THREE.Color('#8bb08d'),
    new THREE.Color('#e2b85c'),
  ]
  const glassCol = new THREE.Color('#274056')
  const wheelCol = new THREE.Color('#22272d')
  const roofCream = new THREE.Color('#fbf7ee')

  for (const v of plan.parkedVehicles) {
    const gy = data.groundHeight(v.x, v.z) + 0.14
    const rot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), v.yaw)
    const vm = new THREE.Matrix4().compose(new THREE.Vector3(v.x, gy, v.z), rot, new THREE.Vector3(1, 1, 1))
    const cCol = carCols[v.colorIdx % carCols.length]

    if (v.kind === 'car') {
      vehicles.addTransformedBox(vm, 0, 0.46, 0, 3.45, 0.54, 1.5, 0, cCol)
      vehicles.addTransformedBox(vm, -0.15, 0.92, 0, 1.75, 0.44, 1.28, 0, glassCol)
      vehicles.addTransformedBox(vm, -0.15, 1.15, 0, 1.58, 0.08, 1.26, 0, roofCream)
      for (const [wx, wz] of [
        [-1.02, -0.74],
        [1.02, -0.74],
        [-1.02, 0.74],
        [1.02, 0.74],
      ] as Array<[number, number]>) {
        vehicles.addTransformedBox(vm, wx, 0.26, wz, 0.52, 0.52, 0.18, 0, wheelCol)
      }
    } else {
      vehicles.addTransformedBox(vm, 0, 0.45, 0, 1.55, 0.34, 0.42, 0, cCol)
      vehicles.addTransformedBox(vm, 0.52, 0.78, 0, 0.22, 0.58, 0.38, -0.25, cCol)
      vehicles.addTransformedBox(vm, -0.12, 0.68, 0, 0.52, 0.14, 0.34, 0, new THREE.Color('#473528'))
      vehicles.addTransformedBox(vm, -0.5, 0.22, 0, 0.42, 0.42, 0.14, 0, wheelCol)
      vehicles.addTransformedBox(vm, 0.52, 0.22, 0, 0.42, 0.42, 0.14, 0, wheelCol)
    }
  }

  // Harbor beach rowboats & colorful umbrellas + terracotta pots on waterfront promenades
  const crateWood = new THREE.Color('#ae8052')
  const boatColors = [new THREE.Color('#faf6ed'), new THREE.Color('#3f7aa6'), new THREE.Color('#d25d47')]
  for (const bp of plan.beachProps) {
    const gy = data.groundHeight(bp.x, bp.z)
    if (bp.kind === 'rowboat') {
      const hull = boatColors[Math.floor(rng() * boatColors.length)]
      solid.addBox(bp.x, gy + 0.22, bp.z, 3.3, 0.48, 1.25, bp.yaw, hull)
      solid.addBox(bp.x, gy + 0.44, bp.z, 2.7, 0.1, 0.96, bp.yaw, crateWood)
    } else {
      solid.addBox(bp.x, gy + 1.05, bp.z, 0.08, 2.1, 0.08, bp.yaw, crateWood)
      const umb = new THREE.ConeGeometry(1.15, 0.45, 8)
      umb.translate(bp.x, gy + 2.08, bp.z)
      solid.addGeo(umb, new THREE.Matrix4(), boatColors[1 + Math.floor(rng() * 2)], 1)
      umb.dispose()
    }
  }

  // Harbor mooring bollards & stacked timber fish crates along stone quays
  for (const h of plan.houses) {
    if (h.style === 3 && rng() < 0.55) {
      const fx = h.x + Math.sin(h.yaw) * (h.d * 0.5 + 0.9)
      const fz = h.z + Math.cos(h.yaw) * (h.d * 0.5 + 0.9)
      const fy = data.groundHeight(fx, fz) + 0.14
      stone.addBox(fx, fy + 0.22, fz, 0.44, 0.44, 0.44, h.yaw, new THREE.Color('#c56742'), 0.4)
      solid.addBox(fx, fy + 0.56, fz, 0.5, 0.42, 0.5, h.yaw, new THREE.Color('#4c8442'))
    }
  }
}

function addSculptedCliffCut(
  data: AtelierWorldData,
  cliff: StaticMeshAcc,
  rng: () => number,
): void {
  const frames = buildRoadFrames(data, []).filter((f) => f.s >= -26 && f.s <= 102)
  const cliffTint = new THREE.Color('#f4e8d6')

  const rows: Array<THREE.Vector3[]> = [[], [], [], []]
  for (const f of frames) {
    const j1 = Math.sin(f.s * 0.24) * 0.65 + (rng() - 0.5) * 0.5
    const j2 = Math.cos(f.s * 0.18) * 1.1 + (rng() - 0.5) * 0.8
    const j3 = Math.sin(f.s * 0.14 + 1.2) * 1.4 + (rng() - 0.5) * 0.9
    const heightScale = Math.max(0.05, 1.0 - Math.max(0, (f.s - 66) / 36))

    rows[0].push(new THREE.Vector3(f.x - f.rx * 4.05, f.y - 0.35, f.z - f.rz * 4.05))
    rows[1].push(
      new THREE.Vector3(
        f.x - f.rx * (5.6 + j1 * 0.5),
        f.y + (2.4 + j1 * 0.8) * heightScale,
        f.z - f.rz * (5.6 + j1 * 0.5),
      ),
    )
    rows[2].push(
      new THREE.Vector3(
        f.x - f.rx * (8.4 + j2 * 0.7),
        f.y + (5.2 + j2 * 1.0) * heightScale,
        f.z - f.rz * (8.4 + j2 * 0.7),
      ),
    )
    const peakY = f.y + (5.2 + j2 * 1.0) * heightScale
    const tx = f.x - f.rx * (13.2 + j3)
    const tz = f.z - f.rz * (13.2 + j3)
    const ty = Math.min(peakY - 0.8, data.groundHeight(tx, tz) - 1.1)
    rows[3].push(new THREE.Vector3(tx, ty, tz))
  }

  for (let r = 0; r < rows.length - 1; r++) {
    const rowA = rows[r]
    const rowB = rows[r + 1]
    for (let i = 0; i < rowA.length - 1; i++) {
      cliff.addTri(rowA[i], rowA[i + 1], rowB[i + 1], cliffTint.clone().multiplyScalar(0.95 + rng() * 0.08))
      cliff.addTri(rowA[i], rowB[i + 1], rowB[i], cliffTint.clone().multiplyScalar(0.93 + rng() * 0.08))
    }
  }
}

function addSculptedCoastalRocks(
  data: AtelierWorldData,
  cliff: StaticMeshAcc,
  rng: () => number,
): void {
  addSculptedCliffCut(data, cliff, rng)

  const rockGeo = new THREE.DodecahedronGeometry(1, 2)
  const pa = rockGeo.attributes.position
  for (let i = 0; i < pa.count; i++) {
    const vx = pa.getX(i)
    const vy = pa.getY(i)
    const vz = pa.getZ(i)
    const j = 1 + 0.14 * Math.sin(vx * 3.8 + vy * 2.4 + vz * 4.2) + 0.06 * Math.cos(vy * 8.0)
    pa.setXYZ(i, vx * j, vy * (0.85 + 0.12 * Math.cos(vx * 3)), vz * j)
  }
  rockGeo.computeVertexNormals()

  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const sc = new THREE.Vector3()
  const pos = new THREE.Vector3()
  const tint = new THREE.Color()

  const pushBoulder = (x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number) => {
    pos.set(x, y, z)
    q.setFromEuler(new THREE.Euler((rng() - 0.5) * 0.25, yaw, (rng() - 0.5) * 0.25))
    sc.set(sx, sy, sz)
    m.compose(pos, q, sc)
    const warm = 0.94 + rng() * 0.12
    tint.setRGB(warm, warm * 0.95, warm * 0.89)
    cliff.addGeo(rockGeo, m, tint, 1)
  }

  const coastalStacks: Array<[number, number, number, number]> = [
    [68, data.coastZ(68) + 28, 4.8, 3.8],
    [82, data.coastZ(82) + 12, 6.2, 4.8],
    [104, data.coastZ(104) - 4, 7.6, 5.4],
    [126, data.coastZ(126) - 12, 9.2, 6.4],
    [146, data.coastZ(146) - 4, 7.5, 5.2],
    [32, data.coastZ(32) + 26, 3.6, 2.8],
    [540, data.coastZ(540) + 12, 11.0, 7.6],
    [1420, data.coastZ(1420) + 18, 14.0, 9.5],
    [1490, data.coastZ(1490) + 52, 8.5, 7.2],
    [4250, data.coastZ(4250) + 22, 13.0, 9.0],
    [6680, data.coastZ(6680) + 18, 14.5, 10.5],
    [11320, data.coastZ(11320) + 34, 15.0, 12.0],
    [11460, data.coastZ(11460) + 88, 10.5, 9.5],
  ]
  for (const [rx, rz, sw, sh] of coastalStacks) {
    const gy = data.groundHeight(rx, rz)
    pushBoulder(rx, Math.max(-0.4, gy) + sh * 0.3, rz, sw, sh, sw * 0.85, rng() * Math.PI)
    pushBoulder(rx + (rng() - 0.5) * sw * 0.65, Math.max(-0.5, gy) + sh * 0.14, rz + (rng() - 0.5) * sw * 0.65, sw * 0.7, sh * 0.6, sw * 0.65, rng() * Math.PI)
  }

  for (let s = 14_120; s < 14_960; s += 42) {
    const p = sampleTrackPoint(data, s)
    const pb = sampleTrackPoint(data, s + 4)
    const dx = pb.x - p.x
    const dz = pb.z - p.z
    const len = Math.hypot(dx, dz) || 1
    const side = rng() < 0.5 ? -1 : 1
    const ox = p.x + (-dz / len) * side * (7 + rng() * 14)
    const oz = p.z + (dx / len) * side * (7 + rng() * 14)
    const gy = data.groundHeight(ox, oz)
    if (gy > 2.0) pushBoulder(ox, gy + 0.5, oz, 3.6 + rng() * 2.4, 2.0 + rng() * 1.6, 3.2 + rng() * 2.0, rng() * Math.PI)
  }

  rockGeo.dispose()
}

function addBoat(
  solid: StaticMeshAcc,
  x: number,
  z: number,
  yaw: number,
  len: number,
  width: number,
  stripeColor: THREE.Color,
  mastHeight: number,
  tiltedSailing = false,
): void {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
  const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tiltedSailing ? 0.08 : 0)
  q.multiply(tilt)

  const addPart = (geo: THREE.BufferGeometry, lx: number, ly: number, lz: number, tint: THREE.Color) => {
    const pos = new THREE.Vector3(lx, ly, lz).applyQuaternion(q).add(new THREE.Vector3(x, 0, z))
    const m = new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, 1, 1))
    solid.addGeo(geo, m, tint, 1)
    geo.dispose()
  }

  const hullGeo = new THREE.BoxGeometry(len, 0.72, width)
  const hp = hullGeo.attributes.position
  for (let i = 0; i < hp.count; i++) {
    const vx = hp.getX(i)
    const vy = hp.getY(i)
    const vz = hp.getZ(i)
    const bowT = Math.max(0, vx / (len * 0.5))
    const sternT = Math.max(0, -vx / (len * 0.5))
    const taper = bowT > 0.15 ? 1 - Math.pow((bowT - 0.15) / 0.85, 1.35) * 0.88 : 1 - Math.pow(sternT, 2) * 0.25
    const keelTaper = vy < 0 ? 0.68 : 1.0
    const bowLift = vy > 0 ? bowT * 0.28 : 0
    hp.setXYZ(i, vx, vy + bowLift, vz * taper * keelTaper)
  }
  hullGeo.computeVertexNormals()
  addPart(hullGeo, 0, 0.34, 0, new THREE.Color('#faf7ef'))

  addPart(new THREE.BoxGeometry(len * 0.72, 0.16, width * 0.96), -len * 0.04, 0.44, 0, stripeColor)
  addPart(new THREE.BoxGeometry(len * 0.38, 0.44, width * 0.62), -len * 0.05, 0.86, 0, new THREE.Color('#fbf7ee'))
  addPart(new THREE.BoxGeometry(len * 0.24, 0.18, width * 0.66), -len * 0.02, 0.88, 0, new THREE.Color('#284056'))
  addPart(new THREE.BoxGeometry(len * 0.94, 0.03, width * 0.98), 0, 0.03, 0, new THREE.Color('#13465c'))

  if (mastHeight > 0.5) {
    addPart(new THREE.CylinderGeometry(0.05, 0.075, mastHeight, 6), 0.15, 0.7 + mastHeight * 0.5, 0, new THREE.Color('#eef2f6'))
    addPart(new THREE.BoxGeometry(len * 0.45, 0.06, 0.06), -len * 0.2, 1.8, 0, new THREE.Color('#e6ebf0'))
    addPart(new THREE.BoxGeometry(0.05, 0.05, width * 0.9), 0.15, 0.7 + mastHeight * 0.58, 0, new THREE.Color('#e6ebf0'))

    if (tiltedSailing) {
      const sail = new THREE.BoxGeometry(len * 0.42, mastHeight * 0.76, 0.06)
      addPart(sail, -len * 0.18, 1.55 + mastHeight * 0.38, 0.12, new THREE.Color('#fffcf2'))
    }
  }
}

export function buildAtelierArchitecture(
  data: AtelierWorldData,
  opts: ArchitectureOptions,
): ArchitectureBuildResult {
  const group = new THREE.Group()
  const rng = mulberry32(73109)

  const stone = new StaticMeshAcc()
  const cliff = new StaticMeshAcc()
  const stucco = new StaticMeshAcc()
  const roof = new StaticMeshAcc()
  const solid = new StaticMeshAcc()

  const plan = opts.villagePlan
  const roadGeo = addRoadRibbonAndWalls(data, stone, solid, plan.junctions, plan.townCorridors, plan.roadCrosswalks)
  addRoadJunctionAprons(data, plan.junctions, stone, solid)
  if (data.id === 'costa-brava-ghibli') {
    addSculptedCoastalRocks(data, cliff, rng)
  }

  const isMountain = data.worldKind === 'mountain'
  const rs = data.regionStyle
  const isCoolHighland =
    rs === 'catalan-pyrenees' ||
    rs === 'pyrenees-hc' ||
    rs === 'alps-hc' ||
    rs === 'annecy-lake' ||
    rs === 'auvergne-volcano' ||
    Boolean(rs?.startsWith('jura'))
  const bm = data.biomeMode
  const wallPalette =
    bm === 'santorini-caldera'
      ? [
          new THREE.Color('#ffffff'),
          new THREE.Color('#fdfcf8'),
          new THREE.Color('#f5f8fc'),
          new THREE.Color('#fafaf5'),
        ]
      : bm === 'amalfi-limestone'
        ? [
            new THREE.Color('#f4b58f'),
            new THREE.Color('#f6df96'),
            new THREE.Color('#eb9684'),
            new THREE.Color('#faf2e3'),
            new THREE.Color('#e9a896'),
            new THREE.Color('#f2cc78'),
          ]
        : bm === 'cappadocia-tuff'
          ? [
              new THREE.Color('#ecd6b5'),
              new THREE.Color('#e2c29b'),
              new THREE.Color('#d8b288'),
              new THREE.Color('#f2e2c7'),
            ]
          : rs === 'flanders-pave'
      ? [new THREE.Color('#c86d51'), new THREE.Color('#b85d44'), new THREE.Color('#e6d9c2'), new THREE.Color('#d27e5d')]
      : rs === 'loire-chateau' || rs === 'paris-boulevard'
        ? [new THREE.Color('#f3ecdc'), new THREE.Color('#ece2cd'), new THREE.Color('#e5dac2'), new THREE.Color('#f7f2e5')]
        : rs === 'alsace-wine'
          ? [new THREE.Color('#f7e49e'), new THREE.Color('#f0c2ba'), new THREE.Color('#cfe4d4'), new THREE.Color('#cde0f2'), new THREE.Color('#f4ead4')]
          : rs === 'provence-lavender' || rs === 'languedoc-citadel' || rs === 'calanques-sea'
            ? [new THREE.Color('#f2d6a0'), new THREE.Color('#ecc08c'), new THREE.Color('#f6ead2'), new THREE.Color('#e8b288')]
            : isMountain
              ? [
                  new THREE.Color('#dfd0b4'), // Weathered Catalan/French limestone
                  new THREE.Color('#d4be98'), // Warm mountain ochre
                  new THREE.Color('#e6d7bd'), // Aged lime plaster
                  new THREE.Color('#cbb490'), // Sandstone sienna
                  new THREE.Color('#d8c5a4'), // Stone beige
                  new THREE.Color('#e0cfb0'), // Warm buff stucco
                  new THREE.Color('#cfc0a4'), // Muted olive stone
                ]
              : [
                  new THREE.Color('#fcf4e4'), // Warm Catalan cream
                  new THREE.Color('#fbf8f2'), // Sunlit lime whitewash
                  new THREE.Color('#f2cf8d'), // Honey ochre
                  new THREE.Color('#edb58c'), // Warm apricot terracotta
                  new THREE.Color('#f0c6ba'), // Mediterranean blush rose
                  new THREE.Color('#f4df9e'), // Soft butter yellow
                  new THREE.Color('#e5ebdc'), // Pale coastal sage
                ]
  const roofPalette =
    bm === 'santorini-caldera'
      ? [
          new THREE.Color('#f6f8fc'),
          new THREE.Color('#eef3fa'),
          new THREE.Color('#1b64d4'),
          new THREE.Color('#d8e4f5'),
        ]
      : bm === 'amalfi-limestone'
        ? [
            new THREE.Color('#c96747'),
            new THREE.Color('#ba5a3c'),
            new THREE.Color('#d27a56'),
            new THREE.Color('#ae5036'),
          ]
        : bm === 'cappadocia-tuff'
          ? [
              new THREE.Color('#b88862'),
              new THREE.Color('#a67452'),
              new THREE.Color('#c79b74'),
              new THREE.Color('#8f6244'),
            ]
          : rs === 'normandy-coast' ||
    rs === 'flanders-pave' ||
    rs === 'loire-chateau' ||
    rs === 'bretagne-granite' ||
    rs === 'champagne-vineyard' ||
    rs === 'paris-boulevard' ||
    isCoolHighland
      ? [
          new THREE.Color('#5a626e'),
          new THREE.Color('#6c6861'),
          new THREE.Color('#9e644a'),
          new THREE.Color('#4b525c'),
        ]
      : isMountain
        ? [
            new THREE.Color('#b87c5d'),
            new THREE.Color('#aa6e52'),
            new THREE.Color('#c28a68'),
            new THREE.Color('#9c654b'),
          ]
        : [
            new THREE.Color('#ead2c0'),
            new THREE.Color('#dfbeaa'),
            new THREE.Color('#e8c7b2'),
            new THREE.Color('#d2ab95'),
          ]
  const shutterPalette =
    bm === 'santorini-caldera'
      ? [
          new THREE.Color('#1b64d4'),
          new THREE.Color('#2274e0'),
          new THREE.Color('#154ea8'),
          new THREE.Color('#3b86db'),
        ]
      : isMountain
    ? [
        new THREE.Color('#4b3d30'), // Weathered walnut timber
        new THREE.Color('#4b5c49'), // Mountain olive-sage
        new THREE.Color('#444d56'), // Slate iron grey
        new THREE.Color('#5a4738'), // Dark aged cedar
      ]
    : [
        new THREE.Color('#2e6e94'), // Cerulean blue
        new THREE.Color('#2d7a78'), // Coastal teal
        new THREE.Color('#4d805c'), // Olive sage green
        new THREE.Color('#8a5d3b'), // Warm natural cedar
      ]

  let houseCount = 0
  const streetCount = plan.streets.length + plan.plazas.length

  // 1. Cobblestone Village Streets, Stepped Alleys & Stone Plazas
  for (const st of plan.streets) {
    addVillageStreetMesh(data, st, stone)
  }
  for (const plaza of plan.plazas) {
    addVillagePlazaMesh(data, plaza, stone, solid)
  }

  // 2. Organized Attached Catalan Rowhouse Blocks & Waterfront Colonnades
  for (const hs of plan.houses) {
    const gy = data.groundHeight(hs.x, hs.z)
    if (gy < 0.85) continue
    addDetailedCatalanHouse(
      stucco,
      roof,
      stone,
      solid,
      hs.x,
      gy,
      hs.z,
      rs === 'paris-boulevard' ? Math.max(10.5, hs.w * 1.25) : hs.w,
      rs === 'paris-boulevard' ? Math.max(11.5, hs.h * 1.95) : hs.h,
      hs.d,
      hs.yaw,
      wallPalette[hs.wallColorIdx % wallPalette.length],
      roofPalette[hs.roofColorIdx % roofPalette.length],
      shutterPalette[hs.shutterColorIdx % shutterPalette.length],
      hs.hasChimney,
      hs.style,
      {
        attachedRow: hs.attachedRow,
        hasAwning: hs.hasAwning,
        hasFlowerBoxes: hs.hasFlowerBoxes,
        hasPergola: hs.hasPergola,
        mountainStyle: isMountain,
        parisHaussmann: rs === 'paris-boulevard',
      },
    )
    houseCount++
  }

  // 3. Coastal Olive-Terrace Farmhouses vs Mountain & Regional Landmarks
  if (data.id === 'montserrat-ghibli') {
    houseCount += addMontserratLandmarks(data, stone, cliff, stucco, roof, solid, rng)
  } else if (
    data.cliffFormations ||
    data.signatureLandmarks ||
    data.waterfalls ||
    data.masiaSpecs ||
    data.terraceWallSpecs ||
    (data.bridgeSpans && data.bridgeSpans.length > 0 && data.id !== 'costa-brava-ghibli')
  ) {
    addRegionalLandmarks(data, cliff, stone, stucco, roof, solid, group, opts.placement)
  }
  if (data.id === 'costa-brava-ghibli') {
    for (let i = 0; i < 6; i++) {
      const hx = -155 - i * 11 - rng() * 14
      const hz = -76 - i * 16 - rng() * 12
      const gy = data.groundHeight(hx, hz)
      if (gy > 2.0) {
        addDetailedCatalanHouse(
          stucco,
          roof,
          stone,
          solid,
          hx,
          gy,
          hz,
          7.2,
          4.4,
          5.6,
          0.38,
          wallPalette[i % wallPalette.length],
          roofPalette[0],
          shutterPalette[0],
          true,
          1,
        )
        houseCount++
      }
    }
    for (let t = 0; t < 8; t++) {
      const tx = -140 - t * 12
      const tz = -110 - t * 11
      const ty = data.groundHeight(tx, tz)
      stone.addBox(tx, ty + 0.35, tz, 46, 2.2, 0.65, 0.38, new THREE.Color('#dcd0ba'), 1)
    }
    // Olive-orchard dry-stone contour garden walls wrapping El Port de la Selva's upper slope
    for (let t = 0; t < 10; t++) {
      const wx = 5280 + t * 44
      const wz = data.coastZ(wx) - 122 - (t % 2) * 16
      if (data.nearestRoadDist(wx, wz) > 8.0) {
        const wy = data.groundHeight(wx, wz)
        stone.addBox(wx, wy + 0.25, wz, 28, 1.5, 0.55, 0.08, new THREE.Color('#dcd0ba'), 1)
      }
    }
  }

  // 4. Village Life Props: Waterfront Cafés, Market Stalls, Streetlamps, Benches, Laundry & Vehicles
  addCafeTerraces(data, plan.cafeSpots, solid, stone, rng)
  addMarketStalls(data, plan.marketStalls, solid, stone)
  addStreetLampsAndBenches(data, plan, solid)
  addLaundryAndBunting(plan.laundrySpans, solid, rng)
  const vehicles = new StaticMeshAcc()
  addParkedVehiclesAndHarborProps(vehicles, data, plan, solid, stone, rng)
  const parked = new THREE.Mesh(vehicles.toGeometry(), opts.solidMat)
  parked.userData.kind = 'traffic'
  parked.castShadow = parked.receiveShadow = true
  group.add(parked)

  // Waterfront stone quaywalls, Catalan churches & Far de Cap de Creus Lighthouse
  for (const v of data.villages) {
    if (v.waterfrontArc) {
      const a = v.waterfrontArc
      const dx = a.x1 - a.x0
      const dz = a.z1 - a.z0
      const span = Math.hypot(dx, dz)
      const yaw = Math.atan2(-dz, dx)
      stone.addBox((a.x0 + a.x1) * 0.5, 1.25, (a.z0 + a.z1) * 0.5, span, 3.2, 5.0, yaw, new THREE.Color('#e6dac5'), 1)
    }
    if (v.churchAt) {
      const [cx, cz] = v.churchAt
      const gy = data.groundHeight(cx, cz)
      if (gy > 0.5) {
        addDetailedCatalanHouse(stucco, roof, stone, solid, cx, gy, cz, 11.5, 8.2, 14.0, 0.22, wallPalette[0], roofPalette[1], shutterPalette[0], false, 0)
        stucco.addBox(cx + 4.4, gy + 7.5, cz - 4.8, 3.6, 15.0, 3.6, 0.22, wallPalette[1], 1)
        const pyr = new THREE.ConeGeometry(2.9, 4.2, 4)
        pyr.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI * 0.25 + 0.22))
        pyr.translate(cx + 4.4, gy + 17.0, cz - 4.8)
        roof.addGeo(pyr, new THREE.Matrix4(), roofPalette[0], 1)
        pyr.dispose()
      }
    }
    if (v.lighthouseAt) {
      const [lx, lz] = v.lighthouseAt
      const gy = data.groundHeight(lx, lz)
      addDetailedCatalanHouse(stucco, roof, stone, solid, lx - 8, gy, lz - 5, 11.5, 5.2, 8.8, 0.2, wallPalette[0], roofPalette[0], shutterPalette[0], true, 1)
      const tower = new THREE.CylinderGeometry(1.75, 2.25, 15.5, 14)
      tower.translate(lx, gy + 7.75, lz)
      stucco.addGeo(tower, new THREE.Matrix4(), new THREE.Color('#fbf7ef'), 1)
      tower.dispose()
      const lantern = new THREE.CylinderGeometry(1.4, 1.4, 2.4, 12)
      lantern.translate(lx, gy + 16.6, lz)
      solid.addGeo(lantern, new THREE.Matrix4(), new THREE.Color('#1f384e'), 1)
      lantern.dispose()
      const cap = new THREE.ConeGeometry(1.75, 1.8, 12)
      cap.translate(lx, gy + 18.6, lz)
      solid.addGeo(cap, new THREE.Matrix4(), new THREE.Color('#d24c38'), 1)
      cap.dispose()
    }
  }

  // Tour de France race banners, KM arches & striped/polka/yellow/green architectural gantries
  if (data.festiveBanners) {
    const tdfYellow = new THREE.Color('#f4ca28')
    const tdfGreen = new THREE.Color('#2d9d5b')
    const tdfPolka = new THREE.Color('#d83d3d')
    const bannerWhite = new THREE.Color('#faf6ec')
    const darkNavy = new THREE.Color('#263242')
    const mastSteel = new THREE.Color('#e2e7ed')
    const gateFracs = [0.005, 0.25, 0.55, 0.85, 0.992]
    for (let gi = 0; gi < gateFracs.length; gi++) {
      const f = gateFracs[gi]
      const pt = sampleTrackPoint(data, data.track.total * f)
      const ptB = sampleTrackPoint(data, Math.min(data.track.total, data.track.total * f + 6))
      const dx = ptB.x - pt.x
      const dz = ptB.z - pt.z
      const len = Math.hypot(dx, dz) || 1
      const rx = -dz / len
      const rz = dx / len
      const yaw = Math.atan2(-dz, dx) + Math.PI * 0.5
      const col = gi === 0 || gi === gateFracs.length - 1 ? tdfYellow : gi % 2 === 1 ? tdfGreen : tdfPolka
      // Open-truss steel Tour gantry masts cleanly outside road edges (+/- 5.4 m)
      for (const side of [-1, 1]) {
        const mx = pt.x + rx * side * 5.4
        const mz = pt.z + rz * side * 5.4
        solid.addBox(mx, pt.y + 0.32, mz, 0.56, 0.64, 0.56, yaw, darkNavy)
        solid.addBox(mx - rx * side * 0.18, pt.y + 3.25, mz - rz * side * 0.18, 0.12, 6.2, 0.12, yaw, mastSteel)
        solid.addBox(mx + rx * side * 0.18, pt.y + 3.25, mz + rz * side * 0.18, 0.12, 6.2, 0.12, yaw, mastSteel)
        for (let b = 0; b < 4; b++) {
          solid.addBox(mx, pt.y + 1.2 + b * 1.45, mz, 0.44, 0.08, 0.16, yaw, mastSteel)
        }
      }
      // Slender race arch truss span + vintage Tour cloth placard (spectators handled by life-builder articulated villagers!)
      solid.addBox(pt.x, pt.y + 6.45, pt.z, 11.4, 0.14, 0.38, yaw, mastSteel)
      solid.addBox(pt.x, pt.y + 5.75, pt.z, 11.1, 0.96, 0.26, yaw, col)
      solid.addBox(pt.x, pt.y + 5.75, pt.z, 4.4, 0.68, 0.32, yaw, bannerWhite)
      solid.addBox(pt.x, pt.y + 5.75, pt.z, 3.6, 0.28, 0.36, yaw, darkNavy)
      solid.addBox(pt.x - rx * 4.2, pt.y + 5.75, pt.z - rz * 4.2, 0.95, 0.98, 0.30, yaw, tdfPolka)
      solid.addBox(pt.x + rx * 4.2, pt.y + 5.75, pt.z + rz * 4.2, 0.95, 0.98, 0.30, yaw, tdfGreen)
    }
    // Slender dark-steel course rails along departure & finish corridors + French weathered kilometre bollards
    for (const sBand of [
      { s0: 14, s1: 118, step: 7.5 },
      { s0: Math.max(200, data.track.total - 90), s1: data.track.total - 14, step: 8.5 },
    ]) {
      for (let sB = sBand.s0; sB <= sBand.s1; sB += sBand.step) {
        const pt = sampleTrackPoint(data, sB)
        const ptB = sampleTrackPoint(data, Math.min(data.track.total, sB + 4))
        const dx = ptB.x - pt.x
        const dz = ptB.z - pt.z
        const yawB = Math.atan2(-dz, dx)
        const lenB = Math.hypot(dx, dz) || 1
        const rx = -dz / lenB
        const rz = dx / lenB
        const isYel = Math.round(sB / sBand.step) % 2 === 0
        for (const side of [-1, 1]) {
          const bx = pt.x + rx * side * 5.0
          const bz = pt.z + rz * side * 5.0
          solid.addBox(bx, pt.y + 0.44, bz, 3.2, 0.88, 0.08, yawB, mastSteel)
          solid.addBox(bx, pt.y + 0.50, bz, 2.9, 0.44, 0.11, yawB, isYel ? tdfYellow : bannerWhite)
          solid.addBox(bx - dx / lenB * 1.5, pt.y + 0.46, bz - dz / lenB * 1.5, 0.1, 0.92, 0.1, yawB, darkNavy)
        }
      }
    }
    for (let sKm = 180; sKm < data.track.total - 120; sKm += 280) {
      const pt = sampleTrackPoint(data, sKm)
      const ptB = sampleTrackPoint(data, Math.min(data.track.total, sKm + 4))
      const dx = ptB.x - pt.x
      const dz = ptB.z - pt.z
      const lenB = Math.hypot(dx, dz) || 1
      const rx = -dz / lenB
      const rz = dx / lenB
      const bx = pt.x + rx * 5.15
      const bz = pt.z + rz * 5.15
      const by = data.groundHeight(bx, bz)
      if (data.waterDepth(bx, bz) === 0 && Math.abs(by - pt.y) < 3.5) {
        const yawM = Math.atan2(-dz, dx)
        stone.addBox(bx, by + 0.34, bz, 0.46, 0.68, 0.28, yawM, bannerWhite, 1)
        solid.addBox(bx, by + 0.72, bz, 0.48, 0.18, 0.30, yawM, new THREE.Color('#c93a2b'))
      }
    }
  }

  // 2b. Regional 3D Roadside Agriculture & Rural Props (Vineyards, Provençal Bories, Golden Hay Bales & Fences)
  const regStyle = data.regionStyle ?? 'costa-brava'
  if (
    regStyle === 'champagne-vineyard' ||
    regStyle === 'burgundy-gold' ||
    regStyle === 'alsace-wine' ||
    regStyle === 'jura-vineyard'
  ) {
    const vineDark = new THREE.Color('#2c6626')
    const vineLeaf = regStyle === 'burgundy-gold' ? new THREE.Color('#5a7a2e') : new THREE.Color('#3e7b31')
    const postWood = new THREE.Color('#755436')
    for (let sM = 24; sM < Math.min(data.track.total - 40, 480); sM += 42) {
      const pt = sampleTrackPoint(data, sM)
      const ptB = sampleTrackPoint(data, Math.min(data.track.total, sM + 6))
      const dx = ptB.x - pt.x
      const dz = ptB.z - pt.z
      const len = Math.hypot(dx, dz) || 1
      const rx = -dz / len
      const rz = dx / len
      const yawV = Math.atan2(-dz, dx)
      for (const side of [-1, 1]) {
        for (let r = 0; r < 4; r++) {
          const dist = 14.5 + r * 3.8
          const vx = pt.x + rx * side * dist
          const vz = pt.z + rz * side * dist
          if (data.waterDepth(vx, vz) > 0 || data.nearestRoadDist(vx, vz) < 12.0) continue
          const vy = data.groundHeight(vx, vz)
          if (vy < 1.5 || Math.abs(vy - pt.y) > 8) continue
          solid.addBox(vx, vy + 0.34, vz, 8.5, 0.62, 0.52, yawV, r % 2 === 0 ? vineDark : vineLeaf)
          solid.addBox(vx, vy + 0.42, vz, 0.2, 0.85, 0.2, yawV, postWood)
        }
      }
    }
  } else if (regStyle === 'provence-lavender') {
    const stoneBor = new THREE.Color('#e3d7c0')
    for (const bs of [88, 225, 360]) {
      const pt = sampleTrackPoint(data, bs)
      const bx = pt.x + 28
      const bz = pt.z + 18
      if (data.waterDepth(bx, bz) === 0 && data.nearestRoadDist(bx, bz) > 14) {
        const by = data.groundHeight(bx, bz)
        const cyl = new THREE.CylinderGeometry(2.6, 3.0, 2.6, 10)
        cyl.translate(bx, by + 1.2, bz)
        stone.addGeo(cyl, new THREE.Matrix4(), stoneBor, 0.94)
        cyl.dispose()
        const cone = new THREE.ConeGeometry(2.8, 2.2, 10)
        cone.translate(bx, by + 3.5, bz)
        stone.addGeo(cone, new THREE.Matrix4(), stoneBor, 0.94)
        cone.dispose()
      }
    }
  } else if (
    regStyle === 'flanders-pave' ||
    regStyle === 'bretagne-granite' ||
    regStyle === 'languedoc-citadel' ||
    regStyle === 'auvergne-volcano' ||
    regStyle === 'normandy-coast'
  ) {
    const hayCol = new THREE.Color('#c89e46')
    const fenceCol = new THREE.Color('#7a593b')
    const baleGeo = new THREE.CylinderGeometry(1.05, 1.05, 1.35, 10)
    baleGeo.rotateZ(Math.PI * 0.5)
    for (let sM = 28; sM < Math.min(data.track.total - 40, 480); sM += 44) {
      const pt = sampleTrackPoint(data, sM)
      const ptB = sampleTrackPoint(data, Math.min(data.track.total, sM + 6))
      const dx = ptB.x - pt.x
      const dz = ptB.z - pt.z
      const len = Math.hypot(dx, dz) || 1
      const rx = -dz / len
      const rz = dx / len
      const yawF = Math.atan2(-dz, dx)
      for (const side of [-1, 1]) {
        const fx = pt.x + rx * side * 9.6
        const fz = pt.z + rz * side * 9.6
        if (data.waterDepth(fx, fz) === 0 && data.nearestRoadDist(fx, fz) > 8.2) {
          const fy = data.groundHeight(fx, fz)
          if (fy > 1.2 && Math.abs(fy - pt.y) < 4) {
            solid.addBox(fx, fy + 0.55, fz, 10, 0.14, 0.14, yawF, fenceCol)
            solid.addBox(fx, fy + 0.45, fz, 0.22, 0.9, 0.22, yawF, fenceCol)
          }
        }
        const bx = pt.x + rx * side * (16 + rng() * 14) + (rng() - 0.5) * 8
        const bz = pt.z + rz * side * (16 + rng() * 14) + (rng() - 0.5) * 8
        if (data.waterDepth(bx, bz) === 0 && data.nearestRoadDist(bx, bz) > 13.5) {
          const by = data.groundHeight(bx, bz)
          if (by > 1.2 && Math.abs(by - pt.y) < 7) {
            const baleYaw = rng() * Math.PI
            for (let k = 0; k < 2; k++) {
              const kx = bx + Math.cos(baleYaw) * k * 1.65
              const kz = bz - Math.sin(baleYaw) * k * 1.65
              const kby = data.groundHeight(kx, kz)
              if (data.waterDepth(kx, kz) === 0 && Math.abs(kby - by) < 1.2) {
                const bm = new THREE.Matrix4().compose(
                  new THREE.Vector3(kx, kby + 0.76, kz),
                  new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), baleYaw),
                  new THREE.Vector3(1, 1, 1),
                )
                solid.addGeo(baleGeo, bm, hayCol, 1)
              }
            }
          }
        }
      }
    }
    baleGeo.dispose()
  }

  // 3. Packed Turquoise Yacht Marinas & Sailboats (Coastal worlds + lakes with water)
  let boatCount = 0
  if (data.worldKind !== 'mountain' || data.waterStyle === 'lake') {
    const boatStripes = [
      new THREE.Color('#27558c'),
      new THREE.Color('#d15942'),
      new THREE.Color('#2c7a74'),
      new THREE.Color('#d88a32'),
    ]

    if (data.id === 'costa-brava-ghibli') {
      stone.addBox(-36, 0.45, 2, 24, 2.0, 4.2, -0.22, new THREE.Color('#dfd3bf'), 1)
    }

    for (const m of data.marinas) {
      for (let i = 0; i < m.breakwaterPts.length - 1; i++) {
        const [ax, az] = m.breakwaterPts[i]
        const [bx, bz] = m.breakwaterPts[i + 1]
        const segL = Math.hypot(bx - ax, bz - az)
        const yaw = Math.atan2(-(bz - az), bx - ax)
        stone.addBox((ax + bx) * 0.5, 0.45, (az + bz) * 0.5, segL + 1.8, 3.6, 5.4, yaw, new THREE.Color('#e4d8c2'), 1)
      }
      const bTower = new THREE.CylinderGeometry(1.05, 1.35, 6.8, 12)
      bTower.translate(m.beaconX, 3.4, m.beaconZ)
      stucco.addGeo(bTower, new THREE.Matrix4(), new THREE.Color('#f8f4ea'), 1)
      bTower.dispose()
      const bTop = new THREE.CylinderGeometry(0.82, 0.82, 1.2, 10)
      bTop.translate(m.beaconX, 7.3, m.beaconZ)
      solid.addGeo(bTop, new THREE.Matrix4(), new THREE.Color('#d15442'), 1)
      bTop.dispose()

      for (const p of m.pontoons) {
        const dx = p.x1 - p.x0
        const dz = p.z1 - p.z0
        const pLen = Math.hypot(dx, dz)
        const yaw = Math.atan2(-dz, dx)
        const nx = -dz / (pLen || 1)
        const nz = dx / (pLen || 1)
        solid.addBox((p.x0 + p.x1) * 0.5, 0.35, (p.z0 + p.z1) * 0.5, pLen, 0.42, 2.2, yaw, new THREE.Color('#be9262'))

        for (let s = 0; s < p.slips; s++) {
          const u = (s + 0.5) / p.slips
          const sx = p.x0 + dx * u
          const sz = p.z0 + dz * u
          for (const side of [-1, 1]) {
            if (rng() < 0.14) continue
            const bx = sx + nx * side * 4.2
            const bz = sz + nz * side * 4.2
            const bYaw = Math.atan2(-nz * side, nx * side) + (rng() - 0.5) * 0.08
            const bLen = 5.8 + rng() * 3.4
            addBoat(
              solid,
              bx,
              bz,
              bYaw,
              bLen,
              2.05 + rng() * 0.6,
              boatStripes[Math.floor(rng() * boatStripes.length)],
              rng() < 0.8 ? 7.6 + rng() * 4.2 : 0,
              false,
            )
            boatCount++
          }
        }
      }
    }

    if (data.id === 'costa-brava-ghibli') {
      addBoat(solid, -28, 12, 0.35, 6.8, 2.3, boatStripes[0], 0, false)
      addBoat(solid, -14, 18, -0.2, 6.2, 2.1, boatStripes[1], 8.2, false)
      boatCount += 2
    }

    const openSeaBoats: Array<[number, number, number]> =
      data.id === 'costa-brava-ghibli'
        ? [
            [135, data.coastZ(135) + 125, 0.25],
            [290, data.coastZ(290) + 185, -0.4],
            [520, data.coastZ(520) + 230, 0.6],
            [820, data.coastZ(820) + 260, -0.25],
            [1650, data.coastZ(1650) + 210, 0.45],
            [3250, data.coastZ(3250) + 240, -0.35],
            [5750, data.coastZ(5750) + 220, 0.2],
            [6200, data.coastZ(6200) + 275, -0.5],
            [8600, data.coastZ(8600) + 280, 0.3],
            [11550, data.coastZ(11550) + 260, -0.25],
          ]
        : data.waterStyle === 'lake' && data.minimapLines.lakes.length > 0
          ? (() => {
              const poly = data.minimapLines.lakes[0]
              let cx = 0
              let cz = 0
              for (const [px, pz] of poly) {
                cx += px
                cz += pz
              }
              cx /= poly.length || 1
              cz /= poly.length || 1
              const lakeBoats: Array<[number, number, number]> = []
              for (let k = 0; k < 14; k++) {
                const pIdx = Math.floor((k / 14) * poly.length) % poly.length
                const f = 0.25 + (k % 3) * 0.22
                const bx = cx + (poly[pIdx][0] - cx) * f
                const bz = cz + (poly[pIdx][1] - cz) * f
                if (data.waterDepth(bx, bz) > 1.0) {
                  lakeBoats.push([bx, bz, (k * 0.7) % Math.PI])
                }
              }
              return lakeBoats
            })()
          : [0.02, 0.05, 0.09, 0.14, 0.20, 0.28, 0.36, 0.45, 0.56, 0.66, 0.76, 0.85, 0.92]
              .map((frac, idx): [number, number, number] | null => {
                const pt = sampleTrackPoint(data, data.track.total * frac)
                const bx = pt.x + (idx % 2 === 0 ? 45 : -35)
                const bz = data.coastZ(bx) + 85 + (idx % 4) * 42
                return data.waterDepth(bx, bz) > 1.2 ? [bx, bz, idx % 2 === 0 ? 0.35 : -0.3] : null
              })
              .filter((b): b is [number, number, number] => b !== null)
    for (const [bx, bz, yaw] of openSeaBoats) {
      addBoat(solid, bx, bz, yaw, 9.2 + rng() * 3.2, 2.8, boatStripes[Math.floor(rng() * boatStripes.length)], 11.5 + rng() * 3, true)
      boatCount++
    }
  }

  const stoneGeo = stone.toGeometry()
  const cliffGeo = cliff.toGeometry()
  const stuccoGeo = stucco.toGeometry()
  const roofGeo = roof.toGeometry()
  const solidGeo = solid.toGeometry()

  const roadMesh = new THREE.Mesh(roadGeo, opts.roadMat)
  roadMesh.receiveShadow = true
  roadMesh.castShadow = false

  const stoneMesh = new THREE.Mesh(stoneGeo, opts.stoneMat)
  stoneMesh.castShadow = true
  stoneMesh.receiveShadow = true

  const cliffMesh = new THREE.Mesh(cliffGeo, opts.cliffMat)
  cliffMesh.castShadow = true
  cliffMesh.receiveShadow = true

  const stuccoMesh = new THREE.Mesh(stuccoGeo, opts.stuccoMat)
  stuccoMesh.castShadow = true
  stuccoMesh.receiveShadow = true

  const roofMesh = new THREE.Mesh(roofGeo, opts.roofMat)
  roofMesh.castShadow = true
  roofMesh.receiveShadow = true

  const solidMesh = new THREE.Mesh(solidGeo, opts.solidMat)
  solidMesh.castShadow = true
  solidMesh.receiveShadow = true

  group.add(roadMesh, stoneMesh, cliffMesh, stuccoMesh, roofMesh, solidMesh)

  return {
    group,
    houseCount,
    boatCount,
    streetCount,
    dispose: () => {
      roadGeo.dispose()
      stoneGeo.dispose()
      cliffGeo.dispose()
      stuccoGeo.dispose()
      roofGeo.dispose()
      parked.geometry.dispose()
      solidGeo.dispose()
    },
  }
}
