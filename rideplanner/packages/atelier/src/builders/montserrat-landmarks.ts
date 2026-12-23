import * as THREE from 'three'
import type { AtelierWorldData } from '../types'
import { StaticMeshAcc, sampleTrackPoint } from './mesh-acc'
import { addAuthenticMontserratMassif } from './montserrat-massif'

export { addPontDeMonistrol as addStoneArchBridge }

function addPontDeMonistrol(
  data: AtelierWorldData,
  sStart: number,
  sEnd: number,
  pierCount: number,
  stone: StaticMeshAcc,
  solid: StaticMeshAcc,
): void {
  const stoneTint = new THREE.Color('#ecdec6')
  const pierTint = new THREE.Color('#dfd0b6')
  const archRingTint = new THREE.Color('#e2cfb2')
  const copingTint = new THREE.Color('#f7efe0')
  const lampPostCol = new THREE.Color('#283b4a')
  const lampGlowCol = new THREE.Color('#fff1bd')

  const spanCount = Math.max(2, pierCount + 1)
  const deckW = 9.0
  const halfParapet = 4.18

  // 1. Continuous stone masonry deck slab & tall twin parapets spanning abutment-to-abutment
  const segStep = 4
  for (let s = sStart; s < sEnd; s += segStep) {
    const sNext = Math.min(sEnd, s + segStep)
    const pa = sampleTrackPoint(data, s)
    const pb = sampleTrackPoint(data, sNext)
    const dx = pb.x - pa.x
    const dz = pb.z - pa.z
    const segLen = Math.hypot(dx, dz) || 1
    const yaw = Math.atan2(-dz, dx)
    const rx = -dz / segLen
    const rz = dx / segLen
    const mx = (pa.x + pb.x) * 0.5
    const my = (pa.y + pb.y) * 0.5
    const mz = (pa.z + pb.z) * 0.5

    // Thick arched deck fascia under asphalt
    stone.addBox(mx, my - 0.55, mz, segLen + 0.35, 1.05, deckW, yaw, stoneTint, 0.85)
    // Twin stone parapets with coping caps
    for (const side of [-1, 1]) {
      const px = mx + rx * side * halfParapet
      const pz = mz + rz * side * halfParapet
      stone.addBox(px, my + 0.48, pz, segLen + 0.28, 1.08, 0.48, yaw, stoneTint, 0.7)
      stone.addBox(px, my + 1.05, pz, segLen + 0.3, 0.14, 0.62, yaw, copingTint, 0.7)
    }
  }

  // 2. Massive tapered stone piers with triangular cutwaters descending into Llobregat riverbed
  const archTops: Array<{ x: number; y: number; z: number; rx: number; rz: number; yaw: number }> = []
  for (let i = 0; i <= spanCount; i++) {
    const sPier = sStart + (i / spanCount) * (sEnd - sStart)
    const p = sampleTrackPoint(data, sPier)
    const pA = sampleTrackPoint(data, Math.max(0, sPier - 2))
    const pB = sampleTrackPoint(data, Math.min(data.track.total, sPier + 2))
    const dx = pB.x - pA.x
    const dz = pB.z - pA.z
    const len = Math.hypot(dx, dz) || 1
    const yaw = Math.atan2(-dz, dx)
    const rx = -dz / len
    const rz = dx / len
    archTops.push({ x: p.x, y: p.y, z: p.z, rx, rz, yaw })

    if (i > 0 && i < spanCount) {
      const pierBot = -4.2
      const pierTop = p.y - 0.9
      const pierH = Math.max(4, pierTop - pierBot)
      const cy = pierBot + pierH * 0.5
      stone.addBox(p.x, cy, p.z, 2.8, pierH, deckW + 0.9, yaw, pierTint, 0.9)
      // Stepped waterline masonry footing & chamfered triangular upstream/downstream cutwaters
      const plinthH = Math.max(2.6, 2.0 - pierBot)
      stone.addBox(p.x, pierBot + plinthH * 0.5, p.z, 3.6, plinthH, deckW + 1.8, yaw, stoneTint, 0.9)
      for (const cwSide of [-1, 1]) {
        const cwx = p.x + rx * cwSide * (deckW * 0.5 + 0.65)
        const cwz = p.z + rz * cwSide * (deckW * 0.5 + 0.65)
        stone.addBox(cwx, cy - 0.45, cwz, 1.9, pierH - 0.9, 1.9, yaw + Math.PI * 0.25, stoneTint, 0.85)
        stone.addBox(cwx, pierTop - 0.9, cwz, 2.2, 0.5, 2.2, yaw + Math.PI * 0.25, copingTint, 0.7)
      }
      // Heritage lamp posts atop piers
      for (const side of [-1, 1]) {
        const lx = p.x + rx * side * halfParapet
        const lz = p.z + rz * side * halfParapet
        solid.addBox(lx, p.y + 2.4, lz, 0.18, 2.7, 0.18, yaw, lampPostCol)
        solid.addBox(lx, p.y + 3.85, lz, 0.44, 0.48, 0.44, yaw, lampGlowCol)
      }
    } else {
      // Heavy riverside stone abutments tucked cleanly below the asphalt road deck
      const abBot = -4.2
      const abTop = p.y - 0.65
      const abH = Math.max(4, abTop - abBot)
      stone.addBox(p.x, abBot + abH * 0.5, p.z, 6.2, abH, deckW + 2.6, yaw, pierTint, 1.0)
    }
  }

  // 3. Multi-voussoir arched masonry ribs spanning cleanly between consecutive piers
  for (let i = 0; i < spanCount; i++) {
    const a = archTops[i]
    const b = archTops[i + 1]
    const cx = (a.x + b.x) * 0.5
    const cz = (a.z + b.z) * 0.5
    const spanLen = Math.hypot(b.x - a.x, b.z - a.z)
    const spanYaw = Math.atan2(-(b.z - a.z), b.x - a.x)
    const deckMidY = (a.y + b.y) * 0.5 - 0.95
    const archR = Math.max(4.5, (spanLen - 2.4) * 0.5)
    const archH = Math.min(archR * 0.72, Math.max(3.5, deckMidY - 2.2))
    const springY = deckMidY - archH
    const segs = 11
    const baseM = new THREE.Matrix4().compose(
      new THREE.Vector3(cx, springY, cz),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spanYaw),
      new THREE.Vector3(1, 1, 1),
    )

    for (let k = 0; k < segs; k++) {
      const ang = ((k + 0.5) / segs) * Math.PI
      const lx = -Math.cos(ang) * archR
      const ly = Math.sin(ang) * archH
      const segW = Math.hypot(Math.sin(ang) * archR, Math.cos(ang) * archH) * (Math.PI / segs) + 0.35
      const tanAngle = Math.atan2(archH * Math.cos(ang), archR * Math.sin(ang))
      const tiltQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), tanAngle)
      const lm = new THREE.Matrix4().compose(new THREE.Vector3(lx, ly, 0), tiltQ, new THREE.Vector3(1, 1, 1))
      const wm = new THREE.Matrix4().multiplyMatrices(baseM, lm)
      const box = new THREE.BoxGeometry(segW, k === Math.floor(segs / 2) ? 1.32 : 1.05, deckW - 0.12)
      stone.addGeo(box, wm, k === Math.floor(segs / 2) ? copingTint : archRingTint, 0.65)
      box.dispose()

      // Solid masonry spandrel fill between arch ring and bridge deck
      const spH = Math.max(0.4, deckMidY - (springY + ly) + 0.25)
      stone.addTransformedBox(
        baseM,
        lx,
        ly + spH * 0.5,
        0,
        (spanLen - 2.0) / segs + 0.3,
        spH,
        deckW - 0.4,
        0,
        stoneTint,
        0.7,
      )
    }
  }
}

