import { footprint, type ScenicPlacement } from './placement'
import * as THREE from 'three'
import type {
  AtelierCliffFormationSpec,
  AtelierLandmarkSpec,
  AtelierMasiaSpec,
  AtelierTerraceWallSpec,
  AtelierWaterfallSpec,
  AtelierWorldData,
} from '../types'
import { StaticMeshAcc, sampleTrackPoint } from './mesh-acc'
import { addAeriCableway, addCremalleraViaduct, addStoneArchBridge } from './montserrat-landmarks'
import { appendRockGeo, buildMassifFormationGeo } from './montserrat-massif'

const WALL_PALETTE = [
  '#f2dfbe',
  '#f0cfa6',
  '#edd6b4',
  '#e7c79c',
  '#f4ead4',
  '#d7cab5',
  '#c9bea8',
  '#e5d9c6',
]
const ROOF_PALETTE = ['#b95d3e', '#a94f35', '#9d533b', '#4d5561', '#5a5f69']
const SHUTTER_PALETTE = ['#2b687e', '#4d7a47', '#355f7d', '#7d4d32', '#526356']

function hash2D(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123
  return s - Math.floor(s)
}

function fbm2D(x: number, y: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const a = hash2D(ix, iy)
  const b = hash2D(ix + 1, iy)
  const c = hash2D(ix, iy + 1)
  const d = hash2D(ix + 1, iy + 1)
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}

function buildLimestoneCliffWallGeo(spec: AtelierCliffFormationSpec): THREE.BufferGeometry {
  const segsR = 26
  const segsY = Math.max(8, spec.steps * 2)
  const h = Math.max(24, spec.topY - spec.botY)
  const pos: number[] = []
  const uv: number[] = []
  const col: number[] = []
  const idx: number[] = []

  const cy = Math.cos(spec.yaw)
  const sy = Math.sin(spec.yaw)
  const baseTint = new THREE.Color(spec.tintHex)
  const warmLedge = baseTint.clone().multiply(new THREE.Color('#ead7bd'))
  const coolShadow = baseTint.clone().multiply(new THREE.Color('#979ea8'))
  const tmpCol = new THREE.Color()

  for (let iy = 0; iy <= segsY; iy++) {
    const v = iy / segsY
    const tier = Math.sin(v * Math.PI * 5.0 + spec.phase) * 0.04
    const cragTaper = spec.kind === 'cliff-wall' || spec.kind === 'fortress'
      ? (v > 0.74 ? 1.0 - (v - 0.74) * 3.55 : 1.06 + tier)
      : (v > 0.82 ? 1.0 - (v - 0.82) * 5.1 : 1.06 + tier)
    const stepLedge = v < 0.3 ? 1.48 - v * 1.4 : cragTaper

    for (let ir = 0; ir <= segsR; ir++) {
      const u = ir / segsR
      const ang = u * Math.PI * 2
      const ca = Math.cos(ang)
      const sa = Math.sin(ang)

      const blockFlute =
        0.12 * Math.cos(ang * spec.ribFreq + spec.phase + v * 0.8) +
        0.07 * Math.sin(ang * (spec.ribFreq * 2 - 1) - spec.phase * 1.4)
      const grain = (fbm2D(ca * 2.4 + v * 3.1 + spec.phase, sa * 2.4 - v * 2.2) - 0.5) * 0.16
      const tipPinch = v >= 0.99 ? 0.04 : 1.0
      const radScale = Math.max(0.04, (stepLedge + blockFlute + grain) * tipPinch)
      const crestJag = (v > 0.76 ? (v - 0.76) * 2.6 : 0) * (10 + 18 * fbm2D(ca * 2.1 + spec.phase, sa * 2.1))
      const y = spec.botY + v * h + crestJag

      const lx = ca * spec.rx * radScale + spec.leanX * v
      const lz = sa * spec.rz * radScale + spec.leanZ * v
      const wx = spec.x + lx * cy - lz * sy
      const wz = spec.z + lx * sy + lz * cy
      pos.push(wx, y, wz)
      uv.push(u * 4, v * 3)

      const shadeT = Math.max(0, Math.min(1, 0.35 + v * 0.45 + tier * 2.2 + grain * 1.3))
      tmpCol.copy(coolShadow).lerp(warmLedge, shadeT)
      col.push(tmpCol.r, tmpCol.g, tmpCol.b)
    }
  }

  // Closed natural rock summit dome converging above last ring (zero flat purple lid!)
  const ring = segsR + 1
  for (let iy = 0; iy < segsY; iy++) {
    for (let ir = 0; ir < segsR; ir++) {
      const a = iy * ring + ir
      const b = a + 1
      const c = a + ring
      const d = c + 1
      idx.push(a, d, b, a, c, d)
    }
  }

  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)

  // GHIBLI_STYLE_GUIDE §2: 0.62*flat + 0.38*smooth blend eliminates harsh facets & vertical stripes
  const flatG = g.toNonIndexed()
  flatG.computeVertexNormals()
  g.computeVertexNormals()
  const flatN = flatG.getAttribute('normal')
  const smoothG = g.toNonIndexed()
  const smoothN = smoothG.getAttribute('normal')
  const blended = new Float32Array(flatN.array.length)
  for (let i = 0; i < blended.length; i += 3) {
    const nx = flatN.array[i] * 0.62 + smoothN.array[i] * 0.38
    const ny = flatN.array[i + 1] * 0.62 + smoothN.array[i + 1] * 0.38
    const nz = flatN.array[i + 2] * 0.62 + smoothN.array[i + 2] * 0.38
    const len = Math.hypot(nx, ny, nz) || 1
    blended[i] = nx / len
    blended[i + 1] = ny / len
    blended[i + 2] = nz / len
  }
  flatG.setAttribute('normal', new THREE.BufferAttribute(blended, 3))
  g.dispose()
  smoothG.dispose()
  return flatG
}

function buildDolomiteSpireGeo(spec: AtelierCliffFormationSpec): THREE.BufferGeometry {
  const segsR = 28
  const segsY = 14
  const h = Math.max(40, spec.topY - spec.botY)
  const pos: number[] = []
  const uv: number[] = []
  const col: number[] = []
  const idx: number[] = []

  const cy = Math.cos(spec.yaw)
  const sy = Math.sin(spec.yaw)
  const warmLimestone = new THREE.Color('#eee6dc')
  const shadedStone = new THREE.Color('#b6b2b8')
  const roseWash = new THREE.Color(spec.tintHex).lerp(new THREE.Color('#e6c9ba'), 0.42)
  const talusCol = new THREE.Color('#c3bdb5')
  const snowPocket = new THREE.Color('#f4f6fa')
  const tmpCol = new THREE.Color()

  for (let iy = 0; iy <= segsY; iy++) {
    const v = iy / segsY
    // Broad flaring talus skirt merging into slope -> sheer vertical Dolomite block walls -> broad notched crown (not sharp pencils!)
    const baseProfile =
      v < 0.34
        ? 1.42 - (v / 0.34) * 0.34
        : v < 0.84
          ? 1.08 - ((v - 0.34) / 0.50) * 0.24
          : 0.84 - ((v - 0.84) / 0.16) * 0.42

    for (let ir = 0; ir <= segsR; ir++) {
      const u = ir / segsR
      const ang = u * Math.PI * 2
      const ca = Math.cos(ang)
      const sa = Math.sin(ang)

      const fluteWeight = Math.max(0, (v - 0.24) / 0.76)
      const flute = Math.sin(ang * spec.ribFreq + spec.phase) * 0.08 * fluteWeight
      const grain = (fbm2D(ca * 2.6 + spec.phase, sa * 2.6 - v * 2.2) - 0.5) * 0.12 * (0.35 + 0.65 * fluteWeight)
      const tipPinch = v >= 0.99 ? 0.04 : 1.0
      const radScale = Math.max(0.04, (baseProfile + flute + grain) * tipPinch)
      const crestJag =
        v > 0.78
          ? ((v - 0.78) / 0.22) * (12 + 24 * Math.abs(Math.sin(ang * 3.0 + spec.phase)) + 16 * fbm2D(ca * 3.0, sa * 3.0))
          : 0
      const y = spec.botY + v * h + crestJag

      const lx = ca * spec.rx * radScale + spec.leanX * v
      const lz = sa * spec.rz * radScale + spec.leanZ * v
      const wx = spec.x + lx * cy - lz * sy
      const wz = spec.z + lx * sy + lz * cy
      pos.push(wx, y, wz)
      uv.push(u * 4, v * 4)

      if (v < 0.32) {
        tmpCol.copy(talusCol).lerp(roseWash, v / 0.32)
      } else {
        const sunMix = Math.max(0, Math.min(1, 0.45 + grain * 1.4 + ca * 0.22 + (v - 0.32) * 0.35))
        tmpCol.copy(shadedStone).lerp(warmLimestone, sunMix).lerp(roseWash, 0.38)
        if (v > 0.64 && Math.sin(v * 20 + ang * 2.2) > 0.48) {
          tmpCol.lerp(snowPocket, 0.72)
        }
      }
      col.push(tmpCol.r, tmpCol.g, tmpCol.b)
    }
  }

  const ring = segsR + 1
  for (let iy = 0; iy < segsY; iy++) {
    for (let ir = 0; ir < segsR; ir++) {
      const a = iy * ring + ir
      const b = a + 1
      const c = a + ring
      const d = c + 1
      idx.push(a, d, b, a, c, d)
    }
  }

  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)

  // Crisp chiseled limestone facets (0.78 flat + 0.22 smooth)
  const flatG = g.toNonIndexed()
  flatG.computeVertexNormals()
  g.computeVertexNormals()
  const flatN = flatG.getAttribute('normal')
  const smoothG = g.toNonIndexed()
  const smoothN = smoothG.getAttribute('normal')
  const blended = new Float32Array(flatN.array.length)
  for (let i = 0; i < blended.length; i += 3) {
    const nx = flatN.array[i] * 0.78 + smoothN.array[i] * 0.22
    const ny = flatN.array[i + 1] * 0.78 + smoothN.array[i + 1] * 0.22
    const nz = flatN.array[i + 2] * 0.78 + smoothN.array[i + 2] * 0.22
    const len = Math.hypot(nx, ny, nz) || 1
    blended[i] = nx / len
    blended[i + 1] = ny / len
    blended[i + 2] = nz / len
  }
  flatG.setAttribute('normal', new THREE.BufferAttribute(blended, 3))
  g.dispose()
  smoothG.dispose()
  return flatG
}

function addCliffFormations(
  space: ScenicPlacement,
  specs: readonly AtelierCliffFormationSpec[],
  cliff: StaticMeshAcc,
): void {
  for (const sp of specs) {
    const geo =
      sp.kind === 'cliff-wall'
        ? buildLimestoneCliffWallGeo(sp)
        : sp.kind === 'dolomite-spire'
          ? buildDolomiteSpireGeo(sp)
          : buildMassifFormationGeo({
            x: sp.x,
            z: sp.z,
            rx: sp.rx,
            rz: sp.rz,
            botY: sp.botY,
            topY: sp.topY,
            yaw: sp.yaw,
            leanX: sp.leanX,
            leanZ: sp.leanZ,
            kind: sp.kind,
            phase: sp.phase,
            ribFreq: sp.ribFreq,
            steps: sp.steps,
            tint: new THREE.Color(sp.tintHex),
          })
    geo.computeBoundingBox()
    const box = geo.boundingBox!
    const center = box.getCenter(new THREE.Vector3())
    const size = box.getSize(new THREE.Vector3())
    if (!space.overRoad(footprint(center.x, center.z, 0, size.x, size.z))) appendRockGeo(geo, cliff)
    geo.dispose()
  }
}

function addRotatedBox(
  acc: StaticMeshAcc,
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  rx: number,
  ry: number,
  rz: number,
  tint: THREE.Color,
): void {
  const geo = new THREE.BoxGeometry(w, h, d)
  const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz))
  const m = new THREE.Matrix4().compose(new THREE.Vector3(cx, cy, cz), quat, new THREE.Vector3(1, 1, 1))
  acc.addGeo(geo, m, tint, 1)
  geo.dispose()
}

function addGableRoof(
  acc: StaticMeshAcc,
  cx: number,
  baseY: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  yaw: number,
  tint: THREE.Color,
): void {
  // Triangular-section prism elongated along local X via a 3-sided CylinderGeometry
  const geo = new THREE.CylinderGeometry(d * 0.577, d * 0.577, w, 3, 1)
  geo.rotateZ(Math.PI * 0.5)
  geo.scale(1, h / (d * 0.866 || 1), 1)
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(cx, baseY + h * 0.35, cz),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
    new THREE.Vector3(1, 1, 1),
  )
  acc.addGeo(geo, m, tint, 1)
  geo.dispose()
}

function addCylinderPart(
  acc: StaticMeshAcc,
  cx: number,
  cy: number,
  cz: number,
  rTop: number,
  rBot: number,
  h: number,
  yaw: number,
  tint: THREE.Color,
  segs = 10,
): void {
  const geo = new THREE.CylinderGeometry(rTop, rBot, h, segs)
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(cx, cy, cz),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
    new THREE.Vector3(1, 1, 1),
  )
  acc.addGeo(geo, m, tint, 0.9)
  geo.dispose()
}

function addConePart(
  acc: StaticMeshAcc,
  cx: number,
  cy: number,
  cz: number,
  r: number,
  h: number,
  yaw: number,
  tint: THREE.Color,
  segs = 10,
): void {
  const geo = new THREE.ConeGeometry(r, h, segs)
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(cx, cy, cz),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
    new THREE.Vector3(1, 1, 1),
  )
  acc.addGeo(geo, m, tint, 1)
  geo.dispose()
}

function addWaterfallRibbons(
  waterfalls: readonly AtelierWaterfallSpec[],
  group: THREE.Group,
): void {
  const cascadeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: /* glsl */ `
varying vec2 vUv;
void main() {
  float edgeX = smoothstep(0.0, 0.28, vUv.x) * (1.0 - smoothstep(0.72, 1.0, vUv.x));
  float fadeBot = smoothstep(0.0, 0.14, vUv.y);
  float fadeTop = 1.0 - smoothstep(0.92, 1.0, vUv.y);
  float streak1 = 0.5 + 0.5 * sin(vUv.x * 28.0 + sin(vUv.y * 12.0) * 1.4);
  float streak2 = 0.5 + 0.5 * cos(vUv.x * 46.0 - vUv.y * 8.0);
  float foam = smoothstep(0.28, 0.85, streak1 * 0.65 + streak2 * 0.35 + (1.0 - vUv.y) * 0.38);
  vec3 waterCyan = vec3(0.58, 0.88, 0.99);
  vec3 whiteMist = vec3(0.97, 0.99, 1.0);
  vec3 col = mix(waterCyan, whiteMist, foam);
  float alpha = edgeX * fadeBot * fadeTop * (0.48 + 0.44 * foam);
  gl_FragColor = vec4(col, alpha);
}
`,
  })
  const mistMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: /* glsl */ `
varying vec2 vUv;
void main() {
  float r = length(vUv * 2.0 - 1.0);
  float a = (1.0 - smoothstep(0.25, 1.0, r)) * 0.62;
  gl_FragColor = vec4(0.92, 0.97, 1.0, a);
}
`,
  })
  const foamPlaneGeo = new THREE.PlaneGeometry(2, 2)
  foamPlaneGeo.rotateX(-Math.PI * 0.5)

  for (const wf of waterfalls) {
    const dx = wf.botX - wf.topX
    const dy = wf.topY - wf.botY
    const dz = wf.botZ - wf.topZ
    const yaw = Math.atan2(dx, dz)
    const nx = Math.sin(yaw)
    const nz = Math.cos(yaw)
    const rx = Math.cos(yaw)
    const rz = -Math.sin(yaw)

    const segsY = 14
    const segsX = 6
    const pos: number[] = []
    const uv: number[] = []
    const idx: number[] = []
    for (let iy = 0; iy <= segsY; iy++) {
      const t = iy / segsY
      const archBow = Math.sin(t * Math.PI) * 14
      const cx = wf.topX + dx * t + nx * archBow
      const cy = wf.topY - dy * Math.pow(t, 0.92)
      const cz = wf.topZ + dz * t + nz * archBow
      const halfW = wf.width * (0.62 + t * 0.48)
      for (let ix = 0; ix <= segsX; ix++) {
        const u = ix / segsX
        const off = (u - 0.5) * 2 * halfW
        pos.push(cx + rx * off, cy, cz + rz * off)
        uv.push(u, 1 - t)
      }
    }
    const stride = segsX + 1
    for (let iy = 0; iy < segsY; iy++) {
      for (let ix = 0; ix < segsX; ix++) {
        const a = iy * stride + ix
        idx.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1)
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    group.add(new THREE.Mesh(geo, cascadeMat))

    const mist = new THREE.Mesh(foamPlaneGeo, mistMat)
    mist.position.set(wf.botX, wf.botY + 1.5, wf.botZ)
    mist.scale.set(wf.width * 2.8, 1, wf.width * 2.2)
    group.add(mist)
  }
}

