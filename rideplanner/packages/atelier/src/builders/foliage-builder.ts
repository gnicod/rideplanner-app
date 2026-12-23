import * as THREE from 'three'
import type { AtelierStyleMode, AtelierWorldData } from '../types'
import { buildDioramaFoliageGroup, type DioramaTreePlacement } from './diorama-foliage-builder'
import type { VillagePlan } from './village-layout'

interface FoliageOptions {
  mobile: boolean
  villagePlan: VillagePlan
  canopyMat: THREE.ShaderMaterial
  canopyDepthMat: THREE.MeshDepthMaterial
  ghibliPuffMat?: THREE.ShaderMaterial
  ghibliPuffDepthMat?: THREE.Material
  cypressMat?: THREE.ShaderMaterial
  cypressDepthMat?: THREE.MeshDepthMaterial
  dioramaClayMat?: THREE.ShaderMaterial
  barkMat: THREE.ShaderMaterial
  grassTuftMat: THREE.ShaderMaterial
}

export interface FoliageBuildResult {
  group: THREE.Group
  treeCount: number
  grassTuftCount: number
  setStyleMode(mode: AtelierStyleMode): void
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

class MeshAcc {
  pos: number[] = []
  norm: number[] = []
  uv: number[] = []
  col: number[] = []
  idx: number[] = []

  addQuad(
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    p3: THREE.Vector3,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    n0: THREE.Vector3,
    n1: THREE.Vector3,
    n2: THREE.Vector3,
    n3: THREE.Vector3,
    tint: THREE.Color,
  ): void {
    const base = this.pos.length / 3
    const pts = [p0, p1, p2, p3]
    const nms = [n0, n1, n2, n3]
    const uvs = [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ]
    for (let i = 0; i < 4; i++) {
      this.pos.push(pts[i].x, pts[i].y, pts[i].z)
      this.norm.push(nms[i].x, nms[i].y, nms[i].z)
      this.uv.push(uvs[i][0], uvs[i][1])
      this.col.push(tint.r, tint.g, tint.b)
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }

  addTube(
    pts: THREE.Vector3[],
    radii: number[],
    radialSegs: number,
    tint: THREE.Color,
  ): void {
    if (pts.length < 2) return
    const ringBase: number[] = []
    const up = new THREE.Vector3(0, 1, 0)
    const tan = new THREE.Vector3()
    const right = new THREE.Vector3()
    const fwd = new THREE.Vector3()

    let lenAcc = 0
    for (let i = 0; i < pts.length; i++) {
      if (i > 0) lenAcc += pts[i].distanceTo(pts[i - 1])
      const prev = pts[Math.max(0, i - 1)]
      const next = pts[Math.min(pts.length - 1, i + 1)]
      tan.subVectors(next, prev).normalize()
      if (Math.abs(tan.y) > 0.94) right.set(1, 0, 0).cross(tan).normalize()
      else right.crossVectors(tan, up).normalize()
      fwd.crossVectors(right, tan).normalize()

      const r = radii[i]
      ringBase.push(this.pos.length / 3)
      for (let j = 0; j <= radialSegs; j++) {
        const a = (j / radialSegs) * Math.PI * 2
        const ca = Math.cos(a)
        const sa = Math.sin(a)
        const nx = right.x * ca + fwd.x * sa
        const ny = right.y * ca + fwd.y * sa
        const nz = right.z * ca + fwd.z * sa
        this.pos.push(pts[i].x + nx * r, pts[i].y + ny * r, pts[i].z + nz * r)
        this.norm.push(nx, ny, nz)
        this.uv.push(j / radialSegs, lenAcc * 0.45)
        this.col.push(tint.r, tint.g, tint.b)
      }
    }

    for (let i = 0; i < pts.length - 1; i++) {
      const a0 = ringBase[i]
      const b0 = ringBase[i + 1]
      for (let j = 0; j < radialSegs; j++) {
        this.idx.push(a0 + j, a0 + j + 1, b0 + j + 1, a0 + j, b0 + j + 1, b0 + j)
      }
    }
  }

  toGeometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.norm, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    geo.setIndex(this.idx)
    return geo
  }
}

function pushCrossedLeafCard(
  canopy: MeshAcc,
  cx: number,
  cy: number,
  cz: number,
  padCenter: THREE.Vector3,
  radius: number,
  tiltX: number,
  yaw: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  tint: THREE.Color,
  squashY = 0.65,
): void {
  const rx = Math.cos(yaw)
  const rz = Math.sin(yaw)
  const ux = -rz * Math.sin(tiltX)
  const uy = Math.cos(tiltX)
  const uz = rx * Math.sin(tiltX)

  const makeCorner = (sx: number, sy: number) =>
    new THREE.Vector3(
      cx + rx * sx * radius + ux * sy * radius * squashY,
      cy + uy * sy * radius * squashY,
      cz + rz * sx * radius + uz * sy * radius * squashY,
    )

  const p0 = makeCorner(-1, -0.95)
  const p1 = makeCorner(1, -0.95)
  const p2 = makeCorner(1, 0.95)
  const p3 = makeCorner(-1, 0.95)

  // Sphere-projected soft normals pointing smoothly outward/upward from canopy pad center (BotW/Ghibli foliage trick!)
  const sphereNormal = (p: THREE.Vector3) =>
    new THREE.Vector3(p.x - padCenter.x, (p.y - padCenter.y) * 1.45 + radius * 0.45, p.z - padCenter.z).normalize()

  canopy.addQuad(
    p0,
    p1,
    p2,
    p3,
    u0,
    v0,
    u1,
    v1,
    sphereNormal(p0),
    sphereNormal(p1),
    sphereNormal(p2),
    sphereNormal(p3),
    tint,
  )
}

function addCanopyPad(
  canopy: MeshAcc,
  center: THREE.Vector3,
  rx: number,
  ry: number,
  cardCount: number,
  quadrant: 0 | 1 | 2 | 3,
  rng: () => number,
  tint: THREE.Color,
): void {
  // 2x2 quadrants inside 512px leaf atlas with clean padding
  const u0 = quadrant === 1 || quadrant === 3 ? 0.515 : 0.015
  const u1 = quadrant === 1 || quadrant === 3 ? 0.985 : 0.485
  const v0 = quadrant === 2 || quadrant === 3 ? 0.015 : 0.515
  const v1 = quadrant === 2 || quadrant === 3 ? 0.485 : 0.985

  for (let i = 0; i < cardCount; i++) {
    const a = rng() * Math.PI * 2
    const d = Math.pow(rng(), 0.65)
    const lx = Math.cos(a) * rx * 0.85 * d
    const lz = Math.sin(a) * rx * 0.85 * d
    const ly = (1 - d * d * 0.72) * ry * (rng() - 0.35)
    const cardR = rx * (0.34 + rng() * 0.2)
    pushCrossedLeafCard(
      canopy,
      center.x + lx,
      center.y + ly,
      center.z + lz,
      center,
      cardR,
      0.35 + (rng() - 0.5) * 0.7,
      a + (rng() - 0.5) * 1.2,
      u0,
      v0,
      u1,
      v1,
      tint,
      0.72,
    )
  }
}

function addStonePine(
  bark: MeshAcc,
  canopy: MeshAcc,
  x: number,
  y: number,
  z: number,
  height: number,
  leanX: number,
  leanZ: number,
  rng: () => number,
  hero: boolean,
): void {
  const trunkTop = new THREE.Vector3(x + leanX * height, y + height * 0.80, z + leanZ * height)
  const lowMid = new THREE.Vector3(
    x + leanX * height * 0.25 + (rng() - 0.5) * 0.42,
    y + height * 0.26,
    z + leanZ * height * 0.25 + (rng() - 0.5) * 0.42,
  )
  const highMid = new THREE.Vector3(
    x + leanX * height * 0.62 - (rng() - 0.5) * 0.36,
    y + height * 0.54,
    z + leanZ * height * 0.62 - (rng() - 0.5) * 0.36,
  )
  const trunkTint = new THREE.Color('#d2b098')
  bark.addTube(
    [new THREE.Vector3(x, y - 1.35, z), lowMid, highMid, trunkTop],
    [height * 0.082, height * 0.052, height * 0.036, height * 0.02],
    hero ? 7 : 5,
    trunkTint,
  )

  // Umbrella Stone Pine curved limbs + full multi-layered painted canopy pads
  const crownCount = hero ? 6 : 5
  const padTint = new THREE.Color('#9fc472').lerp(new THREE.Color('#7ca854'), rng())
  const baseRadius = height * (hero ? 0.44 : 0.38)

  for (let b = 0; b < crownCount; b++) {
    const ang = (b / crownCount) * Math.PI * 2 + rng() * 0.5
    const spread = b === 0 ? 0.35 : baseRadius * (0.70 + rng() * 0.34)
    const tip = new THREE.Vector3(
      trunkTop.x + Math.cos(ang) * spread + leanX * height * 0.14,
      trunkTop.y + (b === 0 ? height * 0.16 : height * (0.06 + rng() * 0.08)),
      trunkTop.z + Math.sin(ang) * spread + leanZ * height * 0.14,
    )
    const limbMid = trunkTop
      .clone()
      .lerp(tip, 0.52)
      .add(new THREE.Vector3(0, height * 0.05, 0))
    bark.addTube([trunkTop, limbMid, tip], [height * 0.024, height * 0.016, height * 0.009], 4, trunkTint)
    addCanopyPad(
      canopy,
      tip,
      baseRadius * (b === 0 ? 0.96 : 0.78),
      height * 0.22,
      hero ? 16 : 10,
      0,
      rng,
      padTint,
    )
  }
}

function addCypress(
  bark: MeshAcc,
  canopy: MeshAcc,
  x: number,
  y: number,
  z: number,
  height: number,
  rng: () => number,
): void {
  const trunkTint = new THREE.Color('#745846')
  bark.addTube(
    [new THREE.Vector3(x, y - 1.1, z), new THREE.Vector3(x, y + height * 0.78, z)],
    [0.16, 0.04],
    4,
    trunkTint,
  )
  const leafTint = new THREE.Color('#5a9858').lerp(new THREE.Color('#3b7348'), rng() * 0.65)
  const tiers = 9
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1)
    const cy = y + height * (0.20 + f * 0.74)
    const rad = Math.max(0.95, height * 0.34 * (1 - f * 0.72))
    addCanopyPad(canopy, new THREE.Vector3(x, cy, z), rad, height * 0.18, 12, 2, rng, leafTint)
  }
}

function addOliveTree(
  bark: MeshAcc,
  canopy: MeshAcc,
  x: number,
  y: number,
  z: number,
  height: number,
  rng: () => number,
): void {
  const trunkTint = new THREE.Color('#9f8772')
  const fork = new THREE.Vector3(x + (rng() - 0.5) * 0.3, y + height * 0.42, z + (rng() - 0.5) * 0.3)
  bark.addTube([new THREE.Vector3(x, y - 1.0, z), fork], [height * 0.075, height * 0.048], 4, trunkTint)
  const oliveTint = new THREE.Color('#a7bf96')
  addCanopyPad(canopy, new THREE.Vector3(fork.x, fork.y + height * 0.32, fork.z), height * 0.48, height * 0.25, 10, 1, rng, oliveTint)
}

function addPalm(
  bark: MeshAcc,
  canopy: MeshAcc,
  x: number,
  y: number,
  z: number,
  height: number,
  rng: () => number,
): void {
  const lean = (rng() - 0.5) * 1.4
  const top = new THREE.Vector3(x + lean, y + height, z + (rng() - 0.5) * 1.1)
  bark.addTube(
    [new THREE.Vector3(x, y - 0.4, z), new THREE.Vector3(x + lean * 0.4, y + height * 0.5, z), top],
    [0.24, 0.18, 0.12],
    5,
    new THREE.Color('#b49272'),
  )
  const palmCol = new THREE.Color('#86b85a')
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + rng() * 0.2
    const fx = top.x + Math.cos(a) * 2.15
    const fz = top.z + Math.sin(a) * 2.15
    const fy = top.y + 0.12
    pushCrossedLeafCard(
      canopy,
      fx,
      fy,
      fz,
      top,
      2.1,
      0.85,
      a,
      0.515,
      0.515,
      0.985,
      0.985,
      palmCol,
      0.56,
    )
  }
}

function addBougainvillea(
  canopy: MeshAcc,
  x: number,
  y: number,
  z: number,
  scale: number,
  rng: () => number,
): void {
  const col = new THREE.Color('#f4cee0')
  addCanopyPad(canopy, new THREE.Vector3(x, y + scale * 0.45, z), scale, scale * 0.55, 7, 3, rng, col)
}

interface PuffSpec {
  cx: number
  cy: number
  cz: number
  size: number
  quadrant: 'oak' | 'olive' | 'pine'
  tint: THREE.Color
  ang: number
  flipU: boolean
}