export function addCremalleraViaduct(
  data: AtelierWorldData,
  pts: Array<[number, number, number]>,
  stone: StaticMeshAcc,
  solid: StaticMeshAcc,
): void {
  if (pts.length < 2) return
  const stoneTint = new THREE.Color('#e4d5bc')
  const darkTint = new THREE.Color('#c8b69a')
  const railTint = new THREE.Color('#47525e')

  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay, az] = pts[i]
    const [bx, by, bz] = pts[i + 1]
    const dx = bx - ax
    const dy = by - ay
    const dz = bz - az
    const horiz = Math.hypot(dx, dz) || 1
    const seg3D = Math.hypot(horiz, dy)
    const yaw = Math.atan2(-dz, dx)
    const pitch = Math.atan2(dy, horiz)

    const deckM = new THREE.Matrix4().compose(
      new THREE.Vector3((ax + bx) * 0.5, (ay + by) * 0.5 - 0.55, (az + bz) * 0.5),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, pitch, 'YZX')),
      new THREE.Vector3(1, 1, 1),
    )
    const deckBox = new THREE.BoxGeometry(seg3D + 0.6, 1.15, 5.2)
    stone.addGeo(deckBox, deckM, stoneTint, 0.8)
    deckBox.dispose()

    // Left/right stone parapet curbs + steel rack-railway tracks
    for (const lz of [-2.35, 2.35]) {
      stone.addTransformedBox(deckM, 0, 0.85, lz, seg3D + 0.6, 0.72, 0.42, 0, darkTint, 0.6)
    }
    for (const rzOff of [-0.72, 0, 0.72]) {
      const rBox = new THREE.BoxGeometry(seg3D + 0.6, 0.14, 0.16)
      const rm = deckM.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.65, rzOff))
      solid.addGeo(rBox, rm, railTint, 1)
      rBox.dispose()
    }

    // Tall masonry viaduct pier anchored into hillside below + arched spandrel rib between piers
    const gy = data.groundHeight(ax, az) - 8.0
    const pierH = Math.max(8, ay - 0.8 - gy)
    stone.addBox(ax, gy + pierH * 0.5, az, 4.4, pierH, 5.4, yaw, darkTint, 0.9)

    // Semi-circular stone arch & spandrel wall spanning cleanly beneath each viaduct bay
    const deckMidY = (ay + by) * 0.5 - 0.9
    const archR = Math.max(12, (horiz - 3.2) * 0.5)
    const archH = Math.min(archR * 0.42, 13.5)
    const springY = deckMidY - archH
    const segs = 13
    const archBaseM = new THREE.Matrix4().compose(
      new THREE.Vector3((ax + bx) * 0.5, springY, (az + bz) * 0.5),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
      new THREE.Vector3(1, 1, 1),
    )
    for (let k = 0; k < segs; k++) {
      const ang = ((k + 0.5) / segs) * Math.PI
      const lx = -Math.cos(ang) * archR
      const ly = Math.sin(ang) * archH
      const segW = Math.hypot(Math.sin(ang) * archR, Math.cos(ang) * archH) * (Math.PI / segs) + 0.45
      const tanAngle = Math.atan2(archH * Math.cos(ang), archR * Math.sin(ang))
      const tiltQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), tanAngle)
      const lm = new THREE.Matrix4().compose(new THREE.Vector3(lx, ly, 0), tiltQ, new THREE.Vector3(1, 1, 1))
      const box = new THREE.BoxGeometry(segW, 1.35, 4.9)
      stone.addGeo(box, new THREE.Matrix4().multiplyMatrices(archBaseM, lm), stoneTint, 0.7)
      box.dispose()

      const spH = Math.max(0.35, deckMidY - (springY + ly) + 0.3)
      stone.addTransformedBox(
        archBaseM,
        lx,
        ly + spH * 0.5,
        0,
        (horiz - 2.6) / segs + 0.4,
        spH,
        4.6,
        0,
        darkTint,
        0.75,
      )
    }
  }
}

