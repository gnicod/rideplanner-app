import * as THREE from 'three'
import type { AtelierWorldData } from '../types'
import type { StaticMeshAcc } from './mesh-acc'

export type FormationKind = 'fortress' | 'gorra' | 'agulla' | 'thumb'

export interface MassifSpec {
  x: number
  z: number
  rx: number
  rz: number
  botY: number
  topY: number
  yaw: number
  leanX: number
  leanZ: number
  kind: FormationKind
  phase: number
  ribFreq: number
  steps: number
  tint: THREE.Color
}

/** Deterministic [0, 1) hash for conglomerate facet jitter. */
function rockHash(a: number, b: number, c: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453123
  return s - Math.floor(s)
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0 || 1)))
  return t * t * (3 - 2 * t)
}

/**
 * Asymmetric warped conglomerate buttress silhouette with organic multi-scale lobes
 * and 2–3 deep V-cleft gullies (zero repetitive fence-post sine flutes).
 */
function radialFlute(theta: number, phase: number, _ribFreq: number, kind: FormationKind): number {
  const lobeAmp = kind === 'fortress' ? 1.0 : kind === 'gorra' ? 0.86 : 0.78
  const macro =
    0.10 * Math.cos(theta + phase) +
    0.085 * Math.sin(theta * 2.0 - phase * 1.3) +
    0.055 * Math.cos(theta * 3.0 + phase * 0.7)
  const midLobe =
    0.042 * Math.sin(theta * 4.0 + phase * 1.9 + 0.6 * Math.cos(theta * 2.0 - phase)) +
    0.028 * Math.cos(theta * 5.0 - phase * 1.1)

  let cleft = 0
  const cleftCount = kind === 'fortress' ? 3 : 2
  for (let k = 0; k < cleftCount; k++) {
    const ca = phase * 1.53 + k * ((Math.PI * 2) / cleftCount) * 0.87 + (k % 2 === 0 ? 0.24 : -0.18)
    const d = Math.abs(Math.atan2(Math.sin(theta - ca), Math.cos(theta - ca)))
    const width = kind === 'fortress' ? 0.085 : 0.068
    cleft += Math.exp(-(d * d) / width) * (kind === 'fortress' ? 0.22 : 0.16)
  }

  return Math.max(0.58, Math.min(1.22, 1.0 + (macro + midLobe) * lobeAmp - cleft))
}

/**
 * Generates an explicit watertight 360-degree terraced conglomerate formation:
 * - Zero open curtain edges or diagonal triangle wings
 * - Gentle 1.32x diagonal talus skirt rooted -42 m under terrain
 * - Stepped horizontal bedding tiers (feixes) & sculpted multi-humped crown
 * - 52% flat / 48% smooth face-creased normals preserving rock planes without harsh stripes
 */