function buildPuffSetGeo(puffs: PuffSpec[], crownCenter: THREE.Vector3): THREE.BufferGeometry {
  const pos: number[] = []
  const norm: number[] = []
  const uv: number[] = []
  const col: number[] = []
  const corner: number[] = []
  const domeNorm: number[] = []
  const idx: number[] = []

  const uvRect = (q: PuffSpec['quadrant']): [number, number, number, number] => {
    if (q === 'olive') return [0.52, 0.52, 0.98, 0.98]
    if (q === 'pine') return [0.02, 0.02, 0.48, 0.48]
    return [0.02, 0.52, 0.48, 0.98]
  }

  const corners: Array<[number, number]> = [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ]

  for (const p of puffs) {
    const base = pos.length / 3
    const [u0, v0, u1, v1] = uvRect(p.quadrant)
    const uvs: Array<[number, number]> = p.flipU
      ? [
          [u1, v0],
          [u0, v0],
          [u0, v1],
          [u1, v1],
        ]
      : [
          [u0, v0],
          [u1, v0],
          [u1, v1],
          [u0, v1],
        ]
    const ca = Math.cos(p.ang)
    const sa = Math.sin(p.ang)
    for (let k = 0; k < 4; k++) {
      const [sx, sy] = corners[k]
      const rx = sx * ca - sy * sa
      const ry = sx * sa + sy * ca
      const dn = new THREE.Vector3(
        (p.cx - crownCenter.x) * 1.18 + sx * 0.18,
        Math.max(0.05, (p.cy - crownCenter.y) * 1.38 + (sy > 0 ? 0.34 : -0.06)),
        (p.cz - crownCenter.z) * 1.18 + sx * 0.12,
      ).normalize()
      pos.push(p.cx, p.cy, p.cz)
      norm.push(dn.x, dn.y, dn.z)
      domeNorm.push(dn.x, dn.y, dn.z)
      uv.push(uvs[k][0], uvs[k][1])
      col.push(p.tint.r, p.tint.g, p.tint.b)
      corner.push(rx * p.size, ry * p.size)
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geo.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 2))
  geo.setAttribute('aDomeNormal', new THREE.Float32BufferAttribute(domeNorm, 3))
  geo.setIndex(idx)
  return geo
}

function buildGrovePuffCrownGeo(): THREE.BufferGeometry {
  const puffs: PuffSpec[] = []
  const crownCenter = new THREE.Vector3(0, 0.62, 0)
  const skirtCols = [new THREE.Color('#9eb898'), new THREE.Color('#a8bf9d')]
  for (let i = 0; i < 2; i++) {
    const a = i * Math.PI + 0.45
    puffs.push({
      cx: Math.cos(a) * 0.72,
      cy: 0.50 + i * 0.05,
      cz: Math.sin(a) * 0.72,
      size: 1.48,
      quadrant: 'pine',
      tint: skirtCols[i],
      ang: (i - 0.5) * 0.24,
      flipU: i % 2 === 1,
    })
  }
  const midCols = [new THREE.Color('#dfe8cc'), new THREE.Color('#cfdec2'), new THREE.Color('#e7ead0')]
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.28
    puffs.push({
      cx: Math.cos(a) * 0.78,
      cy: 0.68 + (i % 2) * 0.06,
      cz: Math.sin(a) * 0.78,
      size: 1.56,
      quadrant: i === 1 ? 'pine' : 'oak',
      tint: midCols[i],
      ang: ((i % 3) - 1) * 0.22,
      flipU: i % 2 === 0,
    })
  }
  puffs.push({
    cx: -0.22,
    cy: 0.92,
    cz: 0.18,
    size: 1.42,
    quadrant: 'oak',
    tint: new THREE.Color('#e7ead0'),
    ang: 0.18,
    flipU: false,
  })
  puffs.push({
    cx: 0.22,
    cy: 0.96,
    cz: -0.14,
    size: 1.48,
    quadrant: 'olive',
    tint: new THREE.Color('#dfe8cc'),
    ang: -0.22,
    flipU: true,
  })
  return buildPuffSetGeo(puffs, crownCenter)
}

function buildHeroPuffCrownGeo(): THREE.BufferGeometry {
  const puffs: PuffSpec[] = []
  const crownCenter = new THREE.Vector3(0, 0.68, 0)
  const skirtCols = [new THREE.Color('#9eb898'), new THREE.Color('#a8bf9d')]
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.35
    puffs.push({
      cx: Math.cos(a) * 0.50,
      cy: 0.56 + (i % 2) * 0.06,
      cz: Math.sin(a) * 0.50,
      size: 1.08 + (i % 2) * 0.08,
      quadrant: 'pine',
      tint: skirtCols[i % skirtCols.length],
      ang: ((i % 3) - 1) * 0.20,
      flipU: i % 2 === 1,
    })
  }
  const midCols = [new THREE.Color('#dfe8cc'), new THREE.Color('#cfdec2'), new THREE.Color('#e7ead0')]
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.18
    puffs.push({
      cx: Math.cos(a) * 0.46,
      cy: 0.78 + (i % 2) * 0.10,
      cz: Math.sin(a) * 0.46,
      size: 1.12 + (i % 3) * 0.06,
      quadrant: i % 3 === 1 ? 'pine' : 'oak',
      tint: midCols[i % midCols.length],
      ang: ((i % 5) - 2) * 0.14,
      flipU: i % 2 === 0,
    })
  }
  const topCols = [new THREE.Color('#dfe8cc'), new THREE.Color('#e7ead0'), new THREE.Color('#cfdec2')]
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.72
    const r = i === 0 ? 0.08 : 0.28
    puffs.push({
      cx: Math.cos(a) * r,
      cy: i === 0 ? 1.22 : 1.06 + (i % 2) * 0.08,
      cz: Math.sin(a) * r,
      size: i === 0 ? 1.20 : 1.12,
      quadrant: i === 2 ? 'olive' : 'oak',
      tint: topCols[i % topCols.length],
      ang: (i - 1) * 0.26,
      flipU: i % 2 === 1,
    })
  }
  return buildPuffSetGeo(puffs, crownCenter)
}

function buildInstancedForkedTrunkGeo(): THREE.BufferGeometry {
  const acc = new MeshAcc()
  const tint = new THREE.Color('#d2b098')
  acc.addTube(
    [
      new THREE.Vector3(0, -0.35, 0),
      new THREE.Vector3(0.02, 0.12, 0),
      new THREE.Vector3(-0.02, 0.45, 0.02),
      new THREE.Vector3(0, 0.72, 0),
    ],
    [0.18, 0.11, 0.085, 0.055],
    5,
    tint,
  )
  acc.addTube(
    [new THREE.Vector3(-0.01, 0.56, 0.01), new THREE.Vector3(-0.18, 0.86, 0.09)],
    [0.055, 0.028],
    4,
    tint,
  )
  acc.addTube(
    [new THREE.Vector3(0.01, 0.58, -0.01), new THREE.Vector3(0.16, 0.88, -0.08)],
    [0.05, 0.026],
    4,
    tint,
  )
  return acc.toGeometry()
}