function addPitchedAbbeyRoof(
  baseM: THREE.Matrix4,
  cx: number,
  eaveY: number,
  cz: number,
  depthX: number,
  spanZ: number,
  pitchH: number,
  roof: StaticMeshAcc,
  stucco: StaticMeshAcc,
  roofCol: THREE.Color,
  gableCol: THREE.Color,
): void {
  const halfX = depthX * 0.5 + 0.6
  const slopeLen = Math.hypot(halfX, pitchH)
  const tilt = Math.atan2(pitchH, halfX)
  for (const side of [-1, 1]) {
    const slopeM = baseM.clone().multiply(
      new THREE.Matrix4().compose(
        new THREE.Vector3(cx + side * halfX * 0.5, eaveY + pitchH * 0.5, cz),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -side * tilt),
        new THREE.Vector3(1, 1, 1),
      ),
    )
    const slab = new THREE.BoxGeometry(slopeLen + 0.35, 0.55, spanZ + 1.2)
    roof.addGeo(slab, slopeM, roofCol, 1.2)
    slab.dispose()
  }
  roof.addTransformedBox(baseM, cx, eaveY + pitchH + 0.08, cz, 0.65, 0.35, spanZ + 1.3, 0, roofCol.clone().multiplyScalar(0.92), 0.8)
  stucco.addTransformedBox(baseM, cx, eaveY + pitchH * 0.38, cz, depthX * 0.72, pitchH * 0.76, spanZ - 0.2, 0, gableCol, 1.0)
}