export function buildMassifFormationGeo(spec: MassifSpec): THREE.BufferGeometry {
  const segs = spec.kind === 'fortress' ? 64 : spec.kind === 'gorra' ? 52 : 44
  const totalH = Math.max(34, spec.topY - spec.botY)

  interface Ring {
    t: number
    rScale: number
    undulate: number
    shadeMul: number
    shiftRatio: number
  }
  const rings: Ring[] = []
  const crownStart =
    spec.kind === 'fortress' ? 0.85 : spec.kind === 'gorra' ? 0.74 : spec.kind === 'thumb' ? 0.50 : 0.68
  const tiers = Math.max(6, spec.steps)

  // Anchored flared talus skirt dipping gently into forested slopes
  rings.push({
    t: 0.0,
    rScale: spec.kind === 'fortress' ? 1.24 : 1.22,
    undulate: 0.0,
    shadeMul: 0.78,
    shiftRatio: 0.0,
  })

  for (let i = 0; i < tiers; i++) {
    const t0 = 0.05 + (i / tiers) * (crownStart - 0.05)
    const t1 = 0.05 + ((i + 0.82) / tiers) * (crownStart - 0.05)
    const shelf = 1.06 - i * (spec.kind === 'fortress' ? 0.025 : spec.kind === 'thumb' ? 0.058 : 0.042)
    rings.push({
      t: t0,
      rScale: shelf * (i % 2 === 0 ? 1.032 : 1.012),
      undulate: i === 0 ? 0.35 : 1.0,
      shadeMul: 0.86 + t0 * 0.14,
      shiftRatio: t0,
    })
    rings.push({
      t: t1,
      rScale: shelf * (i % 2 === 0 ? 0.968 : 0.985),
      undulate: 1.0,
      shadeMul: 0.90 + t1 * 0.13,
      shiftRatio: t1,
    })
  }

  if (spec.kind === 'fortress') {
    const topShoulder = Math.max(0.76, 1.02 - tiers * 0.022)
    rings.push({ t: 0.92, rScale: topShoulder * 0.94, undulate: 1.0, shadeMul: 1.03, shiftRatio: 0.92 })
    rings.push({ t: 0.97, rScale: topShoulder * 0.78, undulate: 0.7, shadeMul: 1.04, shiftRatio: 0.97 })
    rings.push({ t: 1.0, rScale: topShoulder * 0.54, undulate: 0.35, shadeMul: 1.05, shiftRatio: 1.0 })
  } else if (spec.kind === 'gorra') {
    const baseDome = 0.86
    for (let k = 0; k <= 5; k++) {
      const u = k / 5
      const phi = u * (Math.PI * 0.42)
      const rDome = baseDome * Math.pow(Math.cos(phi), 0.62)
      const yT = crownStart + Math.sin(phi) * (1.0 - crownStart) * 1.0
      rings.push({
        t: Math.min(1.0, yT),
        rScale: Math.max(0.32, rDome),
        undulate: 0.65,
        shadeMul: 0.98 + u * 0.06,
        shiftRatio: yT,
      })
    }
  } else if (spec.kind === 'thumb') {
    // Weathered crooked Cavall Bernat: waist notch at t=0.65 -> bulbous knuckle t=0.82 -> blunt rounded crown
    rings.push({ t: 0.58, rScale: 0.56, undulate: 0.75, shadeMul: 0.97, shiftRatio: 0.58 })
    rings.push({ t: 0.65, rScale: 0.46, undulate: 0.70, shadeMul: 0.95, shiftRatio: 0.68 })
    rings.push({ t: 0.82, rScale: 0.54, undulate: 0.75, shadeMul: 1.02, shiftRatio: 0.84 })
    rings.push({ t: 0.93, rScale: 0.45, undulate: 0.50, shadeMul: 1.04, shiftRatio: 0.95 })
    rings.push({ t: 1.0, rScale: 0.36, undulate: 0.25, shadeMul: 1.05, shiftRatio: 1.0 })
  } else {
    // Weathered asymmetric sawtooth conglomerate fin with rounded sandstone crown
    rings.push({ t: 0.77, rScale: 0.68, undulate: 0.7, shadeMul: 1.0, shiftRatio: 0.77 })
    rings.push({ t: 0.88, rScale: 0.54, undulate: 0.75, shadeMul: 1.02, shiftRatio: 0.88 })
    rings.push({ t: 0.96, rScale: 0.42, undulate: 0.55, shadeMul: 1.04, shiftRatio: 0.96 })
    rings.push({ t: 1.0, rScale: 0.32, undulate: 0.3, shadeMul: 1.05, shiftRatio: 1.0 })
  }

  const numRings = rings.length
  const cols = segs + 1
  const positions: number[] = []
  const uvs: number[] = []
  const ringShade: number[] = []
  const fluteVals: number[] = []
  const cosY = Math.cos(spec.yaw)
  const sinY = Math.sin(spec.yaw)

  for (let r = 0; r < numRings; r++) {
    const ring = rings[r]
    const baseY = spec.botY + ring.t * totalH

    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI * 2
      const flute = radialFlute(a, spec.phase, spec.ribFreq, spec.kind)
      const sWrap = s === segs ? 0 : s
      const microR = 0.97 + rockHash(sWrap, r, spec.phase) * 0.06
      const rMul = ring.rScale * flute * microR

      const lx = Math.cos(a) * spec.rx * rMul
      const lz = Math.sin(a) * spec.rz * rMul
      const wx = spec.x + (lx * cosY - lz * sinY) + spec.leanX * ring.shiftRatio
      const wz = spec.z + (lx * sinY + lz * cosY) + spec.leanZ * ring.shiftRatio

      const humpAmp = spec.kind === 'fortress' ? 0.036 : 0.032
      const rimWave =
        (Math.cos(a * 2.0 + spec.phase) * humpAmp +
          Math.sin(a * 3.0 - spec.phase) * (humpAmp * 0.65) +
          Math.sin(a + spec.phase * 1.1) * 0.042 +
          (rockHash(sWrap, r, spec.phase * 1.7) - 0.5) * 0.032) *
        totalH *
        ring.undulate *
        smoothstep(0.08, 0.92, ring.t)

      positions.push(wx, baseY + rimWave, wz)
      uvs.push(s / segs, ring.t)
      ringShade.push(ring.shadeMul)
      fluteVals.push(flute)
    }
  }

  const topRing = rings[numRings - 1]
  const capRise = spec.kind === 'fortress' ? 0.6 : spec.kind === 'gorra' ? Math.min(5.0, spec.rx * 0.05) : 3.0
  const capIdx = positions.length / 3
  positions.push(
    spec.x + spec.leanX * topRing.shiftRatio,
    spec.botY + totalH + capRise,
    spec.z + spec.leanZ * topRing.shiftRatio,
  )
  uvs.push(0.5, 1)
  ringShade.push(1.05)
  fluteVals.push(1.05)

  const indices: number[] = []
  for (let r = 0; r < numRings - 1; r++) {
    const row0 = r * cols
    const row1 = (r + 1) * cols
    for (let s = 0; s < segs; s++) {
      const a = row0 + s
      const b = row0 + s + 1
      const c = row1 + s
      const d = row1 + s + 1
      indices.push(a, c, b, b, c, d)
    }
  }
  const topRow = (numRings - 1) * cols
  for (let s = 0; s < segs; s++) {
    indices.push(topRow + s, capIdx, topRow + s + 1)
  }

  const indexed = new THREE.BufferGeometry()
  indexed.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  indexed.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  indexed.setIndex(indices)
  indexed.computeVertexNormals()

  const nonIdx = indexed.toNonIndexed()
  const posAttr = nonIdx.getAttribute('position')
  const smoothNAttr = nonIdx.getAttribute('normal')
  const vCount = posAttr.count
  const finalNormals = new Float32Array(vCount * 3)
  const colors = new Float32Array(vCount * 3)

  const pA = new THREE.Vector3()
  const pB = new THREE.Vector3()
  const pC = new THREE.Vector3()
  const ab = new THREE.Vector3()
  const ac = new THREE.Vector3()
  const fN = new THREE.Vector3()
  const sN = new THREE.Vector3()

  for (let tri = 0; tri < vCount; tri += 3) {
    pA.fromBufferAttribute(posAttr, tri)
    pB.fromBufferAttribute(posAttr, tri + 1)
    pC.fromBufferAttribute(posAttr, tri + 2)
    ab.subVectors(pB, pA)
    ac.subVectors(pC, pA)
    fN.crossVectors(ab, ac).normalize()

    for (let k = 0; k < 3; k++) {
      const vi = tri + k
      sN.fromBufferAttribute(smoothNAttr, vi).normalize()
      const nx = fN.x * 0.62 + sN.x * 0.38
      const ny = fN.y * 0.62 + sN.y * 0.38
      const nz = fN.z * 0.62 + sN.z * 0.38
      const nLen = Math.hypot(nx, ny, nz) || 1
      finalNormals[vi * 3] = nx / nLen
      finalNormals[vi * 3 + 1] = ny / nLen
      finalNormals[vi * 3 + 2] = nz / nLen

      const oi = indices[vi]
      const flute = fluteVals[oi] ?? 1.0
      const creviceAO = 0.72 + 0.28 * smoothstep(0.66, 1.04, flute)
      const ledgeAO = 0.78 + 0.22 * smoothstep(-0.22, 0.34, fN.y)
      const shade = (ringShade[oi] ?? 1.0) * creviceAO * ledgeAO
      colors[vi * 3] = Math.min(1.0, spec.tint.r * shade)
      colors[vi * 3 + 1] = Math.min(1.0, spec.tint.g * shade)
      colors[vi * 3 + 2] = Math.min(1.0, spec.tint.b * shade)
    }
  }

  indexed.dispose()
  nonIdx.setAttribute('normal', new THREE.BufferAttribute(finalNormals, 3))
  nonIdx.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return nonIdx
}