function buildCypressCardGeo(): THREE.BufferGeometry {
  const pos: number[] = []
  const norm: number[] = []
  const uv: number[] = []
  const col: number[] = []
  const idx: number[] = []
  const tints = [new THREE.Color('#e6eedc'), new THREE.Color('#eff4e6'), new THREE.Color('#dde8d4')]

  for (let p = 0; p < 3; p++) {
    const a = (p / 3) * Math.PI
    const dx = Math.cos(a) * 0.44
    const dz = Math.sin(a) * 0.44
    const nx = -Math.sin(a)
    const nz = Math.cos(a)
    const c = tints[p % tints.length]
    const base = pos.length / 3
    const pts: Array<[number, number, number, number, number]> = [
      [-dx * 0.78, 0.0, -dz * 0.78, 0.52, 0.02],
      [dx * 0.78, 0.0, dz * 0.78, 0.98, 0.02],
      [dx * 0.92, 1.0, dz * 0.92, 0.98, 0.48],
      [-dx * 0.92, 1.0, -dz * 0.92, 0.52, 0.48],
    ]
    for (let k = 0; k < 4; k++) {
      const [px, py, pz, pu, pv] = pts[k]
      const side = k === 0 || k === 3 ? -1 : 1
      const n = new THREE.Vector3(dx * side * 0.55 + nx * 0.65, py > 0.5 ? 0.35 : 0.15, dz * side * 0.55 + nz * 0.65).normalize()
      pos.push(px, py, pz)
      norm.push(n.x, n.y, n.z)
      uv.push(pu, pv)
      col.push(c.r, c.g, c.b)
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geo.setIndex(idx)
  return geo
}

function buildAlpineSpruceCardGeo(): THREE.BufferGeometry {
  const pos: number[] = []
  const norm: number[] = []
  const uv: number[] = []
  const col: number[] = []
  const idx: number[] = []
  const tierSpecs = [
    { y0: 0.08, y1: 0.46, rBot: 0.68, rTop: 0.46, tint: new THREE.Color('#b8ccb5') },
    { y0: 0.36, y1: 0.74, rBot: 0.52, rTop: 0.28, tint: new THREE.Color('#d2e0ca') },
    { y0: 0.64, y1: 1.05, rBot: 0.34, rTop: 0.08, tint: new THREE.Color('#e8eedc') },
  ]

  for (const tier of tierSpecs) {
    for (let p = 0; p < 3; p++) {
      const a = (p / 3) * Math.PI + tier.y0 * 0.45
      const dx = Math.cos(a)
      const dz = Math.sin(a)
      const nx = -Math.sin(a)
      const nz = Math.cos(a)
      const base = pos.length / 3
      const pts: Array<[number, number, number, number, number]> = [
        [-dx * tier.rBot, tier.y0, -dz * tier.rBot, 0.52, 0.02],
        [dx * tier.rBot, tier.y0, dz * tier.rBot, 0.98, 0.02],
        [dx * tier.rTop, tier.y1, dz * tier.rTop, 0.98, 0.48],
        [-dx * tier.rTop, tier.y1, -dz * tier.rTop, 0.52, 0.48],
      ]
      for (let k = 0; k < 4; k++) {
        const [px, py, pz, pu, pv] = pts[k]
        const side = k === 0 || k === 3 ? -1 : 1
        const n = new THREE.Vector3(dx * side * 0.48 + nx * 0.65, py > tier.y0 + 0.15 ? 0.46 : 0.24, dz * side * 0.48 + nz * 0.65).normalize()
        pos.push(px, py, pz)
        norm.push(n.x, n.y, n.z)
        uv.push(pu, pv)
        col.push(tier.tint.r, tier.tint.g, tier.tint.b)
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geo.setIndex(idx)
  return geo
}

export function buildAtelierFoliage(data: AtelierWorldData, opts: FoliageOptions): FoliageBuildResult {
  const group = new THREE.Group()
  const ghibliGroup = new THREE.Group()
  group.add(ghibliGroup)
  const dioramaPlacements: DioramaTreePlacement[] = []
  const rng = mulberry32(48219)
  const bark = new MeshAcc()
  const canopy = new MeshAcc()

  const dioPineCols = [
    new THREE.Color('#6f913b'),
    new THREE.Color('#7fa046'),
    new THREE.Color('#5a7b32'),
    new THREE.Color('#89a84e'),
  ]
  const dioOliveCols = [
    new THREE.Color('#899f62'),
    new THREE.Color('#768f50'),
    new THREE.Color('#637e42'),
    new THREE.Color('#95a86a'),
  ]
  const dioCypressCols = [
    new THREE.Color('#2c5232'),
    new THREE.Color('#37603c'),
    new THREE.Color('#24462a'),
  ]
  const palMode = data.forestZone?.palette ?? 'default'
  const alpinePines = palMode === 'alpine-pine'
  // Regional crown multipliers over the green puff texture (keep r/g under 1.08 so the blossom path stays off)
  const regionalCrowns: Partial<Record<typeof palMode, THREE.Color[]>> = {
    'holm-oak': ['#93a576', '#8a9c70', '#a1ad7e', '#7f9168', '#a9b384'].map((c) => new THREE.Color(c)),
    chestnut: ['#bcd4a2', '#a9c892', '#c6d39a', '#cfc896', '#b2cc96'].map((c) => new THREE.Color(c)),
    'alpine-pine': ['#8fae9c', '#86a594', '#9ab6a4', '#a7bca2', '#7f9c8c'].map((c) => new THREE.Color(c)),
  }
  const regionalDiorama: Partial<Record<typeof palMode, THREE.Color[]>> = {
    'holm-oak': ['#3a4a28', '#465630', '#2f3f22', '#56603a', '#4a5530'].map((c) => new THREE.Color(c)),
    chestnut: ['#2c5a2c', '#3c6c32', '#24482a', '#6a7a38', '#4a7436'].map((c) => new THREE.Color(c)),
    'alpine-pine': ['#24402f', '#2e4c38', '#1f3828', '#3d5a40', '#2a4634'].map((c) => new THREE.Color(c)),
  }
  const isAridSantorini = data.biomeMode === 'santorini-caldera'
  const isAridCappadocia = data.biomeMode === 'cappadocia-tuff'
  const dioWoodlandCols = regionalDiorama[palMode] ?? (
    isAridSantorini
      ? [
          new THREE.Color('#6c7848'),
          new THREE.Color('#5a683f'),
          new THREE.Color('#7c8452'),
          new THREE.Color('#8d7e52'),
          new THREE.Color('#646f44'),
        ]
      : isAridCappadocia
        ? [
            new THREE.Color('#b49654'),
            new THREE.Color('#8e824c'),
            new THREE.Color('#c68642'),
            new THREE.Color('#7b7844'),
            new THREE.Color('#cca85e'),
          ]
        : palMode === 'sakura'
      ? [
          new THREE.Color('#f7a2c6'),
          new THREE.Color('#ffb8d6'),
          new THREE.Color('#eb82af'),
          new THREE.Color('#3e6b38'),
          new THREE.Color('#ffcbe1'),
        ]
      : palMode === 'autumn-gold'
        ? [
            new THREE.Color('#d97d26'),
            new THREE.Color('#e8ac35'),
            new THREE.Color('#c44d2b'),
            new THREE.Color('#b67824'),
            new THREE.Color('#3f6932'),
          ]
        : [
            new THREE.Color('#305228'),
            new THREE.Color('#3e642f'),
            new THREE.Color('#274523'),
            new THREE.Color('#4c7538'),
            new THREE.Color('#5b8440'),
          ])
  // Soft warm leafy garden shrubs (replacing bright neon-magenta blobs on seawall stone)
  const dioBougCols = [new THREE.Color('#5b7c3d'), new THREE.Color('#6d8c45'), new THREE.Color('#7f694e')]
  const pushDiorama = (
    kind: DioramaTreePlacement['kind'],
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    tint: THREE.Color,
    hasTrunk: boolean,
    castShadow: boolean,
    isShrub = false,
  ): void => {
    // Strictly prevent diorama trees/trunks from clipping into carriageway & stone kerbs
    if (data.nearestRoadDist(x, z) < (isShrub ? 4.6 + rx : 7.2 + rx * 0.28)) return
    dioramaPlacements.push({
      x,
      y,
      z,
      rx,
      ry,
      rz,
      yaw: rng() * Math.PI * 2,
      kind,
      tint: tint.clone(),
      hasTrunk,
      castShadow,
      isShrub,
    })
  }

  let treeCount = 0
  const nearJunction = (px: number, pz: number, r = 9.0): boolean => {
    for (const j of opts.villagePlan.junctions) {
      const tx = j.roadX + j.nx * 7.0
      const tz = j.roadZ + j.nz * 7.0
      if (Math.hypot(px - tx, pz - tz) < r) return true
    }
    return false
  }
  const nearSpire = (px: number, pz: number): boolean => {
    for (const sp of data.spireClusters ?? []) {
      if (Math.hypot(px - sp.cx, pz - sp.cz) < sp.radius * 0.64) return true
    }
    return false
  }
  const nearBridge = (sM: number): boolean =>
    (data.bridgeSpans ?? []).some((bs) => sM >= bs.sStart - 8 && sM <= bs.sEnd + 8)
  const isMedBiome =
    !data.regionStyle ||
    data.regionStyle === 'costa-brava' ||
    data.regionStyle === 'catalan-limestone' ||
    data.regionStyle === 'provence-lavender' ||
    data.regionStyle === 'ventoux-chalk' ||
    data.regionStyle === 'calanques-sea' ||
    data.regionStyle === 'languedoc-citadel'
  const isConiferBiome =
    data.regionStyle === 'alps-hc' ||
    data.regionStyle === 'pyrenees-hc' ||
    data.regionStyle === 'alsace-wine' ||
    data.regionStyle === 'jura-recullee' ||
    data.regionStyle === 'jura-lake' ||
    data.regionStyle === 'jura-ridge' ||
    data.regionStyle === 'catalan-pyrenees' ||
    data.regionStyle === 'annecy-lake'

  if (data.worldKind === 'mountain' || data.id !== 'costa-brava-ghibli') {
    // 1. Hero Roadside Trees (Mediterranean umbrella pines in Catalonia/Provence; European oaks/spruces elsewhere)
    const mHeroStations = [
      { s: 32, side: -8.5, height: 11.2, lean: 0.2 },
      { s: 58, side: 9.0, height: 10.4, lean: -0.18 },
      { s: 225, side: -9.5, height: 10.8, lean: 0.2 },
      { s: 5615, side: -11.0, height: 10.6, lean: 0.16 },
      { s: 11_520, side: -10.5, height: 11.4, lean: 0.18 },
    ]
    for (const h of mHeroStations) {
      const idx = Math.min(data.track.n - 2, Math.max(0, Math.floor(h.s / 4)))
      const dx = data.track.x[idx + 1] - data.track.x[idx]
      const dz = data.track.z[idx + 1] - data.track.z[idx]
      const len = Math.hypot(dx, dz) || 1
      const rx = -dz / len
      const rz = dx / len
      const px = data.track.x[idx] + rx * h.side
      const pz = data.track.z[idx] + rz * h.side
      if (data.waterDepth(px, pz) > 0) continue
      const gy = data.groundHeight(px, pz)
      if (gy < 1.5) continue
      if (data.snowLineY && gy > data.snowLineY - 75) continue
      if (isMedBiome) {
        addStonePine(bark, canopy, px, gy, pz, h.height, rx * h.lean, rz * h.lean, rng, true)
        pushDiorama('umbrella', px, gy, pz, h.height * 0.92, h.height, h.height * 0.92, dioPineCols[treeCount % dioPineCols.length], true, true)
        treeCount++
      } else if (isConiferBiome) {
        addCypress(bark, canopy, px, gy, pz, h.height * 0.95, rng)
        pushDiorama('cone', px, gy, pz, h.height * 0.48, h.height * 0.95, h.height * 0.48, dioCypressCols[treeCount % dioCypressCols.length], false, true)
        treeCount++
      }
    }

    // Hero courtyard olives & bougainvillea around mountain plazas (tall Italian Cypresses added via instanced Ghibli puff cypresses)
    for (const p of opts.villagePlan.plazas) {
      const c = Math.cos(p.yaw)
      const s = Math.sin(p.yaw)
      const corners: Array<[number, number, 'olive' | 'boug']> = [
        [p.width * 0.42, -p.depth * 0.4, 'olive'],
        [-p.width * 0.42, p.depth * 0.4, 'boug'],
      ]
      for (const [lx, lz, kind] of corners) {
        const wx = p.cx + lx * c + lz * s
        const wz = p.cz - lx * s + lz * c
        if (data.waterDepth(wx, wz) > 0) continue
        const gy = data.groundHeight(wx, wz) + 0.16
        if (kind === 'olive') {
          if (isMedBiome) {
            addOliveTree(bark, canopy, wx, gy, wz, 4.4, rng)
            pushDiorama('round', wx, gy, wz, 4.2, 4.6, 4.2, dioOliveCols[treeCount % dioOliveCols.length], true, true)
            treeCount++
          }
        } else {
          addBougainvillea(canopy, wx, gy, wz, 1.8, rng)
          pushDiorama('round', wx, gy, wz, 2.2, 1.9, 2.2, dioBougCols[treeCount % dioBougCols.length], false, false, true)
        }
        treeCount++
      }
    }

    // Close-up roadside hero stone pines, cypresses & olive trees framing the cycling road
    const mCorridorTotal = opts.mobile ? 110 : 185
    for (let i = 0; i < mCorridorTotal; i++) {
      const sM = (i / mCorridorTotal) * data.track.total
      if (nearBridge(sM)) continue
      const idx = Math.min(data.track.n - 2, Math.floor(sM / 4))
      const dx = data.track.x[idx + 1] - data.track.x[idx]
      const dz = data.track.z[idx + 1] - data.track.z[idx]
      const len = Math.hypot(dx, dz) || 1
      const rx = -dz / len
      const rz = dx / len
      const sideSign = rng() < 0.62 ? -1 : 1
      const dist = 10.5 + Math.pow(rng(), 1.35) * 26
      const px = data.track.x[idx] + rx * sideSign * dist + (rng() - 0.5) * 8
      const pz = data.track.z[idx] + rz * sideSign * dist + (rng() - 0.5) * 8
      if (data.waterDepth(px, pz) > 0 || data.nearestRoadDist(px, pz) < 12.2 || nearJunction(px, pz)) continue
      if (opts.villagePlan.isOnStreetOrPlaza(px, pz, 1.8) || opts.villagePlan.isInsideHouse(px, pz, 1.8)) continue
      if (nearSpire(px, pz)) continue
      const gy = Math.min(
        data.groundHeight(px, pz),
        data.groundHeight(px - 1.8, pz - 1.8),
        data.groundHeight(px + 1.8, pz + 1.8),
      ) - 0.15
      if (gy < 2.2) continue
      if (data.snowLineY && gy > data.snowLineY - 75) continue
      const roll = rng()
      if (roll < 0.58) {
        const th = 6.4 + rng() * 3.8
        if (isMedBiome) {
          addStonePine(bark, canopy, px, gy, pz, th, (rng() - 0.5) * 0.16, (rng() - 0.5) * 0.16, rng, false)
          const isConiferMtn = (data.forestZone?.cypressRatio ?? 0.35) > 0.42 && rng() < 0.55
          pushDiorama(
            isConiferMtn ? 'cone' : 'umbrella',
            px,
            gy,
            pz,
            isConiferMtn ? th * 0.72 : th * 0.88,
            th,
            isConiferMtn ? th * 0.72 : th * 0.88,
            isConiferMtn ? dioCypressCols[treeCount % dioCypressCols.length] : dioPineCols[treeCount % dioPineCols.length],
            !isConiferMtn,
            true,
          )
        } else if (isConiferBiome) {
          addCypress(bark, canopy, px, gy, pz, th * 0.92, rng)
          pushDiorama('cone', px, gy, pz, th * 0.46, th * 0.92, th * 0.46, dioCypressCols[treeCount % dioCypressCols.length], false, true)
        }
      } else if (roll < 0.88 && isMedBiome) {
        const oh = 4.0 + rng() * 1.6
        addOliveTree(bark, canopy, px, gy, pz, oh, rng)
        pushDiorama('round', px, gy, pz, oh * 0.95, oh * 1.05, oh * 0.95, dioOliveCols[treeCount % dioOliveCols.length], true, true)
      } else if (isMedBiome) {
        const bh = 1.6 + rng() * 0.6
        addBougainvillea(canopy, px, gy, pz, bh, rng)
        pushDiorama('round', px, gy, pz, bh * 1.25, bh * 1.1, bh * 1.25, dioBougCols[treeCount % dioBougCols.length], false, false, true)
      }
      treeCount++
    }
  } else {
    // 1. Sculptural Hero Overhanging Umbrella Stone Pines along Port de Llançà start road-cut
    const heroStations = [
      { s: 28, side: -5.6, height: 11.4, leanRight: 0.34, lift: 2.5 },
      { s: 76, side: -8.2, height: 9.8, leanRight: 0.3, lift: 1.6 },
      { s: 56, side: -7.8, height: 9.4, leanRight: 0.24, lift: 1.4 },
    ]
    for (const h of heroStations) {
      const { track } = data
      const idx = Math.min(track.n - 2, Math.max(0, Math.floor(h.s / 4)))
      const dx = track.x[idx + 1] - track.x[idx]
      const dz = track.z[idx + 1] - track.z[idx]
      const len = Math.hypot(dx, dz) || 1
      const tx = dx / len
      const tz = dz / len
      const rx = -tz
      const rz = tx
      const px = track.x[idx] + rx * h.side
      const pz = track.z[idx] + rz * h.side
      const py = Math.max(track.y[idx] + h.lift, data.groundHeight(px, pz) + 0.3)
      addStonePine(bark, canopy, px, py, pz, h.height, rx * h.leanRight, rz * h.leanRight, rng, true)
      pushDiorama('umbrella', px, py, pz, h.height * 0.94, h.height, h.height * 0.94, dioPineCols[treeCount % dioPineCols.length], true, true)
      treeCount++
    }

    // 2. Cypresses, Olives, Umbrella Pines & Bougainvillea weaving tightly into Port de Llançà & right headland
    const landmarkSpots: Array<{ x: number; z: number; kind: 'pine' | 'cypress' | 'olive' | 'palm' | 'boug'; h: number }> = [
      { x: -48, z: 68, kind: 'cypress', h: 9.5 },
      { x: -56, z: 48, kind: 'olive', h: 5.4 },
      { x: -64, z: 64, kind: 'boug', h: 2.2 },
      { x: -40, z: 54, kind: 'boug', h: 2.1 },
      { x: -72, z: 22, kind: 'cypress', h: 8.8 },
      { x: -78, z: -2, kind: 'cypress', h: 8.4 },
      { x: -66, z: -18, kind: 'boug', h: 2.0 },
      { x: -44, z: -38, kind: 'cypress', h: 8.8 },
      { x: -32, z: -48, kind: 'pine', h: 8.8 },
      { x: -115, z: -12, kind: 'pine', h: 9.2 },
      { x: 96, z: 32, kind: 'pine', h: 8.6 },
      { x: 118, z: 54, kind: 'pine', h: 9.0 },
      { x: 138, z: 68, kind: 'pine', h: 8.4 },
      { x: 126, z: 22, kind: 'cypress', h: 8.5 },
      { x: 106, z: 14, kind: 'boug', h: 2.0 },
      { x: -48, z: -10, kind: 'palm', h: 6.2 },
      { x: -24, z: -26, kind: 'palm', h: 6.6 },
      { x: 4, z: -32, kind: 'palm', h: 6.2 },
      { x: 32, z: -24, kind: 'palm', h: 6.4 },
    ]

    for (const sp of landmarkSpots) {
      const gy = data.groundHeight(sp.x, sp.z)
      if (gy < 0.25) continue
      if (
        sp.kind !== 'boug' &&
        (opts.villagePlan.isInsideHouse(sp.x, sp.z, 1.4) ||
          opts.villagePlan.isOnStreetOrPlaza(sp.x, sp.z, 0.9) ||
          nearJunction(sp.x, sp.z))
      ) {
        continue
      }
      if (sp.kind === 'pine') {
        addStonePine(bark, canopy, sp.x, gy, sp.z, sp.h, (rng() - 0.5) * 0.14, (rng() - 0.5) * 0.14, rng, true)
        pushDiorama('umbrella', sp.x, gy, sp.z, sp.h * 0.92, sp.h, sp.h * 0.92, dioPineCols[treeCount % dioPineCols.length], true, true)
      } else if (sp.kind === 'cypress') {
        addCypress(bark, canopy, sp.x, gy, sp.z, sp.h, rng)
        pushDiorama('cone', sp.x, gy, sp.z, sp.h * 0.42, sp.h, sp.h * 0.42, dioCypressCols[treeCount % dioCypressCols.length], true, true)
      } else if (sp.kind === 'olive') {
        addOliveTree(bark, canopy, sp.x, gy, sp.z, sp.h, rng)
        pushDiorama('round', sp.x, gy, sp.z, sp.h * 0.95, sp.h * 1.05, sp.h * 0.95, dioOliveCols[treeCount % dioOliveCols.length], true, true)
      } else if (sp.kind === 'palm') {
        addPalm(bark, canopy, sp.x, gy, sp.z, sp.h, rng)
        pushDiorama('umbrella', sp.x, gy, sp.z, sp.h * 0.78, sp.h, sp.h * 0.78, dioPineCols[treeCount % dioPineCols.length], true, true)
      } else {
        addBougainvillea(canopy, sp.x, gy, sp.z, sp.h, rng)
        pushDiorama('round', sp.x, gy, sp.z, sp.h * 1.2, sp.h * 1.0, sp.h * 1.2, dioBougCols[treeCount % dioBougCols.length], false, false, true)
      }
      treeCount++
    }

    // Lush foreground terraced cypresses, olives & magenta bougainvillea framing Port de Llançà gardens
    for (let i = 0; i < (opts.mobile ? 16 : 26); i++) {
      const sM = (i / (opts.mobile ? 16 : 26)) * 210
      const idx = Math.min(data.track.n - 2, Math.floor(sM / 4))
      const dx = data.track.x[idx + 1] - data.track.x[idx]
      const dz = data.track.z[idx + 1] - data.track.z[idx]
      const len = Math.hypot(dx, dz) || 1
      const rx = -dz / len
      const rz = dx / len
      const lat = 7.5 + rng() * 34
      const gx = data.track.x[idx] + rx * lat + (rng() - 0.5) * 5
      const gz = data.track.z[idx] + rz * lat + (rng() - 0.5) * 5
      if (data.waterDepth(gx, gz) > 0 || data.nearestRoadDist(gx, gz) < 6.0) continue
      if (opts.villagePlan.isInsideHouse(gx, gz, 1.4) || opts.villagePlan.isOnStreetOrPlaza(gx, gz, 1.1) || nearJunction(gx, gz)) continue
      const gy = data.groundHeight(gx, gz)
      if (gy < 1.2) continue
      const pick = rng()
      if (pick < 0.36) {
        const bh = 1.7 + rng() * 0.6
        addBougainvillea(canopy, gx, gy, gz, bh, rng)
        pushDiorama('round', gx, gy, gz, bh * 1.25, bh * 1.05, bh * 1.25, dioBougCols[treeCount % dioBougCols.length], false, false, true)
      } else if (pick < 0.68) {
        const oh = 3.6 + rng() * 1.2
        addOliveTree(bark, canopy, gx, gy, gz, oh, rng)
        pushDiorama('round', gx, gy, gz, oh * 0.95, oh * 1.05, oh * 0.95, dioOliveCols[treeCount % dioOliveCols.length], true, true)
      } else {
        const ch = 6.4 + rng() * 2.4
        addCypress(bark, canopy, gx, gy, gz, ch, rng)
        pushDiorama('cone', gx, gy, gz, ch * 0.50, ch, ch * 0.50, dioCypressCols[treeCount % dioCypressCols.length], false, true)
      }
      treeCount++
    }

    // Curated Mediterranean courtyard palms, olives & bougainvillea framing plazas without blocking streets
    for (const p of opts.villagePlan.plazas) {
      if (!p.hasFountain) continue
      const c = Math.cos(p.yaw)
      const s = Math.sin(p.yaw)
      const corners: Array<[number, number, 'olive' | 'palm' | 'boug']> = [
        [-p.width * 0.42, -p.depth * 0.4, 'palm'],
        [p.width * 0.42, -p.depth * 0.4, 'olive'],
        [-p.width * 0.42, p.depth * 0.4, 'boug'],
        [p.width * 0.42, p.depth * 0.4, 'palm'],
      ]
      for (const [lx, lz, kind] of corners) {
        const wx = p.cx + lx * c + lz * s
        const wz = p.cz - lx * s + lz * c
        const gy = data.groundHeight(wx, wz) + 0.16
        if (kind === 'palm') {
          addPalm(bark, canopy, wx, gy, wz, 5.4, rng)
          pushDiorama('umbrella', wx, gy, wz, 4.4, 5.4, 4.4, dioPineCols[treeCount % dioPineCols.length], true, true)
        } else if (kind === 'olive') {
          addOliveTree(bark, canopy, wx, gy, wz, 4.2, rng)
          pushDiorama('round', wx, gy, wz, 4.0, 4.4, 4.0, dioOliveCols[treeCount % dioOliveCols.length], true, true)
        } else {
          addBougainvillea(canopy, wx, gy, wz, 1.8, rng)
          pushDiorama('round', wx, gy, wz, 2.2, 1.9, 2.2, dioBougCols[treeCount % dioBougCols.length], false, false, true)
        }
        treeCount++
      }
    }

    // 3. Dense Forested Mediterranean Hillside Canopies (blanketing Llançà, Cap Ras & El Port de la Selva ridges!)
    const hillForestTotal = opts.mobile ? 460 : 780
    for (let i = 0; i < hillForestTotal; i++) {
      const zone = i < hillForestTotal * 0.34 ? 0 : i < hillForestTotal * 0.66 ? 1 : 2
      const hx =
        zone === 0
          ? -380 + rng() * 820
          : zone === 1
            ? 110 + rng() * 1750
            : 4880 + rng() * 1450
      const hz =
        zone === 0
          ? -15 - rng() * 440
          : zone === 1
            ? data.coastZ(hx) - 32 - rng() * 360
            : data.coastZ(hx) - 85 - rng() * 420
      if (data.nearestRoadDist(hx, hz) < 8.5 || nearJunction(hx, hz, 12)) continue
      if (opts.villagePlan.isOnStreetOrPlaza(hx, hz, 2.2) || opts.villagePlan.isInsideHouse(hx, hz, 2.4)) continue
      const gy = data.groundHeight(hx, hz)
      if (gy < 6.0 || data.waterDepth(hx, hz) > 0) continue
      if (Math.hypot(hx - 18, hz + 6) < 110) continue
      if (Math.hypot(hx - 5480, hz - (data.coastZ(5480) - 45)) < 120) continue
      const rad = 5.5 + rng() * 6.5
      const q: 0 | 1 | 2 = rng() < 0.52 ? 0 : rng() < 0.72 ? 2 : 1
      const cTint = q === 2 ? new THREE.Color('#6f966a') : new THREE.Color('#95ba6d')
      addCanopyPad(canopy, new THREE.Vector3(hx, gy + rad * 0.35, hz), rad, rad * 0.52, 8, q, rng, cTint)
      pushDiorama(
        q === 0 && rng() < 0.55 ? 'umbrella' : 'round',
        hx,
        gy,
        hz,
        rad * 1.12,
        rad * 1.05,
        rad * 1.12,
        dioWoodlandCols[treeCount % dioWoodlandCols.length],
        false,
        false,
      )
      treeCount++
    }

    // Village courtyard olive, palm, cypress & bougainvillea trees woven inside BOTH seaward AND uphill gardens
    for (let i = 0; i < (opts.mobile ? 90 : 150); i++) {
      const zone = i % 3
      let gx: number
      let gz: number
      if (zone === 0) {
        gx = -115 + rng() * 290
        gz = data.coastZ(gx) - 7 - rng() * 68
      } else if (zone === 1) {
        gx = 5220 + rng() * 540
        gz = data.coastZ(gx) - 8 - rng() * 145
      } else {
        const sU = rng() < 0.35 ? 96 + rng() * 255 : 6845 + rng() * 585
        const idx = Math.min(data.track.n - 2, Math.floor(sU / 4))
        const dx = data.track.x[idx + 1] - data.track.x[idx]
        const dz = data.track.z[idx + 1] - data.track.z[idx]
        const l = Math.hypot(dx, dz) || 1
        const inX = dz / l
        const inZ = -dx / l
        const lat = 13 + rng() * 34
        gx = data.track.x[idx] + inX * lat + (rng() - 0.5) * 4
        gz = data.track.z[idx] + inZ * lat + (rng() - 0.5) * 4
      }
      if (data.waterDepth(gx, gz) > 0 || data.nearestRoadDist(gx, gz) < 6.8 || nearJunction(gx, gz)) continue
      if (opts.villagePlan.isOnStreetOrPlaza(gx, gz, 1.4) || opts.villagePlan.isInsideHouse(gx, gz, 1.7)) continue
      const gy = data.groundHeight(gx, gz)
      if (gy < 1.0) continue
      const pick = rng()
      if (pick < 0.42) {
        const oh = 3.8 + rng() * 1.4
        addOliveTree(bark, canopy, gx, gy, gz, oh, rng)
        pushDiorama('round', gx, gy, gz, oh * 0.95, oh * 1.05, oh * 0.95, dioOliveCols[treeCount % dioOliveCols.length], true, true)
      } else if (pick < 0.74) {
        const ch = 6.2 + rng() * 2.2
        addCypress(bark, canopy, gx, gy, gz, ch, rng)
        pushDiorama('cone', gx, gy, gz, ch * 0.50, ch, ch * 0.50, dioCypressCols[treeCount % dioCypressCols.length], false, true)
      } else if (pick < 0.88 && gy < 8.0) {
        const ph = 5.4 + rng() * 1.2
        addPalm(bark, canopy, gx, gy, gz, ph, rng)
        pushDiorama('umbrella', gx, gy, gz, ph * 0.8, ph, ph * 0.8, dioPineCols[treeCount % dioPineCols.length], true, true)
      } else {
        const bh = 1.6 + rng() * 0.6
        addBougainvillea(canopy, gx, gy, gz, bh, rng)
        pushDiorama('round', gx, gy, gz, bh * 1.25, bh * 1.05, bh * 1.25, dioBougCols[treeCount % dioBougCols.length], false, false, true)
      }
      treeCount++
    }

    // 4. Scenic Mediterranean groves lining the entire 15 km coastal corridor
    const scenicTotal = opts.mobile ? 260 : 390
    for (let i = 0; i < scenicTotal; i++) {
      const sM = i > scenicTotal * 0.86 ? 13_900 + rng() * 1050 : (i / scenicTotal) * data.track.total
      const idx = Math.min(data.track.n - 2, Math.floor(sM / 4))
      const dx = data.track.x[idx + 1] - data.track.x[idx]
      const dz = data.track.z[idx + 1] - data.track.z[idx]
      const len = Math.hypot(dx, dz) || 1
      const rx = -dz / len
      const rz = dx / len

      const preferUphill = sM < 450 || (sM > 5200 && sM < 6800) ? rng() < 0.86 : rng() < 0.7
      const sideSign = preferUphill ? -1 : 1
      const dist = 7.8 + Math.pow(rng(), 1.35) * 105
      const px = data.track.x[idx] + rx * sideSign * dist + (rng() - 0.5) * 14
      const pz = data.track.z[idx] + rz * sideSign * dist + (rng() - 0.5) * 14

      if (data.nearestRoadDist(px, pz) < 6.4) continue
      if (opts.villagePlan.isOnStreetOrPlaza(px, pz, 1.6) || opts.villagePlan.isInsideHouse(px, pz, 1.6)) continue
      const gy = data.groundHeight(px, pz)
      if (gy < 1.2 || data.waterDepth(px, pz) > 0) continue
      if (Math.hypot(px - 6, pz - 4) < 38) continue

      const roll = rng()
      if (roll < 0.56) {
        const ph = 6.2 + rng() * 3.8
        addStonePine(bark, canopy, px, gy, pz, ph, (rng() - 0.5) * 0.16, (rng() - 0.5) * 0.16, rng, sM < 700)
        pushDiorama('umbrella', px, gy, pz, ph * 0.90, ph, ph * 0.90, dioPineCols[treeCount % dioPineCols.length], sM < 1200 || data.nearestRoadDist(px, pz) < 42, sM < 800)
      } else if (roll < 0.8) {
        const oh = 3.8 + rng() * 1.8
        addOliveTree(bark, canopy, px, gy, pz, oh, rng)
        pushDiorama('round', px, gy, pz, oh * 0.95, oh * 1.05, oh * 0.95, dioOliveCols[treeCount % dioOliveCols.length], true, sM < 800)
      } else if (roll < 0.94) {
        const ch = 6.5 + rng() * 3.2
        addCypress(bark, canopy, px, gy, pz, ch, rng)
        pushDiorama('cone', px, gy, pz, ch * 0.50, ch, ch * 0.50, dioCypressCols[treeCount % dioCypressCols.length], false, sM < 800)
      } else {
        const bh = 1.5 + rng() * 0.8
        addBougainvillea(canopy, px, gy, pz, bh, rng)
        pushDiorama('round', px, gy, pz, bh * 1.25, bh * 1.05, bh * 1.25, dioBougCols[treeCount % dioBougCols.length], false, false, true)
      }
      treeCount++
    }
  }

  const barkGeo = bark.toGeometry()
  const canopyGeo = canopy.toGeometry()

  const barkMesh = new THREE.Mesh(barkGeo, opts.barkMat)
  barkMesh.castShadow = true
  barkMesh.receiveShadow = true

  const canopyMesh = new THREE.Mesh(canopyGeo, opts.canopyMat)
  canopyMesh.castShadow = true
  canopyMesh.receiveShadow = true
  canopyMesh.customDepthMaterial = opts.canopyDepthMat

  ghibliGroup.add(barkMesh, canopyMesh)

  // 3b. Dual-LOD Studio Ghibli Woodland Canopy + Foreground Forked Trunks + 3D Cypresses
  let groveGeo: THREE.BufferGeometry | null = null
  let heroCrownGeo: THREE.BufferGeometry | null = null
  let trunkGeo: THREE.BufferGeometry | null = null
  let cypressGeo: THREE.BufferGeometry | null = null
  if (data.worldKind === 'mountain' || data.id !== 'costa-brava-ghibli') {
    groveGeo = buildGrovePuffCrownGeo()
    heroCrownGeo = buildHeroPuffCrownGeo()
    trunkGeo = buildInstancedForkedTrunkGeo()
    const puffMat = opts.ghibliPuffMat ?? opts.canopyMat

    const groveMax = opts.mobile ? 2900 : 11_800
    const heroMax = opts.mobile ? 620 : 2200
    const trunkMax = opts.mobile ? 620 : 2800

    const groveMesh = new THREE.InstancedMesh(groveGeo, puffMat, groveMax)
    groveMesh.castShadow = false
    groveMesh.receiveShadow = true

    const heroCrownMesh = new THREE.InstancedMesh(heroCrownGeo, puffMat, heroMax)
    heroCrownMesh.castShadow = !!opts.ghibliPuffDepthMat
    heroCrownMesh.receiveShadow = true
    if (opts.ghibliPuffDepthMat) heroCrownMesh.customDepthMaterial = opts.ghibliPuffDepthMat

    const trunkInstMesh = new THREE.InstancedMesh(trunkGeo, opts.barkMat, trunkMax)
    trunkInstMesh.castShadow = true
    trunkInstMesh.receiveShadow = true

    const vDummy = new THREE.Object3D()
    const vTint = new THREE.Color()
    const crownPal = regionalCrowns[palMode] ?? (
      isAridSantorini
        ? [
            new THREE.Color('#8d9b64'),
            new THREE.Color('#7e8c56'),
            new THREE.Color('#a4a66a'),
            new THREE.Color('#958a5e'),
            new THREE.Color('#76834e'),
          ]
        : isAridCappadocia
          ? [
              new THREE.Color('#d2af66'),
              new THREE.Color('#b49c58'),
              new THREE.Color('#dca052'),
              new THREE.Color('#9e9256'),
              new THREE.Color('#c9954c'),
            ]
          : palMode === 'sakura'
        ? [
            new THREE.Color('#ff9bc2'),
            new THREE.Color('#ffb8d5'),
            new THREE.Color('#f37aa8'),
            new THREE.Color('#ffd4e7'),
            new THREE.Color('#5aa84f'),
            new THREE.Color('#438f48'),
          ]
        : palMode === 'autumn-gold'
          ? [
              new THREE.Color('#eb942e'),
              new THREE.Color('#f5bd3d'),
              new THREE.Color('#d65830'),
              new THREE.Color('#c98828'),
              new THREE.Color('#4b7e3c'),
            ]
          : [
              new THREE.Color('#dfe8cc'),
              new THREE.Color('#cfdec2'),
              new THREE.Color('#e7ead0'),
              new THREE.Color('#d6e5c6'),
              new THREE.Color('#cbd8bd'),
            ])
    let gTreeCount = 0
    let hTreeCount = 0
    let trunkCount = 0
    const baseTreeCount = treeCount

    const isMontserrat = data.id === 'montserrat-ghibli'
    let trackMinX = Infinity
    let trackMaxX = -Infinity
    let trackMinZ = Infinity
    let trackMaxZ = -Infinity
    let trackMaxY = 0
    for (let ti = 0; ti < data.track.n; ti++) {
      if (data.track.x[ti] < trackMinX) trackMinX = data.track.x[ti]
      if (data.track.x[ti] > trackMaxX) trackMaxX = data.track.x[ti]
      if (data.track.z[ti] < trackMinZ) trackMinZ = data.track.z[ti]
      if (data.track.z[ti] > trackMaxZ) trackMaxZ = data.track.z[ti]
      if (data.track.y[ti] > trackMaxY) trackMaxY = data.track.y[ti]
    }
    const effectiveMaxY = isMontserrat
      ? 635
      : data.snowLineY
        ? data.snowLineY - 75
        : Math.max(950, trackMaxY + 280)

    const heroCamX = !isMontserrat && data.heroCamera ? data.track.x[0] + data.heroCamera.camOffset[0] : null
    const heroCamZ = !isMontserrat && data.heroCamera ? data.track.z[0] + data.heroCamera.camOffset[2] : null
    const heroLookX = !isMontserrat && data.heroCamera ? data.heroCamera.lookAt[0] : null
    const heroLookZ = !isMontserrat && data.heroCamera ? data.heroCamera.lookAt[2] : null
    const nearHeroCamera = (px: number, pz: number): boolean => {
      if (heroCamX === null || heroCamZ === null) return false
      const dCam = Math.hypot(px - heroCamX, pz - heroCamZ)
      if (dCam < 52) return true
      if (heroLookX !== null && heroLookZ !== null) {
        const vx = heroLookX - heroCamX
        const vz = heroLookZ - heroCamZ
        const l2 = vx * vx + vz * vz
        if (l2 > 1) {
          const t = Math.max(0, Math.min(1, ((px - heroCamX) * vx + (pz - heroCamZ) * vz) / l2))
          const rayDist = Math.hypot(px - (heroCamX + vx * t), pz - (heroCamZ + vz * t))
          if (t * Math.sqrt(l2) < 185 && rayDist < 28) return true
        }
      }
      return false
    }

    const pushGroveTree = (
      px: number,
      pz: number,
      rMin: number,
      rMax: number,
      minShore = 5.5,
      minRoad = 11.0,
      maxHeightY = 635,
      squashY?: number,
    ): boolean => {
      if (gTreeCount >= groveMax && hTreeCount >= heroMax) return false
      const rq = data.nearestRoad(px, pz)
      if (rq.dist < minRoad || data.waterDepth(px, pz) > 0 || data.shoreDist(px, pz) < minShore) return false
      if (nearJunction(px, pz, 11)) return false
      if (nearHeroCamera(px, pz)) return false
      if (opts.villagePlan.isOnStreetOrPlaza(px, pz, 1.8) || opts.villagePlan.isInsideHouse(px, pz, 2.0)) return false
      if (nearSpire(px, pz)) return false
      const gy = data.groundHeight(px, pz)
      const heightCap = isMontserrat ? maxHeightY : effectiveMaxY
      if (gy < 1.5 || gy > heightCap) return false
      if (
        data.worldKind !== 'mountain' &&
        (Math.abs(data.groundHeight(px + 3, pz) - data.groundHeight(px - 3, pz)) > 2.8 ||
          Math.abs(data.groundHeight(px, pz + 3) - data.groundHeight(px, pz - 3)) > 2.8)
      ) {
        return false
      }
      let rad = rMin + rng() * (rMax - rMin)
      const openEnd = isMontserrat ? 11_940 : data.track.total - 60
      if (rq.s > (isMontserrat ? 350 : 120) && rq.s < openEnd && rq.dist < 28) {
        const maxSafeR = (rq.dist - 5.2) / 1.15
        if (maxSafeR < 1.8) return false
        rad = Math.min(rad, maxSafeR)
      } else if (rq.dist < 24) {
        const maxSafeR = (rq.dist - 4.8) / 1.15
        if (maxSafeR < 1.6) return false
        rad = Math.min(rad, maxSafeR)
      }

      const isForegroundHero = squashY === undefined && rq.dist < 110 && gy < 610 && hTreeCount < heroMax
      const yScale = squashY !== undefined ? rad * squashY : rad * (1.06 + rng() * 0.32)
      const crownOffsetY = squashY !== undefined ? -rad * 0.14 : rad * 0.28
      vDummy.position.set(px, gy + crownOffsetY, pz)
      vDummy.rotation.set(0, rng() * Math.PI * 2, 0)
      if (alpinePines && squashY === undefined) {
        // Black pine silhouettes: narrow, tall crowns instead of round broadleaf puffs
        vDummy.position.y = gy + rad * 1.1
        vDummy.scale.set(rad * 0.58, rad * 2.2, rad * 0.58)
      } else {
        vDummy.scale.set(rad, yScale, rad * (0.94 + rng() * 0.22))
      }
      vDummy.updateMatrix()

      vTint.copy(crownPal[Math.floor(rng() * crownPal.length)])
      vTint.offsetHSL((rng() - 0.5) * 0.025, (rng() - 0.5) * 0.05, (rng() - 0.5) * 0.05)

      const spruceShare = Math.max(data.forestZone?.cypressRatio ?? 0, (data.forestZone?.pineRatio ?? 0) * 0.72)
      const isConiferMtn = spruceShare > 0.22 && ((hTreeCount + gTreeCount) % 10 < spruceShare * 10)
      if (isForegroundHero) {
        heroCrownMesh.setMatrixAt(hTreeCount, vDummy.matrix)
        heroCrownMesh.setColorAt(hTreeCount, vTint)
        hTreeCount++
        pushDiorama(
          isConiferMtn ? 'cone' : 'round',
          px,
          gy - 0.1,
          pz,
          rad * (isConiferMtn ? 0.85 : 1.15),
          yScale * (isConiferMtn ? 1.85 : 1.25),
          rad * (isConiferMtn ? 0.85 : 1.15),
          isConiferMtn ? dioCypressCols[hTreeCount % dioCypressCols.length] : dioWoodlandCols[hTreeCount % dioWoodlandCols.length],
          rad >= 3.2,
          true,
        )
        if (trunkCount < trunkMax && rad >= 3.2 && rq.dist < 160) {
          vDummy.position.set(px, gy - 0.35, pz)
          vDummy.rotation.set((rng() - 0.5) * 0.08, rng() * Math.PI * 2, (rng() - 0.5) * 0.08)
          vDummy.scale.setScalar(Math.min(10.5, rad * 0.96))
          vDummy.updateMatrix()
          trunkInstMesh.setMatrixAt(trunkCount, vDummy.matrix)
          trunkCount++
        }
        return true
      }
      if (gTreeCount >= groveMax) return false
      groveMesh.setMatrixAt(gTreeCount, vDummy.matrix)
      groveMesh.setColorAt(gTreeCount, vTint)
      gTreeCount++
      if (squashY !== undefined && rad < 4.5) {
        // Low roadside maquis/collar shrub — keeps road margins clean in Diorama mode without giant tree balloons
        pushDiorama('round', px, gy, pz, rad * 1.15, Math.max(1.8, yScale * 1.35), rad * 1.15, dioOliveCols[gTreeCount % dioOliveCols.length], false, false, true)
      } else {
        pushDiorama(
          isConiferMtn ? 'cone' : 'round',
          px,
          gy - 0.15,
          pz,
          rad * (isConiferMtn ? 0.96 : 1.48),
          yScale * (isConiferMtn ? 2.25 : 1.72),
          rad * (isConiferMtn ? 0.96 : 1.48),
          isConiferMtn ? dioCypressCols[gTreeCount % dioCypressCols.length] : dioWoodlandCols[gTreeCount % dioWoodlandCols.length],
          isConiferMtn && rq.dist < 75,
          rq.dist < 32,
        )
      }
      return true
    }

    const addDenseCluster = (
      cx: number,
      cz: number,
      count: number,
      spread: number,
      rMin: number,
      rMax: number,
      minShore = 5.5,
      minRoad = 11.0,
      maxHeightY = 635,
      squashY?: number,
    ): void => {
      for (let k = 0; k < count && (gTreeCount < groveMax || hTreeCount < heroMax); k++) {
        const a = rng() * Math.PI * 2
        const d = Math.pow(rng(), 0.72) * spread
        pushGroveTree(cx + Math.cos(a) * d, cz + Math.sin(a) * d, rMin, rMax, minShore, minRoad, maxHeightY, squashY)
      }
    }

    // 1) Llobregat Riverbank Groves & 2) Clinging Feixes Shrubs (Montserrat specific)
    if (isMontserrat) {
      for (let i = 0; i < 60 && gTreeCount < groveMax; i++) {
        const pz = -1280 + (i / 60) * 2560 + (rng() - 0.5) * 40
        const sign = i % 2 === 0 ? -1 : 1
        const approxCenterX = 132 + Math.sin((pz - 60) * 0.0042) * 52
        const px = approxCenterX + sign * (27 + rng() * 20)
        const sdReal = data.shoreDist(px, pz)
        if (sdReal >= 5.5 && sdReal <= 56) {
          addDenseCluster(px, pz, 6 + Math.floor(rng() * 5), 16, 5.5, 10.5, 5.5, 9.5)
        }
      }

      const feixesCount = opts.mobile ? 110 : 260
      for (let i = 0; i < feixesCount && gTreeCount < groveMax; i++) {
        const zone = i % 3
        const cx =
          zone === 0
            ? -1250 + rng() * 770
            : zone === 1
              ? -1255 + rng() * 235
              : -1680 + rng() * 480
        const cz = zone === 0 ? 250 + rng() * 530 : zone === 1 ? -620 + rng() * 860 : -620 + rng() * 980
        if (data.nearestRoadDist(cx, cz) < 11.5 || data.waterDepth(cx, cz) > 0) continue
        const gy = data.groundHeight(cx, cz)
        if (gy < 55 || gy > 775) continue
        addDenseCluster(cx, cz, 4 + Math.floor(rng() * 4), 12 + rng() * 12, 3.2, 6.8, 5.5, 11.0, 775, 0.58)
      }
    }

    // 3) Upper Climb Corridors
    const climbClusterTarget = isAridSantorini ? 22 : isAridCappadocia ? 38 : opts.mobile ? 120 : 280
    let climbPlaced = 0
    for (let i = 0; i < climbClusterTarget * 3 && climbPlaced < climbClusterTarget && hTreeCount < heroMax; i++) {
      const sSpan = isMontserrat
        ? Math.max(500, Math.min(data.track.total - 600, 11_400))
        : Math.max(200, data.track.total - 400)
      const sM = (isMontserrat ? 500 : 120) + rng() * sSpan
      if (nearBridge(sM)) continue
      const idx = Math.min(data.track.n - 2, Math.floor(sM / 4))
      const dx = data.track.x[idx + 1] - data.track.x[idx]
      const dz = data.track.z[idx + 1] - data.track.z[idx]
      const len = Math.hypot(dx, dz) || 1
      const rx = -dz / len
      const rz = dx / len
      const side = rng() < 0.5 ? -1 : 1
      const dist = 16 + Math.pow(rng(), 1.15) * 145
      const cx = data.track.x[idx] + rx * side * dist + (rng() - 0.5) * 18
      const cz = data.track.z[idx] + rz * side * dist + (rng() - 0.5) * 18
      const before = gTreeCount + hTreeCount
      addDenseCluster(cx, cz, 4 + Math.floor(rng() * 5), 14 + rng() * 12, 6.2, 12.2, 5.5, 11.0)
      if (gTreeCount + hTreeCount > before) climbPlaced++
    }

    // 4) Interlocking Amphitheatre Woodland Waves (modulated clearing/gully mask -> zero polka-dot meatballs!)
    const minForestY = isMontserrat ? 12 : (data.worldKind === 'mountain' && data.waterStyle === 'river' ? 3.2 : 2.0)

    if (isMontserrat) {
      const amphStepX = opts.mobile ? 36 : 22
      const amphStepZ = opts.mobile ? 38 : 23
      for (let gx = -1380; gx <= -190 && gTreeCount < groveMax; gx += amphStepX) {
        for (let gz = -1250; gz <= 1050 && gTreeCount < groveMax; gz += amphStepZ) {
          const gullyWave = 0.5 + 0.5 * Math.sin(gx * 0.005 + Math.cos(gz * 0.004) * 1.5)
          if (gullyWave < 0.22 && rng() < 0.72) continue
          const px = gx + (rng() - 0.5) * amphStepX * 0.85
          const pz = gz + (rng() - 0.5) * amphStepZ * 0.85
          const gy = data.groundHeight(px, pz)
          if (gy < 14 || gy > 635) continue
          const ridgeBoost = 0.88 + gullyWave * 0.34
          pushGroveTree(px, pz, 9.5 * ridgeBoost, 18.0 * ridgeBoost, 5.5, 11.0, 635, 0.65)
          if (gullyWave > 0.55 && rng() < 0.45 && gTreeCount < groveMax) {
            pushGroveTree(px + (rng() - 0.5) * 14, pz + (rng() - 0.5) * 14, 8.2, 15.0, 5.5, 11.0, 635, 0.64)
          }
        }
      }

      // 4b) Lush willow/olive river-bank thickets framing Pont de Monistrol approaches (s=20..240)
      for (let sM = 20; sM <= 240 && gTreeCount < groveMax; sM += 18) {
        if (sM >= 90 && sM <= 180) continue
        const idx = Math.min(data.track.n - 2, Math.floor(sM / 4))
        for (const side of [-1, 1] as const) {
          const px = data.track.x[idx] + (rng() - 0.5) * 28
          const pz = data.track.z[idx] + side * (16 + rng() * 24)
          pushGroveTree(px, pz, 5.2, 9.8, 4.0, 12.0, 120, 0.68)
        }
      }

      // 5) ~140 Dense East-Valley Hedgerow & Riverside Groves (x = 210..1150, z = -1500..+1000)
      const eastGroves = opts.mobile ? 55 : 140
      for (let i = 0; i < eastGroves && gTreeCount < groveMax; i++) {
        const cx = 210 + rng() * 940
        const cz = -1500 + rng() * 2500
        if (data.waterDepth(cx, cz) > 0 || data.shoreDist(cx, cz) < 6.0 || data.nearestRoadDist(cx, cz) < 12) continue
        const gy = data.groundHeight(cx, cz)
        if (gy < 2 || gy > 520) continue
        addDenseCluster(cx, cz, 6 + Math.floor(rng() * 5), 24, 6.5, 12.5, 5.5, 11.0)
      }
    } else if (!isAridSantorini && !isAridCappadocia) {
      const boxMinX = trackMinX - 850
      const boxMaxX = trackMaxX + 850
      const boxMinZ = trackMinZ - 850
      const boxMaxZ = trackMaxZ + 850
      const spanX = Math.max(400, boxMaxX - boxMinX)
      const spanZ = Math.max(400, boxMaxZ - boxMinZ)
      const gridArea = Math.max(160_000, spanX * spanZ)
      const targetPts = opts.mobile ? 1200 : 2800
      const stepXZ = Math.max(38, Math.sqrt(gridArea / targetPts))
      const isParis = data.regionStyle === 'paris-boulevard'
      for (let gx = boxMinX; gx <= boxMaxX && gTreeCount < groveMax; gx += stepXZ) {
        for (let gz = boxMinZ; gz <= boxMaxZ && gTreeCount < groveMax; gz += stepXZ) {
          const gullyWave = 0.5 + 0.5 * Math.sin(gx * 0.0044 + Math.cos(gz * 0.0036) * 1.4)
          if (gullyWave < 0.30 && rng() < 0.78) continue
          const px = gx + (rng() - 0.5) * stepXZ * 0.85
          const pz = gz + (rng() - 0.5) * stepXZ * 0.85
          if (isParis && Math.abs(pz - 80) < 42 && px > -740 && px < 80) continue
          const gy = data.groundHeight(px, pz)
          if (gy < minForestY || gy > effectiveMaxY) continue
          if (
            data.worldKind !== 'mountain' &&
            (Math.abs(data.groundHeight(px + 4, pz) - data.groundHeight(px - 4, pz)) > 5.2 ||
              Math.abs(data.groundHeight(px, pz + 4) - data.groundHeight(px, pz - 4)) > 5.2)
          ) {
            continue
          }
          // Cluster trees into lush Oga forest stands & bocage hedgerows rather than scattered polka dots
          const ridgeBoost = 0.84 + gullyWave * 0.36
          const standCount = gullyWave > 0.62 ? (opts.mobile ? 2 : 4) : 2
          addDenseCluster(px, pz, standCount, 14 + gullyWave * 12, 6.2 * ridgeBoost, 13.5 * ridgeBoost, 5.5, 10.5, effectiveMaxY, 0.68)
        }
      }
    }

    // 7a) Rocacorba: the climb runs through a closed oak and chestnut wood, so crowd both verges with crowns
    if (palMode === 'chestnut') {
      const woodStart = Math.min(data.track.total * 0.18, 2400)
      for (let sM = woodStart; sM < data.track.total - 60 && gTreeCount < groveMax; sM += opts.mobile ? 16 : 9) {
        const idx = Math.min(data.track.n - 2, Math.floor(sM / 4))
        const dx = data.track.x[idx + 1] - data.track.x[idx]
        const dz = data.track.z[idx + 1] - data.track.z[idx]
        const len = Math.hypot(dx, dz) || 1
        const rx = -dz / len
        const rz = dx / len
        for (const side of [-1, 1] as const) {
          const dist = 12.5 + Math.pow(rng(), 1.4) * 46
          pushGroveTree(data.track.x[idx] + rx * side * dist + (rng() - 0.5) * 5, data.track.z[idx] + rz * side * dist + (rng() - 0.5) * 5, 4.4, 7.4, 5.5, 11.5, effectiveMaxY)
        }
      }
    }

    // 6) Interlocking Mountain Valley & Outer Slope Groves
    const valleyClusterTarget = data.forestZone?.valleyClusterTarget ?? (opts.mobile ? 180 : 380)
    let valleyPlaced = 0
    for (let attempt = 0; attempt < valleyClusterTarget * 4 && valleyPlaced < valleyClusterTarget && gTreeCount < groveMax; attempt++) {
      const cx = isMontserrat
        ? -120 - Math.pow(rng(), 0.85) * 1950
        : trackMinX - 950 + rng() * (trackMaxX - trackMinX + 1900)
      const cz = isMontserrat
        ? -1550 + rng() * 2700
        : trackMinZ - 950 + rng() * (trackMaxZ - trackMinZ + 1900)
      if (data.nearestRoadDist(cx, cz) < 12.5 || data.waterDepth(cx, cz) > 0) continue
      const gy = data.groundHeight(cx, cz)
      if (gy < minForestY || gy > effectiveMaxY) continue
      addDenseCluster(cx, cz, 5 + Math.floor(rng() * 5), 16 + rng() * 14, 5.8, 12.6, 5.5, 10.5, effectiveMaxY)
      valleyPlaced++
    }

    // 7) Low Maquis / Underbrush Shrub Collar (~1800 squashed shrubs hugging road verges, villages & cliff toes)
    const maquisMax = isAridSantorini ? 140 : isAridCappadocia ? 220 : opts.mobile ? 700 : 1800
    let maquisPlaced = 0
    for (let i = 0; i < maquisMax * 2 && maquisPlaced < maquisMax && gTreeCount < groveMax; i++) {
      const sM = rng() * data.track.total
      if (nearBridge(sM)) continue
      const idx = Math.min(data.track.n - 2, Math.floor(sM / 4))
      const dx = data.track.x[idx + 1] - data.track.x[idx]
      const dz = data.track.z[idx + 1] - data.track.z[idx]
      const len = Math.hypot(dx, dz) || 1
      const rx = -dz / len
      const rz = dx / len
      const side = rng() < 0.5 ? -1 : 1
      const dist = 8.4 + rng() * 11.0
      const px = data.track.x[idx] + rx * side * dist + (rng() - 0.5) * 3.2
      const pz = data.track.z[idx] + rz * side * dist + (rng() - 0.5) * 3.2
      if (pushGroveTree(px, pz, 1.6, 3.0, 4.5, 8.4, 660, 0.45)) maquisPlaced++
    }

    // 7b) Downhill road-shelf verge shrub fringe hiding the subgrade polygon crease
    const vergeStart = isMontserrat ? 1200 : 120
    const vergeEnd = isMontserrat ? 11_500 : Math.max(200, data.track.total - 100)
    const vergeStep = isAridSantorini || isAridCappadocia ? 78 : 26
    for (let sM = vergeStart; sM < vergeEnd && gTreeCount < groveMax; sM += vergeStep) {
      if (nearBridge(sM)) continue
      const idx = Math.min(data.track.n - 2, Math.floor(sM / 4))
      const dx = data.track.x[idx + 1] - data.track.x[idx]
      const dz = data.track.z[idx + 1] - data.track.z[idx]
      const len = Math.hypot(dx, dz) || 1
      const rx = -dz / len
      const rz = dx / len
      for (const side of [-1, 1] as const) {
        const dist = 7.8 + rng() * 3.2
        const px = data.track.x[idx] + rx * side * dist
        const pz = data.track.z[idx] + rz * side * dist
        if (data.groundHeight(px, pz) < data.track.y[idx] - 1.8) {
          pushGroveTree(px, pz, 1.5, 2.5, 4.0, 7.6, effectiveMaxY, 0.42)
        }
      }
    }

    // 7c) Clinging holm-oak shrubs tucking along the Monestir terrace cliff lip
    if (isMontserrat) {
      for (let i = 0; i < 36 && gTreeCount < groveMax; i++) {
        const px = -1236 + rng() * 24
        const pz = -345 + rng() * 230
        pushGroveTree(px, pz, 2.2, 4.6, 4.0, 8.0, 585, 0.45)
      }
    }

    if (!isMedBiome && !isConiferBiome) {
      for (const h of [
        { s: 34, side: -9.5, rMin: 4.4, rMax: 5.8 },
        { s: 62, side: 10.5, rMin: 4.2, rMax: 5.5 },
        { s: 185, side: -10.5, rMin: 4.5, rMax: 6.0 },
        { s: 320, side: 11.0, rMin: 4.4, rMax: 5.8 },
      ]) {
        const idx = Math.min(data.track.n - 2, Math.max(0, Math.floor(h.s / 4)))
        const dx = data.track.x[idx + 1] - data.track.x[idx]
        const dz = data.track.z[idx + 1] - data.track.z[idx]
        const len = Math.hypot(dx, dz) || 1
        pushGroveTree(data.track.x[idx] + (-dz / len) * h.side, data.track.z[idx] + (dx / len) * h.side, h.rMin, h.rMax, 4.0, 8.2, effectiveMaxY)
      }
    }

    // 3c. 3D Shadow-Casting Alpine Spruces, Lombardy Poplars & Italian Cypresses
    const useSpruceGeo = isConiferBiome && data.worldKind === 'mountain'
    cypressGeo = useSpruceGeo ? buildAlpineSpruceCardGeo() : buildCypressCardGeo()
    const cyMax = alpinePines ? (opts.mobile ? 300 : 760) : opts.mobile ? 180 : 380
    const cyMat = opts.cypressMat ?? puffMat
    const cyMesh = new THREE.InstancedMesh(cypressGeo, cyMat, cyMax)
    cyMesh.castShadow = !!opts.cypressDepthMat
    cyMesh.receiveShadow = true
    if (opts.cypressDepthMat) cyMesh.customDepthMaterial = opts.cypressDepthMat
    let cyCount = 0
    const cyPal = useSpruceGeo
      ? [new THREE.Color('#c8dec6'), new THREE.Color('#d8e8cf'), new THREE.Color('#b6d0b4')]
      : [new THREE.Color('#eef2e6'), new THREE.Color('#dde7d6'), new THREE.Color('#d2dfc9')]

    const pushCypress = (px: number, pz: number, hMin: number, hMax: number): void => {
      if (cyCount >= cyMax) return
      const rq = data.nearestRoad(px, pz)
      if (data.waterDepth(px, pz) > 0 || data.shoreDist(px, pz) < 3.5 || rq.dist < 6.2) return
      if (nearHeroCamera(px, pz)) return
      if (opts.villagePlan.isOnStreetOrPlaza(px, pz, 1.0) || opts.villagePlan.isInsideHouse(px, pz, 1.4)) return
      const gy = data.groundHeight(px, pz)
      if (gy < 1.5 || gy > effectiveMaxY) return
      if (rq.s > (isMontserrat ? 1900 : 300) && rq.s < (isMontserrat ? 11_940 : data.track.total - 60) && gy < rq.roadY - 1.5 && rq.dist < 22) return
      if (
        Math.abs(data.groundHeight(px + 2, pz) - data.groundHeight(px - 2, pz)) > 2.2 ||
        Math.abs(data.groundHeight(px, pz + 2) - data.groundHeight(px, pz - 2)) > 2.2
      ) {
        return
      }
      const h = hMin + rng() * (hMax - hMin)
      const seatY =
        Math.min(
          gy,
          data.groundHeight(px + 1.5, pz),
          data.groundHeight(px - 1.5, pz),
          data.groundHeight(px, pz + 1.5),
          data.groundHeight(px, pz - 1.5),
        ) - 1.15
      vDummy.position.set(px, seatY, pz)
      vDummy.rotation.set((rng() - 0.5) * 0.08, rng() * Math.PI, (rng() - 0.5) * 0.08)
      const wScale = useSpruceGeo ? h * 0.58 : h * 0.44
      vDummy.scale.set(wScale, h, wScale)
      vDummy.updateMatrix()
      cyMesh.setMatrixAt(cyCount, vDummy.matrix)
      vTint.copy(cyPal[cyCount % cyPal.length])
      cyMesh.setColorAt(cyCount, vTint)
      cyCount++
      pushDiorama('cone', px, seatY + 0.9, pz, h * 0.46, h * 1.02, h * 0.46, dioCypressCols[cyCount % dioCypressCols.length], false, true)

      // Base-collar shrub grounding every cypress/spruce trunk onto its slope
      pushGroveTree(px + (rng() - 0.5) * 1.4, pz + (rng() - 0.5) * 1.4, 2.0, 3.2, 3.0, 6.0, effectiveMaxY, 0.42)
    }

    const wantCypresses = (data.forestZone?.cypressRatio ?? (isMedBiome ? 0.35 : 0.0)) > 0.14 || useSpruceGeo
    if (wantCypresses) {
      for (const p of opts.villagePlan.plazas) {
        const c = Math.cos(p.yaw)
        const s = Math.sin(p.yaw)
        for (const [lx, lz] of [
          [-p.width * 0.44, -p.depth * 0.42],
          [p.width * 0.44, p.depth * 0.42],
        ]) {
          pushCypress(p.cx + lx * c + lz * s, p.cz - lx * s + lz * c, 9.5, 13.8)
        }
      }
    }

    const cypressSegs = isMontserrat
      ? [
          { s0: 18, s1: 72, count: 22, latMin: 8.5, latMax: 32 },
          { s0: 220, s1: 710, count: 62, latMin: 11.0, latMax: 52 },
          { s0: 5520, s1: 5760, count: 24, latMin: 10.5, latMax: 38 },
          { s0: 11_500, s1: 12_120, count: 32, latMin: 9.5, latMax: 32 },
        ]
      : (data.villageSpecs ?? []).map((vs) => ({
          s0: vs.sStart,
          s1: vs.sEnd,
          count: vs.density === 'town' ? 28 : 16,
          latMin: 9.5,
          latMax: 36,
        }))

    if (wantCypresses) {
      for (const seg of cypressSegs) {
        for (let i = 0; i < seg.count && cyCount < cyMax; i++) {
          const sM = seg.s0 + (i / Math.max(1, seg.count - 1)) * (seg.s1 - seg.s0) + (rng() - 0.5) * 14
          const idx = Math.min(data.track.n - 2, Math.max(0, Math.floor(sM / 4)))
          const dx = data.track.x[idx + 1] - data.track.x[idx]
          const dz = data.track.z[idx + 1] - data.track.z[idx]
          const len = Math.hypot(dx, dz) || 1
          const rx = -dz / len
          const rz = dx / len
          const side = i % 2 === 0 ? -1 : 1
          const lat = seg.latMin + rng() * (seg.latMax - seg.latMin)
          pushCypress(data.track.x[idx] + rx * side * lat, data.track.z[idx] + rz * side * lat, 9.5, 16.5)
        }
      }
    }

    // Alpine spruce forest stands lining conifer mountain climb corridors & slopes
    if (useSpruceGeo) {
      const spruceSpan = alpinePines ? data.track.total - 60 : Math.min(data.track.total - 60, 3200)
      for (let sSp = 40; sSp < spruceSpan && cyCount < cyMax; sSp += alpinePines ? 16 : 36) {
        if (nearBridge(sSp)) continue
        const idx = Math.min(data.track.n - 2, Math.floor(sSp / 4))
        const dx = data.track.x[idx + 1] - data.track.x[idx]
        const dz = data.track.z[idx + 1] - data.track.z[idx]
        const len = Math.hypot(dx, dz) || 1
        const rx = -dz / len
        const rz = dx / len
        for (const side of [-1, 1]) {
          if (rng() < 0.3) continue
          const lat = 9.5 + rng() * 44
          pushCypress(
            data.track.x[idx] + rx * side * lat + (rng() - 0.5) * 8,
            data.track.z[idx] + rz * side * lat + (rng() - 0.5) * 8,
            12.5,
            21.0,
          )
        }
      }
      // Alt Ter black-pine forest climbing the valley flanks up to the treeline
      if (alpinePines) {
        for (let attempt = 0; attempt < cyMax * 6 && cyCount < cyMax; attempt++) {
          const px = trackMinX - 700 + rng() * (trackMaxX - trackMinX + 1400)
          const pz = trackMinZ - 700 + rng() * (trackMaxZ - trackMinZ + 1400)
          if (data.nearestRoadDist(px, pz) < 14) continue
          pushCypress(px, pz, 11.0, 19.5)
        }
      }
    }

    // Classic French Roadside Tree Avenues (Lombardy poplars & arching oaks framing chase & drone vistas)
    const reg = data.regionStyle ?? ''
    const isPoplarAllee =
      reg === 'loire-chateau' ||
      reg === 'normandy-coast' ||
      reg === 'provence-lavender' ||
      reg === 'burgundy-gold' ||
      reg === 'champagne-vineyard' ||
      reg === 'alsace-wine' ||
      reg === 'dordogne-cliff'
    const isOakAllee =
      reg === 'flanders-pave' ||
      reg === 'paris-boulevard' ||
      reg === 'bretagne-granite' ||
      reg === 'languedoc-citadel' ||
      reg === 'auvergne-volcano' ||
      reg === 'loire-chateau' ||
      reg === 'normandy-coast' ||
      reg === 'burgundy-gold' ||
      reg === 'champagne-vineyard'

    if (isPoplarAllee) {
      const maxPopS = Math.min(data.track.total - 60, 1450)
      for (let sPop = 26; sPop < maxPopS && cyCount < cyMax; sPop += 28) {
        if (nearBridge(sPop)) continue
        const idx = Math.min(data.track.n - 2, Math.max(0, Math.floor(sPop / 4)))
        const dx = data.track.x[idx + 1] - data.track.x[idx]
        const dz = data.track.z[idx + 1] - data.track.z[idx]
        const len = Math.hypot(dx, dz) || 1
        const rx = -dz / len
        const rz = dx / len
        for (const side of [-1, 1]) {
          if (reg === 'normandy-coast' && side === 1) continue
          const lat = 8.6 + rng() * 2.6
          pushCypress(
            data.track.x[idx] + rx * side * lat + (rng() - 0.5) * 1.8,
            data.track.z[idx] + rz * side * lat + (rng() - 0.5) * 1.8,
            14.5,
            21.5,
          )
        }
      }
    }

    if (isOakAllee) {
      const maxOakS = Math.min(data.track.total - 60, 1350)
      const stepOak = reg === 'paris-boulevard' ? 22 : 30
      for (let sOak = 24; sOak < maxOakS && hTreeCount < heroMax; sOak += stepOak) {
        if (nearBridge(sOak)) continue
        const idx = Math.min(data.track.n - 2, Math.max(0, Math.floor(sOak / 4)))
        const dx = data.track.x[idx + 1] - data.track.x[idx]
        const dz = data.track.z[idx + 1] - data.track.z[idx]
        const len = Math.hypot(dx, dz) || 1
        const rx = -dz / len
        const rz = dx / len
        for (const side of [-1, 1]) {
          if (reg === 'normandy-coast' && side === 1) continue
          const lat = reg === 'paris-boulevard' ? 8.8 + rng() * 1.4 : 9.4 + rng() * 3.8
          pushGroveTree(
            data.track.x[idx] + rx * side * lat + (rng() - 0.5) * 2.4,
            data.track.z[idx] + rz * side * lat + (rng() - 0.5) * 2.4,
            4.2,
            6.2,
            4.0,
            8.4,
            effectiveMaxY,
          )
        }
      }
    }

    if (reg === 'paris-boulevard') {
      for (let qz = -180; qz <= 860 && hTreeCount < heroMax; qz += 32) {
        const rx = 255 + Math.sin((qz - 460) * 0.0022) * 52
        for (const side of [-36, 36]) {
          pushGroveTree(rx + side, qz, 4.0, 5.4, 3.0, 7.5, effectiveMaxY)
        }
      }
      for (let k = -740; k <= 170 && hTreeCount < heroMax; k += 28) {
        for (const tz of [46, 116, 240, 495, -110]) {
          pushGroveTree(k, tz, 4.2, 5.8, 3.5, 8.2, effectiveMaxY)
        }
      }
    }

    // Santa Cecília church cypresses
    if (isMontserrat && data.chapelAt) {
      pushCypress(data.chapelAt.x - 10, data.chapelAt.z - 8, 10.5, 13.5)
      pushCypress(data.chapelAt.x - 9, data.chapelAt.z + 9, 9.8, 12.8)
    }

    cyMesh.count = cyCount
    cyMesh.instanceMatrix.needsUpdate = true
    if (cyMesh.instanceColor) cyMesh.instanceColor.needsUpdate = true
    ghibliGroup.add(cyMesh)
    treeCount += cyCount

    // Ground standalone valley masies & Santa Cecília uphill hillside with lush under-shrubs
    const extraCollars: Array<[number, number, number, number]> = isMontserrat
      ? [
          [-85, 260, 12, 3.6],
          [-24, 215, 11, 3.4],
          [68, 285, 12, 3.5],
          [195, -135, 11, 3.4],
          [260, 145, 12, 3.6],
        ]
      : (data.masiaSpecs ?? []).map((m) => [m.x, m.z, 12, 3.6])
    for (const [mx, mz, spread, rMax] of extraCollars) {
      addDenseCluster(mx, mz, 4, spread, 2.2, rMax, 3.5, 12.0, effectiveMaxY, 0.42)
    }
    if (isMontserrat) {
      for (let sM = 5550; sM <= 5750 && gTreeCount < groveMax; sM += 18) {
        const idx = Math.min(data.track.n - 2, Math.floor(sM / 4))
        const dx = data.track.x[idx + 1] - data.track.x[idx]
        const dz = data.track.z[idx + 1] - data.track.z[idx]
        const len = Math.hypot(dx, dz) || 1
        const dist = 16 + rng() * 20
        pushGroveTree(
          data.track.x[idx] + (dz / len) * dist,
          data.track.z[idx] - (dx / len) * dist,
          2.4,
          4.2,
          4.0,
          12.0,
          540,
          0.44,
        )
      }
    }

    groveMesh.count = gTreeCount
    groveMesh.frustumCulled = false
    groveMesh.instanceMatrix.needsUpdate = true
    if (groveMesh.instanceColor) groveMesh.instanceColor.needsUpdate = true
    heroCrownMesh.count = hTreeCount
    heroCrownMesh.frustumCulled = false
    heroCrownMesh.instanceMatrix.needsUpdate = true
    if (heroCrownMesh.instanceColor) heroCrownMesh.instanceColor.needsUpdate = true
    trunkInstMesh.count = trunkCount
    trunkInstMesh.frustumCulled = false
    trunkInstMesh.instanceMatrix.needsUpdate = true
    cyMesh.frustumCulled = false
    ghibliGroup.add(groveMesh, heroCrownMesh, trunkInstMesh)
    treeCount = baseTreeCount + gTreeCount + hTreeCount + cyCount
  }

  // 4. Instanced Wildflower & Painterly Grass Meadow Clusters along road-cut cliffs, switchbacks & foreground verges
  const tuftGeo = new THREE.BufferGeometry()
  const tw = data.worldKind === 'mountain' ? 0.48 : 0.56
  const th = data.worldKind === 'mountain' ? 0.45 : 0.72
  const tPos: number[] = []
  const tNorm: number[] = []
  const tUv: number[] = []
  const tIdx: number[] = []
  const clusterOffsets: Array<[number, number, number]> = [
    [0, 0, 0.25],
    [-0.45, 0.28, 1.05],
    [0.48, -0.24, 2.1],
  ]
  for (const [ox, oz, baseRot] of clusterOffsets) {
    for (let p = 0; p < 2; p++) {
      const a = baseRot + (p * Math.PI) / 2
      const dx = Math.cos(a) * tw
      const dz = Math.sin(a) * tw
      const nx = -Math.sin(a) * 0.75
      const nz = Math.cos(a) * 0.75
      const base = tPos.length / 3
      tPos.push(
        ox - dx, 0, oz - dz,
        ox + dx, 0, oz + dz,
        ox + dx * 1.05, th, oz + dz * 1.05,
        ox - dx * 1.05, th, oz - dz * 1.05,
      )
      tNorm.push(
        nx * 0.6, 0.8, nz * 0.6,
        nx * 0.6, 0.8, nz * 0.6,
        nx * 0.4, 0.92, nz * 0.4,
        nx * 0.4, 0.92, nz * 0.4,
      )
      tUv.push(0, 0, 1, 0, 1, 1, 0, 1)
      tIdx.push(base, base + 1, base + 2, base, base + 2, base + 3)
    }
  }
  tuftGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3))
  tuftGeo.setAttribute('normal', new THREE.Float32BufferAttribute(tNorm, 3))
  tuftGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tUv, 2))
  tuftGeo.setIndex(tIdx)

  const grassMax = data.worldKind === 'mountain' ? (opts.mobile ? 2000 : 4200) : opts.mobile ? 1800 : 3400
  const tuftMesh = new THREE.InstancedMesh(tuftGeo, opts.grassTuftMat, grassMax)
  tuftMesh.receiveShadow = true
  tuftMesh.castShadow = false

  const dummy = new THREE.Object3D()
  const gCol = new THREE.Color()
  const gTints =
    data.biomeMode === 'santorini-caldera' || data.biomeMode === 'cappadocia-tuff'
      ? [
          new THREE.Color('#b8a464'),
          new THREE.Color('#9e8d52'),
          new THREE.Color('#787e48'),
          new THREE.Color('#c6ad6e'),
        ]
      : data.biomeMode === 'lavender'
      ? [
          new THREE.Color('#643eb0'),
          new THREE.Color('#7b52c6'),
          new THREE.Color('#9ed052'),
          new THREE.Color('#8bc24a'),
        ]
      : data.worldKind === 'mountain'
        ? [
            new THREE.Color('#a6d458'),
            new THREE.Color('#8fc44a'),
            new THREE.Color('#d9c44c'),
            new THREE.Color('#7eb84c'),
          ]
        : [
            new THREE.Color('#b6dd60'),
            new THREE.Color('#9ed052'),
            new THREE.Color('#d85a48'),
            new THREE.Color('#8ac44a'),
          ]

  let gCount = 0
  // Foreground wildflower clusters clustered lushly across both sides & climb verges
  for (let i = 0; i < grassMax; i++) {
    let sM: number
    let forceRightMeadow = false
    if (data.worldKind === 'mountain' || data.id !== 'costa-brava-ghibli') {
      if (i < grassMax * 0.22) {
        sM = rng() * 240
        forceRightMeadow = i % 2 === 0
      } else if (i < grassMax * 0.38) {
        sM = 240 + rng() * 460
      } else if (i < grassMax * 0.50) {
        sM = 5300 + rng() * 640
      } else if (i < grassMax * 0.60) {
        sM = 11_350 + rng() * 620
      } else {
        sM = 700 + rng() * Math.max(400, data.track.total - 1300)
      }
      if (nearBridge(sM)) continue
    } else {
      if (i < grassMax * 0.45) sM = Math.pow(rng(), 1.45) * 420
      else if (i < grassMax * 0.62) sM = 6320 + rng() * 560
      else if (i < grassMax * 0.78) sM = 14_100 + rng() * 880
      else sM = rng() * data.track.total
    }
    const idx = Math.min(data.track.n - 2, Math.floor(sM / 4))
    const dx = data.track.x[idx + 1] - data.track.x[idx]
    const dz = data.track.z[idx + 1] - data.track.z[idx]
    const len = Math.hypot(dx, dz) || 1
    const rx = -dz / len
    const rz = dx / len

    const onLeftCliff = forceRightMeadow ? false : rng() < (data.worldKind === 'mountain' ? 0.55 : 0.72)
    const lat = forceRightMeadow ? 5.6 + rng() * 9.5 : onLeftCliff ? -(4.4 + rng() * 8.5) : 4.8 + rng() * 6.5
    const px = data.track.x[idx] + rx * lat + (rng() - 0.5) * 3.4
    const pz = data.track.z[idx] + rz * lat + (rng() - 0.5) * 3.4
    const rd = data.nearestRoadDist(px, pz)
    if (rd < (data.biomeMode === 'paris-boulevard' ? 22.0 : 5.4)) continue
    if (data.biomeMode === 'lavender' && rd > 16.5) continue
    if (!forceRightMeadow && opts.villagePlan.townCorridors.some((tc) => sM >= tc.sStart - 4 && sM <= tc.sEnd + 4 && rd < 11.5)) {
      continue
    }
    if (opts.villagePlan.isOnStreetOrPlaza(px, pz, 0.9) || opts.villagePlan.isInsideHouse(px, pz, 0.8)) continue
    if (opts.villagePlan.urbanBlendAt(px, pz) > 0.06) continue
    const gy = data.groundHeight(px, pz)
    if (gy < 1.2 || data.waterDepth(px, pz) > 0) continue
    const gA = data.groundHeight(px + 0.9, pz)
    const gB = data.groundHeight(px - 0.9, pz)
    const gC = data.groundHeight(px, pz + 0.9)
    const gD = data.groundHeight(px, pz - 0.9)
    if (Math.max(Math.abs(gA - gB), Math.abs(gC - gD)) > 0.65) continue
    const seatY = Math.min(gy, gA, gB, gC, gD) - 0.14
    if (data.snowLineY && gy > data.snowLineY - 75) continue

    const sc = 0.75 + rng() * 0.95
    dummy.position.set(px, seatY, pz)
    dummy.rotation.set(0, rng() * Math.PI * 2, 0)
    dummy.scale.set(sc, sc * (0.85 + rng() * 0.45), sc)
    dummy.updateMatrix()
    tuftMesh.setMatrixAt(gCount, dummy.matrix)
    gCol.copy(gTints[Math.floor(rng() * gTints.length)])
    tuftMesh.setColorAt(gCount, gCol)
    gCount++
  }

  tuftMesh.count = gCount
  tuftMesh.instanceMatrix.needsUpdate = true
  if (tuftMesh.instanceColor) tuftMesh.instanceColor.needsUpdate = true
  ghibliGroup.add(tuftMesh)

  const dioramaFoliage = opts.dioramaClayMat ? buildDioramaFoliageGroup(dioramaPlacements, opts.dioramaClayMat) : null
  if (dioramaFoliage) {
    group.add(dioramaFoliage.group)
  }

  return {
    group,
    treeCount,
    grassTuftCount: gCount,
    setStyleMode: (mode) => {
      const isDio = mode === 'diorama'
      ghibliGroup.visible = !isDio
      if (dioramaFoliage) dioramaFoliage.group.visible = isDio
    },
    dispose: () => {
      barkGeo.dispose()
      canopyGeo.dispose()
      tuftGeo.dispose()
      groveGeo?.dispose()
      heroCrownGeo?.dispose()
      trunkGeo?.dispose()
      cypressGeo?.dispose()
      dioramaFoliage?.dispose()
    },
  }
}
