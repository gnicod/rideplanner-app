import * as THREE from 'three'

export type DioramaCrownKind = 'umbrella' | 'round' | 'cone'

export interface DioramaTreePlacement {
  x: number
  y: number
  z: number
  rx: number
  ry: number
  rz: number
  yaw: number
  kind: DioramaCrownKind
  tint: THREE.Color
  hasTrunk: boolean
  castShadow: boolean
  isShrub?: boolean
}

export interface DioramaFoliageGroup {
  group: THREE.Group
  dispose(): void
}

function appendFacetedGeo(
  acc: { pos: number[]; norm: number[]; col: number[] },
  src: THREE.BufferGeometry,
  offset: THREE.Vector3,
  scale: THREE.Vector3,
  rotY: number,
  rotX: number,
  rotZ: number,
  tintTop: THREE.Color,
  tintBot: THREE.Color,
  yMin: number,
  yMax: number,
): void {
  const g = src.index ? src.toNonIndexed() : src.clone()
  g.computeVertexNormals()
  const posAttr = g.getAttribute('position')
  const normAttr = g.getAttribute('normal')
  const mat = new THREE.Matrix4().compose(
    offset,
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ)),
    scale,
  )
  const nMat = new THREE.Matrix3().getNormalMatrix(mat)
  const v = new THREE.Vector3()
  const n = new THREE.Vector3()
  const c = new THREE.Color()
  const ySpan = Math.max(1e-4, yMax - yMin)

  for (let i = 0; i < posAttr.count; i++) {
    v.fromBufferAttribute(posAttr, i).applyMatrix4(mat)
    n.fromBufferAttribute(normAttr, i).applyMatrix3(nMat).normalize()
    const t = Math.max(0, Math.min(1, (v.y - yMin) / ySpan))
    c.copy(tintBot).lerp(tintTop, t)
    acc.pos.push(v.x, v.y, v.z)
    acc.norm.push(n.x, n.y, n.z)
    acc.col.push(c.r, c.g, c.b)
  }
  g.dispose()
}

function finalizeAccGeo(acc: { pos: number[]; norm: number[]; col: number[] }): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(acc.norm, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(acc.col, 3))
  return geo
}

/**
 * Wide, sculptural flat-bottomed Mediterranean stone-pine umbrella cloud (Lonely Mountains / Townscaper style).
 * Normalized unit height ~ 1.0 (canopy sits in y = [0.60, 1.08], radius ~ 0.62).
 */
function buildUmbrellaClayGeo(): THREE.BufferGeometry {
  const baseIco = new THREE.IcosahedronGeometry(1, 1)
  const acc = { pos: [] as number[], norm: [] as number[], col: [] as number[] }
  const top = new THREE.Color('#ffffff')
  const bot = new THREE.Color('#b6bfa8')

  const lobes: Array<[number, number, number, number, number, number]> = [
    [0.0, 0.88, 0.0, 0.42, 0.17, 0.40],
    [0.24, 0.78, 0.12, 0.28, 0.14, 0.26],
    [-0.25, 0.79, 0.10, 0.27, 0.14, 0.25],
    [0.04, 0.77, -0.25, 0.28, 0.14, 0.26],
    [-0.08, 0.82, 0.23, 0.26, 0.13, 0.24],
  ]
  for (let i = 0; i < lobes.length; i++) {
    const [lx, ly, lz, sx, sy, sz] = lobes[i]
    appendFacetedGeo(
      acc,
      baseIco,
      new THREE.Vector3(lx, ly, lz),
      new THREE.Vector3(sx, sy, sz),
      i * 1.15,
      (i % 2) * 0.12,
      ((i + 1) % 2) * 0.10,
      top,
      bot,
      0.62,
      1.06,
    )
  }
  baseIco.dispose()
  return finalizeAccGeo(acc)
}

/**
 * Chunky faceted matte-clay olive / oak broadleaf clump.
 * Normalized unit height ~ 1.0 (canopy sits in y = [0.36, 1.02]).
 */