/** Copies sculpted non-indexed geometry into StaticMeshAcc preserving vertex tints. */
export function appendRockGeo(geo: THREE.BufferGeometry, acc: StaticMeshAcc): void {
  const pa = geo.getAttribute('position').array
  const na = geo.getAttribute('normal').array
  const ua = geo.getAttribute('uv').array
  const ca = geo.getAttribute('color').array
  const vCount = pa.length / 3
  const base = acc.pos.length / 3
  for (let i = 0; i < vCount; i++) {
    acc.pos.push(pa[i * 3], pa[i * 3 + 1], pa[i * 3 + 2])
    acc.norm.push(na[i * 3], na[i * 3 + 1], na[i * 3 + 2])
    acc.uv.push(ua[i * 2], ua[i * 2 + 1])
    acc.col.push(ca[i * 3], ca[i * 3 + 1], ca[i * 3 + 2])
    acc.idx.push(base + i)
  }
  geo.dispose()
}

/**
 * Watertight 360-degree fused Catalan conglomerate massif builder:
 * Overlapping wide sculpted fortress blocks (zero open ribbon wings, zero arch gaps)
 * crowned with iconic Sant Jeroni / Gorra Frigia boulders, leaning Cavall Bernat, and
 * cascading Les Agulles needles matching `montserrat_ghibli_background_1796944000640.jpg`.
 */