function addMasiaFarmsteads(
  data: AtelierWorldData,
  masias: readonly AtelierMasiaSpec[],
  stone: StaticMeshAcc,
  stucco: StaticMeshAcc,
  roof: StaticMeshAcc,
  solid: StaticMeshAcc,
): void {
  const wood = new THREE.Color('#6a482f')
  const lintel = new THREE.Color('#dfd3be')
  const glass = new THREE.Color('#fff2c4')
  const shut = new THREE.Color('#4d7a47')

  for (const m of masias) {
    const by = data.groundHeight(m.x, m.z) - 0.5
    const wall = new THREE.Color(m.wallHex)
    const roofCol = new THREE.Color(m.roofHex)
    const cy = Math.cos(m.yaw)
    const sy = Math.sin(m.yaw)

    // Fieldstone plinth + rendered stone facade + pitched gable roof
    stone.addBox(m.x, by + 1.0, m.z, m.w + 0.6, 2.0, m.d + 0.6, m.yaw, lintel, 0.9)
    stucco.addBox(m.x, by + 0.5 + m.h * 0.5, m.z, m.w, m.h, m.d, m.yaw, wall, 0.92)
    addGableRoof(roof, m.x, by + m.h + 0.5, m.z, m.w + 0.85, m.h * 0.42 + 0.9, m.d + 0.85, m.yaw, roofCol)
    stone.addBox(
      m.x + cy * (m.w * 0.28),
      by + m.h + 1.8,
      m.z - sy * (m.w * 0.28),
      1.1,
      2.2,
      1.1,
      m.yaw,
      lintel,
      0.9,
    )

    // Shutters + door on front elevation
    const frontX = m.x - sy * (m.d * 0.5 + 0.08)
    const frontZ = m.z + cy * (m.d * 0.5 + 0.08)
    solid.addBox(frontX, by + 1.9, frontZ, 1.4, 2.3, 0.2, m.yaw, wood)
    for (const sx of [-m.w * 0.28, m.w * 0.28]) {
      const wx = frontX + cy * sx
      const wz = frontZ - sy * sx
      solid.addBox(wx, by + m.h * 0.64 + 0.5, wz, 1.15, 1.25, 0.16, m.yaw, glass)
      solid.addBox(wx + cy * 0.72, by + m.h * 0.64 + 0.5, wz - sy * 0.72, 0.38, 1.25, 0.16, m.yaw, shut)
    }

    if (m.pergola) {
      const px = m.x - sy * (m.d * 0.5 + 2.1)
      const pz = m.z + cy * (m.d * 0.5 + 2.1)
      for (const sx of [-m.w * 0.34, m.w * 0.34]) {
        solid.addBox(px + cy * sx, by + 1.75, pz - sy * sx, 0.24, 3.1, 0.24, m.yaw, wood)
      }
      solid.addBox(px, by + 3.25, pz, m.w * 0.75, 0.18, 3.6, m.yaw, wood)
    }
  }
}

function addTerraceWalls(
  data: AtelierWorldData,
  walls: readonly AtelierTerraceWallSpec[],
  stone: StaticMeshAcc,
): void {
  const col = new THREE.Color('#d2c5ad')
  const cap = new THREE.Color('#e5dac3')
  for (const tw of walls) {
    const dx = tw.x1 - tw.x0
    const dz = tw.z1 - tw.z0
    const len = Math.max(4, Math.hypot(dx, dz))
    const yaw = Math.atan2(-dz, dx)
    const steps = Math.max(1, Math.round(len / 8))
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps
      const mx = tw.x0 + dx * t
      const mz = tw.z0 + dz * t
      const my = data.groundHeight(mx, mz) - 0.35
      stone.addBox(mx, my + tw.height * 0.5, mz, len / steps + 0.3, tw.height + 0.8, 1.05, yaw, col, 0.9)
      stone.addBox(mx, my + tw.height + 0.14, mz, len / steps + 0.35, 0.28, 1.22, yaw, cap, 0.94)
    }
  }
}

function addPointToPointBeam(
  acc: StaticMeshAcc,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  thickX: number,
  thickZ: number,
  tint: THREE.Color,
): void {
  const dx = bx - ax
  const dy = by - ay
  const dz = bz - az
  const len = Math.max(0.5, Math.hypot(dx, dy, dz))
  const dir = new THREE.Vector3(dx / len, dy / len, dz / len)
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5),
    q,
    new THREE.Vector3(1, 1, 1),
  )
  const geo = new THREE.BoxGeometry(thickX, len, thickZ)
  acc.addGeo(geo, m, tint, 1)
  geo.dispose()
}

function appendIndexedRockGeo(
  pos: number[],
  uv: number[],
  col: number[],
  idx: number[],
  cliff: StaticMeshAcc,
): void {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  const flatG = g.toNonIndexed()
  flatG.computeVertexNormals()
  g.computeVertexNormals()
  const flatN = flatG.getAttribute('normal')
  const smoothG = g.toNonIndexed()
  const smoothN = smoothG.getAttribute('normal')
  const blended = new Float32Array(flatN.array.length)
  for (let i = 0; i < blended.length; i += 3) {
    const nx = flatN.array[i] * 0.62 + smoothN.array[i] * 0.38
    const ny = flatN.array[i + 1] * 0.62 + smoothN.array[i + 1] * 0.38
    const nz = flatN.array[i + 2] * 0.62 + smoothN.array[i + 2] * 0.38
    const len = Math.hypot(nx, ny, nz) || 1
    blended[i] = nx / len
    blended[i + 1] = ny / len
    blended[i + 2] = nz / len
  }
  flatG.setAttribute('normal', new THREE.BufferAttribute(blended, 3))
  appendRockGeo(flatG, cliff)
  g.dispose()
  flatG.dispose()
  smoothG.dispose()
}

function addSculptedChalkStack(
  cliff: StaticMeshAcc,
  cx: number,
  seaY: number,
  cz: number,
  rx: number,
  rz: number,
  h: number,
  yaw: number,
  taperTop: number,
  phase: number,
): void {
  const segsR = 20
  const segsY = 14
  const pos: number[] = []
  const uv: number[] = []
  const col: number[] = []
  const idx: number[] = []
  const cy = Math.cos(yaw)
  const sy = Math.sin(yaw)
  const chalkHi = new THREE.Color('#ffffff')
  const chalkMid = new THREE.Color('#f7f4ec')
  const flintDark = new THREE.Color('#ebe7df')
  const tmp = new THREE.Color()

  for (let iy = 0; iy <= segsY; iy++) {
    const v = iy / segsY
    const profile =
      v < 0.16
        ? 1.18 - v * 1.1
        : taperTop + (1.0 - taperTop) * Math.pow(1.0 - Math.max(0, v - 0.16) / 0.84, 0.72)
    const flintBand = Math.sin(v * Math.PI * 10 + phase) > 0.86 ? 0.94 : 1.0
    for (let ir = 0; ir <= segsR; ir++) {
      const u = ir / segsR
      const ang = u * Math.PI * 2
      const flute = 0.08 * Math.cos(ang * 5 + phase + v * 1.1) + 0.05 * Math.sin(ang * 9 - phase)
      const grain = (fbm2D(Math.cos(ang) * 2.2 + v * 2.8 + phase, Math.sin(ang) * 2.2 - v * 2.1) - 0.5) * 0.14
      const pinch = v >= 0.99 ? Math.min(taperTop, 0.06) : 1.0
      const sc = Math.max(0.05, (profile * flintBand + flute + grain) * pinch)
      const lx = Math.cos(ang) * rx * sc
      const lz = Math.sin(ang) * rz * sc
      pos.push(cx + lx * cy - lz * sy, seaY - 4 + v * (h + 4), cz + lx * sy + lz * cy)
      uv.push(u * 4, v * 3)
      if (flintBand < 0.96) {
        tmp.copy(flintDark).lerp(chalkMid, 0.45)
      } else {
        tmp.copy(chalkMid).lerp(chalkHi, Math.max(0, Math.min(1, 0.25 + v * 0.65 + grain)))
      }
      col.push(tmp.r, tmp.g, tmp.b)
    }
  }
  const ring = segsR + 1
  for (let iy = 0; iy < segsY; iy++) {
    for (let ir = 0; ir < segsR; ir++) {
      const a = iy * ring + ir
      idx.push(a, a + 1, a + ring + 1, a, a + ring + 1, a + ring)
    }
  }
  appendIndexedRockGeo(pos, uv, col, idx, cliff)
}

function addSculptedChalkArchSpan(
  cliff: StaticMeshAcc,
  pxFn: (lx: number, lz: number) => number,
  pzFn: (lx: number, lz: number) => number,
  seaY: number,
  s: number,
): void {
  const rings = 16
  const segsR = 10
  const pos: number[] = []
  const uv: number[] = []
  const col: number[] = []
  const idx: number[] = []
  const chalkHi = new THREE.Color('#ffffff')
  const chalkMid = new THREE.Color('#f5f2ea')
  const tmp = new THREE.Color()

  for (let ir = 0; ir <= rings; ir++) {
    const t = ir / rings
    const lx = (-38 + t * 92) * s
    const archY = seaY + (44 + Math.sin(t * Math.PI) * 19) * s
    const dyDt = Math.cos(t * Math.PI) * Math.PI * 19 * s
    const dxDt = 92 * s
    const tLen = Math.hypot(dxDt, dyDt) || 1
    const nx = -dyDt / tLen
    const ny = dxDt / tLen
    const thickY = (6.6 - Math.sin(t * Math.PI) * 1.4) * s
    const thickZ = (8.8 - Math.sin(t * Math.PI) * 1.8) * s
    for (let is = 0; is <= segsR; is++) {
      const a = (is / segsR) * Math.PI * 2
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      const wobble = 1 + (fbm2D(t * 4.5 + ca, sa * 2.1) - 0.5) * 0.22
      const rOff = ca * thickY * wobble
      const lz = sa * thickZ * wobble
      pos.push(pxFn(lx + nx * rOff, lz), archY + ny * rOff, pzFn(lx + nx * rOff, lz))
      uv.push(t * 3, is / segsR)
      tmp.copy(chalkMid).lerp(chalkHi, Math.max(0, Math.min(1, 0.35 + sa * 0.15 + Math.sin(a) * 0.2 + t * 0.2)))
      col.push(tmp.r, tmp.g, tmp.b)
    }
  }
  const stride = segsR + 1
  for (let ir = 0; ir < rings; ir++) {
    for (let is = 0; is < segsR; is++) {
      const a = ir * stride + is
      idx.push(a, a + 1, a + stride + 1, a, a + stride + 1, a + stride)
    }
  }
  appendIndexedRockGeo(pos, uv, col, idx, cliff)
}

