import * as THREE from 'three'
import type { AtelierStyleMode, AtelierWorldData } from '../types'
import type { VillagePlan } from './village-layout'

export interface AtelierLifeResult {
  group: THREE.Group
  villagerCount: number
  vehicleCount: number
  birdCount: number
  setStyleMode(mode: AtelierStyleMode): void
  update(dt: number, elapsed: number): void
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

class ColoredGeoAcc {
  pos: number[] = []
  norm: number[] = []
  uv: number[] = []
  col: number[] = []
  idx: number[] = []

  addPart(geo: THREE.BufferGeometry, tx: number, ty: number, tz: number, tint: THREE.Color, rx = 0, ry = 0, rz = 0): void {
    const g = geo.index ? geo.toNonIndexed() : geo.clone()
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(tx, ty, tz),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YZX')),
      new THREE.Vector3(1, 1, 1),
    )
    g.applyMatrix4(m)
    const pa = g.attributes.position.array
    const na = g.attributes.normal.array
    const ua = g.attributes.uv?.array
    const count = pa.length / 3
    const base = this.pos.length / 3
    for (let i = 0; i < count; i++) {
      this.pos.push(pa[i * 3], pa[i * 3 + 1], pa[i * 3 + 2])
      this.norm.push(na[i * 3], na[i * 3 + 1], na[i * 3 + 2])
      if (ua) this.uv.push(ua[i * 2], ua[i * 2 + 1])
      else this.uv.push(0.5, 0.5)
      this.col.push(tint.r, tint.g, tint.b)
      this.idx.push(base + i)
    }
    g.dispose()
  }

  toGeometry(): THREE.BufferGeometry {
    const out = new THREE.BufferGeometry()
    out.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    out.setAttribute('normal', new THREE.Float32BufferAttribute(this.norm, 3))
    out.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    out.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    out.setIndex(this.idx)
    return out
  }
}

function polylineLength(pts: Array<[number, number]>): number {
  let acc = 0
  for (let i = 1; i < pts.length; i++) {
    acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
  }
  return acc
}

function samplePolylinePoint(
  pts: Array<[number, number]>,
  closed: boolean,
  dist: number,
  totalLen: number,
): { x: number; z: number; tx: number; tz: number } {
  const n = pts.length
  const segTotal = closed ? n : n - 1
  const cl = Math.max(0, Math.min(totalLen, dist))
  let acc = 0
  for (let i = 0; i < segTotal; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % n]
    const dx = b[0] - a[0]
    const dz = b[1] - a[1]
    const seg = Math.hypot(dx, dz) || 1
    if (acc + seg >= cl || i === segTotal - 1) {
      const t = Math.max(0, Math.min(1, (cl - acc) / seg))
      return {
        x: a[0] + dx * t,
        z: a[1] + dz * t,
        tx: dx / seg,
        tz: dz / seg,
      }
    }
    acc += seg
  }
  return { x: pts[0][0], z: pts[0][1], tx: 1, tz: 0 }
}

function sampleTrackAtS(data: AtelierWorldData, s: number): { x: number; y: number; z: number; tx: number; tz: number; pitch: number } {
  const { track } = data
  const cl = Math.max(2, Math.min(track.total - 2, s))
  const exact = cl / 4
  const i0 = Math.min(track.n - 2, Math.floor(exact))
  const t = exact - i0
  const x = track.x[i0] + (track.x[i0 + 1] - track.x[i0]) * t
  const y = track.y[i0] + (track.y[i0 + 1] - track.y[i0]) * t
  const z = track.z[i0] + (track.z[i0 + 1] - track.z[i0]) * t

  const ia = Math.max(0, i0 - 1)
  const ib = Math.min(track.n - 1, i0 + 2)
  const dx = track.x[ib] - track.x[ia]
  const dy = track.y[ib] - track.y[ia]
  const dz = track.z[ib] - track.z[ia]
  const horiz = Math.hypot(dx, dz) || 1
  return {
    x,
    y,
    z,
    tx: dx / horiz,
    tz: dz / horiz,
    pitch: Math.atan2(dy, horiz),
  }
}

function makeSailboatGeometry(stripeCol: THREE.Color): THREE.BufferGeometry {
  const acc = new ColoredGeoAcc()
  const white = new THREE.Color('#fbf7ef')
  const sailCol = new THREE.Color('#fffdf4')
  const mastCol = new THREE.Color('#eef2f6')
  const glassCol = new THREE.Color('#274157')

  const hull = new THREE.BoxGeometry(7.2, 0.85, 2.3)
  const hp = hull.attributes.position
  for (let i = 0; i < hp.count; i++) {
    const vx = hp.getX(i)
    const vy = hp.getY(i)
    const vz = hp.getZ(i)
    const bowT = Math.max(0, vx / 3.6)
    const taper = bowT > 0.12 ? 1 - Math.pow((bowT - 0.12) / 0.88, 1.3) * 0.9 : 1
    const keelTaper = vy < 0 ? 0.65 : 1.0
    hp.setXYZ(i, vx, vy + (vy > 0 ? bowT * 0.34 : 0), vz * taper * keelTaper)
  }
  hull.computeVertexNormals()
  acc.addPart(hull, 0, 0.42, 0, white)
  hull.dispose()

  acc.addPart(new THREE.BoxGeometry(5.2, 0.18, 2.2), -0.3, 0.56, 0, stripeCol)
  acc.addPart(new THREE.BoxGeometry(2.6, 0.46, 1.45), -0.4, 0.98, 0, white)
  acc.addPart(new THREE.BoxGeometry(1.7, 0.22, 1.5), -0.1, 1.02, 0, glassCol)
  acc.addPart(new THREE.CylinderGeometry(0.055, 0.085, 9.6, 6), 0.2, 5.5, 0, mastCol)
  acc.addPart(new THREE.BoxGeometry(3.4, 0.08, 0.08), -1.5, 2.0, 0, mastCol)

  // Billowed triangular mainsail + foresail jib
  const mainSail = new THREE.ConeGeometry(1.75, 7.2, 3)
  mainSail.scale(1.0, 1.0, 0.08)
  acc.addPart(mainSail, -1.5, 5.7, 0.14, sailCol)
  mainSail.dispose()

  const jibSail = new THREE.ConeGeometry(1.15, 6.0, 3)
  jibSail.scale(1.0, 1.0, 0.08)
  acc.addPart(jibSail, 1.75, 4.7, 0.1, sailCol)
  jibSail.dispose()

  return acc.toGeometry()
}

function makeFishingLlagutGeometry(hullCol: THREE.Color): THREE.BufferGeometry {
  const acc = new ColoredGeoAcc()
  const deckCol = new THREE.Color('#c8935b')
  const trimCol = new THREE.Color('#fbf6ea')
  const wakeCol = new THREE.Color('#eef9fc')

  acc.addPart(new THREE.BoxGeometry(4.4, 0.52, 1.55), 0, 0.24, 0, hullCol)
  acc.addPart(new THREE.BoxGeometry(3.8, 0.14, 1.32), 0, 0.52, 0, deckCol)
  acc.addPart(new THREE.BoxGeometry(1.35, 0.52, 1.05), 0.3, 0.78, 0, trimCol)
  acc.addPart(new THREE.BoxGeometry(2.6, 0.04, 1.3), -3.2, 0.03, 0, wakeCol)
  return acc.toGeometry()
}