function buildRoundClayGeo(): THREE.BufferGeometry {
  const baseIco = new THREE.IcosahedronGeometry(1, 1)
  const acc = { pos: [] as number[], norm: [] as number[], col: [] as number[] }
  const top = new THREE.Color('#ffffff')
  const bot = new THREE.Color('#adb79e')

  const lobes: Array<[number, number, number, number, number, number]> = [
    [0.0, 0.72, 0.0, 0.36, 0.28, 0.35],
    [0.18, 0.62, 0.14, 0.25, 0.21, 0.24],
    [-0.19, 0.64, 0.11, 0.24, 0.22, 0.23],
    [0.02, 0.61, -0.19, 0.25, 0.20, 0.24],
  ]
  for (let i = 0; i < lobes.length; i++) {
    const [lx, ly, lz, sx, sy, sz] = lobes[i]
    appendFacetedGeo(
      acc,
      baseIco,
      new THREE.Vector3(lx, ly, lz),
      new THREE.Vector3(sx, sy, sz),
      i * 1.35 + 0.4,
      0.1,
      0.08,
      top,
      bot,
      0.38,
      1.0,
    )
  }
  baseIco.dispose()
  return finalizeAccGeo(acc)
}

/**
 * Slender tapered matte-clay cypress / Jura conifer foliage spire on clean warm wood trunk (drawn via trunkInstMesh).
 * Normalized unit height ~ 1.0 (foliage spans y = [0.22, 1.04]).
 */
function buildConeClayGeo(): THREE.BufferGeometry {
  const baseIco = new THREE.IcosahedronGeometry(1, 1)
  const acc = { pos: [] as number[], norm: [] as number[], col: [] as number[] }
  const top = new THREE.Color('#ffffff')
  const bot = new THREE.Color('#a4b496')

  // 5 smoothly tapered sculpted clay puffs (no blocky diamond corners & no dark green-multiplied stem inside this geo!)
  const puffs: Array<[number, number, number, number, number, number, number]> = [
    [0.0, 0.34, 0.0, 0.16, 0.14, 0.16, 0.0],
    [0.02, 0.48, -0.02, 0.14, 0.15, 0.14, 0.9],
    [-0.02, 0.62, 0.02, 0.115, 0.14, 0.115, 1.8],
    [0.01, 0.76, -0.01, 0.088, 0.13, 0.088, 2.7],
    [0.0, 0.91, 0.0, 0.058, 0.13, 0.058, 0.5],
  ]
  for (const [cx, cy, cz, sx, sy, sz, rotY] of puffs) {
    appendFacetedGeo(
      acc,
      baseIco,
      new THREE.Vector3(cx, cy, cz),
      new THREE.Vector3(sx, sy, sz),
      rotY,
      0.06,
      -0.05,
      top,
      bot,
      0.22,
      1.04,
    )
  }
  baseIco.dispose()
  return finalizeAccGeo(acc)
}

/**
 * Smooth wooden-model tapered trunk + 2 short angled fork limbs (`y ∈ [-0.14, 0.76]`).
 */
function buildWoodTrunkGeo(): THREE.BufferGeometry {
  const acc = { pos: [] as number[], norm: [] as number[], col: [] as number[] }
  // Neutral bright vertex gradient so instanceColor controls true warm cedar wood hue without double-darkening!
  const top = new THREE.Color('#ffffff')
  const bot = new THREE.Color('#c8c2ba')

  const stem = new THREE.CylinderGeometry(0.036, 0.072, 0.86, 7, 1)
  appendFacetedGeo(
    acc,
    stem,
    new THREE.Vector3(0, 0.28, 0),
    new THREE.Vector3(1, 1, 1),
    0,
    0,
    0,
    top,
    bot,
    -0.14,
    0.72,
  )
  stem.dispose()

  const branchL = new THREE.CylinderGeometry(0.018, 0.032, 0.30, 6, 1)
  appendFacetedGeo(
    acc,
    branchL,
    new THREE.Vector3(-0.08, 0.62, 0.03),
    new THREE.Vector3(1, 1, 1),
    0.2,
    0.15,
    0.58,
    top,
    bot,
    0.45,
    0.76,
  )
  branchL.dispose()

  const branchR = new THREE.CylinderGeometry(0.018, 0.030, 0.28, 6, 1)
  appendFacetedGeo(
    acc,
    branchR,
    new THREE.Vector3(0.08, 0.64, -0.03),
    new THREE.Vector3(1, 1, 1),
    -0.2,
    -0.12,
    -0.55,
    top,
    bot,
    0.45,
    0.76,
  )
  branchR.dispose()

  return finalizeAccGeo(acc)
}