function addSignatureLandmark(
  data: AtelierWorldData,
  lm: AtelierLandmarkSpec,
  cliff: StaticMeshAcc,
  stone: StaticMeshAcc,
  stucco: StaticMeshAcc,
  roof: StaticMeshAcc,
  solid: StaticMeshAcc,
): void {
  const s = lm.scale ?? 1
  const by = data.groundHeight(lm.x, lm.z) - 0.6
  const wall = new THREE.Color(lm.wallHex ?? WALL_PALETTE[0])
  const stoneTrim = new THREE.Color('#dfd2ba')
  const roofCol = new THREE.Color(lm.roofHex ?? ROOF_PALETTE[0])
  const darkSlate = new THREE.Color('#424c58')
  const wood = new THREE.Color('#6b472d')
  const glow = new THREE.Color('#ffe49c')
  const winDark = new THREE.Color('#283649')
  const gold = new THREE.Color('#f4c84a')
  const cy = Math.cos(lm.yaw)
  const sy = Math.sin(lm.yaw)
  const px = (lx: number, lz: number) => lm.x + cy * lx - sy * lz
  const pz = (lx: number, lz: number) => lm.z + sy * lx + cy * lz

  if (lm.kind === 'chapel' || lm.kind === 'bell-gable') {
    stone.addBox(lm.x, by + 0.8, lm.z, 15 * s, 2.2, 11 * s, lm.yaw, stoneTrim, 0.95)
    stucco.addBox(lm.x, by + 4.4 * s, lm.z, 11.5 * s, 6.8 * s, 7.8 * s, lm.yaw, wall, 0.95)
    addGableRoof(roof, lm.x, by + 7.8 * s, lm.z, 12.4 * s, 3.2 * s, 8.6 * s, lm.yaw, roofCol)
    // Romanesque stone espadanya twin-arch bell-gable + recessed buttresses & glowing rose
    const gx = lm.x + cy * (5.4 * s)
    const gz = lm.z - sy * (5.4 * s)
    stone.addBox(gx, by + 10.2 * s, gz, 1.0 * s, 4.2 * s, 3.6 * s, lm.yaw, stoneTrim, 0.95)
    solid.addBox(gx, by + 10.6 * s, gz - cy * 0.7 * s, 1.12 * s, 1.1 * s, 0.9 * s, lm.yaw, wood)
    solid.addBox(gx, by + 10.6 * s, gz + cy * 0.7 * s, 1.12 * s, 1.1 * s, 0.9 * s, lm.yaw, wood)
    solid.addBox(lm.x - sy * (4.0 * s), by + 2.4 * s, lm.z + cy * (4.0 * s), 1.6 * s, 3.0 * s, 0.25 * s, lm.yaw, wood)
    solid.addBox(lm.x - sy * (4.0 * s), by + 5.6 * s, lm.z + cy * (4.0 * s), 1.4 * s, 1.4 * s, 0.25 * s, lm.yaw, glow)
    return
  }

  if (lm.kind === 'radio-mast') {
    // Rocacorba summit relay: tapered red-and-white lattice mast, dish and microwave drums over a concrete hut
    stucco.addBox(lm.x + cy * 7 * s, by + 1.8 * s, lm.z - sy * 7 * s, 7 * s, 3.6 * s, 5 * s, lm.yaw, new THREE.Color('#d9d4c8'), 0.9)
    const red = new THREE.Color('#c8402e')
    const white = new THREE.Color('#f2efe6')
    const steel = new THREE.Color('#8d949c')
    const mastH = 38 * s
    const bands = 8
    for (let b = 0; b < bands; b++) {
      const y0 = by + (b / bands) * mastH
      const hBand = mastH / bands
      const w0 = (3.2 - (b / bands) * 2.2) * s
      const tint = b % 2 === 0 ? red : white
      for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        solid.addBox(px(lx * w0 * 0.5, lz * w0 * 0.5), y0 + hBand * 0.5, pz(lx * w0 * 0.5, lz * w0 * 0.5), 0.32 * s, hBand, 0.32 * s, lm.yaw, tint)
      }
      solid.addBox(lm.x, y0 + hBand * 0.95, lm.z, w0, 0.22 * s, 0.22 * s, lm.yaw, steel)
      solid.addBox(lm.x, y0 + hBand * 0.95, lm.z, 0.22 * s, 0.22 * s, w0, lm.yaw, steel)
    }
    addCylinderPart(solid, px(0, 1.1 * s), by + mastH * 0.62, pz(0, 1.1 * s), 1.3 * s, 1.3 * s, 0.6 * s, lm.yaw + Math.PI / 2, white, 12)
    addCylinderPart(solid, px(1.0 * s, -0.8 * s), by + mastH * 0.74, pz(1.0 * s, -0.8 * s), 0.9 * s, 0.9 * s, 0.5 * s, lm.yaw, white, 12)
    solid.addBox(lm.x, by + mastH + 1.6 * s, lm.z, 0.18 * s, 3.2 * s, 0.18 * s, lm.yaw, red)
    return
  }

  if (lm.kind === 'ski-lift') {
    // Vallter chairlift: pylons marching up the cirque slope along yaw, with a sagging cable and parked chairs
    const len = 420 * s
    const pylons = 8
    const tops: THREE.Vector3[] = []
    const steel = new THREE.Color('#5a6470')
    const yellow = new THREE.Color('#f0b93a')
    for (let i = 0; i < pylons; i++) {
      const t = i / (pylons - 1)
      const x = lm.x + cy * t * len
      const z = lm.z - sy * t * len
      const gy = data.groundHeight(x, z)
      if (data.nearestRoadDist(x, z) < 9) continue
      const h = (i === 0 || i === pylons - 1 ? 7 : 11) * s
      solid.addBox(x, gy + h * 0.5 - 0.4, z, 0.7 * s, h, 0.7 * s, lm.yaw, steel)
      solid.addBox(x, gy + h, z, 0.5 * s, 0.4 * s, 4.2 * s, lm.yaw, yellow)
      tops.push(new THREE.Vector3(x, gy + h - 0.3, z))
    }
    for (const side of [-1.9, 1.9]) {
      for (let i = 0; i < tops.length - 1; i++) {
        const a = tops[i].clone().add(new THREE.Vector3(sy * side * s, 0, cy * side * s))
        const b = tops[i + 1].clone().add(new THREE.Vector3(sy * side * s, 0, cy * side * s))
        const mid = a.clone().add(b).multiplyScalar(0.5)
        mid.y -= 0.6
        const dir = b.clone().sub(a)
        const l = dir.length()
        const geo = new THREE.BoxGeometry(0.08, 0.08, l)
        const m = new THREE.Matrix4().compose(mid, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize()), new THREE.Vector3(1, 1, 1))
        solid.addGeo(geo, m, steel)
        geo.dispose()
        for (let c = 1; c < 4; c++) {
          const p = a.clone().lerp(b, c / 4)
          p.y -= 1.6 + Math.sin((c / 4) * Math.PI) * 0.5
          solid.addBox(p.x, p.y, p.z, 1.3 * s, 0.25 * s, 0.9 * s, lm.yaw, c % 2 ? yellow : new THREE.Color('#3b6fb6'))
        }
      }
    }
    return
  }

  if (lm.kind === 'tower') {
    stone.addBox(lm.x, by + 1.4, lm.z, 12 * s, 3.4, 12 * s, lm.yaw, stoneTrim, 0.95)
    addCylinderPart(stone, lm.x, by + 8.0 * s, lm.z, 3.5 * s, 4.3 * s, 15 * s, lm.yaw, wall, 12)
    addCylinderPart(stone, lm.x, by + 15.6 * s, lm.z, 4.1 * s, 3.9 * s, 1.2 * s, lm.yaw, stoneTrim, 12)
    addConePart(roof, lm.x, by + 18.2 * s, lm.z, 4.8 * s, 4.2 * s, lm.yaw, roofCol, 12)
    solid.addBox(lm.x - sy * 3.8 * s, by + 10.5 * s, lm.z + cy * 3.8 * s, 1.1 * s, 2.2 * s, 0.35 * s, lm.yaw, glow)
    return
  }

  if (lm.kind === 'sanctuary' || lm.kind === 'abbey') {
    const rCol = lm.kind === 'abbey' ? darkSlate : roofCol
    stone.addBox(lm.x, by + 1.2, lm.z, 38 * s, 3.4, 26 * s, lm.yaw, stoneTrim, 0.93)
    stucco.addBox(lm.x, by + 6.8 * s, lm.z, 28 * s, 10.5 * s, 14.5 * s, lm.yaw, wall, 0.94)
    addGableRoof(roof, lm.x, by + 12.1 * s, lm.z, 29 * s, 4.5 * s, 15.4 * s, lm.yaw, rCol)
    stucco.addBox(lm.x - cy * 10 * s, by + 5.4 * s, lm.z + sy * 10 * s, 11 * s, 8.0 * s, 19 * s, lm.yaw, wall, 0.93)
    addGableRoof(roof, lm.x - cy * 10 * s, by + 9.4 * s, lm.z + sy * 10 * s, 11.6 * s, 3.2 * s, 19.6 * s, lm.yaw, rCol)
    for (const bxOff of [-10 * s, -4 * s, 4 * s]) {
      stone.addBox(px(bxOff, 7.6 * s), by + 6.2 * s, pz(bxOff, 7.6 * s), 1.4 * s, 9.5 * s, 1.8 * s, lm.yaw, stoneTrim, 0.94)
    }
    const tx = lm.x + cy * 11.5 * s
    const tz = lm.z - sy * 11.5 * s
    stone.addBox(tx, by + 12.5 * s, tz, 5.6 * s, 22 * s, 5.6 * s, lm.yaw, stoneTrim, 0.95)
    addConePart(roof, tx, by + 26.5 * s, tz, 4.0 * s, 6.8 * s, lm.yaw, rCol, 8)
    addConePart(solid, tx, by + 30.8 * s, tz, 0.45 * s, 2.5 * s, lm.yaw, gold, 6)
    solid.addBox(lm.x - sy * 7.4 * s, by + 5.2 * s, lm.z + cy * 7.4 * s, 3.0 * s, 4.6 * s, 0.3 * s, lm.yaw, glow)
    return
  }

  if (lm.kind === 'chalet-refuge' || lm.kind === 'ski-lodge') {
    stone.addBox(lm.x, by + 1.2 * s, lm.z, 19 * s, 2.8 * s, 13 * s, lm.yaw, stoneTrim, 0.92)
    stucco.addBox(lm.x, by + 4.9 * s, lm.z, 16.5 * s, 5.8 * s, 10.8 * s, lm.yaw, new THREE.Color('#e8dcc6'), 0.9)
    addGableRoof(roof, lm.x, by + 7.8 * s, lm.z, 18.2 * s, 5.0 * s, 12.6 * s, lm.yaw, darkSlate)
    solid.addBox(lm.x - sy * 5.8 * s, by + 3.4 * s, lm.z + cy * 5.8 * s, 14.0 * s, 1.1 * s, 1.8 * s, lm.yaw, wood)
    for (const wxOff of [-4.4 * s, 0, 4.4 * s]) {
      solid.addBox(lm.x - sy * 5.5 * s + cy * wxOff, by + 4.8 * s, lm.z + cy * 5.5 * s - sy * wxOff, 1.8 * s, 1.7 * s, 0.22 * s, lm.yaw, glow)
    }
    return
  }

  if (lm.kind === 'dam-crest') {
    const crestTop = (data.waterSurfaceY ?? 0) + 14 * s
    const roadDeck = new THREE.Color('#f0ece0')
    const concrete = new THREE.Color('#e6e4d8')
    const buttress = new THREE.Color('#cfcfc2')
    const segs = 11
    for (let i = 0; i < segs; i++) {
      const u = (i / (segs - 1) - 0.5) * 2
      const localZ = u * 78 * s
      const curveX = -14 * s * (1 - u * u)
      const dpx = lm.x + cy * curveX - sy * localZ
      const dpz = lm.z + sy * curveX + cy * localZ
      stone.addBox(dpx, crestTop - 10 * s, dpz, 7.5 * s, 22 * s, 16.5 * s, lm.yaw + u * 0.34, concrete, 0.92)
      stone.addBox(dpx - cy * 4.5 * s, crestTop - 11 * s, dpz - sy * 4.5 * s, 3.8 * s, 19 * s, 2.8 * s, lm.yaw + u * 0.34, buttress, 0.92)
      stone.addBox(dpx, crestTop + 1.1 * s, dpz, 8.6 * s, 1.4 * s, 17 * s, lm.yaw + u * 0.34, roadDeck, 0.94)
    }
    return
  }

  if (lm.kind === 'boathouse') {
    const deckY = (data.waterSurfaceY ?? by) + 1.05
    const pierTimber = new THREE.Color('#8a603e')
    const pierRail = new THREE.Color('#6a482c')
    const creamPlank = new THREE.Color(lm.wallHex ?? '#f5e8cf')
    for (const pxOff of [-3.4 * s, 0, 3.4 * s, 7.6 * s, 12.2 * s]) {
      for (const pzOff of [-2.4 * s, 2.4 * s]) {
        solid.addBox(lm.x + cy * pxOff - sy * pzOff, deckY - 2.6 * s, lm.z + sy * pxOff + cy * pzOff, 0.42 * s, 5.4 * s, 0.42 * s, lm.yaw, pierTimber)
      }
    }
    solid.addBox(lm.x + cy * 3.8 * s, deckY, lm.z + sy * 3.8 * s, 17.5 * s, 0.36 * s, 6.4 * s, lm.yaw, pierTimber)
    for (const rOff of [-2.8 * s, 2.8 * s]) {
      solid.addBox(px(6.5 * s, rOff), deckY + 0.9 * s, pz(6.5 * s, rOff), 10.5 * s, 0.24 * s, 0.22 * s, lm.yaw, pierRail)
    }
    stucco.addBox(lm.x - cy * 1.4 * s, deckY + 2.3 * s, lm.z - sy * 1.4 * s, 7.2 * s, 4.4 * s, 5.2 * s, lm.yaw, creamPlank, 0.94)
    addGableRoof(roof, lm.x - cy * 1.4 * s, deckY + 4.5 * s, lm.z - sy * 1.4 * s, 8.0 * s, 2.6 * s, 5.9 * s, lm.yaw, roofCol)
    solid.addBox(lm.x - cy * 4.8 * s, deckY + 1.7 * s, lm.z - sy * 4.8 * s, 0.28 * s, 2.6 * s, 2.1 * s, lm.yaw, wood)
    return
  }

  if (lm.kind === 'mont-saint-michel') {
    const seaBase = data.waterSurfaceY ?? by
    const rampart = new THREE.Color('#dfd4be')
    const abbeyWall = new THREE.Color(lm.wallHex ?? '#efe5d0')
    const slate = new THREE.Color('#475569')
    const rockTree = new THREE.Color('#3b7339')
    // Craggy sculpted granite island bedrock (clean water shoreline without flat bullseye rings)
    const mountMain = buildMassifFormationGeo({
      x: lm.x,
      z: lm.z,
      rx: 66 * s,
      rz: 64 * s,
      botY: seaBase - 4,
      topY: seaBase + 40 * s,
      yaw: lm.yaw,
      leanX: 0,
      leanZ: 0,
      kind: 'gorra',
      phase: 0.7,
      ribFreq: 7,
      steps: 10,
      tint: new THREE.Color('#777064'),
    })
    appendRockGeo(mountMain, cliff)
    mountMain.dispose()
    for (const [spX, spZ, spR, spH] of [
      [-42 * s, 26 * s, 28 * s, 26 * s],
      [44 * s, -22 * s, 26 * s, 24 * s],
    ]) {
      const spur = buildMassifFormationGeo({
        x: lm.x + spX,
        z: lm.z + spZ,
        rx: spR,
        rz: spR * 0.85,
        botY: seaBase - 3,
        topY: seaBase + spH,
        yaw: lm.yaw + 0.8,
        leanX: 0,
        leanZ: 0,
        kind: 'agulla',
        phase: 1.5,
        ribFreq: 5,
        steps: 7,
        tint: new THREE.Color('#6a6358'),
      })
      appendRockGeo(spur, cliff)
      spur.dispose()
    }
    // Lower fortified medieval ramparts, crenellations & Tour Gabriel / Tour du Roi drum bastions
    addCylinderPart(stone, lm.x, seaBase + 22 * s, lm.z, 61 * s, 66 * s, 15 * s, lm.yaw, rampart, 18)
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + lm.yaw
      const mx = lm.x + Math.cos(a) * 61 * s
      const mz = lm.z + Math.sin(a) * 61 * s
      stone.addBox(mx, seaBase + 30.8 * s, mz, 3.2 * s, 2.4 * s, 1.8 * s, -a, rampart, 0.94)
      if (i % 2 === 0) {
        const bx = lm.x + Math.cos(a) * 63 * s
        const bz = lm.z + Math.sin(a) * 63 * s
        addCylinderPart(stone, bx, seaBase + 25 * s, bz, 5.4 * s, 6.2 * s, 19 * s, a, rampart, 10)
        addConePart(solid, bx, seaBase + 36.8 * s, bz, 6.2 * s, 7.6 * s, a, slate, 10)
      }
    }
    // Clustered dark cliffside oaks flanking northern rock face (lush island silhouette)
    const bushGeo = new THREE.IcosahedronGeometry(1, 1)
    for (let t = 0; t < 18; t++) {
      const a = lm.yaw + 1.2 + (t / 18) * 3.8
      const rad = (48 - (t % 3) * 6) * s
      const tm = new THREE.Matrix4().compose(
        new THREE.Vector3(lm.x + Math.cos(a) * rad, seaBase + (34 + (t % 3) * 6) * s, lm.z + Math.sin(a) * rad),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t * 0.7),
        new THREE.Vector3((5.5 + (t % 3) * 1.4) * s, (4.5 + (t % 2) * 1.2) * s, (5.5 + (t % 3) * 1.4) * s),
      )
      solid.addGeo(bushGeo, tm, rockTree, 1)
    }
    bushGeo.dispose()
    // Dense tiered Norman medieval townhouses with varied heights, timber beams & dormer windows
    for (let tier = 0; tier < 3; tier++) {
      const count = 13 - tier * 2
      const rad = (46 - tier * 10) * s
      const hBase = seaBase + (31 + tier * 10) * s
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + lm.yaw + tier * 0.42
        const hx = lm.x + Math.cos(a) * rad
        const hz = lm.z + Math.sin(a) * rad
        const hh = (9.2 + ((i + tier) % 3) * 2.2) * s
        stucco.addBox(hx, hBase + hh * 0.5, hz, 8.6 * s, hh, 8.0 * s, a, abbeyWall, 0.94)
        addConePart(solid, hx, hBase + hh + 3.0 * s, hz, 6.8 * s, 6.4 * s, a + Math.PI * 0.25, slate, 4)
        solid.addBox(hx + Math.cos(a) * 4.2 * s, hBase + hh * 0.56, hz + Math.sin(a) * 4.2 * s, 0.35 * s, 2.2 * s, 1.5 * s, a + Math.PI * 0.5, glow)
      }
    }
    // La Merveille abbey massif + Gothic lancet windows, projecting buttresses, cruciform transept & soaring Archangel spire
    addCylinderPart(stone, lm.x, seaBase + 58 * s, lm.z, 26 * s, 32 * s, 16 * s, lm.yaw, rampart, 14)
    stucco.addBox(lm.x, seaBase + 72 * s, lm.z, 44 * s, 25 * s, 22 * s, lm.yaw, abbeyWall, 0.96)
    addGableRoof(roof, lm.x, seaBase + 84.5 * s, lm.z, 45 * s, 9.5 * s, 23 * s, lm.yaw, slate)
    stucco.addBox(lm.x, seaBase + 71 * s, lm.z, 20 * s, 23 * s, 34 * s, lm.yaw, abbeyWall, 0.95)
    addGableRoof(roof, lm.x, seaBase + 82.5 * s, lm.z, 21 * s, 8.5 * s, 35 * s, lm.yaw + Math.PI * 0.5, slate)
    for (let b = -4; b <= 4; b++) {
      const bx = px(b * 4.8 * s, 11.4 * s)
      const bz = pz(b * 4.8 * s, 11.4 * s)
      stone.addBox(bx, seaBase + 72 * s, bz, 1.7 * s, 24 * s, 3.6 * s, lm.yaw, stoneTrim, 0.95)
      if (b < 4) {
        const lx = px((b + 0.5) * 4.8 * s, 11.2 * s)
        const lz = pz((b + 0.5) * 4.8 * s, 11.2 * s)
        solid.addBox(lx, seaBase + 74 * s, lz, 2.0 * s, 10.5 * s, 0.35 * s, lm.yaw, winDark)
      }
    }
    stone.addBox(lm.x, seaBase + 94 * s, lm.z, 11.5 * s, 23 * s, 11.5 * s, lm.yaw, stoneTrim, 0.96)
    for (const cx of [-5.2 * s, 5.2 * s]) {
      for (const cz of [-5.2 * s, 5.2 * s]) {
        addConePart(stone, px(cx, cz), seaBase + 109 * s, pz(cx, cz), 1.3 * s, 7.5 * s, lm.yaw, stoneTrim, 6)
      }
    }
    addConePart(solid, lm.x, seaBase + 123 * s, lm.z, 6.0 * s, 38 * s, lm.yaw, slate, 8)
    addConePart(solid, lm.x, seaBase + 148 * s, lm.z, 1.3 * s, 14 * s, lm.yaw, gold, 8)
    // Stone tidal causeway linking Mont-Saint-Michel cleanly toward shoreline with low side parapets
    stone.addBox(lm.x - sy * 155 * s, seaBase + 1.6 * s, lm.z - cy * 155 * s, 9.2 * s, 4.0 * s, 212 * s, lm.yaw, rampart, 0.92)
    stone.addBox(lm.x - sy * 155 * s - cy * 4.4 * s, seaBase + 3.9 * s, lm.z - cy * 155 * s - sy * 4.4 * s, 0.7 * s, 1.2 * s, 212 * s, lm.yaw, stoneTrim, 0.94)
    stone.addBox(lm.x - sy * 155 * s + cy * 4.4 * s, seaBase + 3.9 * s, lm.z - cy * 155 * s + sy * 4.4 * s, 0.7 * s, 1.2 * s, 212 * s, lm.yaw, stoneTrim, 0.94)
    return
  }

  if (lm.kind === 'chalk-arch') {
    const seaY = data.waterSurfaceY ?? by
    const capGreen = new THREE.Color('#4b7a38')
    const capShade = new THREE.Color('#3b642c')
    // Stratified chalk headland cliff + shoulder stacks + smooth curved limestone sea-arch + jagged L'Aiguille needle!
    addSculptedChalkStack(cliff, px(-54 * s, 0), seaY, pz(-54 * s, 0), 36 * s, 30 * s, 66 * s, lm.yaw, 0.62, 0.4)
    addSculptedChalkStack(cliff, px(-70 * s, -12 * s), seaY, pz(-70 * s, -12 * s), 26 * s, 22 * s, 52 * s, lm.yaw + 0.4, 0.56, 1.2)
    addSculptedChalkStack(cliff, px(54 * s, 0), seaY, pz(54 * s, 0), 15 * s, 14 * s, 50 * s, lm.yaw - 0.3, 0.58, 2.0)
    addSculptedChalkArchSpan(cliff, px, pz, seaY, s)
    // Organic coastal downland turf mound capping headland cleanly (matching terrain meadow palette)
    addCylinderPart(solid, px(-54 * s, 0), seaY + 65.5 * s, pz(-54 * s, 0), 14.0 * s, 26.0 * s, 3.8 * s, lm.yaw, capGreen, 14)
    addCylinderPart(solid, px(-68 * s, -10 * s), seaY + 51.5 * s, pz(-68 * s, -10 * s), 9.5 * s, 17.5 * s, 3.0 * s, lm.yaw, capShade, 12)
    // Iconic L'Aiguille d'Étretat tapered fluted sea-stack needle + lower reef spire
    addSculptedChalkStack(cliff, px(108 * s, 18 * s), seaY, pz(108 * s, 18 * s), 15 * s, 13 * s, 84 * s, lm.yaw + 0.25, 0.08, 2.8)
    addSculptedChalkStack(cliff, px(118 * s, 24 * s), seaY, pz(118 * s, 24 * s), 10 * s, 9 * s, 44 * s, lm.yaw - 0.6, 0.14, 3.4)
    return
  }

  if (lm.kind === 'windmill') {
    const sailWood = new THREE.Color('#5a3b22')
    const sailCloth = new THREE.Color('#faf4e3')
    stone.addBox(lm.x, by + 1.0 * s, lm.z, 8.6 * s, 2.4 * s, 8.6 * s, lm.yaw, stoneTrim, 0.94)
    addCylinderPart(stucco, lm.x, by + 7.4 * s, lm.z, 2.8 * s, 3.9 * s, 11.4 * s, lm.yaw, wall, 12)
    addConePart(roof, lm.x, by + 14.8 * s, lm.z, 3.6 * s, 4.2 * s, lm.yaw, roofCol, 12)
    const hx = lm.x - sy * (3.2 * s)
    const hy = by + 11.8 * s
    const hz = lm.z + cy * (3.2 * s)
    solid.addBox(hx, hy, hz, 0.95 * s, 0.95 * s, 1.5 * s, lm.yaw, sailWood)
    const hasSpinHub = (data.spinningWindmills ?? []).some((w) => Math.hypot(w.x - lm.x, w.z - lm.z) < 2)
    if (!hasSpinHub) {
      for (let i = 0; i < 4; i++) {
        const ang = 0.35 + (i * Math.PI) / 2
        const ox = Math.cos(ang) * 4.6 * s
        const oy = Math.sin(ang) * 4.6 * s
        addRotatedBox(solid, hx + cy * ox, hy + oy, hz - sy * ox, 8.8 * s, 0.28 * s, 0.28 * s, 0, lm.yaw, ang, sailWood)
        addRotatedBox(solid, hx + cy * ox, hy + oy, hz - sy * ox, 8.0 * s, 1.45 * s, 0.1 * s, 0.22, lm.yaw, ang, sailCloth)
      }
    }
    return
  }

  if (lm.kind === 'chateau') {
    const tuffeau = new THREE.Color(lm.wallHex ?? '#f6f0e1')
    const slate = new THREE.Color(lm.roofHex ?? '#3d4758')
    if (data.id === 'tdf-20-beaune-burgundy-itt') {
      // Hospices de Beaune: polychrome Burgundy glazed diamond-tile roofs, half-timbered courtyard gallery & golden spire belfry!
      const redTile = new THREE.Color('#b63a2e')
      const goldTile = new THREE.Color('#eab438')
      const greenTile = new THREE.Color('#2d7845')
      const blackTile = new THREE.Color('#323946')
      stone.addBox(lm.x, by + 1.5 * s, lm.z, 62 * s, 3.4 * s, 26 * s, lm.yaw, stoneTrim, 0.95)
      stucco.addBox(lm.x, by + 6.8 * s, lm.z, 54 * s, 8.4 * s, 16 * s, lm.yaw, tuffeau, 0.95)
      addGableRoof(roof, lm.x, by + 11.0 * s, lm.z, 56 * s, 11.5 * s, 17.5 * s, lm.yaw, blackTile)
      // Polychrome geometric glazed roof chevrons & stripes along main ridge pitch!
      const polyCols = [redTile, goldTile, greenTile, goldTile, redTile]
      for (let bi = -6; bi <= 6; bi++) {
        const bCol = polyCols[Math.abs(bi) % polyCols.length]
        addRotatedBox(solid, px(bi * 3.8 * s, 3.8 * s), by + 16.4 * s, pz(bi * 3.8 * s, 3.8 * s), 2.4 * s, 0.35 * s, 9.2 * s, 0.92, lm.yaw, 0, bCol)
        addRotatedBox(solid, px(bi * 3.8 * s, -3.8 * s), by + 16.4 * s, pz(bi * 3.8 * s, -3.8 * s), 2.4 * s, 0.35 * s, 9.2 * s, -0.92, lm.yaw, 0, bCol)
      }
      // Steep flamboyant Gothic gable dormers & courtyard gallery colonnade
      for (const dx of [-18 * s, -6 * s, 6 * s, 18 * s]) {
        stucco.addBox(px(dx, 6.2 * s), by + 12.2 * s, pz(dx, 6.2 * s), 3.6 * s, 5.2 * s, 4.2 * s, lm.yaw, tuffeau, 0.95)
        addConePart(solid, px(dx, 6.2 * s), by + 16.8 * s, pz(dx, 6.2 * s), 2.5 * s, 4.2 * s, lm.yaw, redTile, 4)
        solid.addBox(px(dx, 8.2 * s), by + 6.2 * s, pz(dx, 8.2 * s), 0.75 * s, 6.8 * s, 0.75 * s, lm.yaw, wood)
      }
      // Slender soaring polychrome belfry spire + golden finial
      stone.addBox(lm.x, by + 23 * s, lm.z, 5.2 * s, 10 * s, 5.2 * s, lm.yaw, stoneTrim, 0.95)
      addConePart(solid, lm.x, by + 35 * s, lm.z, 3.4 * s, 16 * s, lm.yaw, blackTile, 8)
      addConePart(solid, lm.x, by + 44.5 * s, lm.z, 0.8 * s, 5.2 * s, lm.yaw, gold, 6)
      return
    }
    // Grand Château de Chambord: reflecting moat terrace, 3-story arcaded limestone wing, slate stringcourses, corner keeps & lantern cupola!
    solid.addBox(lm.x, by + 0.25, lm.z, 84 * s, 0.6, 62 * s, lm.yaw, new THREE.Color('#2d899c'))
    stone.addBox(lm.x, by + 1.6 * s, lm.z, 68 * s, 3.8 * s, 48 * s, lm.yaw, stoneTrim, 0.95)
    stucco.addBox(lm.x, by + 9.6 * s, lm.z, 48 * s, 14.2 * s, 24 * s, lm.yaw, tuffeau, 0.96)
    addGableRoof(roof, lm.x, by + 16.8 * s, lm.z, 50 * s, 7.6 * s, 25 * s, lm.yaw, slate)
    solid.addBox(lm.x, by + 9.4 * s, lm.z, 48.6 * s, 0.65 * s, 24.6 * s, lm.yaw, darkSlate)
    solid.addBox(lm.x, by + 14.2 * s, lm.z, 48.6 * s, 0.65 * s, 24.6 * s, lm.yaw, darkSlate)
    for (const sx of [-21 * s, 21 * s]) {
      stucco.addBox(px(sx, 11 * s), by + 7.8 * s, pz(sx, 11 * s), 12 * s, 10.6 * s, 20 * s, lm.yaw, tuffeau, 0.96)
      addGableRoof(roof, px(sx, 11 * s), by + 13.2 * s, pz(sx, 11 * s), 13 * s, 5.0 * s, 21 * s, lm.yaw, slate)
    }
    // Iconic central double-helix octagonal lantern tower + gilded fleur-de-lis spire
    addCylinderPart(stucco, lm.x, by + 23.5 * s, lm.z, 5.2 * s, 5.8 * s, 12 * s, lm.yaw, tuffeau, 8)
    addConePart(roof, lm.x, by + 33 * s, lm.z, 6.2 * s, 9.2 * s, lm.yaw, slate, 8)
    addConePart(solid, lm.x, by + 39.2 * s, lm.z, 1.0 * s, 4.8 * s, lm.yaw, gold, 6)
    // Forest of tall Chambord chimneys with dark slate lozenge inlay & dormers
    for (const cxOff of [-16 * s, -10 * s, -4 * s, 4 * s, 10 * s, 16 * s]) {
      for (const czOff of [-6 * s, 6 * s]) {
        const chx = px(cxOff, czOff)
        const chz = pz(cxOff, czOff)
        stone.addBox(chx, by + 21.5 * s, chz, 1.9 * s, 8.2 * s, 1.9 * s, lm.yaw, tuffeau, 0.95)
        solid.addBox(chx, by + 22.8 * s, chz, 2.05 * s, 1.8 * s, 2.05 * s, lm.yaw, darkSlate)
      }
    }
    for (const sx of [-24 * s, 24 * s]) {
      for (const sz of [-13 * s, 13 * s]) {
        const tx = px(sx, sz)
        const tz = pz(sx, sz)
        addCylinderPart(stucco, tx, by + 11.4 * s, tz, 5.2 * s, 5.5 * s, 17.5 * s, lm.yaw, tuffeau, 12)
        addCylinderPart(stone, tx, by + 19.8 * s, tz, 5.8 * s, 5.5 * s, 1.4 * s, lm.yaw, stoneTrim, 12)
        addConePart(roof, tx, by + 25.5 * s, tz, 6.0 * s, 11.2 * s, lm.yaw, slate, 12)
        addConePart(solid, tx, by + 31.8 * s, tz, 0.7 * s, 2.4 * s, lm.yaw, gold, 6)
      }
    }
    for (const wx of [-16 * s, -8 * s, 0, 8 * s, 16 * s]) {
      solid.addBox(px(wx, 12.2 * s), by + 6.5 * s, pz(wx, 12.2 * s), 2.1 * s, 3.8 * s, 0.3 * s, lm.yaw, winDark)
      solid.addBox(px(wx, 12.2 * s), by + 11.8 * s, pz(wx, 12.2 * s), 2.1 * s, 3.6 * s, 0.3 * s, lm.yaw, glow)
    }
    return
  }

  if (lm.kind === 'observatory') {
    const obWall = new THREE.Color(lm.wallHex ?? '#f5f2ea')
    const redStripe = new THREE.Color('#d23e31')
    stone.addBox(lm.x, by + 2.6 * s, lm.z, 28 * s, 5.8 * s, 28 * s, lm.yaw, stoneTrim, 0.95)
    stucco.addBox(lm.x, by + 9.8 * s, lm.z, 20 * s, 10.2 * s, 17 * s, lm.yaw, obWall, 0.95)
    solid.addBox(lm.x, by + 11.2 * s, lm.z, 20.4 * s, 2.2 * s, 17.4 * s, lm.yaw, winDark)
    // True geodesic meteorological radome sphere on cylindrical concrete collar
    addCylinderPart(stucco, px(-4 * s, 0), by + 16.2 * s, pz(-4 * s, 0), 5.4 * s, 6.2 * s, 5.2 * s, lm.yaw, obWall, 14)
    const domeGeo = new THREE.IcosahedronGeometry(6.2 * s, 2)
    solid.addGeo(domeGeo, new THREE.Matrix4().makeTranslation(px(-4 * s, 0), by + 21.8 * s, pz(-4 * s, 0)), new THREE.Color('#f7fafd'), 1)
    domeGeo.dispose()
    // Towering red-and-white Ventoux weather broadcast mast + balcony gallery ring
    const mx = px(7.5 * s, 0)
    const mz = pz(7.5 * s, 0)
    for (let k = 0; k < 8; k++) {
      addCylinderPart(solid, mx, by + 14 * s + k * 6.2 * s, mz, (2.6 - k * 0.24) * s, (2.8 - k * 0.24) * s, 6.2 * s, lm.yaw, k % 2 === 0 ? obWall : redStripe, 12)
    }
    addCylinderPart(solid, mx, by + 44 * s, mz, 3.6 * s, 3.6 * s, 1.2 * s, lm.yaw, new THREE.Color('#d8dee6'), 12)
    addConePart(solid, mx, by + 66 * s, mz, 0.45 * s, 12 * s, lm.yaw, redStripe, 6)
    return
  }

  if (lm.kind === 'citadel') {
    const cWall = new THREE.Color(lm.wallHex ?? '#decfa9')
    const cRoof = new THREE.Color(lm.roofHex ?? '#49525e')
    // Double concentric fortified Carcassonne rampart enclosures (outer + inner lices) + Narbonnaise Gate + Comtal Keep
    stone.addBox(lm.x, by + 4.5 * s, lm.z, 88 * s, 9.5 * s, 56 * s, lm.yaw, stoneTrim, 0.94)
    stone.addBox(lm.x, by + 9.8 * s, lm.z, 76 * s, 11.5 * s, 44 * s, lm.yaw, cWall, 0.95)
    stucco.addBox(lm.x, by + 16.5 * s, lm.z, 54 * s, 12 * s, 26 * s, lm.yaw, cWall, 0.95)
    addGableRoof(roof, lm.x, by + 22.5 * s, lm.z, 56 * s, 6.5 * s, 28 * s, lm.yaw, cRoof)
    stone.addBox(px(-8 * s, 0), by + 24 * s, pz(-8 * s, 0), 16 * s, 22 * s, 16 * s, lm.yaw, stoneTrim, 0.95)
    addConePart(roof, px(-8 * s, 0), by + 40 * s, pz(-8 * s, 0), 10 * s, 12 * s, lm.yaw, cRoof, 6)
    // Narbonnaise Twin-Tower Barbican Gate + 14 Visigoth round & square watchtowers
    for (const tzSide of [-5.2 * s, 5.2 * s]) {
      const gx = px(44 * s, tzSide)
      const gz = pz(44 * s, tzSide)
      addCylinderPart(stone, gx, by + 14 * s, gz, 4.6 * s, 5.2 * s, 28 * s, lm.yaw, cWall, 12)
      addConePart(roof, gx, by + 32 * s, gz, 5.4 * s, 9.5 * s, lm.yaw, cRoof, 12)
    }
    solid.addBox(px(44.5 * s, 0), by + 7.2 * s, pz(44.5 * s, 0), 1.4 * s, 8.5 * s, 5.2 * s, lm.yaw, winDark)
    const towers: Array<[number, number, number]> = [
      [-42, -26, 20], [-22, -26, 18], [0, -26, 19], [22, -26, 18], [42, -26, 20],
      [-42, 26, 20], [-22, 26, 18], [0, 26, 19], [22, 26, 18], [42, 26, 21],
      [-36, 0, 22], [36, -12, 20],
    ]
    for (const [tx0, tz0, th] of towers) {
      const tx = px(tx0 * s, tz0 * s)
      const tz = pz(tx0 * s, tz0 * s)
      addCylinderPart(stone, tx, by + th * 0.5 * s, tz, 4.5 * s, 5.0 * s, th * s, lm.yaw, cWall, 10)
      addConePart(roof, tx, by + (th + 4.4) * s, tz, 5.3 * s, 8.6 * s, lm.yaw, cRoof, 10)
      solid.addBox(tx, by + th * 0.68 * s, tz + 4.4 * s, 0.9 * s, 2.2 * s, 0.35 * s, lm.yaw, glow)
    }
    return
  }

  if (lm.kind === 'cable-viaduct') {
    const concrete = new THREE.Color('#f4f1ea')
    const pylonWhite = new THREE.Color('#fbfaf6')
    const deckDark = new THREE.Color('#5a626b')
    const stayCol = new THREE.Color('#e8f1f8')
    const pierCount = 7
    const spanStep = 96 * s
    const deckH = 132 * s
    const totalW = (pierCount - 1) * spanStep + 96 * s
    stone.addBox(lm.x, by + deckH, lm.z, totalW, 3.2 * s, 14.5 * s, lm.yaw, concrete, 0.95)
    solid.addBox(lm.x, by + deckH + 1.9 * s, lm.z, totalW, 0.7 * s, 12.2 * s, lm.yaw, deckDark)
    for (const endSide of [-1, 1]) {
      const ex = lm.x + cy * endSide * (totalW * 0.5 + 14 * s)
      const ez = lm.z + sy * endSide * (totalW * 0.5 + 14 * s)
      const gEnd = data.groundHeight(ex, ez) - 24
      const abH = Math.max(24, by + deckH - gEnd + 2)
      stone.addBox(ex, gEnd + abH * 0.5, ez, 34 * s, abH, 16 * s, lm.yaw, concrete, 0.94)
    }
    for (let i = 0; i < pierCount; i++) {
      const offX = (i - (pierCount - 1) * 0.5) * spanStep
      const vpx = lm.x + cy * offX
      const vpz = lm.z + sy * offX
      const localGround = data.groundHeight(vpx, vpz) - 32
      const totalH = Math.max(38, by + deckH - localGround + 2)
      const splitY = by + deckH - Math.min(44 * s, totalH * 0.42)
      const shaftH = Math.max(8, splitY - localGround)
      // Norman Foster Y-split Millau concrete pier shaft + sculpted twin upper blades!
      stone.addBox(vpx, localGround + shaftH * 0.5, vpz, 9.2 * s, shaftH, 11.5 * s, lm.yaw, concrete, 0.94)
      for (const bladeSide of [-1, 1]) {
        const bx = vpx + cy * bladeSide * 4.5 * s
        const bz = vpz + sy * bladeSide * 4.5 * s
        addPointToPointBeam(stone, vpx, splitY - 2 * s, vpz, bx, by + deckH - 0.8 * s, bz, 3.6 * s, 10.8 * s, concrete)
      }
      // Slender inverted-Y steel cable pylon + 7 pairs of crisp harp stay cables on both flanks!
      for (const legZ of [-1, 1]) {
        const lx0 = vpx - sy * legZ * 5.2 * s
        const lz0 = vpz + cy * legZ * 5.2 * s
        addPointToPointBeam(stucco, lx0, by + deckH + 1.5 * s, lz0, vpx, by + deckH + 34 * s, vpz, 2.2 * s, 2.8 * s, pylonWhite)
      }
      addConePart(stucco, vpx, by + deckH + 51 * s, vpz, 2.2 * s, 36 * s, lm.yaw, pylonWhite, 4)
      for (const side of [-1, 1]) {
        for (let k = 1; k <= 7; k++) {
          const sx = vpx + cy * side * k * 6.4 * s
          const sz = vpz + sy * side * k * 6.4 * s
          addPointToPointBeam(solid, vpx, by + deckH + (64 - k * 4.8) * s, vpz, sx, by + deckH + 1.8 * s, sz, 0.26 * s, 0.26 * s, stayCol)
        }
      }
    }
    return
  }

  if (lm.kind === 'eiffel-tower') {
    const ironDark = new THREE.Color('#5a4638')
    const ironWarm = new THREE.Color('#8e6e54')
    const deckTrim = new THREE.Color('#42332a')
    const beacon = new THREE.Color('#ffe48a')
    const H = 228 * s
    // 6 monotonic concave Eiffel silhouette curves + full X-bracing iron lattice + curved 1st-floor wrought-iron arches!
    const tiers: Array<[number, number, number]> = [
      [0, 32 * s, 5.8 * s],
      [0.14 * H, 21.8 * s, 4.9 * s],
      [0.27 * H, 15.2 * s, 4.0 * s],
      [0.49 * H, 8.6 * s, 3.1 * s],
      [0.72 * H, 4.8 * s, 2.3 * s],
      [0.88 * H, 2.6 * s, 1.8 * s],
    ]
    const corners: Array<[number, number]> = [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]
    for (const [sx, sz] of corners) {
      for (let t = 0; t < tiers.length - 1; t++) {
        const [y0, r0, w0] = tiers[t]
        const [y1, r1] = tiers[t + 1]
        addPointToPointBeam(solid, px(sx * r0, sz * r0), by + y0, pz(sx * r0, sz * r0), px(sx * r1, sz * r1), by + y1, pz(sx * r1, sz * r1), w0, w0, t < 2 ? ironDark : ironWarm)
      }
    }
    // Cross X-bracing trusses across all 4 tower faces between every tier!
    for (let t = 0; t < tiers.length - 2; t++) {
      const [y0, r0] = tiers[t]
      const [y1, r1] = tiers[t + 1]
      const bW = Math.max(0.95 * s, (2.2 - t * 0.35) * s)
      for (const faceSign of [-1, 1]) {
        // Z faces + X faces
        addPointToPointBeam(solid, px(-r0, faceSign * r0), by + y0, pz(-r0, faceSign * r0), px(r1, faceSign * r1), by + y1, pz(r1, faceSign * r1), bW, bW, ironWarm)
        addPointToPointBeam(solid, px(r0, faceSign * r0), by + y0, pz(r0, faceSign * r0), px(-r1, faceSign * r1), by + y1, pz(-r1, faceSign * r1), bW, bW, ironDark)
        addPointToPointBeam(solid, px(faceSign * r0, -r0), by + y0, pz(faceSign * r0, -r0), px(faceSign * r1, r1), by + y1, pz(faceSign * r1, r1), bW, bW, ironWarm)
        addPointToPointBeam(solid, px(faceSign * r0, r0), by + y0, pz(faceSign * r0, r0), px(faceSign * r1, -r1), by + y1, pz(faceSign * r1, -r1), bW, bW, ironDark)
      }
    }
    for (const [sx, sz] of corners) {
      stone.addBox(px(sx * 32 * s, sz * 32 * s), by + 3 * s, pz(sx * 32 * s, sz * 32 * s), 12 * s, 8 * s, 12 * s, lm.yaw, stoneTrim, 0.95)
    }
    // True 10-segment curved wrought-iron decorative arches beneath the 1st observation deck on all 4 sides!
    for (let seg = 0; seg < 10; seg++) {
      const u0 = (seg / 10 - 0.5) * 2
      const u1 = ((seg + 1) / 10 - 0.5) * 2
      const l0 = u0 * 21.5 * s
      const l1 = u1 * 21.5 * s
      const y0 = by + (0.06 + 0.175 * (1 - u0 * u0)) * H
      const y1 = by + (0.06 + 0.175 * (1 - u1 * u1)) * H
      for (const fSign of [-1, 1]) {
        const d0 = fSign * (21.5 * s * (1 - (1 - Math.abs(u0)) * 0.14))
        const d1 = fSign * (21.5 * s * (1 - (1 - Math.abs(u1)) * 0.14))
        addPointToPointBeam(solid, px(l0, d0), y0, pz(l0, d0), px(l1, d1), y1, pz(l1, d1), 2.1 * s, 2.1 * s, ironWarm)
        addPointToPointBeam(solid, px(d0, l0), y0, pz(d0, l0), px(d1, l1), y1, pz(d1, l1), 2.1 * s, 2.1 * s, ironWarm)
      }
    }
    // 1st & 2nd floor observation decks + golden café glaze + 3rd floor belvedere & antenna beacon
    solid.addBox(lm.x, by + H * 0.27, lm.z, 35 * s, 4.8 * s, 35 * s, lm.yaw, deckTrim)
    solid.addBox(lm.x, by + H * 0.286, lm.z, 37 * s, 1.8 * s, 37 * s, lm.yaw, ironWarm)
    solid.addBox(lm.x, by + H * 0.295, lm.z, 31 * s, 1.4 * s, 31 * s, lm.yaw, glow)
    solid.addBox(lm.x, by + H * 0.49, lm.z, 21.5 * s, 4.2 * s, 21.5 * s, lm.yaw, deckTrim)
    solid.addBox(lm.x, by + H * 0.506, lm.z, 23 * s, 1.5 * s, 23 * s, lm.yaw, ironWarm)
    solid.addBox(lm.x, by + H * 0.885, lm.z, 7.6 * s, 6.8 * s, 7.6 * s, lm.yaw, deckTrim)
    addConePart(solid, lm.x, by + H * 0.98, lm.z, 2.4 * s, H * 0.19, lm.yaw, ironWarm, 8)
    addConePart(solid, lm.x, by + H * 1.09, lm.z, 1.3 * s, 14 * s, lm.yaw, beacon, 8)
    return
  }

  if (lm.kind === 'arc-triomphe') {
    const parisStone = new THREE.Color(lm.wallHex ?? '#f2e8d4')
    const cofferDark = new THREE.Color('#6f6354')
    const shadowRecess = new THREE.Color('#d2c5ad')
    const cornice = new THREE.Color('#faf3e4')
    // Stepped Place Charles-de-Gaulle stone base + Eternal Flame bronze brazier
    addCylinderPart(stone, lm.x, by + 0.5, lm.z, 40 * s, 43 * s, 1.2 * s, lm.yaw, shadowRecess, 24)
    addCylinderPart(solid, lm.x, by + 1.4, lm.z, 1.8 * s, 2.2 * s, 1.2 * s, lm.yaw, new THREE.Color('#44382f'), 12)
    addConePart(solid, lm.x, by + 2.5 * s, lm.z, 1.1 * s, 1.8 * s, lm.yaw, glow, 8)
    // Two monumental piers with 4 protruding relief pedestals (La Marseillaise pilasters)
    for (const side of [-1, 1]) {
      stone.addBox(px(side * 15.5 * s, 0), by + 16.5 * s, pz(side * 15.5 * s, 0), 13 * s, 32 * s, 22 * s, lm.yaw, parisStone, 0.96)
      for (const fz of [-11.4 * s, 11.4 * s]) {
        stone.addBox(px(side * 15.5 * s, fz), by + 6.5 * s, pz(side * 15.5 * s, fz), 9.2 * s, 12.0 * s, 1.4 * s, lm.yaw, cornice, 0.96)
        stone.addBox(px(side * 15.5 * s, fz * 1.04), by + 14.5 * s, pz(side * 15.5 * s, fz * 1.04), 6.2 * s, 9.0 * s, 1.2 * s, lm.yaw, shadowRecess, 0.94)
      }
    }
    // True 10-segment curved semicircular stone arch voussoir ring & coffered vault liner!
    for (let seg = 0; seg < 10; seg++) {
      const a0 = (seg / 10) * Math.PI
      const a1 = ((seg + 1) / 10) * Math.PI
      const rad = 11.4 * s
      const x0 = Math.cos(a0) * rad
      const y0 = by + 20.5 * s + Math.sin(a0) * rad
      const x1 = Math.cos(a1) * rad
      const y1 = by + 20.5 * s + Math.sin(a1) * rad
      addPointToPointBeam(stone, px(x0, 0), y0, pz(x0, 0), px(x1, 0), y1, pz(x1, 0), 3.6 * s, 21.8 * s, shadowRecess)
      addPointToPointBeam(solid, px(x0 * 0.92, 0), y0 - 0.5 * s, pz(x0 * 0.92, 0), px(x1 * 0.92, 0), y1 - 0.5 * s, pz(x1 * 0.92, 0), 1.4 * s, 20.2 * s, cofferDark)
    }
    // Carved upper frieze band, deeply projecting dentil cornice, attic medallions & French tricolor!
    stone.addBox(lm.x, by + 35.5 * s, lm.z, 45 * s, 9.2 * s, 23 * s, lm.yaw, parisStone, 0.96)
    stone.addBox(lm.x, by + 34.0 * s, lm.z, 46.2 * s, 2.2 * s, 24.2 * s, lm.yaw, shadowRecess, 0.95)
    stone.addBox(lm.x, by + 41.2 * s, lm.z, 48.2 * s, 3.2 * s, 26.2 * s, lm.yaw, cornice, 0.97)
    stone.addBox(lm.x, by + 45.4 * s, lm.z, 44.5 * s, 5.2 * s, 22.8 * s, lm.yaw, parisStone, 0.96)
    for (const mx of [-15 * s, -9 * s, -3 * s, 3 * s, 9 * s, 15 * s]) {
      for (const mz of [-11.6 * s, 11.6 * s]) {
        solid.addBox(px(mx, mz), by + 45.4 * s, pz(mx, mz), 2.4 * s, 2.4 * s, 0.5 * s, lm.yaw, cornice)
      }
    }
    solid.addBox(px(-1.6 * s, 0), by + 24.5 * s, pz(-1.6 * s, 0), 1.6 * s, 11.5 * s, 0.5 * s, lm.yaw, new THREE.Color('#1d4f9c'))
    solid.addBox(lm.x, by + 24.5 * s, lm.z, 1.6 * s, 11.5 * s, 0.5 * s, lm.yaw, new THREE.Color('#f7f7f7'))
    solid.addBox(px(1.6 * s, 0), by + 24.5 * s, pz(1.6 * s, 0), 1.6 * s, 11.5 * s, 0.5 * s, lm.yaw, new THREE.Color('#d83b2e'))
    return
  }

  if (lm.kind === 'cathedral') {
    const gothic = new THREE.Color(lm.wallHex ?? '#e8decb')
    const slate = new THREE.Color(lm.roofHex ?? '#454e5c')
    const roseBlue = new THREE.Color('#4a7ae0')
    stone.addBox(lm.x, by + 1.6 * s, lm.z, 50 * s, 3.4 * s, 34 * s, lm.yaw, stoneTrim, 0.95)
    stucco.addBox(lm.x, by + 14 * s, lm.z, 42 * s, 24 * s, 20 * s, lm.yaw, gothic, 0.95)
    addGableRoof(roof, lm.x, by + 26 * s, lm.z, 44 * s, 9 * s, 22 * s, lm.yaw, slate)
    // 6 Gothic flying buttresses flanking north/south nave elevations
    for (const bxOff of [-8 * s, 0, 8 * s, 15 * s]) {
      for (const szSide of [-1, 1]) {
        stone.addBox(px(bxOff, szSide * 13.5 * s), by + 11 * s, pz(bxOff, szSide * 13.5 * s), 2.2 * s, 19 * s, 3.2 * s, lm.yaw, stoneTrim, 0.94)
        addPointToPointBeam(stone, px(bxOff, szSide * 13.5 * s), by + 18 * s, pz(bxOff, szSide * 13.5 * s), px(bxOff, szSide * 9.8 * s), by + 23 * s, pz(bxOff, szSide * 9.8 * s), 1.8 * s, 2.2 * s, gothic)
      }
    }
    // Recessed triple Gothic portals, radiant Rose Window, twin openwork belfry towers + corner pinnacles & flèche
    for (const pzOff of [-6.5 * s, 0, 6.5 * s]) {
      solid.addBox(px(-20.4 * s, pzOff), by + 5.2 * s, pz(-20.4 * s, pzOff), 0.7 * s, 7.6 * s, 3.8 * s, lm.yaw, winDark)
      addConePart(stone, px(-20.4 * s, pzOff), by + 10.6 * s, pz(-20.4 * s, pzOff), 2.5 * s, 3.8 * s, lm.yaw, gothic, 4)
    }
    solid.addBox(px(-20.5 * s, 0), by + 16.5 * s, pz(-20.5 * s, 0), 0.6 * s, 6.2 * s, 6.2 * s, lm.yaw, roseBlue)
    solid.addBox(px(-20.7 * s, 0), by + 16.5 * s, pz(-20.7 * s, 0), 0.5 * s, 3.6 * s, 3.6 * s, lm.yaw, glow)
    for (const tzOff of [-7.5 * s, 7.5 * s]) {
      const tx = px(-16 * s, tzOff)
      const tz = pz(-16 * s, tzOff)
      stone.addBox(tx, by + 24 * s, tz, 8.8 * s, 44 * s, 8.8 * s, lm.yaw, gothic, 0.96)
      addConePart(roof, tx, by + 52 * s, tz, 5.2 * s, 13 * s, lm.yaw, slate, 4)
      for (const pCorner of [-3.6 * s, 3.6 * s]) {
        addConePart(stone, tx + cy * pCorner, by + 48 * s, tz + sy * pCorner, 1.1 * s, 5.8 * s, lm.yaw, stoneTrim, 4)
      }
    }
    addConePart(solid, px(6 * s, 0), by + 42 * s, pz(6 * s, 0), 2.2 * s, 20 * s, lm.yaw, slate, 8)
    addConePart(solid, px(6 * s, 0), by + 53 * s, pz(6 * s, 0), 0.6 * s, 3.5 * s, lm.yaw, gold, 6)
    return
  }

  if (lm.kind === 'floating-island') {
    const seaY = data.waterSurfaceY ?? 0
    const topY = seaY + (lm.yOffset ?? 120)
    const skyWall = new THREE.Color(lm.wallHex ?? '#f7efe0')
    const skyRoof = new THREE.Color(lm.roofHex ?? '#3b73a8')
    const meadow = new THREE.Color('#5aa340')
    const meadowHi = new THREE.Color('#7bc24a')
    const blossomTint = new THREE.Color('#f59ac0')
    const rockDark = new THREE.Color('#6a5b50')
    const crystalCyan = new THREE.Color('#78ebff')

    // Asymmetric jagged Laputa rocky crag archipelago + orbiting floating micro-boulders + trailing hanging vines!
    const rockGeo = buildMassifFormationGeo({
      x: lm.x,
      z: lm.z,
      rx: 43 * s,
      rz: 38 * s,
      botY: topY - 46 * s,
      topY: topY + 2 * s,
      yaw: lm.yaw,
      leanX: 10 * s,
      leanZ: -6 * s,
      kind: 'fortress',
      phase: 0.7 + lm.yaw,
      ribFreq: 7,
      steps: 7,
      tint: new THREE.Color('#a48d78'),
    })
    // Sculpt torn-earth inverted silhouette by narrowing lower vertices radially with organic jagged lobes
    const rp = rockGeo.attributes.position
    for (let vi = 0; vi < rp.count; vi++) {
      const py = rp.getY(vi)
      const rel = Math.max(0, Math.min(1, (topY + 2 * s - py) / (48 * s)))
      const pinch = Math.pow(1 - rel, 0.78) * (0.94 + 0.14 * Math.sin(vi * 0.65 + lm.yaw))
      const dx = rp.getX(vi) - lm.x
      const dz = rp.getZ(vi) - lm.z
      rp.setX(vi, lm.x + dx * pinch)
      rp.setZ(vi, lm.z + dz * pinch)
    }
    const rUv = rockGeo.attributes.uv
    if (rUv) {
      for (let ui = 0; ui < rUv.count; ui++) {
        rUv.setXY(ui, rUv.getX(ui) * 0.24, rUv.getY(ui) * 0.24)
      }
    }
    rockGeo.computeVertexNormals()
    appendRockGeo(rockGeo, cliff)
    rockGeo.dispose()
    for (const [ox, oz, scaleSp, dropY] of [
      [-26 * s, 14 * s, 0.56, -34 * s],
      [28 * s, -15 * s, 0.48, -30 * s],
      [-10 * s, -28 * s, 0.42, -26 * s],
    ]) {
      addCylinderPart(
        cliff,
        px(ox, oz),
        topY + dropY * 0.5 - 3 * s,
        pz(ox, oz),
        16 * scaleSp * s,
        1.5 * s,
        Math.abs(dropY) + 10 * s,
        lm.yaw + ox * 0.12,
        rockDark,
        9,
      )
    }
    // Two orbiting suspended mini sky-boulders tethered near the lower monolith
    for (const [bx, byOff, bz, br] of [
      [-34 * s, -36 * s, 18 * s, 5.4 * s],
      [30 * s, -48 * s, -16 * s, 4.2 * s],
    ]) {
      addCylinderPart(cliff, px(bx, bz), topY + byOff, pz(bx, bz), br, br * 0.25, br * 2.4, lm.yaw + bx, rockDark, 7)
    }
    // Trailing emerald cliff vines hanging beneath the island lip
    for (let v = 0; v < 5; v++) {
      const va = lm.yaw + (v / 5) * Math.PI * 2 + 0.4
      const vr = 37 * s
      const vl = (11 + (v % 3) * 6) * s
      solid.addBox(px(Math.cos(va) * vr, Math.sin(va) * vr), topY - vl * 0.5, pz(Math.cos(va) * vr, Math.sin(va) * vr), 1.6 * s, vl, 1.6 * s, va, meadow)
    }
    // Lush sculpted turf cap & cascading Laputa garden trees on floating island crown
    addCylinderPart(solid, lm.x, topY + 1.4 * s, lm.z, 36 * s, 43 * s, 4.2 * s, lm.yaw, meadow, 16)
    addCylinderPart(solid, lm.x, topY + 3.8 * s, lm.z, 22 * s, 32 * s, 3.0 * s, lm.yaw, meadowHi, 14)
    const puffGeo = new THREE.IcosahedronGeometry(1, 1)
    for (let t = 0; t < 16; t++) {
      const a = lm.yaw + (t / 16) * Math.PI * 2 + 0.3
      const rad = (19 + (t % 3) * 6.5) * s
      const tr = (4.2 + (t % 3) * 1.4) * s
      const tm = new THREE.Matrix4().compose(
        new THREE.Vector3(px(Math.cos(a) * rad, Math.sin(a) * rad), topY + (4.8 + (t % 2) * 1.6) * s, pz(Math.cos(a) * rad, Math.sin(a) * rad)),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t * 0.8),
        new THREE.Vector3(tr, tr * 0.85, tr),
      )
      solid.addGeo(puffGeo, tm, t % 5 === 0 ? blossomTint : t % 2 === 0 ? meadowHi : meadow, 1)
    }
    puffGeo.dispose()
    // Glowing sky-citadel sanctuary dome + azure rotunda + suspended levitation crystal underneath
    stone.addBox(lm.x, topY + 6.2 * s, lm.z, 20 * s, 3.6 * s, 20 * s, lm.yaw, stoneTrim, 0.96)
    addCylinderPart(stucco, lm.x, topY + 13.5 * s, lm.z, 8.2 * s, 9.2 * s, 11.5 * s, lm.yaw, skyWall, 14)
    addConePart(roof, lm.x, topY + 23.0 * s, lm.z, 9.8 * s, 8.6 * s, lm.yaw, skyRoof, 14)
    addConePart(solid, lm.x, topY + 29.5 * s, lm.z, 1.1 * s, 6.2 * s, lm.yaw, gold, 8)
    for (const ax of [-8.5 * s, 8.5 * s]) {
      stucco.addBox(px(ax, 0), topY + 10.5 * s, pz(ax, 0), 5.6 * s, 8.5 * s, 11 * s, lm.yaw, skyWall, 0.95)
      addGableRoof(roof, px(ax, 0), topY + 15.0 * s, pz(ax, 0), 6.2 * s, 3.2 * s, 11.8 * s, lm.yaw, skyRoof)
    }
    solid.addBox(lm.x, topY + 13.0 * s, pz(0, 9.2 * s), 2.2 * s, 4.4 * s, 0.5 * s, lm.yaw, glow)
    addConePart(solid, lm.x, topY - 40 * s, lm.z, 4.2 * s, 11 * s, lm.yaw, crystalCyan, 6)
    return
  }

  if (lm.kind === 'torii-gate') {
    const baseWater = data.waterSurfaceY ?? 0
    const vermilion = new THREE.Color(lm.wallHex ?? '#d93829')
    const kasagiBlack = new THREE.Color(lm.roofHex ?? '#22262e')
    const stonePlinth = new THREE.Color('#4c5460')
    // Submerged stone foundation plinths + towering twin vermilion hashira pillars
    for (const side of [-1, 1]) {
      const pxL = px(side * 11.5 * s, 0)
      const pzL = pz(side * 11.5 * s, 0)
      addCylinderPart(stone, pxL, baseWater - 1.5 * s, pzL, 2.4 * s, 3.2 * s, 9.0 * s, lm.yaw, stonePlinth, 10)
      addCylinderPart(solid, pxL, baseWater + 14.0 * s, pzL, 1.45 * s, 1.75 * s, 26.5 * s, lm.yaw, vermilion, 12)
      // Fore-and-aft stabilizing chigibashira outrigger posts
      for (const zOut of [-4.2 * s, 4.2 * s]) {
        const ox = px(side * 11.5 * s, zOut)
        const oz = pz(side * 11.5 * s, zOut)
        addCylinderPart(solid, ox, baseWater + 4.8 * s, oz, 0.65 * s, 0.85 * s, 10.5 * s, lm.yaw, vermilion, 8)
        solid.addBox(px(side * 11.5 * s, zOut * 0.5), baseWater + 8.6 * s, pz(side * 11.5 * s, zOut * 0.5), 1.4 * s, 1.0 * s, 4.6 * s, lm.yaw, vermilion)
      }
    }
    // Lower nuki tie-beam & upper upturned curved kasagi lintel + gakuzuka central tablet
    solid.addBox(lm.x, baseWater + 20.5 * s, lm.z, 31 * s, 2.0 * s, 1.4 * s, lm.yaw, vermilion)
    solid.addBox(lm.x, baseWater + 26.2 * s, lm.z, 34 * s, 2.2 * s, 2.0 * s, lm.yaw, vermilion)
    solid.addBox(lm.x, baseWater + 28.0 * s, lm.z, 36 * s, 1.8 * s, 2.6 * s, lm.yaw, kasagiBlack)
    for (const side of [-1, 1]) {
      addPointToPointBeam(
        solid,
        px(side * 16.5 * s, 0),
        baseWater + 28.1 * s,
        pz(side * 16.5 * s, 0),
        px(side * 22.8 * s, 0),
        baseWater + 30.8 * s,
        pz(side * 22.8 * s, 0),
        2.0 * s,
        2.6 * s,
        kasagiBlack,
      )
      addPointToPointBeam(
        solid,
        px(side * 16.0 * s, 0),
        baseWater + 26.2 * s,
        pz(side * 16.0 * s, 0),
        px(side * 21.8 * s, 0),
        baseWater + 28.6 * s,
        pz(side * 21.8 * s, 0),
        1.5 * s,
        2.0 * s,
        vermilion,
      )
    }
    solid.addBox(lm.x, baseWater + 23.4 * s, lm.z, 3.2 * s, 4.2 * s, 2.2 * s, lm.yaw, kasagiBlack)
    solid.addBox(lm.x, baseWater + 23.4 * s, lm.z, 2.2 * s, 3.0 * s, 2.5 * s, lm.yaw, gold)
    return
  }

  if (lm.kind === 'pagoda') {
    const timber = new THREE.Color(lm.wallHex ?? '#d43a2a')
    const cream = new THREE.Color('#f6efe1')
    const eaveCol = new THREE.Color(lm.roofHex ?? '#2c3648')
    const plinth = new THREE.Color('#cec2ad')
    stone.addBox(lm.x, by + 2.0 * s, lm.z, 28 * s, 4.2 * s, 28 * s, lm.yaw, plinth, 0.95)
    stone.addBox(lm.x, by + 4.4 * s, lm.z, 24 * s, 1.4 * s, 24 * s, lm.yaw, stoneTrim, 0.96)
    let curY = by + 5.0 * s
    for (let tier = 0; tier < 5; tier++) {
      const f = 1 - tier * 0.13
      const coreW = 13.8 * f * s
      const wallH = (7.4 - tier * 0.55) * s
      const eaveR = (12.2 - tier * 1.45) * s
      stucco.addBox(lm.x, curY + wallH * 0.5, lm.z, coreW, wallH, coreW, lm.yaw, cream, 0.95)
      for (const cx of [-coreW * 0.48, coreW * 0.48]) {
        for (const cz of [-coreW * 0.48, coreW * 0.48]) {
          solid.addBox(px(cx, cz), curY + wallH * 0.5, pz(cx, cz), 1.1 * s, wallH + 0.4 * s, 1.1 * s, lm.yaw, timber)
        }
      }
      solid.addBox(lm.x, curY + wallH * 0.54, lm.z, coreW * 0.52, wallH * 0.48, coreW + 0.35 * s, lm.yaw, glow)
      solid.addBox(lm.x, curY + wallH * 0.54, lm.z, coreW + 0.35 * s, wallH * 0.48, coreW * 0.52, lm.yaw, glow)
      // Balustrade collar & wide upturned pyramidal temple eave
      solid.addBox(lm.x, curY + 0.65 * s, lm.z, coreW + 2.4 * s, 0.9 * s, coreW + 2.4 * s, lm.yaw, timber)
      addConePart(roof, lm.x, curY + wallH + 2.1 * s, lm.z, eaveR, (4.6 - tier * 0.25) * s, lm.yaw + Math.PI * 0.25, eaveCol, 4)
      curY += wallH + (tier === 4 ? 4.2 * s : 2.1 * s)
    }
    // Soaring golden sorin finial spire
    addCylinderPart(solid, lm.x, curY + 7.5 * s, lm.z, 0.35 * s, 0.9 * s, 15.5 * s, lm.yaw, gold, 8)
    for (let r = 0; r < 5; r++) {
      addCylinderPart(solid, lm.x, curY + (4.0 + r * 1.8) * s, lm.z, 1.2 * s, 1.2 * s, 0.45 * s, lm.yaw, gold, 8)
    }
    return
  }

  if (lm.kind === 'aegean-dome') {
    const whitewash = new THREE.Color(lm.wallHex ?? '#fcfaf4')
    const cobalt = new THREE.Color(lm.roofHex ?? '#1b64d4')
    const cobaltDark = new THREE.Color('#134696')
    const bellBronze = new THREE.Color('#c89c46')
    // Stepped whitewashed Cycladic courtyard terrace + barrel-vault nave
    stone.addBox(lm.x, by + 1.8 * s, lm.z, 26 * s, 3.8 * s, 22 * s, lm.yaw, whitewash, 0.96)
    stucco.addBox(lm.x, by + 7.5 * s, lm.z, 18.5 * s, 8.2 * s, 14.5 * s, lm.yaw, whitewash, 0.97)
    stucco.addBox(px(-7.5 * s, 0), by + 6.4 * s, pz(-7.5 * s, 0), 7.5 * s, 6.0 * s, 10.5 * s, lm.yaw, whitewash, 0.96)
    // Circular tholobate drum + vivid cobalt-blue Aegean dome (solid avoids terracotta roof multiply!) + white cross
    addCylinderPart(stucco, lm.x, by + 13.0 * s, lm.z, 6.8 * s, 7.1 * s, 4.2 * s, lm.yaw, whitewash, 18)
    const domeGeo = new THREE.SphereGeometry(7.2 * s, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.54)
    const dm = new THREE.Matrix4().makeTranslation(lm.x, by + 14.8 * s, lm.z)
    solid.addGeo(domeGeo, dm, cobalt, 0.96)
    domeGeo.dispose()
    addCylinderPart(stucco, lm.x, by + 22.0 * s, lm.z, 1.3 * s, 1.5 * s, 1.8 * s, lm.yaw, whitewash, 10)
    solid.addBox(lm.x, by + 24.4 * s, lm.z, 0.45 * s, 3.2 * s, 0.45 * s, lm.yaw, whitewash)
    solid.addBox(lm.x, by + 25.0 * s, pz(0, 0), 1.9 * s, 0.45 * s, 0.45 * s, lm.yaw, whitewash)
    // Signature twin-arched white bell-gable (campanario) facing seaward + bronze bells
    const bx = px(6.8 * s, 6.2 * s)
    const bz = pz(6.8 * s, 6.2 * s)
    stucco.addBox(bx, by + 13.5 * s, bz, 6.8 * s, 7.5 * s, 1.6 * s, lm.yaw, whitewash, 0.97)
    for (const boff of [-1.6 * s, 1.6 * s]) {
      solid.addBox(px(6.8 * s + boff, 6.2 * s), by + 13.8 * s, pz(6.8 * s + boff, 6.2 * s), 1.4 * s, 2.6 * s, 1.75 * s, lm.yaw, cobaltDark)
      addConePart(solid, px(6.8 * s + boff, 6.2 * s), by + 13.6 * s, pz(6.8 * s + boff, 6.2 * s), 0.55 * s, 0.9 * s, lm.yaw, bellBronze, 8)
    }
    // Cobalt shutters, arched doorway & parapet cap
    solid.addBox(px(0, 7.4 * s), by + 6.2 * s, pz(0, 7.4 * s), 3.0 * s, 4.4 * s, 0.45 * s, lm.yaw, cobaltDark)
    for (const sx of [-5.5 * s, 5.5 * s]) {
      solid.addBox(px(sx, 7.4 * s), by + 8.0 * s, pz(sx, 7.4 * s), 1.8 * s, 2.4 * s, 0.4 * s, lm.yaw, cobalt)
    }
    return
  }

  if (lm.kind === 'fairy-chimney') {
    const tuffCream = new THREE.Color(lm.wallHex ?? '#ebd0aa')
    const tuffRose = new THREE.Color('#d7a57a')
    const basaltCap = new THREE.Color(lm.roofHex ?? '#5b473f')
    const caveDark = new THREE.Color('#2d221c')
    // Ground anchor skirt + tapered fluted Anatolian tuff spire + overhanging dark basalt mushroom caprock
    addCylinderPart(cliff, lm.x, by + 3.5 * s, lm.z, 4.4 * s, 6.6 * s, 8.5 * s, lm.yaw, tuffRose, 9)
    addCylinderPart(cliff, lm.x, by + 13.0 * s, lm.z, 1.55 * s, 4.4 * s, 12.0 * s, lm.yaw + 0.3, tuffCream, 9)
    addConePart(cliff, lm.x + cy * 0.15 * s, by + 20.6 * s, lm.z + sy * 0.15 * s, 2.9 * s, 4.2 * s, lm.yaw, basaltCap, 8)
    solid.addBox(px(0, 2.9 * s), by + 5.0 * s, pz(0, 2.9 * s), 1.4 * s, 2.3 * s, 1.2 * s, lm.yaw, caveDark)
    solid.addBox(px(1.2 * s, 1.9 * s), by + 10.5 * s, pz(1.2 * s, 1.9 * s), 1.0 * s, 1.4 * s, 1.0 * s, lm.yaw + 0.5, caveDark)
    return
  }

  if (lm.kind === 'positano-dome') {
    const cream = new THREE.Color(lm.wallHex ?? '#faf2e1')
    const goldTile = new THREE.Color(lm.roofHex ?? '#f0c438')
    const emeraldTile = new THREE.Color('#1d8b6b')
    const bronze = new THREE.Color('#c89c44')
    const archDark = new THREE.Color('#2c2824')
    stone.addBox(lm.x, by + 2.5 * s, lm.z, 26 * s, 7.0 * s, 20 * s, lm.yaw, new THREE.Color('#ded0b8'), 0.96)
    stucco.addBox(lm.x, by + 9.2 * s, lm.z, 18 * s, 9.0 * s, 14 * s, lm.yaw, cream, 0.96)
    addCylinderPart(stucco, lm.x, by + 15.2 * s, lm.z, 5.8 * s, 6.1 * s, 4.2 * s, lm.yaw, cream, 16)
    const domeGeo = new THREE.SphereGeometry(6.0 * s, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56)
    solid.addGeo(domeGeo, new THREE.Matrix4().makeTranslation(lm.x, by + 16.8 * s, lm.z), goldTile, 0.95)
    domeGeo.dispose()
    addCylinderPart(solid, lm.x, by + 22.8 * s, lm.z, 1.3 * s, 1.6 * s, 2.2 * s, lm.yaw, emeraldTile, 10)
    addConePart(solid, lm.x, by + 24.4 * s, lm.z, 1.6 * s, 2.0 * s, lm.yaw, emeraldTile, 10)
    solid.addBox(lm.x, by + 26.2 * s, lm.z, 0.4 * s, 2.6 * s, 0.4 * s, lm.yaw, bronze)
    // Tall square bell campanile beside Santa Maria Assunta
    const cx = px(10.5 * s, 3.5 * s)
    const cz = pz(10.5 * s, 3.5 * s)
    stucco.addBox(cx, by + 13.0 * s, cz, 4.6 * s, 18.0 * s, 4.6 * s, lm.yaw, cream, 0.96)
    addGableRoof(roof, cx, by + 22.0 * s, cz, 5.2 * s, 3.0 * s, 5.2 * s, lm.yaw, emeraldTile)
    solid.addBox(px(10.5 * s, 5.9 * s), by + 18.5 * s, pz(10.5 * s, 5.9 * s), 1.6 * s, 2.6 * s, 0.4 * s, lm.yaw, archDark)
    solid.addBox(px(0, 7.2 * s), by + 8.0 * s, pz(0, 7.2 * s), 2.8 * s, 4.2 * s, 0.45 * s, lm.yaw, archDark)
  }
}