export function addAuthenticMontserratMassif(
  data: AtelierWorldData,
  cliff: StaticMeshAcc,
  rng: () => number,
): void {
  const track = data.track
  const roadXs: number[] = []
  const roadZs: number[] = []
  for (let i = 0; i < track.x.length; i++) {
    roadXs.push(track.x[i])
    roadZs.push(track.z[i])
  }
  const monX = data.monasteryAt?.x ?? -1305
  const monZ = data.monasteryAt?.z ?? -220

  const minRoadDist = (px: number, pz: number): number => {
    let minD2 = Infinity
    for (let i = 0; i < roadXs.length; i++) {
      const dx = px - roadXs[i]
      const dz = pz - roadZs[i]
      const d2 = dx * dx + dz * dz
      if (d2 < minD2) minD2 = d2
    }
    return Math.sqrt(minD2)
  }

  const PALETTE = [
    new THREE.Color('#f2d6be'),
    new THREE.Color('#ead0b9'),
    new THREE.Color('#dcd4dc'),
    new THREE.Color('#f0cbb2'),
  ]
  const pickTint = (idx?: number): THREE.Color => {
    const i = idx !== undefined ? idx : Math.floor(rng() * PALETTE.length)
    return PALETTE[i % PALETTE.length].clone().offsetHSL((rng() - 0.5) * 0.012, (rng() - 0.5) * 0.02, (rng() - 0.5) * 0.04)
  }

  const pushFormation = (raw: MassifSpec): void => {
    const dRoad = minRoadDist(raw.x, raw.z)
    let rx = raw.rx
    let rz = raw.rz
    let topY = raw.topY
    const maxAllow = (dRoad - 26) / 1.28
    const rMax = Math.max(rx, rz)
    if (maxAllow < 20) return
    const gCenter = data.groundHeight(raw.x, raw.z)
    if (rMax > maxAllow) {
      const s = maxAllow / rMax
      rx *= s
      rz *= s
      if (raw.kind === 'fortress' && s < 0.75) {
        topY = gCenter + (raw.topY - gCenter) * Math.max(0.62, s)
      }
    }
    if (raw.kind === 'fortress' && topY < gCenter + 55) return
    const minPerimY = Math.min(
      gCenter,
      data.groundHeight(raw.x - rx * 1.18, raw.z),
      data.groundHeight(raw.x + rx * 1.18, raw.z),
      data.groundHeight(raw.x, raw.z - rz * 1.18),
      data.groundHeight(raw.x, raw.z + rz * 1.18),
    )
    const botY = Math.min(raw.botY, minPerimY - 48)
    if (topY <= botY + 38) return
    appendRockGeo(buildMassifFormationGeo({ ...raw, rx, rz, botY, topY }), cliff)
  }

  // -------------------------------------------------------------------------
  // ZONE 1: Stepped Far-Left Framing Gorge Escarpment (gorra-crowned ridges sloping down toward river)
  // -------------------------------------------------------------------------
  const zone1Ridges: Array<[number, number, number, number, number, number, number]> = [
    [-485, 315, 84, 70, 235, -0.32, -14],
    [-575, 400, 92, 74, 275, -0.24, -15],
    [-640, 445, 86, 68, 260, -0.35, -16],
    [-770, 565, 96, 76, 330, -0.22, -18],
    [-925, 675, 102, 82, 415, 0.16, -20],
    [-1135, 505, 82, 68, 480, -0.30, -14],
    [-1195, 645, 88, 72, 515, 0.22, -16],
  ]
  for (let i = 0; i < zone1Ridges.length; i++) {
    const [x, z, rx, rz, topY, yaw, leanX] = zone1Ridges[i]
    pushFormation({
      x,
      z,
      rx,
      rz,
      botY: data.groundHeight(x, z) - 48,
      topY,
      yaw,
      leanX,
      leanZ: 0,
      kind: 'gorra',
      phase: 1.4 + i * 1.47,
      ribFreq: 5 + (i % 2),
      steps: 7,
      tint: pickTint(i),
    })
  }

  // -------------------------------------------------------------------------
  // ZONE 2: Continuous Fused Cingle del Monestir Sheer Rock Wall (directly below abbey terrace)
  // -------------------------------------------------------------------------
  // Lowered Zone 2 cliff pedestal & jagged foothill outcrops beneath Monestir terrace (breaks horizontal rock-forest line)
  const zone2Walls: Array<[number, number, number, number, number, number]> = [
    [-1240, -565, 80, 86, 485, 0.28],
    [-1226, -455, 78, 86, 518, -0.26],
    [-1230, -345, 76, 86, 538, 0.16],
    [-1218, -245, 74, 88, 546, -0.14],
    [-1212, -145, 74, 86, 540, 0.12],
    [-1210, -35, 76, 86, 515, -0.18],
    [-1208, 85, 78, 86, 478, 0.22],
    [-1206, 210, 80, 86, 458, -0.12],
    [-1158, 195, 74, 82, 455, -0.18],
    [-1214, -55, 76, 84, 524, 0.08],
    [-1226, -295, 74, 84, 544, -0.09],
    [-1120, -280, 74, 76, 435, 0.24],
    [-1100, -110, 76, 78, 410, -0.18],
    [-1135, 110, 72, 74, 395, 0.14],
  ]
  for (let i = 0; i < zone2Walls.length; i++) {
    const [x, z, rx, rz, topY, yaw] = zone2Walls[i]
    pushFormation({
      x,
      z,
      rx,
      rz,
      botY: data.groundHeight(x, z) - 48,
      topY,
      yaw,
      leanX: 0,
      leanZ: 0,
      kind: 'fortress',
      phase: 3.1 + i * 1.42,
      ribFreq: 5 + (i % 2),
      steps: 7,
      tint: pickTint(i + 1),
    })
  }

  // -------------------------------------------------------------------------
  // ZONE 3: Broad Monumental Sant Jeroni Fortress Behind Monestir (proportioned so Monestir commands center stage)
  // -------------------------------------------------------------------------
  const zone3Walls: Array<[number, number, number, number, number, number]> = [
    [-1680, 260, 225, 170, 765, -0.42],
    [-1740, 20, 250, 190, 795, 0.18],
    [-1790, -210, 260, 195, 815, 0.35],
    [-1760, -450, 235, 175, 785, -0.24],
    [-1680, -610, 225, 165, 765, 0.28],
    // Broad interior Sant Jeroni plateau fortress
    [-2050, -80, 270, 205, 845, -0.15],
    [-2020, -340, 255, 192, 825, 0.32],
    [-1980, 220, 245, 182, 805, -0.30],
    [-1860, 440, 225, 168, 770, 0.25],
  ]
  for (let i = 0; i < zone3Walls.length; i++) {
    const [x, z, rx, rz, topY, yaw] = zone3Walls[i]
    pushFormation({
      x,
      z,
      rx,
      rz,
      botY: data.groundHeight(x, z) - 48,
      topY,
      yaw,
      leanX: 0,
      leanZ: 0,
      kind: 'fortress',
      phase: 5.2 + i * 1.29,
      ribFreq: 6,
      steps: 8,
      tint: pickTint(i),
    })
  }

  // Broad flat-shouldered conglomerate crowns fused seamlessly atop Zone 3
  const crownGorra: Array<[number, number, number, number]> = [
    [-1750, -45, 128, 865],
    [-1820, -265, 124, 855],
    [-1710, 175, 118, 825],
    [-2040, -110, 140, 895],
    [-1980, -330, 126, 870],
    [-1960, 165, 120, 840],
  ]
  for (let i = 0; i < crownGorra.length; i++) {
    const [x, z, r, topY] = crownGorra[i]
    pushFormation({
      x,
      z,
      rx: r,
      rz: r * 0.84,
      botY: data.groundHeight(x, z) - 48,
      topY,
      yaw: (rng() - 0.5) * Math.PI,
      leanX: (rng() - 0.5) * 4,
      leanZ: (rng() - 0.5) * 4,
      kind: 'gorra',
      phase: 7.4 + i * 1.37,
      ribFreq: 6,
      steps: 6,
      tint: pickTint(i),
    })
  }

  // -------------------------------------------------------------------------
  // ZONE 4: Continuous Saddle Bridge + Leaning Cavall Bernat + Gap-Free Stepped Les Agulles
  // -------------------------------------------------------------------------
  pushFormation({
    x: -1620,
    z: -760,
    rx: 140,
    rz: 105,
    botY: data.groundHeight(-1620, -760) - 48,
    topY: 735,
    yaw: 0.35,
    leanX: 0,
    leanZ: 0,
    kind: 'fortress',
    phase: 8.1,
    ribFreq: 7,
    steps: 6,
    tint: pickTint(1),
  })
  pushFormation({
    x: -1595,
    z: -900,
    rx: 138,
    rz: 102,
    botY: data.groundHeight(-1595, -900) - 48,
    topY: 755,
    yaw: -0.18,
    leanX: 0,
    leanZ: 0,
    kind: 'fortress',
    phase: 8.45,
    ribFreq: 7,
    steps: 6,
    tint: pickTint(2),
  })
  // Hero Cavall Bernat plinth + weathered crooked thumb monolith (855 m)
  pushFormation({
    x: -1580,
    z: -985,
    rx: 138,
    rz: 108,
    botY: data.groundHeight(-1580, -985) - 48,
    topY: 740,
    yaw: 0.22,
    leanX: 0,
    leanZ: 0,
    kind: 'fortress',
    phase: 8.8,
    ribFreq: 6,
    steps: 6,
    tint: pickTint(0),
  })
  pushFormation({
    x: -1580,
    z: -985,
    rx: 56,
    rz: 46,
    botY: data.groundHeight(-1580, -985) - 48,
    topY: 855,
    yaw: 0.28,
    leanX: 26,
    leanZ: -16,
    kind: 'thumb',
    phase: 6.4,
    ribFreq: 5,
    steps: 7,
    tint: pickTint(0),
  })

  // Broad continuous mountain shoulders closing perspective sky gap behind Leg 4 (>= 150 m north of track)
  const backShoulders: Array<[number, number, number, number, number, number]> = [
    [-1810, -1425, 145, 115, 735, 0.24],
    [-1920, -1540, 150, 120, 710, -0.20],
  ]
  for (let i = 0; i < backShoulders.length; i++) {
    const [x, z, rx, rz, topY, yaw] = backShoulders[i]
    pushFormation({
      x,
      z,
      rx,
      rz,
      botY: data.groundHeight(x, z) - 48,
      topY,
      yaw,
      leanX: 0,
      leanZ: 0,
      kind: 'fortress',
      phase: 8.95 + i * 1.1,
      ribFreq: 6,
      steps: 6,
      tint: pickTint(i + 2),
    })
  }

  // Broad fused stepped fortress shoulders & Cavall-Agulles saddle wall (z < -1140, continuous serrated cliff wall)
  const agullesBases: Array<[number, number, number, number, number, number]> = [
    [-1615, -1140, 145, 118, 735, 0.22],
    [-1625, -1295, 152, 122, 745, -0.18],
    [-1610, -1435, 165, 130, 765, 0.35],
    [-1545, -1560, 165, 128, 725, -0.25],
    [-1475, -1690, 158, 124, 680, 0.18],
    [-1410, -1820, 155, 120, 620, -0.32],
  ]
  for (let i = 0; i < agullesBases.length; i++) {
    const [x, z, rx, rz, topY, yaw] = agullesBases[i]
    pushFormation({
      x,
      z,
      rx,
      rz,
      botY: data.groundHeight(x, z) - 48,
      topY,
      yaw,
      leanX: 0,
      leanZ: 0,
      kind: 'fortress',
      phase: 9.2 + i * 1.48,
      ribFreq: 6,
      steps: 6,
      tint: pickTint(i),
    })
  }

  // 6 overlapping broader asymmetric sawtooth Les Agulles peaks cascading down right skyline
  const agullesSpires: Array<[number, number, number, number, FormationKind]> = [
    [-1610, -1430, 92, 815, 'gorra'],
    [-1565, -1505, 84, 790, 'agulla'],
    [-1515, -1585, 88, 760, 'gorra'],
    [-1468, -1665, 82, 720, 'agulla'],
    [-1425, -1745, 80, 675, 'gorra'],
    [-1385, -1825, 74, 620, 'gorra'],
  ]
  for (let i = 0; i < agullesSpires.length; i++) {
    const [x, z, rBase, topY, kind] = agullesSpires[i]
    pushFormation({
      x,
      z,
      rx: rBase,
      rz: rBase * 0.86,
      botY: data.groundHeight(x, z) - 48,
      topY,
      yaw: (rng() - 0.5) * Math.PI,
      leanX: kind === 'agulla' ? (rng() - 0.5) * 10 : 0,
      leanZ: kind === 'agulla' ? (rng() - 0.5) * 10 : 0,
      kind,
      phase: 11.4 + i * 1.19,
      ribFreq: 6,
      steps: 6,
      tint: pickTint(i),
    })
  }
  void monX
  void monZ
}