function addMontserratMonastery(
  data: AtelierWorldData,
  pos: { x: number; z: number; yaw: number },
  stucco: StaticMeshAcc,
  roof: StaticMeshAcc,
  stone: StaticMeshAcc,
  solid: StaticMeshAcc,
  cliff: StaticMeshAcc,
): void {
  const gy = data.groundHeight(pos.x, pos.z)
  const baseM = new THREE.Matrix4().compose(
    new THREE.Vector3(pos.x, gy, pos.z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), pos.yaw),
    new THREE.Vector3(1.44, 1.44, 1.44),
  )

  const limestoneCol = new THREE.Color('#e6dfd5')
  const trimStoneCol = new THREE.Color('#d2c5b6')
  const recessStoneCol = trimStoneCol.clone().multiplyScalar(0.76)
  const stuccoCol = new THREE.Color('#ede7dc')
  const wingOchreCol = new THREE.Color('#dfd3c2')
  const roofCol = new THREE.Color('#a86b56')
  const portalDark = new THREE.Color('#2c3947')
  const warmWindowGlow = new THREE.Color('#394652')
  const roseGlass = new THREE.Color('#dfb056')
  const goldCross = new THREE.Color('#e8c35e')
  const clockDialCol = new THREE.Color('#f7efd8')

  // 1. Stepped, battered masonry terrace retaining wall gripping Cingle rock shoulders (no floating rectangular box!)
  stone.addTransformedBox(baseM, 12, -8.5, -24, 44, 17, 170, 0, trimStoneCol, 1.5)
  stone.addTransformedBox(baseM, -10.2, 0.1, -24, 2.2, 1.6, 172, 0, limestoneCol, 1.2)
  stone.addTransformedBox(baseM, -10.5, -7.5, -24, 1.8, 1.0, 171, 0, limestoneCol, 0.9)

  const buttressGeo = new THREE.CylinderGeometry(1.1, 2.2, 18, 4)
  buttressGeo.rotateY(Math.PI * 0.25)
  for (let b = -8; b <= 4; b++) {
    const bz = -24 + b * 12.6
    stone.addGeo(buttressGeo, baseM.clone().multiply(new THREE.Matrix4().makeTranslation(-10.6, -8.5, bz)), limestoneCol, 0.9)
    if (b < 4) {
      // Subtle recessed ashlar stone niche in retaining wall (no harsh dark garage-door cutouts)
      stone.addTransformedBox(baseM, -10.0, -5.2, bz + 6.3, 0.75, 8.2, 4.8, 0, recessStoneCol, 0.7)
      stone.addTransformedBox(baseM, -10.3, -1.0, bz + 6.3, 0.95, 1.1, 5.4, 0, limestoneCol, 0.6)
    }
  }
  // Battered south end-cap buttresses + stone ashlar niches so exposed left edge reads articulated
  for (const bx of [-6, 6, 18]) {
    stone.addGeo(buttressGeo, baseM.clone().multiply(new THREE.Matrix4().makeTranslation(bx, -8.5, -109)), limestoneCol, 0.9)
    stone.addTransformedBox(baseM, bx + 5.5, -5.2, -109.2, 4.4, 7.6, 0.75, 0, recessStoneCol, 0.7)
  }
  buttressGeo.dispose()

  // Anchor retaining toes directly into sculpted conglomerate rock boulders under the terrace lip
  const rockCore = new THREE.DodecahedronGeometry(1, 1)
  const cliffTint = new THREE.Color('#c89a78')
  const shoulderSpecs: Array<[number, number, number, number, number, number]> = [
    [-2, -20, -112, 20, 22, 20],
    [12, -22, -108, 22, 24, 22],
    [-8, -22, -104, 20, 22, 22],
    [-12, -24, -74, 22, 26, 24],
    [-14, -22, -40, 24, 24, 26],
    [-14, -24, -4, 24, 26, 24],
    [-12, -22, 28, 22, 22, 22],
    [-6, -24, 52, 18, 24, 20],
  ]
  for (const [lx, ly, lz, sx, sy, sz] of shoulderSpecs) {
    const rm = baseM
      .clone()
      .multiply(new THREE.Matrix4().makeTranslation(lx, ly, lz))
      .multiply(new THREE.Matrix4().scale(new THREE.Vector3(sx * 0.5, sy * 0.5, sz * 0.5)))
    cliff.addGeo(rockCore, rm, cliffTint, 1)
  }
  rockCore.dispose()

  // 2. Inner 4-Story Terraced Abbey Wings (longer South/Left wing lz=-46, North/Right wing lz=+39 clear of Aeri)
  const innerWings: Array<[number, number]> = [
    [-46, 58],
    [39, 44],
  ]
  for (const [lz, spanZ] of innerWings) {
    stucco.addTransformedBox(baseM, 12, 11.2, lz, 34, 22.4, spanZ, 0, stuccoCol, 1.3)
    addPitchedAbbeyRoof(baseM, 12, 22.4, lz, 34, spanZ, 3.8, roof, stucco, roofCol, stuccoCol)
    // Lower stone cloister pilasters + cornice + 3 neat rows of arched abbey windows facing valley
    stone.addTransformedBox(baseM, -5.2, 9.2, lz, 0.9, 0.8, spanZ + 0.4, 0, trimStoneCol, 0.8)
    const halfCount = Math.floor((spanZ - 8) / 8)
    for (let k = -halfCount; k <= halfCount; k++) {
      const wz = lz + k * 4.0
      stone.addTransformedBox(baseM, -5.2, 4.4, wz, 1.0, 8.8, 0.95, 0, trimStoneCol, 0.5)
      for (const wy of [11.2, 15.4, 19.4]) {
        solid.addTransformedBox(baseM, -5.1, wy, wz, 0.36, 2.1, 1.45, 0, warmWindowGlow)
      }
    }
  }

  // 3. Left (South) 3-Story Hospederia Wing recessed cleanly atop retaining rock (no cliff overhang box)
  for (const [lz, spanZ, wingH, cCol] of [[-90, 38, 17.0, wingOchreCol]] as const) {
    stucco.addTransformedBox(baseM, 15, wingH * 0.5, lz, 28, wingH, spanZ, 0, cCol, 1.2)
    addPitchedAbbeyRoof(baseM, 15, wingH, lz, 28, spanZ, 3.0, roof, stucco, roofCol, cCol)
    stone.addTransformedBox(baseM, 0.8, 6.2, lz, 0.8, 0.7, spanZ + 0.4, 0, trimStoneCol, 0.7)
    const halfCount = Math.max(1, Math.floor((spanZ - 6) / 8.4))
    for (let k = -halfCount; k <= halfCount; k++) {
      const wz = lz + k * 4.2
      stone.addTransformedBox(baseM, 0.8, 3.2, wz, 0.9, 6.4, 0.85, 0, trimStoneCol, 0.5)
      for (const wy of [9.0, 13.0]) {
        if (wy < wingH - 1.5) solid.addTransformedBox(baseM, 0.9, wy, wz, 0.36, 1.9, 1.35, 0, warmWindowGlow)
      }
    }
  }

  // 4. Grand Central Basilica Nave, Ribbed Octagonal Dome & Golden Lantern
  stone.addTransformedBox(baseM, 16, 17.0, 0, 44, 34, 28, 0, limestoneCol, 1.3)
  addPitchedAbbeyRoof(baseM, 16, 34.0, 0, 44, 28, 4.8, roof, stucco, roofCol, limestoneCol)

  const domeDrum = new THREE.CylinderGeometry(8.0, 8.6, 10.5, 8)
  stone.addGeo(domeDrum, baseM.clone().multiply(new THREE.Matrix4().makeTranslation(24, 41.0, 0)), limestoneCol, 1.0)
  domeDrum.dispose()
  for (let r = 0; r < 8; r++) {
    const a = (r / 8) * Math.PI * 2 + Math.PI / 8
    stone.addTransformedBox(
      baseM,
      24 + Math.cos(a) * 8.2,
      41.0,
      Math.sin(a) * 8.2,
      0.85,
      10.8,
      0.85,
      a,
      trimStoneCol,
      0.5,
    )
    solid.addTransformedBox(
      baseM,
      24 + Math.cos(a + Math.PI / 8) * 8.1,
      41.5,
      Math.sin(a + Math.PI / 8) * 8.1,
      0.4,
      3.4,
      1.3,
      a + Math.PI / 8,
      portalDark,
    )
  }
  const domeCap = new THREE.SphereGeometry(8.2, 8, 10)
  domeCap.scale(1, 0.78, 1)
  roof.addGeo(domeCap, baseM.clone().multiply(new THREE.Matrix4().makeTranslation(24, 46.2, 0)), roofCol, 0.9)
  domeCap.dispose()
  const lanternDrum = new THREE.CylinderGeometry(2.1, 2.3, 4.4, 8)
  stone.addGeo(lanternDrum, baseM.clone().multiply(new THREE.Matrix4().makeTranslation(24, 53.5, 0)), limestoneCol, 0.6)
  lanternDrum.dispose()
  const lanternCap = new THREE.ConeGeometry(2.4, 3.0, 8)
  roof.addGeo(lanternCap, baseM.clone().multiply(new THREE.Matrix4().makeTranslation(24, 57.0, 0)), goldCross, 0.6)
  lanternCap.dispose()

  // 5. Dominant Romanesque Clock Campanile rising left of Basilica facade (lz = -20.5)
  stone.addTransformedBox(baseM, 4, 30.0, -20.5, 9.6, 60, 9.6, 0, limestoneCol, 1.0)
  stone.addTransformedBox(baseM, 4, 44.0, -20.5, 10.2, 1.0, 10.2, 0, trimStoneCol, 0.6)
  stone.addTransformedBox(baseM, 4, 59.5, -20.5, 10.4, 1.2, 10.4, 0, trimStoneCol, 0.6)
  solid.addTransformedBox(baseM, -0.85, 40.5, -20.5, 0.35, 3.6, 3.6, 0, clockDialCol)
  for (const wy of [47.5, 54.0]) {
    for (const wzOff of [-1.8, 1.8]) {
      solid.addTransformedBox(baseM, -0.85, wy, -20.5 + wzOff, 0.4, 3.8, 2.0, 0, portalDark)
      solid.addTransformedBox(baseM, 8.85, wy, -20.5 + wzOff, 0.4, 3.8, 2.0, 0, portalDark)
    }
    for (const wxOff of [-1.8, 1.8]) {
      solid.addTransformedBox(baseM, 4 + wxOff, wy, -25.3, 2.0, 3.8, 0.4, 0, portalDark)
      solid.addTransformedBox(baseM, 4 + wxOff, wy, -15.7, 2.0, 3.8, 0.4, 0, portalDark)
    }
  }
  const belfrySpire = new THREE.ConeGeometry(6.8, 3.6, 4)
  belfrySpire.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI * 0.25))
  roof.addGeo(belfrySpire, baseM.clone().multiply(new THREE.Matrix4().makeTranslation(4, 61.8, -20.5)), roofCol, 1)
  belfrySpire.dispose()

  // 6. Triple Arched Portal, Apostles Frieze & Golden Rose Window facing Plaça de Santa Maria
  stone.addTransformedBox(baseM, -6.3, 5.2, 0, 1.1, 10.2, 8.2, 0, portalDark, 0.4)
  for (const lz of [-7.5, 7.5]) {
    stone.addTransformedBox(baseM, -6.3, 4.2, lz, 1.0, 8.0, 4.2, 0, portalDark, 0.4)
  }
  stone.addTransformedBox(baseM, -6.1, 18.0, 0, 1.1, 5.8, 5.8, Math.PI * 0.25, roseGlass, 0.5)
  stone.addTransformedBox(baseM, -6.3, 26.5, 0, 1.3, 2.8, 28.0, 0, trimStoneCol, 0.8)
  stone.addTransformedBox(baseM, -6.3, 32.0, 0, 1.2, 7.2, 16.0, 0, limestoneCol, 0.8)
  solid.addTransformedBox(baseM, -6.3, 38.0, 0, 0.5, 4.4, 0.7, 0, goldCross)
  solid.addTransformedBox(baseM, -6.3, 39.0, 0, 0.5, 0.7, 3.0, 0, goldCross)

  // 7. Twin Romanesque Bell Towers with low Mediterranean pyramidal roof caps
  for (const lz of [-15.2, 15.2]) {
    stone.addTransformedBox(baseM, -2.5, 26.5, lz, 8.4, 53, 8.4, 0, limestoneCol, 1.0)
    solid.addTransformedBox(baseM, -6.8, 41, lz, 0.4, 4.8, 2.8, 0, portalDark)
    solid.addTransformedBox(baseM, -2.5, 41, lz + (lz > 0 ? 4.3 : -4.3), 2.8, 4.8, 0.4, 0, portalDark)
    const spire = new THREE.ConeGeometry(6.2, 3.8, 4)
    spire.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI * 0.25))
    const wm = baseM.clone().multiply(new THREE.Matrix4().makeTranslation(-2.5, 54.9, lz))
    roof.addGeo(spire, wm, roofCol, 1)
    spire.dispose()
  }
}