function addCliffsideCascadeVillage(
  space: ScenicPlacement,
  data: AtelierWorldData,
  stone: StaticMeshAcc,
  stucco: StaticMeshAcc,
  roof: StaticMeshAcc,
  solid: StaticMeshAcc,
): void {
  const isSantorini = data.id === 'icon-05-santorini-oia'
  const isAmalfi = data.id === 'icon-03-amalfi-positano'
  if (!isSantorini && !isAmalfi) return

  const hash = (k: number): number => {
    const v = Math.sin(k * 127.1 + 311.7) * 43758.5453123
    return v - Math.floor(v)
  }

  const wallCols = isSantorini
    ? [new THREE.Color('#ffffff'), new THREE.Color('#fdfcf8'), new THREE.Color('#f5f8fc'), new THREE.Color('#fafaf5')]
    : [
        new THREE.Color('#f4b58f'),
        new THREE.Color('#f6df96'),
        new THREE.Color('#eb9684'),
        new THREE.Color('#faf2e3'),
        new THREE.Color('#e9a896'),
        new THREE.Color('#f2cc78'),
      ]
  const amalfiRoofs = [new THREE.Color('#c96747'), new THREE.Color('#ba5a3c'), new THREE.Color('#d27a56')]
  const cobalt = new THREE.Color('#1b64d4')
  const cobaltDark = new THREE.Color('#154ea8')
  const winDark = new THREE.Color('#2c2824')
  const boug = new THREE.Color('#c82e68')
  const seaBase = (px: number): number => 118 + Math.sin(px * 0.0014) * 32 + Math.cos(px * 0.00055) * 24

  // Place 4 dense terraced cliff-village tiers + seaward headland cluster (~115 homes sitting cleanly on terrace retaining ledges)
  const terraceOffsets = [-36, -54, -74, -96]
  let count = 0
  for (let tier = 0; tier < terraceOffsets.length; tier++) {
    const zOff = terraceOffsets[tier]
    for (let hx = 135 + tier * 10; hx <= 690 - tier * 15; hx += 13.5) {
      count += 1
      const jx = hx + (hash(count * 1.3) - 0.5) * 3.5
      const cz = seaBase(jx)
      const hz = cz + zOff + (hash(count * 1.9) - 0.5) * 4.5
      if (data.waterDepth(jx, hz) > 0 || data.nearestRoadDist(jx, hz) < 10.0) continue
      const gy = data.groundHeight(jx, hz)
      if (gy < 4.0 || gy > 120) continue

      const w = 7.4 + hash(count * 3.1) * 3.8
      const d = 6.4 + hash(count * 3.7) * 2.8
      const h = 5.2 + hash(count * 4.1) * 4.2
      const yaw = (hash(count * 4.7) - 0.5) * 0.24
      const cy = Math.cos(yaw)
      const sy = Math.sin(yaw)
      const wall = wallCols[count % wallCols.length]

      if (!space.reserve(footprint(jx, hz, yaw, w, d), 1.45)) continue

      // Compact slope foundation wall (no dangling vertical columns!) + continuous horizontal retaining terrace strip
      stone.addBox(jx, gy - 2.2, hz, w + 2.8, 5.6, d + 1.4, yaw, isSantorini ? wall : new THREE.Color('#ded2bd'), 0.94)
      stucco.addBox(jx, gy + h * 0.5, hz, w, h, d, yaw, wall, 0.96)

      if (isSantorini) {
        stucco.addBox(jx, gy + h + 0.4, hz, w + 0.35, 0.85, d + 0.35, yaw, wall, 0.97)
        if (count % 6 === 0) {
          const domeGeo = new THREE.SphereGeometry(w * 0.3, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52)
          solid.addGeo(domeGeo, new THREE.Matrix4().makeTranslation(jx, gy + h + 0.75, hz), cobalt, 0.96)
          domeGeo.dispose()
        } else if (count % 4 === 0) {
          solid.addBox(jx + sy * (d * 0.52), gy + h * 0.72, hz + cy * (d * 0.52), 2.3, 1.5, 1.4, yaw, boug)
        }
        solid.addBox(jx + sy * (d * 0.51), gy + h * 0.55, hz + cy * (d * 0.51), 1.45, 2.0, 0.35, yaw, cobaltDark)
      } else {
        addGableRoof(roof, jx, gy + h, hz, w + 0.7, 1.9 + hash(count * 5.3) * 0.8, d + 0.7, yaw, amalfiRoofs[count % amalfiRoofs.length])
        solid.addBox(jx + sy * (d * 0.51), gy + h * 0.58, hz + cy * (d * 0.51), 1.3, 1.8, 0.35, yaw, winDark)
        if (count % 2 === 0) {
          solid.addBox(jx + sy * (d * 0.51) - cy * 1.8, gy + h * 0.58, hz + cy * (d * 0.51) + sy * 1.8, 1.2, 1.7, 0.35, yaw, winDark)
        }
      }
    }
  }
}