function makeVintageCarGeometry(bodyCol: THREE.Color): THREE.BufferGeometry {
  const acc = new ColoredGeoAcc()
  const creamRoof = new THREE.Color('#f7f2e4')
  const glassCol = new THREE.Color('#193654')
  const wheelCol = new THREE.Color('#1e242c')
  const chromeCol = new THREE.Color('#dde4ec')
  const lampCol = new THREE.Color('#fff4cc')
  const tailLampCol = new THREE.Color('#d84a3c')

  // Tapered European sedan lower chassis & gently sloped nose/boot
  const bodyGeo = new THREE.BoxGeometry(3.65, 0.54, 1.54, 4, 1, 2)
  const bp = bodyGeo.attributes.position
  for (let i = 0; i < bp.count; i++) {
    const vx = bp.getX(i)
    const vy = bp.getY(i)
    const vz = bp.getZ(i)
    if (vy > 0.1 && vx > 0.85) {
      bp.setY(i, vy - ((vx - 0.85) / 0.97) * 0.11)
      bp.setZ(i, vz * (1 - ((vx - 0.85) / 0.97) * 0.08))
    } else if (vy > 0.1 && vx < -1.1) {
      bp.setY(i, vy - ((-vx - 1.1) / 0.72) * 0.08)
    }
  }
  bodyGeo.computeVertexNormals()
  acc.addPart(bodyGeo, 0, 0.48, 0, bodyCol)
  bodyGeo.dispose()

  // Sloped windshield & greenhouse cabin
  const cabinGeo = new THREE.BoxGeometry(1.88, 0.44, 1.32, 2, 1, 2)
  const cp = cabinGeo.attributes.position
  for (let i = 0; i < cp.count; i++) {
    const vx = cp.getX(i)
    const vy = cp.getY(i)
    const vz = cp.getZ(i)
    if (vy > 0) {
      cp.setX(i, vx * 0.82 - (vx > 0 ? 0.12 : 0))
      cp.setZ(i, vz * 0.9)
    }
  }
  cabinGeo.computeVertexNormals()
  acc.addPart(cabinGeo, -0.16, 0.93, 0, glassCol)
  cabinGeo.dispose()

  const roofCap = new THREE.CylinderGeometry(0.62, 0.68, 1.52, 8)
  roofCap.rotateZ(Math.PI * 0.5)
  roofCap.scale(1.0, 0.12, 0.95)
  acc.addPart(roofCap, -0.22, 1.16, 0, creamRoof)
  roofCap.dispose()

  acc.addPart(new THREE.BoxGeometry(0.14, 0.14, 1.44), 1.84, 0.34, 0, chromeCol)
  acc.addPart(new THREE.BoxGeometry(0.14, 0.14, 1.44), -1.84, 0.34, 0, chromeCol)
  acc.addPart(new THREE.BoxGeometry(0.08, 0.09, 1.56), 0, 0.44, 0, chromeCol)
  for (const lz of [-0.52, 0.52]) {
    const hl = new THREE.CylinderGeometry(0.08, 0.08, 0.08, 8)
    hl.rotateZ(Math.PI * 0.5)
    acc.addPart(hl, 1.82, 0.52, lz, lampCol)
    hl.dispose()
    acc.addPart(new THREE.BoxGeometry(0.08, 0.10, 0.22), -1.82, 0.50, lz, tailLampCol)
  }

  for (const [wx, wz] of [
    [-1.08, -0.76],
    [1.08, -0.76],
    [-1.08, 0.76],
    [1.08, 0.76],
  ] as Array<[number, number]>) {
    const wheel = new THREE.CylinderGeometry(0.28, 0.28, 0.18, 12)
    wheel.rotateX(Math.PI * 0.5)
    acc.addPart(wheel, wx, 0.28, wz, wheelCol)
    wheel.dispose()
  }
  return acc.toGeometry()
}

function makeOncomingCyclistGeometry(jerseyCol: THREE.Color): THREE.BufferGeometry {
  const acc = new ColoredGeoAcc()
  const wheelCol = new THREE.Color('#22272e')
  const frameCol = new THREE.Color('#e65d48')
  const shortCol = new THREE.Color('#273342')
  const skinCol = new THREE.Color('#ecc2a3')
  const helmetCol = new THREE.Color('#f7f2e8')

  const frontW = new THREE.CylinderGeometry(0.32, 0.32, 0.05, 12)
  frontW.rotateX(Math.PI * 0.5)
  acc.addPart(frontW, 0.52, 0.32, 0, wheelCol)
  frontW.dispose()

  const rearW = new THREE.CylinderGeometry(0.32, 0.32, 0.05, 12)
  rearW.rotateX(Math.PI * 0.5)
  acc.addPart(rearW, -0.5, 0.32, 0, wheelCol)
  rearW.dispose()

  acc.addPart(new THREE.BoxGeometry(0.95, 0.05, 0.05), 0, 0.58, 0, frameCol, 0, 0, 0.14)
  acc.addPart(new THREE.BoxGeometry(0.06, 0.45, 0.06), 0.38, 0.65, 0, frameCol, 0, 0, -0.3)
  acc.addPart(new THREE.BoxGeometry(0.06, 0.06, 0.44), 0.34, 0.88, 0, wheelCol)

  // Rider silhouette leaned forward in aerodynamic hood position (+X forward)
  acc.addPart(new THREE.BoxGeometry(0.22, 0.48, 0.28), -0.14, 0.72, 0, shortCol, 0, 0, -0.25)
  acc.addPart(new THREE.BoxGeometry(0.26, 0.54, 0.34), -0.02, 1.12, 0, jerseyCol, 0, 0, -0.58)
  acc.addPart(new THREE.BoxGeometry(0.2, 0.22, 0.2), 0.18, 1.44, 0, skinCol)
  acc.addPart(new THREE.BoxGeometry(0.24, 0.12, 0.23), 0.18, 1.54, 0, helmetCol)
  return acc.toGeometry()
}

/**
 * Builds the living Mediterranean world layer:
 * 1. Strolling villagers & seated café/harbor locals strictly on village streets & plazas
 * 2. Circling flapping seagulls over Port de Llançà & El Port de la Selva harbors
 * 3. Cruising harbor & outer-bay sailboats with billowing sails
 * 4. Oncoming coastal vintage traffic & fellow cyclists in the opposite lane
 */