function addCatalanAeriStation(
  px: number,
  cableY: number,
  pz: number,
  groundY: number,
  yaw: number,
  stone: StaticMeshAcc,
  roof: StaticMeshAcc,
  solid: StaticMeshAcc,
): void {
  const plinthCol = new THREE.Color('#d9c7ab')
  const wallCol = new THREE.Color('#f4e8d2')
  const roofCol = new THREE.Color('#d28258')
  const portalCol = new THREE.Color('#2c3a47')
  const corniceCol = new THREE.Color('#cdb592')

  const baseM = new THREE.Matrix4().compose(
    new THREE.Vector3(px, groundY, pz),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
    new THREE.Vector3(1, 1, 1),
  )

  const wallTopRel = Math.max(8, cableY + 2.4 - groundY)
  // Deeply anchored cut-stone terrace plinth
  stone.addTransformedBox(baseM, 0, -2.5, 0, 17.5, 9.0, 13.5, 0, plinthCol, 0.9)
  // Main stone station hall
  stone.addTransformedBox(baseM, 0, wallTopRel * 0.5 - 1.0, 0, 14.4, wallTopRel, 10.6, 0, wallCol, 0.85)
  stone.addTransformedBox(baseM, 0, wallTopRel - 1.2, 0, 15.2, 0.7, 11.4, 0, corniceCol, 0.7)

  // Arched cableway portal & upper mullioned windows
  solid.addTransformedBox(baseM, -7.25, wallTopRel - 4.2, 0, 0.5, 4.6, 5.2, 0, portalCol)
  solid.addTransformedBox(baseM, 7.25, wallTopRel - 4.2, 0, 0.5, 4.6, 5.2, 0, portalCol)
  for (const lx of [-4.2, 0, 4.2]) {
    solid.addTransformedBox(baseM, lx, wallTopRel - 4.2, 5.38, 1.4, 2.4, 0.3, 0, portalCol)
    solid.addTransformedBox(baseM, lx, wallTopRel - 4.2, -5.38, 1.4, 2.4, 0.3, 0, portalCol)
  }

  // Pitched overhanging terracotta tiled gable roof
  const eaveY = wallTopRel - 0.8
  for (const side of [-1, 1]) {
    const pitchM = baseM.clone().multiply(
      new THREE.Matrix4().compose(
        new THREE.Vector3(0, eaveY + 1.55, side * 3.1),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -side * 0.48),
        new THREE.Vector3(1, 1, 1),
      ),
    )
    const slopeBox = new THREE.BoxGeometry(16.4, 0.55, 6.8)
    roof.addGeo(slopeBox, pitchM, roofCol, 0.85)
    slopeBox.dispose()
  }
  stone.addTransformedBox(baseM, 0, eaveY + 1.35, 0, 14.0, 2.6, 1.6, 0, corniceCol, 0.7)
}