function addParisHaussmannDistrict(
  data: AtelierWorldData,
  stone: StaticMeshAcc,
  stucco: StaticMeshAcc,
  solid: StaticMeshAcc,
): void {
  const creams = [new THREE.Color('#f4ecda'), new THREE.Color('#ece1cb'), new THREE.Color('#f6f0e2')]
  const mansard = new THREE.Color('#4c5d72')
  const zincCap = new THREE.Color('#6e8094')
  const trim = new THREE.Color('#dfd7c5')
  const winLit = new THREE.Color('#ffe8a6')
  const ironBalc = new THREE.Color('#2d3644')

  // Continuous Haussmann boulevard street-walls framing Left Bank, Champ de Mars, and Champs-Élysées horizon
  const blocks: Array<[number, number, number, number, number, number]> = [
    [-70, 200, 68, 17, 18, 0.08],
    [-136, 206, 68, 17, 18, 0.08],
    [-202, 212, 68, 18, 18, 0.08],
    [-268, 216, 68, 17, 18, 0.08],
    [-440, 178, 72, 17, 18, 0.06],
    [-510, 184, 72, 18, 18, 0.06],
    [-580, 190, 72, 17, 18, 0.06],
    [-650, 194, 72, 18, 18, 0.08],
    [-190, 310, 74, 17, 18, 0.10],
    [-330, 320, 74, 18, 18, 0.10],
    [-480, 325, 74, 18, 18, 0.10],
    [-620, 315, 74, 17, 18, 0.10],
    [-560, -280, 72, 18, 18, 0.05],
    [-630, -274, 72, 17, 18, 0.05],
    [-700, -268, 72, 18, 18, 0.05],
    [-770, -260, 72, 18, 18, 0.05],
    [-780, -85, 64, 17, 18, 0.06],
    [-785, -20, 64, 18, 18, 0.06],
    [-785, 130, 64, 17, 18, 0.06],
    [10, -240, 76, 17, 18, -0.20],
    [-75, -260, 76, 18, 18, -0.18],
    [-160, -275, 76, 17, 18, -0.14],
    [-255, -285, 76, 18, 18, -0.10],
    [-380, -290, 76, 18, 18, 0.04],
    [-240, -185, 72, 18, 20, -0.06],
    [-110, -175, 72, 18, 20, -0.12],
    [-110, 118, 70, 18, 20, 0.06],
    [-200, 122, 70, 19, 20, 0.06],
    [-490, 116, 70, 18, 20, 0.06],
  ]
  // Dense Haussmannian urban blocks filling Champ de Mars, Left Bank, & foreground park edges (eliminating empty field!)
  const extraBlocks: Array<[number, number, number, number, number, number]> = [
    [-40, 285, 62, 18, 22, 0.06],
    [-110, 290, 62, 19, 22, 0.06],
    [-180, 296, 62, 18, 22, 0.06],
    [-250, 302, 62, 19, 22, 0.06],
    [135, 535, 54, 18, 20, 0.08],
    [65, 545, 56, 19, 20, 0.08],
    [-10, 555, 56, 18, 20, 0.08],
    [-95, 565, 58, 19, 20, 0.08],
    [135, 665, 54, 18, 20, 0.06],
    [65, 675, 56, 18, 20, 0.06],
    [-10, 685, 56, 19, 20, 0.06],
    [85, 360, 56, 18, 20, 0.12],
    [15, 368, 56, 18, 20, 0.12],
    [-60, 376, 56, 19, 20, 0.12],
    [-145, 384, 56, 18, 20, 0.12],
    [-15, 455, 58, 18, 22, 0.08],
    [-90, 462, 58, 19, 22, 0.08],
    [-175, 470, 58, 18, 22, 0.08],
  ]
  const allBlocks = [...blocks, ...extraBlocks]
  const winDark = new THREE.Color('#2c3c52')
  const balcStone = new THREE.Color('#efe7d6')

  for (let i = 0; i < allBlocks.length; i++) {
    const [bx, bz, w, h, d, yaw] = allBlocks[i]
    const gy = data.groundHeight(bx, bz) - 0.3
    const wc = creams[i % creams.length]
    const cyB = Math.cos(yaw)
    const syB = Math.sin(yaw)
    stone.addBox(bx, gy + 1.5, bz, w + 0.6, 3.0, d + 0.6, yaw, trim, 0.94)
    stucco.addBox(bx, gy + h * 0.5, bz, w, h, d, yaw, wc, 0.95)
    // Stepped trapezoidal Parisian zinc mansard roofs, dormers, chimney pots, cafés & warm dusk-lit windows
    solid.addBox(bx, gy + h * 0.96, bz, w + 0.8, 0.48, d + 0.8, yaw, balcStone)
    solid.addBox(bx, gy + h + 0.75, bz, w - 0.2, 1.5, d - 0.2, yaw, mansard)
    solid.addBox(bx, gy + h + 2.05, bz, w - 2.4, 1.2, d - 2.4, yaw, mansard)
    solid.addBox(bx, gy + h + 2.95, bz, w - 4.8, 0.7, d - 4.8, yaw, zincCap)
    for (const dxD of [-w * 0.28, 0, w * 0.28]) {
      solid.addBox(bx + cyB * dxD - syB * (d * 0.46), gy + h + 1.1, bz + syB * dxD + cyB * (d * 0.46), 2.2, 1.7, 1.4, yaw, balcStone)
      solid.addBox(bx + cyB * dxD, gy + h + 3.7, bz + syB * dxD, 1.3, 1.4, 1.3, yaw, new THREE.Color('#c8764a'))
    }
    for (const dirSign of [-1, 1]) {
      const fOff = dirSign * (d * 0.51)
      for (const floorFrac of [0.34, 0.56, 0.78]) {
        for (let b = -3; b <= 3; b++) {
          const lx = (b / 3.6) * (w * 0.44)
          const isLit = ((i * 11 + b * 7 + Math.round(floorFrac * 20)) % 10) < 3
          solid.addBox(bx + cyB * lx - syB * fOff, gy + h * floorFrac, bz + syB * lx + cyB * fOff, 2.4, 2.2, 0.24, yaw, isLit ? winLit : winDark)
        }
      }
      // Warm street-level café awnings on boulevards
      solid.addBox(bx - syB * (dirSign * (d * 0.55)), gy + 3.1, bz + cyB * (dirSign * (d * 0.55)), w * 0.72, 0.7, 1.4, yaw, i % 2 === 0 ? new THREE.Color('#b83e32') : new THREE.Color('#2d5885'))
      solid.addBox(bx - syB * (dirSign * (d * 0.52)), gy + h * 0.44, bz + cyB * (dirSign * (d * 0.52)), w * 0.92, 0.42, 0.34, yaw, ironBalc)
      solid.addBox(bx - syB * (dirSign * (d * 0.52)), gy + h * 0.84, bz + cyB * (dirSign * (d * 0.52)), w * 0.92, 0.42, 0.34, yaw, ironBalc)
    }
  }

  // Batched distant Paris rooftop skyline ring + Montmartre / Sacré-Cœur Basilica silhouette on northern horizon
  for (let ri = 0; ri < 180; ri++) {
    const a = (ri / 180) * Math.PI * 2
    const rad = 760 + ((ri * 137) % 1650)
    const sx = -260 + Math.cos(a) * rad
    const sz = 120 + Math.sin(a) * rad
    if (data.nearestRoadDist(sx, sz) < 34 || data.waterDepth(sx, sz) > 0) continue
    const gy = data.groundHeight(sx, sz)
    if (gy < 1.5) continue
    const bw = 42 + (ri % 4) * 14
    const bh = 16 + (ri % 5) * 4
    const bd = 18 + (ri % 3) * 6
    const syaw = a + Math.PI * 0.5
    stucco.addBox(sx, gy + bh * 0.5, sz, bw, bh, bd, syaw, creams[ri % creams.length], 0.92)
    solid.addBox(sx, gy + bh + 1.4, sz, bw * 0.94, 2.8, bd * 0.94, syaw, mansard)
  }
  const mx = -460
  const mz = -1420
  const my = data.groundHeight(mx, mz)
  stucco.addBox(mx, my + 24, mz, 92, 48, 56, 0.12, new THREE.Color('#faf6ee'), 0.95)
  addCylinderPart(stucco, mx, my + 56, mz, 14, 15, 22, 0, new THREE.Color('#faf6ee'), 14)
  addConePart(solid, mx, my + 74, mz, 14.5, 18, 0, new THREE.Color('#f4efe4'), 14)
  addConePart(solid, mx + 24, my + 68, mz - 12, 6, 22, 0, new THREE.Color('#faf6ee'), 10)

  // Sculpted manicured green Champ de Mars & Tuileries lawns + gravel paths & octagonal Seine basins
  const parkLawn = new THREE.Color('#478c41')
  const parkTrim = new THREE.Color('#ece4d2')
  const goldStat = new THREE.Color('#f2c84e')
  for (const [pxL, pzL, pwL, pdL] of [
    [-335, 80, 440, 125],
    [-335, -35, 290, 56],
    [-40, 295, 220, 62],
  ]) {
    const pyL = data.groundHeight(pxL, pzL)
    if (pyL >= 1.2) {
      solid.addBox(pxL, pyL + 0.08, pzL, pwL, 0.24, pdL, 0, parkLawn)
    }
  }
  for (const [fx, fz] of [
    [-210, 80],
    [-465, 80],
  ]) {
    const fy = data.groundHeight(fx, fz)
    if (fy >= 1.2) {
      addCylinderPart(stone, fx, fy + 0.45, fz, 13.5, 14.5, 1.0, 0, parkTrim, 18)
      addCylinderPart(solid, fx, fy + 0.85, fz, 11.8, 12.0, 0.4, 0, new THREE.Color('#2ba4bc'), 18)
      addCylinderPart(stone, fx, fy + 2.2, fz, 2.2, 3.0, 3.2, 0, parkTrim, 10)
    }
  }

  // Smooth curve-tangent calm limestone Seine quay embankments (+yaw fixes sawtooth steps!)
  const quayStone = new THREE.Color('#c4baa6')
  for (let qz = -450; qz <= 960; qz += 36) {
    const rx0 = 255 + Math.sin((qz - 460) * 0.0022) * 52
    const rx1 = 255 + Math.sin((qz + 36 - 460) * 0.0022) * 52
    const mx = (rx0 + rx1) * 0.5
    const yaw = Math.atan2(rx1 - rx0, 36)
    const segL = Math.hypot(rx1 - rx0, 36) + 2.4
    solid.addBox(mx - 28, 1.9, qz + 18, 3.2, 4.4, segL, yaw, quayStone)
    solid.addBox(mx + 28, 1.9, qz + 18, 3.2, 4.4, segL, yaw, quayStone)
  }

  // Sculpted 3-arch Parisian stone Seine bridges (Pont Alexandre III pylons + gilded bronze crests + curved arch voussoirs!)
  for (const bqz of [690, 220]) {
    const bx = 255 + Math.sin((bqz - 460) * 0.0022) * 52
    const deckW = 64
    stone.addBox(bx, 5.2, bqz, deckW, 1.25, 12.0, 0, trim, 0.95)
    stone.addBox(bx, 6.3, bqz - 5.6, deckW, 1.15, 0.8, 0, trim, 0.95)
    stone.addBox(bx, 6.3, bqz + 5.6, deckW, 1.15, 0.8, 0, trim, 0.95)
    solid.addBox(bx, 5.9, bqz, deckW - 1, 0.25, 10.4, 0, mansard)
    for (const sx of [-28, -11, 11, 28]) {
      stone.addBox(bx + sx, 2.4, bqz, 4.4, 6.2, 13.8, 0, trim, 0.95)
      addConePart(stone, bx + sx, 5.1, bqz - 7.0, 2.0, 1.2, 0, trim, 6)
    }
    // Ornate corner bridge pylons crowned with gilded bronze Pegasus crests
    for (const endX of [-29, 29]) {
      for (const endZ of [-6.0, 6.0]) {
        stone.addBox(bx + endX, 9.6, bqz + endZ, 3.2, 7.6, 3.2, 0, trim, 0.96)
        addConePart(solid, bx + endX, 14.5, bqz + endZ, 1.7, 2.8, 0, goldStat, 6)
      }
    }
    for (const archX of [-19.5, 0, 19.5]) {
      solid.addBox(bx + archX, 2.4, bqz, 12.5, 3.4, 11.4, 0, winDark)
      addRotatedBox(stone, bx + archX - 5.2, 3.8, bqz, 6.8, 1.3, 12.1, 0, 0, 0.42, trim)
      addRotatedBox(stone, bx + archX + 5.2, 3.8, bqz, 6.8, 1.3, 12.1, 0, 0, -0.42, trim)
    }
    for (const lp of [-22, -7, 7, 22]) {
      solid.addBox(bx + lp, 7.9, bqz - 5.4, 0.45, 2.8, 0.45, 0, ironBalc)
      solid.addBox(bx + lp, 9.5, bqz - 5.4, 1.05, 1.05, 1.05, 0, winLit)
      solid.addBox(bx + lp, 7.9, bqz + 5.4, 0.45, 2.8, 0.45, 0, ironBalc)
      solid.addBox(bx + lp, 9.5, bqz + 5.4, 1.05, 1.05, 1.05, 0, winLit)
    }
  }

  // Lush Seine quay & Champ de Mars plane-tree avenues are populated by foliage-builder's Ghibli puff trees!
}