export function buildAtelierLife(
  data: AtelierWorldData,
  villagePlan: VillagePlan,
  opts: { mobile: boolean; solidMat: THREE.ShaderMaterial },
): AtelierLifeResult {
  const group = new THREE.Group()
  const rng = mulberry32(31947)
  const disposables: THREE.BufferGeometry[] = []

  // =========================================================================
  // 1. INSTANCED STROLLING VILLAGERS & SEATED CAFÉ PATRONS
  // =========================================================================
  const white = new THREE.Color('#ffffff')
  const skinCol = new THREE.Color('#edc4a2')
  const hatCols = [new THREE.Color('#4a382c'), new THREE.Color('#e7d099'), new THREE.Color('#27313d'), new THREE.Color('#734d36')]

  const torsoAcc = new ColoredGeoAcc()
  const torsoCyl = new THREE.CylinderGeometry(0.16, 0.19, 0.56, 8)
  torsoCyl.scale(1.18, 1, 0.72)
  torsoAcc.addPart(torsoCyl, 0, 1.07, 0, white)
  torsoCyl.dispose()
  const armCyl = new THREE.CylinderGeometry(0.055, 0.045, 0.46, 7)
  torsoAcc.addPart(armCyl, -0.24, 1.04, 0, white, 0, 0, 0.12)
  torsoAcc.addPart(armCyl, 0.24, 1.04, 0, white, 0, 0, -0.12)
  armCyl.dispose()
  const torsoGeo = torsoAcc.toGeometry()
  disposables.push(torsoGeo)

  const legsAcc = new ColoredGeoAcc()
  const legCyl = new THREE.CylinderGeometry(0.072, 0.055, 0.74, 7)
  legsAcc.addPart(legCyl, -0.09, 0.38, 0, white)
  legsAcc.addPart(legCyl, 0.09, 0.38, 0, white)
  legCyl.dispose()
  const legsGeo = legsAcc.toGeometry()
  disposables.push(legsGeo)

  const headAcc = new ColoredGeoAcc()
  const headSphere = new THREE.SphereGeometry(0.115, 8, 6)
  headAcc.addPart(headSphere, 0, 1.49, 0, skinCol)
  headSphere.dispose()
  const hatBrim = new THREE.CylinderGeometry(0.145, 0.185, 0.035, 10)
  headAcc.addPart(hatBrim, 0, 1.59, 0, hatCols[0], 0.08, 0, 0)
  hatBrim.dispose()
  const hatCrown = new THREE.SphereGeometry(0.112, 8, 5)
  hatCrown.scale(1, 0.55, 1)
  headAcc.addPart(hatCrown, 0, 1.615, 0, hatCols[0], 0.08, 0, 0)
  hatCrown.dispose()
  const headGeo = headAcc.toGeometry()
  disposables.push(headGeo)

  const shirtPalette =
    data.worldKind === 'mountain'
      ? [
          new THREE.Color('#e8dfd0'),
          new THREE.Color('#2d4664'),
          new THREE.Color('#b86442'),
          new THREE.Color('#4c6b53'),
          new THREE.Color('#7e3c42'),
          new THREE.Color('#5c6f7e'),
          new THREE.Color('#9c7a4e'),
        ]
      : [
          new THREE.Color('#fbf5ea'),
          new THREE.Color('#27548a'),
          new THREE.Color('#d95e49'),
          new THREE.Color('#e2b144'),
          new THREE.Color('#4f8c6e'),
          new THREE.Color('#6ba6cc'),
          new THREE.Color('#c8687a'),
        ]
  const pantsPalette = [
    new THREE.Color('#283c54'),
    new THREE.Color('#cbb694'),
    new THREE.Color('#343c44'),
    new THREE.Color('#4e6e8f'),
    new THREE.Color('#efe7d6'),
  ]

  interface VillagerWalker {
    kind: 'walker' | 'seated' | 'chatting'
    pathIdx: number
    dist: number
    speed: number
    dir: 1 | -1
    latOff: number
    bobPhase: number
    fixedX: number
    fixedZ: number
    fixedYaw: number
    yOff: number
  }

  const villagers: VillagerWalker[] = []
  const pathMeta = villagePlan.walkPaths.map((wp) => ({
    wp,
    len: Math.max(4, polylineLength(wp.pts)),
  }))

  const walkerTarget = opts.mobile ? 115 : 190
  for (let i = 0; i < walkerTarget && pathMeta.length > 0; i++) {
    const pIdx = i % pathMeta.length
    const len = pathMeta[pIdx].len
    villagers.push({
      kind: 'walker',
      pathIdx: pIdx,
      dist: rng() * len,
      speed: 1.05 + rng() * 0.48,
      dir: rng() < 0.5 ? 1 : -1,
      latOff: (rng() - 0.5) * 1.9,
      bobPhase: rng() * Math.PI * 2,
      fixedX: 0,
      fixedZ: 0,
      fixedYaw: 0,
      yOff: 0,
    })
  }

  // Shoppers chatting outside market stalls in church plazas
  for (const ms of villagePlan.marketStalls) {
    for (let k = 0; k < 2; k++) {
      const fx = ms.x + Math.sin(ms.yaw) * 1.4 + (k - 0.5) * 1.1
      const fz = ms.z + Math.cos(ms.yaw) * 1.4 + (rng() - 0.5) * 0.4
      villagers.push({
        kind: 'chatting',
        pathIdx: 0,
        dist: 0,
        speed: 0,
        dir: 1,
        latOff: 0,
        bobPhase: rng() * Math.PI * 2,
        fixedX: fx,
        fixedZ: fz,
        fixedYaw: ms.yaw + Math.PI,
        yOff: 0,
      })
    }
  }

  // Seated café patrons & chatting promenade visitors
  for (const spot of villagePlan.cafeSpots) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spot.yaw)
    const patrons = Math.min(spot.tables * 2, opts.mobile ? 2 : 3)
    for (let k = 0; k < patrons; k++) {
      const txOff = (k - (patrons - 1) * 0.5) * 1.9
      const side = k % 2 === 0 ? 0.72 : -0.72
      const wOff = new THREE.Vector3(txOff, 0, side).applyQuaternion(q)
      villagers.push({
        kind: 'seated',
        pathIdx: 0,
        dist: 0,
        speed: 0,
        dir: 1,
        latOff: 0,
        bobPhase: rng() * Math.PI * 2,
        fixedX: spot.x + wOff.x,
        fixedZ: spot.z + wOff.z,
        fixedYaw: spot.yaw + (side > 0 ? Math.PI : 0),
        yOff: -0.32,
      })
    }
  }

  for (const b of villagePlan.benches) {
    if (rng() > 0.65) continue
    villagers.push({
      kind: 'seated',
      pathIdx: 0,
      dist: 0,
      speed: 0,
      dir: 1,
      latOff: 0,
      bobPhase: rng() * Math.PI * 2,
      fixedX: b.x,
      fixedZ: b.z,
      fixedYaw: b.yaw,
      yOff: -0.32,
    })
  }

  // Cheering Tour de France roadside spectators rendered with articulated instanced villagers
  if (data.festiveBanners) {
    const fanBands = [
      { s0: 16, s1: 120, step: 7.2 },
      { s0: Math.max(200, data.track.total - 90), s1: data.track.total - 16, step: 9.0 },
    ]
    for (const band of fanBands) {
      for (let sF = band.s0; sF <= band.s1; sF += band.step) {
        const pt = sampleTrackAtS(data, sF)
        const rx = -pt.tz
        const rz = pt.tx
        for (const side of [-1, 1]) {
          if (rng() > 0.72) continue
          const lat = 5.9 + rng() * 1.4
          const fx = pt.x + rx * side * lat + (rng() - 0.5) * 1.1
          const fz = pt.z + rz * side * lat + (rng() - 0.5) * 1.1
          if (data.waterDepth(fx, fz) > 0) continue
          const fy = data.groundHeight(fx, fz)
          if (Math.abs(fy - pt.y) > 3.5) continue
          villagers.push({
            kind: 'chatting',
            pathIdx: 0,
            dist: 0,
            speed: 0,
            dir: 1,
            latOff: 0,
            bobPhase: rng() * Math.PI * 2,
            fixedX: fx,
            fixedZ: fz,
            fixedYaw: Math.atan2(-(pt.z - fz), pt.x - fx),
            yOff: 0,
          })
        }
      }
    }
  }

  const villagerCount = villagers.length
  const torsoMesh = new THREE.InstancedMesh(torsoGeo, opts.solidMat, Math.max(1, villagerCount))
  const legsMesh = new THREE.InstancedMesh(legsGeo, opts.solidMat, Math.max(1, villagerCount))
  const headMesh = new THREE.InstancedMesh(headGeo, opts.solidMat, Math.max(1, villagerCount))
  for (const m of [torsoMesh, legsMesh, headMesh]) {
    m.castShadow = true
    m.receiveShadow = true
    m.count = villagerCount
    m.frustumCulled = false
  }
  const hairTints = [new THREE.Color('#ffffff'), new THREE.Color('#f7e8c6'), new THREE.Color('#d2c0a4'), new THREE.Color('#e6d2b6')]
  for (let i = 0; i < villagerCount; i++) {
    torsoMesh.setColorAt(i, shirtPalette[Math.floor(rng() * shirtPalette.length)])
    legsMesh.setColorAt(i, pantsPalette[Math.floor(rng() * pantsPalette.length)])
    headMesh.setColorAt(i, hairTints[Math.floor(rng() * hairTints.length)])
  }
  if (torsoMesh.instanceColor) torsoMesh.instanceColor.needsUpdate = true
  if (legsMesh.instanceColor) legsMesh.instanceColor.needsUpdate = true
  if (headMesh.instanceColor) headMesh.instanceColor.needsUpdate = true
  group.add(torsoMesh, legsMesh, headMesh)

  // =========================================================================
  // 2. FLAPPING CIRCLING SEAGULLS (COASTAL) OR GOLDEN EAGLES (MOUNTAIN)
  // =========================================================================
  const isMountain = data.worldKind === 'mountain'
  const birdBodyCol = isMountain ? new THREE.Color('#6b482f') : new THREE.Color('#fcfaf4')
  const birdBeakCol = isMountain ? new THREE.Color('#e0a634') : new THREE.Color('#eb9e34')
  const birdWingInnerCol = isMountain ? new THREE.Color('#80583b') : new THREE.Color('#f8f7f2')
  const birdWingTipCol = isMountain ? new THREE.Color('#3a271a') : new THREE.Color('#4e5c6b')

  const gullBodyAcc = new ColoredGeoAcc()
  gullBodyAcc.addPart(new THREE.BoxGeometry(0.55, 0.14, 0.16), 0, 0, 0, birdBodyCol)
  gullBodyAcc.addPart(new THREE.BoxGeometry(0.16, 0.08, 0.08), 0.32, 0.02, 0, birdBeakCol)
  const gullBodyGeo = gullBodyAcc.toGeometry()
  disposables.push(gullBodyGeo)

  const leftWingAcc = new ColoredGeoAcc()
  leftWingAcc.addPart(new THREE.BoxGeometry(0.24, 0.035, 0.56), 0, 0, -0.32, birdWingInnerCol)
  leftWingAcc.addPart(new THREE.BoxGeometry(0.16, 0.03, 0.24), -0.02, 0, -0.68, birdWingTipCol)
  const leftWingGeo = leftWingAcc.toGeometry()
  disposables.push(leftWingGeo)

  const rightWingAcc = new ColoredGeoAcc()
  rightWingAcc.addPart(new THREE.BoxGeometry(0.24, 0.035, 0.56), 0, 0, 0.32, birdWingInnerCol)
  rightWingAcc.addPart(new THREE.BoxGeometry(0.16, 0.03, 0.24), -0.02, 0, 0.68, birdWingTipCol)
  const rightWingGeo = rightWingAcc.toGeometry()
  disposables.push(rightWingGeo)

  const birdCount = opts.mobile ? 30 : 46
  const gullBodyMesh = new THREE.InstancedMesh(gullBodyGeo, opts.solidMat, birdCount)
  const gullLeftMesh = new THREE.InstancedMesh(leftWingGeo, opts.solidMat, birdCount)
  const gullRightMesh = new THREE.InstancedMesh(rightWingGeo, opts.solidMat, birdCount)
  for (const gm of [gullBodyMesh, gullLeftMesh, gullRightMesh]) {
    gm.castShadow = false
    gm.receiveShadow = false
    gm.count = birdCount
    gm.frustumCulled = false
    for (let i = 0; i < birdCount; i++) gm.setColorAt(i, white)
    if (gm.instanceColor) gm.instanceColor.needsUpdate = true
  }
  group.add(gullBodyMesh, gullLeftMesh, gullRightMesh)

  const gullCenters: Array<[number, number, number]> = data.birdCenters ?? [
    [22, 34, 21], // Port de Llançà bay center
    [116, 36, 25], // East headland mouth
    [5555, data.coastZ(5555) + 75, 25], // El Port de la Selva harbor
    [11420, data.coastZ(11420) + 25, 34], // Cap de Creus cliffs
  ]
  const gulls = Array.from({ length: birdCount }, (_, i) => {
    const c = gullCenters[i % gullCenters.length]
    const cx = c[0]
    const cz = data.birdCenters ? c[2] : c[1]
    const alt = data.birdCenters ? c[1] : c[2]
    return {
      cx: cx + (rng() - 0.5) * 45,
      cz: cz + (rng() - 0.5) * 45,
      alt: alt + rng() * 14,
      rx: 28 + rng() * 44,
      rz: 22 + rng() * 34,
      ang: rng() * Math.PI * 2,
      omega: (0.14 + rng() * 0.14) * (rng() < 0.5 ? 1 : -1),
      flapPhase: rng() * Math.PI * 2,
      scale: (isMountain ? 1.25 : 0.85) + rng() * 0.45,
    }
  })

  // =========================================================================
  // 3. CRUISING HARBOR & COASTAL SAILBOATS (COASTAL) OR CREMALLERA RACK TRAIN (MONTSERRAT)
  // =========================================================================
  const boatStripes = [
    new THREE.Color('#27558c'),
    new THREE.Color('#d15942'),
    new THREE.Color('#2c7a74'),
    new THREE.Color('#d88a32'),
  ]
  const sailSpecs: Array<{
    cx: number
    cz: number
    rx: number
    rz: number
    ang: number
    speed: number
    col: THREE.Color
    fishing: boolean
  }> = [
    ...(data.customSailBoats ?? []).map((b) => ({
      cx: b.cx,
      cz: b.cz,
      rx: b.rx,
      rz: b.rz,
      ang: b.ang,
      speed: b.speed,
      col: new THREE.Color(b.colorHex),
      fishing: Boolean(b.fishing),
    })),
    ...(isMountain
      ? []
      : data.id === 'costa-brava-ghibli'
        ? [
            { cx: 112, cz: data.coastZ(112) + 115, rx: 42, rz: 24, ang: 0.2, speed: 0.055, col: boatStripes[0], fishing: false },
            { cx: 245, cz: data.coastZ(245) + 155, rx: 58, rz: 32, ang: 2.1, speed: -0.045, col: boatStripes[1], fishing: false },
            { cx: 430, cz: data.coastZ(430) + 190, rx: 64, rz: 35, ang: 4.0, speed: 0.04, col: boatStripes[2], fishing: false },
            { cx: 740, cz: data.coastZ(740) + 225, rx: 68, rz: 36, ang: 1.2, speed: 0.048, col: boatStripes[3], fishing: false },
            { cx: 1580, cz: data.coastZ(1580) + 210, rx: 62, rz: 34, ang: 0.5, speed: 0.042, col: boatStripes[0], fishing: false },
            { cx: 3400, cz: data.coastZ(3400) + 220, rx: 66, rz: 36, ang: 2.9, speed: -0.04, col: boatStripes[1], fishing: false },
            { cx: 5620, cz: data.coastZ(5620) + 165, rx: 54, rz: 30, ang: 0.9, speed: 0.05, col: boatStripes[3], fishing: false },
            { cx: 5760, cz: data.coastZ(5760) + 210, rx: 66, rz: 36, ang: 3.4, speed: -0.042, col: boatStripes[0], fishing: false },
            { cx: 5980, cz: data.coastZ(5980) + 240, rx: 68, rz: 38, ang: 2.4, speed: 0.045, col: boatStripes[2], fishing: false },
            { cx: 11480, cz: data.coastZ(11480) + 220, rx: 68, rz: 36, ang: 1.5, speed: 0.044, col: boatStripes[1], fishing: false },
            { cx: 58, cz: data.coastZ(58) + 86, rx: 28, rz: 16, ang: 0.8, speed: 0.068, col: boatStripes[1], fishing: true },
            { cx: 155, cz: data.coastZ(155) + 92, rx: 30, rz: 18, ang: 3.1, speed: -0.062, col: boatStripes[0], fishing: true },
            { cx: 5510, cz: data.coastZ(5510) + 110, rx: 36, rz: 20, ang: 1.8, speed: 0.06, col: boatStripes[2], fishing: true },
            { cx: 5650, cz: data.coastZ(5650) + 125, rx: 38, rz: 22, ang: 4.5, speed: -0.058, col: boatStripes[3], fishing: true },
          ]
        : [0.05, 0.14, 0.25, 0.38, 0.52, 0.68, 0.84, 0.93]
            .map((frac, idx) => {
              const pt = sampleTrackAtS(data, data.track.total * frac)
              const cx = pt.x + (idx % 2 === 0 ? 55 : -45)
              const cz = data.coastZ(cx) + 140 + (idx % 3) * 45
              if (data.waterDepth(cx, cz) <= 1.5) return null
              return {
                cx,
                cz,
                rx: 42 + (idx % 3) * 12,
                rz: 24 + (idx % 2) * 8,
                ang: idx * 0.9,
                speed: idx % 2 === 0 ? 0.045 : -0.042,
                col: boatStripes[idx % boatStripes.length],
                fishing: idx % 3 === 0,
              }
            })
            .filter((b): b is NonNullable<typeof b> => b !== null)),
  ]

  const sailBoats = sailSpecs.map((b) => {
        const geo = b.fishing ? makeFishingLlagutGeometry(b.col) : makeSailboatGeometry(b.col)
        disposables.push(geo)
        const mesh = new THREE.Mesh(geo, opts.solidMat)
        mesh.castShadow = true
        mesh.receiveShadow = true
        group.add(mesh)
        return { ...b, mesh }
      })

  let aeriCabin: { mesh: THREE.Mesh; u: number; dir: 1 | -1; pts: Array<[number, number, number]> } | null = null
  if (data.aeri && data.aeri.pts.length >= 2) {
    const cabAcc = new ColoredGeoAcc()
    const aeriYellow = new THREE.Color('#f4c430')
    const aeriDark = new THREE.Color('#283645')
    const aeriRoof = new THREE.Color('#f7f2e6')
    cabAcc.addPart(new THREE.BoxGeometry(0.18, 2.4, 0.18), 0, -1.2, 0, aeriDark)
    cabAcc.addPart(new THREE.BoxGeometry(4.2, 2.4, 2.6), 0, -3.2, 0, aeriYellow)
    cabAcc.addPart(new THREE.BoxGeometry(3.8, 1.1, 2.66), 0, -2.7, 0, aeriDark)
    cabAcc.addPart(new THREE.BoxGeometry(4.4, 0.26, 2.8), 0, -1.9, 0, aeriRoof)
    const cabGeo = cabAcc.toGeometry()
    disposables.push(cabGeo)
    const cabMesh = new THREE.Mesh(cabGeo, opts.solidMat)
    cabMesh.castShadow = true
    cabMesh.receiveShadow = true
    group.add(cabMesh)
    aeriCabin = { mesh: cabMesh, u: 0.36, dir: 1, pts: data.aeri.pts }
  }

  let rackTrain: { mesh: THREE.Mesh; u: number; dir: 1 | -1; pts: Array<[number, number, number]> } | null = null
  if (data.viaduct && data.viaduct.pts.length >= 2) {
    const trainAcc = new ColoredGeoAcc()
    const cream = new THREE.Color('#fbf4e2')
    const green = new THREE.Color('#347a56')
    const glass = new THREE.Color('#253c52')
    const dark = new THREE.Color('#2c333c')
    for (const cx of [-6.4, 6.4]) {
      trainAcc.addPart(new THREE.BoxGeometry(11.6, 2.2, 2.5), cx, 1.4, 0, green)
      trainAcc.addPart(new THREE.BoxGeometry(11.7, 0.9, 2.54), cx, 1.9, 0, cream)
      trainAcc.addPart(new THREE.BoxGeometry(9.8, 0.68, 2.58), cx, 1.95, 0, glass)
      trainAcc.addPart(new THREE.BoxGeometry(11.2, 0.35, 2.4), cx, 2.65, 0, cream)
      trainAcc.addPart(new THREE.BoxGeometry(10.8, 0.45, 2.0), cx, 0.3, 0, dark)
    }
    const trainGeo = trainAcc.toGeometry()
    disposables.push(trainGeo)
    const trainMesh = new THREE.Mesh(trainGeo, opts.solidMat)
    trainMesh.castShadow = true
    trainMesh.receiveShadow = true
    group.add(trainMesh)
    rackTrain = { mesh: trainMesh, u: 0.42, dir: 1, pts: data.viaduct.pts }
  }

  // =========================================================================
  // 4. ONCOMING COASTAL VINTAGE TRAFFIC & FELLOW CYCLISTS (LEFT LANE)
  // =========================================================================
  const carPalette = [
    new THREE.Color('#6b9fc6'),
    new THREE.Color('#e6c864'),
    new THREE.Color('#d6654d'),
    new THREE.Color('#95b792'),
    new THREE.Color('#f0e8d4'),
  ]
  const jerseyPalette = [
    new THREE.Color('#d95745'),
    new THREE.Color('#3076a6'),
    new THREE.Color('#e5a93c'),
    new THREE.Color('#479468'),
  ]

  const roadMovers: Array<{
    mesh: THREE.Mesh
    s: number
    speed: number
    lat: number
    isCar: boolean
  }> = []

  const totalM = data.track.total
  const carFracs = [0.014, 0.031, 0.055, 0.1, 0.21, 0.35, 0.46, 0.49, 0.62, 0.85]
  const carStartPositions = carFracs.map((f) => Math.max(20, Math.min(totalM - 24, f * totalM)))
  for (let i = 0; i < carStartPositions.length; i++) {
    const geo = makeVintageCarGeometry(carPalette[i % carPalette.length])
    disposables.push(geo)
    const mesh = new THREE.Mesh(geo, opts.solidMat)
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
    mesh.userData.kind = 'traffic'
    roadMovers.push({
      mesh,
      s: carStartPositions[i],
      speed: 9.2 + (i % 3) * 1.1,
      lat: -1.95,
      isCar: true,
    })
  }

  const cyclistFracs = [0.012, 0.042, 0.16, 0.47, 0.5, 0.79]
  const cyclistStartPositions = cyclistFracs.map((f) => Math.max(20, Math.min(totalM - 24, f * totalM)))
  for (let i = 0; i < cyclistStartPositions.length; i++) {
    const geo = makeOncomingCyclistGeometry(jerseyPalette[i % jerseyPalette.length])
    disposables.push(geo)
    const mesh = new THREE.Mesh(geo, opts.solidMat)
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
    mesh.userData.kind = 'traffic'
    roadMovers.push({
      mesh,
      s: cyclistStartPositions[i],
      speed: 6.4 + (i % 2) * 0.8,
      lat: -2.45,
      isCar: false,
    })
  }

  // Slow animated vintage cars driving strictly inside connected town streets & promenades
  const driveMeta = villagePlan.drivePaths.map((dp) => ({
    dp,
    len: Math.max(12, polylineLength(dp.pts)),
  }))
  const streetCars: Array<{
    mesh: THREE.Mesh
    pathIdx: number
    dist: number
    dir: 1 | -1
    speed: number
  }> = []
  const streetCarCount = Math.min(6, driveMeta.length)
  for (let i = 0; i < streetCarCount; i++) {
    const geo = makeVintageCarGeometry(carPalette[(i + 2) % carPalette.length])
    disposables.push(geo)
    const mesh = new THREE.Mesh(geo, opts.solidMat)
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
    mesh.userData.kind = 'traffic'
    streetCars.push({
      mesh,
      pathIdx: Math.floor((i * driveMeta.length) / streetCarCount),
      dist: rng() * driveMeta[Math.floor((i * driveMeta.length) / streetCarCount)].len,
      dir: i % 2 === 0 ? 1 : -1,
      speed: 3.8 + (i % 3) * 0.5,
    })
  }

  const dummy = new THREE.Object3D()
  const wingDummy = new THREE.Object3D()
  const bodyM = new THREE.Matrix4()
  const leftM = new THREE.Matrix4()
  const rightM = new THREE.Matrix4()

  // =========================================================================
  // 5b. HOT-AIR BALLOONS, GHIBLI SKY AIRSHIPS & SPINNING WINDMILLS
  // =========================================================================
  const balloonObjs: Array<{
    mesh: THREE.Mesh
    x: number
    y: number
    z: number
    driftR: number
    speed: number
    phase: number
  }> = []
  for (const sb of data.skyBalloons ?? []) {
    const bAcc = new ColoredGeoAcc()
    const colA = new THREE.Color(sb.primaryHex)
    const colB = new THREE.Color(sb.stripeHex)
    const basket = new THREE.Color('#80542c')
    const burner = new THREE.Color('#ffd366')
    const ropeCol = new THREE.Color('#5a4632')
    const envGeo = new THREE.SphereGeometry(1.0, 14, 10)
    const envPos = envGeo.attributes.position
    for (let vi = 0; vi < envPos.count; vi++) {
      const py = envPos.getY(vi)
      const pinch = py < 0 ? 1.0 - Math.min(0.62, -py * 0.65) : 1.0 + Math.sin(py * 1.4) * 0.08
      envPos.setX(vi, envPos.getX(vi) * pinch)
      envPos.setZ(vi, envPos.getZ(vi) * pinch)
      envPos.setY(vi, py * 1.24)
    }
    envGeo.computeVertexNormals()
    const nonIdx = envGeo.toNonIndexed()
    const pa = nonIdx.attributes.position.array
    const na = nonIdx.attributes.normal.array
    const ua = nonIdx.attributes.uv?.array
    const base = bAcc.pos.length / 3
    for (let vi = 0; vi < pa.length / 3; vi++) {
      const vx = pa[vi * 3]
      const vy = pa[vi * 3 + 1]
      const vz = pa[vi * 3 + 2]
      bAcc.pos.push(vx * 7.2, vy * 7.2 + 9.2, vz * 7.2)
      bAcc.norm.push(na[vi * 3], na[vi * 3 + 1], na[vi * 3 + 2])
      if (ua) bAcc.uv.push(ua[vi * 2], ua[vi * 2 + 1])
      else bAcc.uv.push(0.5, 0.5)
      const ang = Math.atan2(vz, vx)
      const gore = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 10)
      const tc = Math.abs(vy) > 0.85 || gore % 2 === 0 ? colA : colB
      bAcc.col.push(tc.r, tc.g, tc.b)
      bAcc.idx.push(base + vi)
    }
    envGeo.dispose()
    nonIdx.dispose()
    bAcc.addPart(new THREE.CylinderGeometry(2.3, 1.3, 1.8, 10), 0, -0.4, 0, burner)
    bAcc.addPart(new THREE.BoxGeometry(2.8, 2.1, 2.8), 0, -4.6, 0, basket)
    for (const rx of [-1.2, 1.2]) {
      for (const rz of [-1.2, 1.2]) {
        bAcc.addPart(new THREE.BoxGeometry(0.14, 3.6, 0.14), rx, -2.0, rz, ropeCol)
      }
    }
    const mesh = new THREE.Mesh(bAcc.toGeometry(), opts.solidMat)
    mesh.scale.setScalar(sb.scale)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    group.add(mesh)
    disposables.push(mesh.geometry)
    balloonObjs.push({
      mesh,
      x: sb.x,
      y: sb.y,
      z: sb.z,
      driftR: sb.driftR ?? 18,
      speed: sb.speed ?? 0.22,
      phase: sb.phase ?? balloonObjs.length * 1.1,
    })
  }

  const airshipObjs: Array<{
    mesh: THREE.Mesh
    cx: number
    cy: number
    cz: number
    rx: number
    rz: number
    speed: number
    phase: number
  }> = []
  for (const sa of data.skyAirships ?? []) {
    const aAcc = new ColoredGeoAcc()
    const hull = new THREE.Color(sa.hullHex)
    const fin = new THREE.Color(sa.finHex)
    const cabin = new THREE.Color('#744a28')
    const metal = new THREE.Color('#424e5b')
    const glowWin = new THREE.Color('#ffe28a')
    const hullGeo = new THREE.SphereGeometry(1, 18, 12)
    hullGeo.scale(22, 7.8, 7.8)
    aAcc.addPart(hullGeo, 0, 5.5, 0, hull)
    hullGeo.dispose()
    aAcc.addPart(new THREE.BoxGeometry(7.2, 0.5, 16.5), -16.5, 5.5, 0, fin)
    aAcc.addPart(new THREE.BoxGeometry(6.8, 6.2, 0.55), -16.8, 9.6, 0, fin)
    aAcc.addPart(new THREE.BoxGeometry(11.5, 2.8, 3.2), 1.5, -2.8, 0, cabin)
    aAcc.addPart(new THREE.BoxGeometry(9.2, 1.0, 3.35), 1.5, -2.4, 0, glowWin)
    aAcc.addPart(new THREE.BoxGeometry(1.4, 1.6, 6.2), -2.5, -2.5, 0, metal)
    const mesh = new THREE.Mesh(aAcc.toGeometry(), opts.solidMat)
    mesh.scale.setScalar(sa.scale)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    group.add(mesh)
    disposables.push(mesh.geometry)
    airshipObjs.push({
      mesh,
      cx: sa.cx,
      cy: sa.cy,
      cz: sa.cz,
      rx: sa.rx,
      rz: sa.rz,
      speed: sa.speed,
      phase: sa.phase,
    })
  }

  const windmillHubs: Array<{
    pivot: THREE.Group
    speed: number
    phase: number
  }> = []
  for (const wm of data.spinningWindmills ?? []) {
    const s = wm.scale ?? 1
    const baseY = wm.y ?? data.groundHeight(wm.x, wm.z) - 0.6 + 11.8 * s
    const hubAcc = new ColoredGeoAcc()
    const sailWood = new THREE.Color('#5a3b22')
    const sailCloth = new THREE.Color('#faf4e3')
    hubAcc.addPart(new THREE.BoxGeometry(0.9 * s, 0.9 * s, 1.4 * s), 0, 0, 0, sailWood)
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2
      const bx = Math.cos(ang) * 4.8 * s
      const byB = Math.sin(ang) * 4.8 * s
      hubAcc.addPart(new THREE.BoxGeometry(9.6 * s, 0.35 * s, 0.35 * s), bx, byB, 0, sailWood, 0, 0, ang)
      hubAcc.addPart(new THREE.BoxGeometry(7.2 * s, 1.8 * s, 0.14 * s), Math.cos(ang) * 5.2 * s, Math.sin(ang) * 5.2 * s, 0.12 * s, sailCloth, 0, 0, ang)
    }
    const geo = hubAcc.toGeometry()
    disposables.push(geo)
    const hubMesh = new THREE.Mesh(geo, opts.solidMat)
    hubMesh.castShadow = true
    const outer = new THREE.Group()
    outer.position.set(wm.x - Math.sin(wm.yaw) * 3.3 * s, baseY, wm.z + Math.cos(wm.yaw) * 3.3 * s)
    outer.rotation.set(0, wm.yaw, 0)
    outer.add(hubMesh)
    group.add(outer)
    windmillHubs.push({
      pivot: outer,
      speed: wm.speed ?? 1.15,
      phase: windmillHubs.length * 0.9,
    })
  }

  // =========================================================================
  // 6. FLOATING GHIBLI SUNLIT POLLEN / SAKURA PETALS / SKY LANTERNS (1 DRAW CALL)
  // =========================================================================
  const moteStyle = data.moteStyle ?? 'default'
  const moteCount =
    moteStyle === 'sakura'
      ? opts.mobile
        ? 140
        : 280
      : moteStyle === 'lanterns'
        ? opts.mobile
          ? 120
          : 220
        : opts.mobile
          ? 90
          : 180
  const motePos = new Float32Array(moteCount * 3)
  const motePhase = new Float32Array(moteCount)
  const moteSeed = new Float32Array(moteCount)
  for (let i = 0; i < moteCount; i++) {
    const sM = ((i + rng()) / moteCount) * Math.min(data.track.total, 2600)
    const pt = sampleTrackAtS(data, sM)
    const lat = (rng() - 0.5) * (moteStyle === 'default' ? 34 : 58)
    motePos[i * 3] = pt.x + -pt.tz * lat
    motePos[i * 3 + 1] = pt.y + (moteStyle === 'lanterns' ? 2.5 + rng() * 14 : 0.9 + rng() * 8.5)
    motePos[i * 3 + 2] = pt.z + pt.tx * lat
    motePhase[i] = rng() * Math.PI * 2
    moteSeed[i] = 0.65 + rng() * 0.85
  }
  const moteGeo = new THREE.BufferGeometry()
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3))
  moteGeo.setAttribute('aPhase', new THREE.BufferAttribute(motePhase, 1))
  moteGeo.setAttribute('aSize', new THREE.BufferAttribute(moteSeed, 1))
  disposables.push(moteGeo)

  const moteColor =
    moteStyle === 'sakura'
      ? new THREE.Vector3(1.0, 0.72, 0.86)
      : moteStyle === 'lanterns'
        ? new THREE.Vector3(1.0, 0.78, 0.34)
        : new THREE.Vector3(1.0, 0.96, 0.78)
  const moteScale = moteStyle === 'sakura' ? 185.0 : moteStyle === 'lanterns' ? 205.0 : 135.0
  const moteMaxPx = moteStyle === 'default' ? 6.5 : 9.0
  const moteRise = moteStyle === 'lanterns' ? 1.2 : moteStyle === 'sakura' ? -0.35 : 0.0

  const moteMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uMoteCol: { value: moteColor },
      uMoteScale: { value: moteScale },
      uMoteMaxPx: { value: moteMaxPx },
      uMoteRise: { value: moteRise },
    },
    vertexShader: /* glsl */ `
attribute float aPhase;
attribute float aSize;
uniform float uTime;
uniform float uMoteScale;
uniform float uMoteMaxPx;
uniform float uMoteRise;
varying float vAlpha;
void main() {
  vec3 p = position;
  p.x += sin(uTime * 0.45 + aPhase) * 2.2;
  p.y += cos(uTime * 0.62 + aPhase * 1.3) * 0.55 + mod(uTime * uMoteRise + aPhase * 3.0, 14.0) * step(0.05, abs(uMoteRise)) * sign(uMoteRise);
  p.z += cos(uTime * 0.38 + aPhase * 0.7) * 2.2;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float dist = max(1.0, -mv.z);
  vAlpha = (0.42 + 0.35 * sin(uTime * 1.5 + aPhase)) * smoothstep(2.0, 7.0, dist) * (1.0 - smoothstep(55.0, 115.0, dist));
  gl_PointSize = clamp((uMoteScale * aSize) / dist, 1.8, uMoteMaxPx);
  gl_Position = projectionMatrix * mv;
}
`,
    fragmentShader: /* glsl */ `
uniform vec3 uMoteCol;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - vec2(0.5);
  float d = dot(c, c) * 4.0;
  if (d > 1.0) discard;
  float glow = pow(1.0 - d, 1.8);
  gl_FragColor = vec4(uMoteCol, glow * vAlpha * 0.65);
}
`,
  })
  const motePoints = new THREE.Points(moteGeo, moteMat)
  motePoints.frustumCulled = false
  group.add(motePoints)

  const update = (dt: number, elapsed: number) => {
    moteMat.uniforms.uTime.value = elapsed
    const stepDt = Math.min(0.05, Math.max(0.001, dt))

    // 1. Villagers walking along cobblestone streets & idling in plazas/cafés
    for (let i = 0; i < villagerCount; i++) {
      const v = villagers[i]
      let px: number
      let pz: number
      let yaw: number
      let bob = 0
      let lean = 0
      if (v.kind === 'walker' && pathMeta.length > 0) {
        const pm = pathMeta[v.pathIdx]
        v.dist += v.speed * v.dir * stepDt
        if (pm.wp.closed) {
          v.dist = ((v.dist % pm.len) + pm.len) % pm.len
        } else {
          if (v.dist >= pm.len) {
            v.dist = pm.len
            v.dir = -1
          } else if (v.dist <= 0) {
            v.dist = 0
            v.dir = 1
          }
        }
        const pt = samplePolylinePoint(pm.wp.pts, pm.wp.closed, v.dist, pm.len)
        const dirX = pt.tx * v.dir
        const dirZ = pt.tz * v.dir
        px = pt.x + -pt.tz * v.latOff
        pz = pt.z + pt.tx * v.latOff
        yaw = Math.atan2(dirX, dirZ)
        const stride = elapsed * v.speed * 4.8 + v.bobPhase
        bob = Math.abs(Math.sin(stride)) * 0.055
        lean = Math.sin(stride) * 0.04
      } else {
        px = v.fixedX
        pz = v.fixedZ
        yaw = v.fixedYaw + Math.sin(elapsed * 0.9 + v.bobPhase) * 0.14
        bob = v.yOff
        lean = Math.sin(elapsed * 1.3 + v.bobPhase) * 0.03
      }

      const rq = data.nearestRoad(px, pz)
      let floorY = data.groundHeight(px, pz) + 0.08
      if (
        rq.dist >= 3.8 &&
        rq.dist <= 6.5 &&
        villagePlan.townCorridors.some((tc) => rq.s >= tc.sStart && rq.s <= tc.sEnd)
      ) {
        floorY = Math.max(floorY, rq.roadY + 0.14)
      }
      dummy.position.set(px, floorY + bob, pz)
      dummy.rotation.set(lean, yaw, 0, 'YXZ')
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      torsoMesh.setMatrixAt(i, dummy.matrix)
      headMesh.setMatrixAt(i, dummy.matrix)

      // Hide standing legs under chair for seated café guests cleanly by scaling Y
      dummy.scale.set(1, v.kind === 'seated' ? 0.55 : 1, 1)
      dummy.updateMatrix()
      legsMesh.setMatrixAt(i, dummy.matrix)
    }
    torsoMesh.instanceMatrix.needsUpdate = true
    legsMesh.instanceMatrix.needsUpdate = true
    headMesh.instanceMatrix.needsUpdate = true

    // 2. Flapping circling seagulls
    for (let i = 0; i < birdCount; i++) {
      const g = gulls[i]
      const a = g.ang + elapsed * g.omega
      const px = g.cx + Math.cos(a) * g.rx
      const pz = g.cz + Math.sin(a) * g.rz
      const vx = -Math.sin(a) * g.rx * g.omega
      const vz = Math.cos(a) * g.rz * g.omega
      const yaw = Math.atan2(-vz, vx)
      const bank = g.omega > 0 ? 0.24 : -0.24
      const py = g.alt + Math.sin(elapsed * 0.8 + g.flapPhase) * 1.4

      dummy.position.set(px, py, pz)
      dummy.rotation.set(bank, yaw, 0, 'YZX')
      dummy.scale.setScalar(g.scale)
      dummy.updateMatrix()
      bodyM.copy(dummy.matrix)
      gullBodyMesh.setMatrixAt(i, bodyM)

      // Alternate gentle wingbeats with serene coastal glides
      const glideWave = Math.sin(elapsed * 0.65 + g.flapPhase)
      const beatAmp = glideWave > 0.25 ? 0.08 : 0.44
      const flap = Math.sin(elapsed * 8.2 + g.flapPhase) * beatAmp + 0.08

      wingDummy.position.set(0, 0, 0)
      wingDummy.scale.set(1, 1, 1)
      wingDummy.rotation.set(-flap, 0, 0)
      wingDummy.updateMatrix()
      leftM.multiplyMatrices(bodyM, wingDummy.matrix)
      gullLeftMesh.setMatrixAt(i, leftM)

      wingDummy.rotation.set(flap, 0, 0)
      wingDummy.updateMatrix()
      rightM.multiplyMatrices(bodyM, wingDummy.matrix)
      gullRightMesh.setMatrixAt(i, rightM)
    }
    gullBodyMesh.instanceMatrix.needsUpdate = true
    gullLeftMesh.instanceMatrix.needsUpdate = true
    gullRightMesh.instanceMatrix.needsUpdate = true

    // 3. Cruising sailboats on outer harbor & coastal bays (or Cremallera mountain rack train)
    for (const b of sailBoats) {
      const a = b.ang + elapsed * b.speed
      const px = b.cx + Math.cos(a) * b.rx
      const pz = b.cz + Math.sin(a) * b.rz
      const vx = -Math.sin(a) * b.rx * b.speed
      const vz = Math.cos(a) * b.rz * b.speed
      b.mesh.position.set(px, Math.sin(elapsed * 1.1 + b.ang) * 0.12, pz)
      b.mesh.rotation.set(0.06, Math.atan2(-vz, vx), Math.sin(elapsed * 0.9 + b.ang) * 0.03, 'YZX')
    }
    if (rackTrain) {
      rackTrain.u += rackTrain.dir * stepDt * 0.024
      if (rackTrain.u >= 0.92) {
        rackTrain.u = 0.92
        rackTrain.dir = -1
      } else if (rackTrain.u <= 0.08) {
        rackTrain.u = 0.08
        rackTrain.dir = 1
      }
      const mSeg = rackTrain.pts.length - 1
      const scaled = rackTrain.u * mSeg
      const seg = Math.min(mSeg - 1, Math.floor(scaled))
      const t = scaled - seg
      const [ax, ay, az] = rackTrain.pts[seg]
      const [bx, by, bz] = rackTrain.pts[seg + 1]
      const dx = bx - ax
      const dy = by - ay
      const dz = bz - az
      const horiz = Math.hypot(dx, dz) || 1
      rackTrain.mesh.position.set(ax + dx * t, ay + dy * t + 0.12, az + dz * t)
      rackTrain.mesh.rotation.set(0, Math.atan2(-dz, dx), Math.atan2(dy, horiz), 'YZX')
    }
    if (aeriCabin) {
      aeriCabin.u += aeriCabin.dir * stepDt * 0.016
      if (aeriCabin.u >= 0.94) {
        aeriCabin.u = 0.94
        aeriCabin.dir = -1
      } else if (aeriCabin.u <= 0.06) {
        aeriCabin.u = 0.06
        aeriCabin.dir = 1
      }
      const mSeg = aeriCabin.pts.length - 1
      const scaled = aeriCabin.u * mSeg
      const seg = Math.min(mSeg - 1, Math.floor(scaled))
      const t = scaled - seg
      const [ax, ay, az] = aeriCabin.pts[seg]
      const [bx, by, bz] = aeriCabin.pts[seg + 1]
      const dx = bx - ax
      const dy = by - ay
      const dz = bz - az
      aeriCabin.mesh.position.set(ax + dx * t, ay + dy * t + 0.15, az + dz * t)
      aeriCabin.mesh.rotation.set(0, Math.atan2(-dz, dx), 0, 'YZX')
    }

    // 4. Oncoming coastal cars & fellow cyclists strictly in opposite lane (-s direction)
    for (const m of roadMovers) {
      m.s -= m.speed * stepDt
      if (m.s < 16) m.s = data.track.total - 24
      const pt = sampleTrackAtS(data, m.s)
      const rx = -pt.tz
      const rz = pt.tx
      const mx = pt.x + rx * m.lat
      const mz = pt.z + rz * m.lat
      // Traveling in -s direction -> forward vector is (-tx, -tz), pitch is -pt.pitch
      m.mesh.position.set(mx, pt.y + 0.04, mz)
      m.mesh.rotation.set(0, Math.atan2(pt.tz, -pt.tx), -pt.pitch, 'YZX')
    }

    // 5. Slow village-street cars cruising strictly along paved streets
    for (const sc of streetCars) {
      const dm = driveMeta[sc.pathIdx]
      sc.dist += sc.speed * sc.dir * stepDt
      if (sc.dist >= dm.len - 2) {
        sc.dist = dm.len - 2
        sc.dir = -1
      } else if (sc.dist <= 2) {
        sc.dist = 2
        sc.dir = 1
      }
      const pt = samplePolylinePoint(dm.dp.pts, dm.dp.closed, sc.dist, dm.len)
      const ptAhead = samplePolylinePoint(dm.dp.pts, dm.dp.closed, Math.min(dm.len, sc.dist + sc.dir * 2.0), dm.len)
      const gy = data.groundHeight(pt.x, pt.z) + 0.08
      const gyAhead = data.groundHeight(ptAhead.x, ptAhead.z) + 0.08
      const fx = pt.tx * sc.dir
      const fz = pt.tz * sc.dir
      const pitch = Math.atan2(gyAhead - gy, Math.max(0.5, Math.hypot(ptAhead.x - pt.x, ptAhead.z - pt.z)))
      sc.mesh.position.set(pt.x, gy, pt.z)
      sc.mesh.rotation.set(0, Math.atan2(-fz, fx), pitch, 'YZX')
    }

    // 6. Drifting Hot-Air Balloons, Sky Airships & Spinning Windmills
    for (const b of balloonObjs) {
      const a = b.phase + elapsed * b.speed
      b.mesh.position.set(
        b.x + Math.cos(a) * b.driftR,
        b.y + Math.sin(elapsed * 0.55 + b.phase) * 3.8,
        b.z + Math.sin(a * 0.85) * b.driftR * 0.7,
      )
      b.mesh.rotation.y = elapsed * 0.12 + b.phase
    }
    for (const sa of airshipObjs) {
      const a = sa.phase + elapsed * sa.speed
      const px = sa.cx + Math.cos(a) * sa.rx
      const pz = sa.cz + Math.sin(a) * sa.rz
      const vx = -Math.sin(a) * sa.rx * sa.speed
      const vz = Math.cos(a) * sa.rz * sa.speed
      sa.mesh.position.set(px, sa.cy + Math.sin(elapsed * 0.4 + sa.phase) * 2.8, pz)
      sa.mesh.rotation.set(0, Math.atan2(-vz, vx), 0, 'YZX')
    }
    for (const wh of windmillHubs) {
      wh.pivot.children[0].rotation.z = wh.phase + elapsed * wh.speed
    }
  }

  // Run one initial pose at elapsed=0 so paused screenshots immediately show full living scene
  update(0.016, 0)

  return {
    group,
    villagerCount,
    vehicleCount: roadMovers.length + streetCars.length,
    birdCount,
    setStyleMode: (mode) => {
      motePoints.visible = mode !== 'diorama'
    },
    update,
    dispose: () => {
      for (const g of disposables) g.dispose()
      moteMat.dispose()
    },
  }
}