export function addAeriCableway(
  data: AtelierWorldData,
  pts: Array<[number, number, number]>,
  stone: StaticMeshAcc,
  roof: StaticMeshAcc,
  solid: StaticMeshAcc,
): void {
  if (pts.length < 2) return
  const steelCol = new THREE.Color('#47535e')
  const cableCol = new THREE.Color('#8a9bb0')

  // Catalan stone cableway stations at lower terrace & Monestir arrival cliff
  const [lx, ly, lz] = pts[0]
  const [nx, , nz] = pts[1]
  const lYaw = Math.atan2(-(nz - lz), nx - lx)
  addCatalanAeriStation(lx, ly, lz, data.groundHeight(lx, lz), lYaw, stone, roof, solid)

  const [ux, uy, uz] = pts[pts.length - 1]
  const [pxPrev, , pzPrev] = pts[pts.length - 2]
  const uYaw = Math.atan2(-(uz - pzPrev), ux - pxPrev)
  addCatalanAeriStation(ux, uy, uz, data.groundHeight(ux, uz), uYaw, stone, roof, solid)

  // Intermediate lattice steel pylons & twin taut aerial cables
  for (let i = 0; i < pts.length; i++) {
    const [px, py, pz] = pts[i]
    if (i > 0 && i < pts.length - 1) {
      const gy = data.groundHeight(px, pz) - 4
      const h = Math.max(18, py - gy)
      solid.addBox(px, gy + h * 0.5, pz, 2.2, h, 2.2, 0, steelCol)
      solid.addBox(px, py - 0.5, pz, 2.0, 1.4, 6.2, 0, steelCol)
    }
    if (i < pts.length - 1) {
      const [bx, by, bz] = pts[i + 1]
      const dx = bx - px
      const dy = by - py
      const dz = bz - pz
      const horiz = Math.hypot(dx, dz) || 1
      const segLen = Math.hypot(horiz, dy)
      const yaw = Math.atan2(-dz, dx)
      const pitch = Math.atan2(dy, horiz)
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3((px + bx) * 0.5, (py + by) * 0.5 + 0.2, (pz + bz) * 0.5),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, pitch, 'YZX')),
        new THREE.Vector3(1, 1, 1),
      )
      for (const sideZ of [-1.4, 1.4]) {
        const cGeo = new THREE.BoxGeometry(segLen, 0.24, 0.24)
        solid.addGeo(cGeo, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, sideZ)), cableCol)
        cGeo.dispose()
      }
    }
  }
}