/**
 * Straight carved wood trunk for slender conifers (`cone`) so wide oak fork-branches never poke outside spire crowns.
 */
function buildStraightTrunkGeo(): THREE.BufferGeometry {
  const acc = { pos: [] as number[], norm: [] as number[], col: [] as number[] }
  const stem = new THREE.CylinderGeometry(0.028, 0.058, 0.66, 7, 1)
  appendFacetedGeo(
    acc,
    stem,
    new THREE.Vector3(0, 0.20, 0),
    new THREE.Vector3(1, 1, 1),
    0,
    0,
    0,
    new THREE.Color('#ffffff'),
    new THREE.Color('#c8c2ba'),
    -0.14,
    0.52,
  )
  stem.dispose()
  return finalizeAccGeo(acc)
}

export function buildDioramaFoliageGroup(
  placements: DioramaTreePlacement[],
  clayMat: THREE.ShaderMaterial,
): DioramaFoliageGroup {
  const group = new THREE.Group()
  group.visible = false

  const umbCast: DioramaTreePlacement[] = []
  const rndCast: DioramaTreePlacement[] = []
  const rndFar: DioramaTreePlacement[] = []
  const coneCast: DioramaTreePlacement[] = []
  const coneFar: DioramaTreePlacement[] = []
  const trunkList: DioramaTreePlacement[] = []
  const straightTrunkList: DioramaTreePlacement[] = []

  const maxShadowCast = 720
  let castUsed = 0
  for (const p of placements) {
    const canCast = p.castShadow && castUsed < maxShadowCast
    if (canCast) castUsed++
    if (p.kind === 'umbrella') {
      umbCast.push(p)
    } else if (p.kind === 'cone') {
      if (canCast && coneCast.length < 220) coneCast.push(p)
      else coneFar.push(p)
    } else {
      if (canCast) rndCast.push(p)
      else rndFar.push(p)
    }
    if (p.hasTrunk && !p.isShrub) {
      if (p.kind === 'cone') straightTrunkList.push(p)
      else trunkList.push(p)
    }
  }

  const umbGeo = buildUmbrellaClayGeo()
  const rndGeo = buildRoundClayGeo()
  const coneGeo = buildConeClayGeo()
  const trunkGeo = buildWoodTrunkGeo()
  const straightTrunkGeo = buildStraightTrunkGeo()

  const dummy = new THREE.Object3D()
  const woodPalette = [
    new THREE.Color('#a47148'),
    new THREE.Color('#94623b'),
    new THREE.Color('#b48154'),
  ]

  const makeInst = (
    geo: THREE.BufferGeometry,
    list: DioramaTreePlacement[],
    castShadow: boolean,
    isTrunk = false,
  ): THREE.InstancedMesh | null => {
    if (list.length === 0) return null
    const mesh = new THREE.InstancedMesh(geo, clayMat, list.length)
    mesh.castShadow = castShadow
    mesh.receiveShadow = true
    for (let i = 0; i < list.length; i++) {
      const p = list[i]
      if (isTrunk) {
        dummy.position.set(p.x, p.y - 0.12, p.z)
        dummy.rotation.set(0, p.yaw, 0)
        dummy.scale.set(p.ry, p.ry, p.ry)
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
        mesh.setColorAt(i, woodPalette[i % woodPalette.length])
      } else {
        const yOff = p.isShrub ? -p.ry * 0.34 : 0
        dummy.position.set(p.x, p.y + yOff, p.z)
        dummy.rotation.set(0, p.yaw, 0)
        dummy.scale.set(p.rx, p.ry, p.rz)
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
        mesh.setColorAt(i, p.tint)
      }
    }
    mesh.count = list.length
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    group.add(mesh)
    return mesh
  }

  makeInst(umbGeo, umbCast, true)
  makeInst(rndGeo, rndCast, true)
  makeInst(rndGeo, rndFar, false)
  makeInst(coneGeo, coneCast, true)
  makeInst(coneGeo, coneFar, false)
  makeInst(trunkGeo, trunkList, true, true)
  makeInst(straightTrunkGeo, straightTrunkList, true, true)

  return {
    group,
    dispose: () => {
      umbGeo.dispose()
      rndGeo.dispose()
      coneGeo.dispose()
      trunkGeo.dispose()
      straightTrunkGeo.dispose()
    },
  }
}