export function addRegionalLandmarks(
  data: AtelierWorldData,
  cliff: StaticMeshAcc,
  stone: StaticMeshAcc,
  stucco: StaticMeshAcc,
  roof: StaticMeshAcc,
  solid: StaticMeshAcc,
  group: THREE.Group,
  space: ScenicPlacement,
): void {
  if (data.cliffFormations && data.cliffFormations.length > 0) {
    addCliffFormations(space, data.cliffFormations, cliff)
  }

  if (data.id !== 'montserrat-ghibli' && data.bridgeSpans && data.bridgeSpans.length > 0) {
    for (const br of data.bridgeSpans) {
      addStoneArchBridge(data, br.sStart, br.sEnd, br.pierCount, stone, solid)
    }
  }

  if (data.masiaSpecs && data.masiaSpecs.length > 0) {
    addMasiaFarmsteads(data, data.masiaSpecs, stone, stucco, roof, solid)
  }

  if (data.terraceWallSpecs && data.terraceWallSpecs.length > 0) {
    addTerraceWalls(data, data.terraceWallSpecs, stone)
  }

  if (data.id !== 'montserrat-ghibli' && data.viaduct) {
    addCremalleraViaduct(data, data.viaduct.pts, stone, solid)
  }
  if (data.id !== 'montserrat-ghibli' && data.aeri) {
    addAeriCableway(data, data.aeri.pts, stone, roof, solid)
  }

  if (data.signatureLandmarks && data.signatureLandmarks.length > 0) {
    for (const lm of data.signatureLandmarks) {
      addSignatureLandmark(data, lm, cliff, stone, stucco, roof, solid)
    }
  }

  if (data.id === 'tdf-21-paris-champs-elysees') {
    addParisHaussmannDistrict(data, stone, stucco, solid)
  }
  addCliffsideCascadeVillage(space, data, stone, stucco, roof, solid)

  if (data.waterfalls && data.waterfalls.length > 0) {
    addWaterfallRibbons(data.waterfalls, group)
  }
  void sampleTrackPoint
  void SHUTTER_PALETTE
}