function addSantaCeciliaChapel(
  data: AtelierWorldData,
  pos: { x: number; z: number; yaw: number },
  stone: StaticMeshAcc,
  roof: StaticMeshAcc,
  solid: StaticMeshAcc,
): void {
  const gy = data.groundHeight(pos.x, pos.z)
  const baseM = new THREE.Matrix4().compose(
    new THREE.Vector3(pos.x, gy, pos.z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), pos.yaw),
    new THREE.Vector3(1.18, 1.18, 1.18),
  )
  const stoneTint = new THREE.Color('#e3d0b3')
  const roofTint = new THREE.Color('#d99b76')
  const bellCol = new THREE.Color('#c89c4c')
  const archDark = new THREE.Color('#303c48')

  stone.addTransformedBox(baseM, 0, 4.4, 0, 15.0, 8.8, 9.6, 0, stoneTint, 1.0)
  roof.addTransformedBox(baseM, 0, 9.5, 0, 15.8, 1.6, 10.4, 0, roofTint, 0.9)
  // Rounded eastern Romanesque apse
  const apse = new THREE.CylinderGeometry(3.8, 3.9, 6.8, 12)
  stone.addGeo(apse, baseM.clone().multiply(new THREE.Matrix4().makeTranslation(7.6, 3.4, 0)), stoneTint, 0.9)
  apse.dispose()
  // Characteristic Catalan twin-arch stone bell-gable (espadanya)
  stone.addTransformedBox(baseM, -6.2, 11.2, 0, 1.2, 5.2, 4.8, 0, stoneTint, 0.7)
  solid.addTransformedBox(baseM, -6.2, 11.4, -1.1, 1.35, 1.9, 1.2, 0, archDark)
  solid.addTransformedBox(baseM, -6.2, 11.4, 1.1, 1.35, 1.9, 1.2, 0, archDark)
  solid.addTransformedBox(baseM, -6.2, 11.6, -1.1, 0.6, 0.8, 0.6, 0, bellCol)
  solid.addTransformedBox(baseM, -6.2, 11.6, 1.1, 0.6, 0.8, 0.6, 0, bellCol)
}

export function addMontserratLandmarks(
  data: AtelierWorldData,
  stone: StaticMeshAcc,
  cliff: StaticMeshAcc,
  stucco: StaticMeshAcc,
  roof: StaticMeshAcc,
  solid: StaticMeshAcc,
  rng: () => number,
): number {
  let extraHouses = 0

  // 1. Continuous Sculpted Pale Silver-Rose Montserrat Massif Wall, Horseshoe Cliff & Hero Cavall Bernat
  addAuthenticMontserratMassif(data, cliff, rng)

  // 2. Pont de Monistrol Multi-Arch Stone River Bridge
  for (const bs of data.bridgeSpans ?? []) {
    addPontDeMonistrol(data, bs.sStart, bs.sEnd, bs.pierCount, stone, solid)
  }

  // 3. Cremallera Rack-Railway Viaduct & Aeri de Montserrat Cableway
  if (data.viaduct) {
    addCremalleraViaduct(data, data.viaduct.pts, stone, solid)
  }
  if (data.aeri) {
    addAeriCableway(data, data.aeri.pts, stone, roof, solid)
  }

  // 4. Monestir de Montserrat Basilica & Santa Cecília Chapel
  if (data.monasteryAt) {
    addMontserratMonastery(data, data.monasteryAt, stucco, roof, stone, solid, cliff)
    extraHouses += 3
  }
  if (data.chapelAt) {
    addSantaCeciliaChapel(data, data.chapelAt, stone, roof, solid)
    extraHouses += 1
  }

  // 5. Catalan Valley Masies & Dry-Stone Terrace Garden Walls across Llobregat foothills & hero foreground
  const masiaCoords: Array<[number, number, number]> = [
    [325, -95, 0.2],
    [365, 225, -0.35],
    [-85, 260, 0.45],
    [-24, 215, 0.12],
    [68, 285, -0.28],
    [195, -135, 0.32],
    [260, 145, -0.18],
    [-420, -320, 0.15],
    [-680, 180, -0.25],
    [410, -280, 0.1],
  ]
  const wallTint = new THREE.Color('#e3d4b8')
  const plinthTint = new THREE.Color('#cbb896')
  const roofTint = new THREE.Color('#bd7854')
  const shutterTint = new THREE.Color('#4a5d48')
  for (const [mx, mz, yaw] of masiaCoords) {
    if (data.waterDepth(mx, mz) > 0 || data.nearestRoadDist(mx, mz) < 18) continue
    const gy = data.groundHeight(mx, mz)
    if (gy < 3) continue
    const masiaM = new THREE.Matrix4().compose(
      new THREE.Vector3(mx, gy, mz),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
      new THREE.Vector3(1, 1, 1),
    )
    stone.addTransformedBox(masiaM, 0, 0.8, 0, 9.8, 2.2, 7.6, 0, plinthTint, 0.9)
    stucco.addTransformedBox(masiaM, 0, 3.0, 0, 9.6, 5.4, 7.4, 0, wallTint, 1)
    addPitchedAbbeyRoof(masiaM, 0, 5.7, 0, 9.8, 7.6, 1.8, roof, stucco, roofTint, wallTint)
    solid.addTransformedBox(masiaM, -2.2, 3.4, 3.74, 1.0, 1.1, 0.16, 0, shutterTint)
    solid.addTransformedBox(masiaM, 2.2, 3.4, 3.74, 1.0, 1.1, 0.16, 0, shutterTint)
    stone.addTransformedBox(masiaM, 0, 0.2, 0, 12.6, 1.2, 10.2, 0, plinthTint, 1)
    extraHouses++
  }

  // Foothill dry-stone orchard retaining terraces kept away from foreground hero meadows
  const terraceWalls: Array<[number, number, number, number]> = [
    [188, -65, 22, 0.14],
    [225, 25, 24, -0.12],
    [295, 115, 26, 0.22],
    [335, -165, 24, -0.18],
  ]
  for (const [wx, wz, wl, wyaw] of terraceWalls) {
    if (data.waterDepth(wx, wz) > 0 || data.nearestRoadDist(wx, wz) < 12) continue
    const gy = data.groundHeight(wx, wz)
    if (gy < 4) continue
    stone.addBox(wx, gy + 0.3, wz, wl, 1.8, 0.72, wyaw, plinthTint, 1)
  }

  return extraHouses
}
