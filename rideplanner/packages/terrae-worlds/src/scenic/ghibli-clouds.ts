import * as THREE from 'three'
import type { Track } from '@terrae/engine/simulation'
import type { WorldTheme } from '@terrae/engine/simulation'
import { seeded, type Light } from '@terrae/engine/scene-kit'
import { styleModeOf } from '@terrae/engine/scene-kit'

export interface GhibliCloudsHandle {
  mesh: THREE.InstancedMesh
  update(dt: number, elapsed: number, camPos: THREE.Vector3): void
  setLight(light: Light, sunDir: THREE.Vector3, theme: WorldTheme): void
  dispose(): void
}

const VERT = `
uniform vec3 uSunDir;
varying vec3 vWNorm;
varying vec3 vWPos;
varying float vLocalY;

void main() {
  vLocalY = position.y;
  mat4 inst = mat4(1.0);
  #ifdef USE_INSTANCING
  inst = instanceMatrix;
  #endif
  vec4 wp = modelMatrix * inst * vec4(position, 1.0);
  vWPos = wp.xyz;
  vWNorm = normalize(mat3(modelMatrix * inst) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`

const FRAG = `
uniform vec3 uSunDir;
uniform vec3 uCrownCol;
uniform vec3 uShadowCol;
uniform vec3 uWarmRim;
uniform vec3 uHorizonCol;
uniform float uStyleMode;

varying vec3 vWNorm;
varying vec3 vWPos;
varying float vLocalY;

void main() {
  vec3 N = normalize(vWNorm);
  vec3 L = normalize(uSunDir);
  float ndotl = dot(N, L) * 0.5 + 0.5;
  float domeUp = clamp(vLocalY * 0.8 + 0.45, 0.0, 1.0);

  // Soft cel-painted Ghibli cloud volume: luminous cream top, airy sky-periwinkle belly
  float litBand = smoothstep(0.26, 0.72, ndotl * 0.68 + domeUp * 0.42);
  vec3 shadowCol = uShadowCol;
  vec3 crownCol = uCrownCol;
  if (uStyleMode > 0.5 && uStyleMode < 1.5) {
    crownCol = vec3(1.04, 1.02, 0.96);
    shadowCol = vec3(0.56, 0.72, 0.92);
  }
  vec3 col = mix(shadowCol, crownCol, litBand);

  // Warm sunlight rim on cloud tops & billowing edges
  float rim = pow(clamp(ndotl, 0.0, 1.0), 3.0) * smoothstep(0.15, 0.85, domeUp);
  col = mix(col, uWarmRim, rim * 0.34);

  // Soft horizon atmospheric melt for very distant cloud towers
  float dist = length(vWPos - cameraPosition);
  float fade = smoothstep(7500.0, 19500.0, dist) * 0.55;
  col = mix(col, uHorizonCol, fade);

  gl_FragColor = vec4(col, 1.0);
}
`

interface CloudAnchor {
  x: number
  y: number
  z: number
  rx: number
  ry: number
  rz: number
  rotY: number
  phase: number
}

function buildPuffGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 2)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i)
    let py = pos.getY(i)
    const pz = pos.getZ(i)
    // Softly flattened cumulus base with billowing rounded crown
    if (py < -0.18) py = -0.18 + (py + 0.18) * 0.24
    pos.setXYZ(i, px, py, pz)
  }
  geo.computeVertexNormals()
  return geo
}

/** Dramatic Studio Ghibli billowing cumulus towers across the bay sky and coastal horizon */
export function makeGhibliClouds(track: Track, light: Light, sunDir: THREE.Vector3, theme: WorldTheme): GhibliCloudsHandle {
  const rand = seeded(42368)
  const puffs: CloudAnchor[] = []

  const addTower = (cx: number, cy: number, cz: number, scale: number, parts = 11) => {
    for (let k = 0; k < parts; k++) {
      const hero = k < 3
      const angle = (k / parts) * Math.PI * 2 + rand() * 0.5
      const reach = (hero ? 65 : 165) * scale * (0.55 + rand() * 0.65)
      const px = cx + Math.cos(angle) * reach
      const pz = cz + Math.sin(angle) * reach * 0.7
      const r = (hero ? 145 + rand() * 85 : 85 + rand() * 80) * scale
      const rise = cy + (hero ? r * (0.45 + rand() * 0.45) : r * (0.05 + rand() * 0.28))
      puffs.push({
        x: px,
        y: rise,
        z: pz,
        rx: r * (0.95 + rand() * 0.35),
        ry: r * (hero ? 0.92 + rand() * 0.28 : 0.72 + rand() * 0.22),
        rz: r * (0.85 + rand() * 0.3),
        rotY: rand() * Math.PI * 2,
        phase: rand() * Math.PI * 2,
      })
    }
  }

  // Hero Ghibli cloud castles visible immediately at s = 0 looking across Llançà bay & headlands
  addTower(1800, 620, -200, 1.35, 13)
  addTower(3200, 740, 1200, 1.65, 14)
  addTower(4500, 690, 2900, 1.55, 12)
  addTower(2400, 560, 2600, 1.3, 10)
  addTower(800, 640, -1850, 1.3, 11)

  // Panoramic cloud castles sweeping every 1.4 km along the entire 15 km Costa Brava bay & Serra de Rodes ridge
  const step = Math.max(1, Math.round(track.n / 11))
  for (let i = 0; i < track.n; i += step) {
    const tx = track.x[i]
    const tz = track.z[i]
    // Seaward horizon towering clouds
    addTower(tx + 1400 + rand() * 1400, 650 + rand() * 340, tz + 2400 + rand() * 2600, 1.2 + rand() * 0.65, 11)
    // Inland Pyrenean / Serra de Rodes valley clouds
    addTower(tx - 400 + rand() * 1100, 700 + rand() * 320, tz - 1900 - rand() * 1800, 1.15 + rand() * 0.55, 9)
  }
  // Dramatic Cap de Creus eastern horizon clusters
  addTower(14_600, 720, 420, 1.7, 13)
  addTower(16_200, 820, 2100, 1.85, 14)

  const geo = buildPuffGeometry()
  const uniforms: Record<string, THREE.IUniform> = {
    uSunDir: { value: sunDir.clone().normalize() },
    uCrownCol: { value: new THREE.Color('#fffef5') },
    uShadowCol: { value: new THREE.Color('#8cb3e2') },
    uWarmRim: { value: new THREE.Color('#ffe9bc') },
    uHorizonCol: { value: light.bot.clone().lerp(light.fog, 0.35) },
    uStyleMode: { value: styleModeOf(theme) },
  }

  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms,
  })

  const mesh = new THREE.InstancedMesh(geo, mat, puffs.length)
  mesh.frustumCulled = false

  const m4 = new THREE.Matrix4()
  const pos = new THREE.Vector3()
  const quat = new THREE.Quaternion()
  const scl = new THREE.Vector3()
  const euler = new THREE.Euler()

  const applyMatrices = (driftX: number, elapsed: number) => {
    for (let i = 0; i < puffs.length; i++) {
      const p = puffs[i]
      pos.set(p.x + driftX, p.y + Math.sin(elapsed * 0.14 + p.phase) * 3.5, p.z)
      euler.set(0, p.rotY, 0)
      quat.setFromEuler(euler)
      scl.set(p.rx, p.ry, p.rz)
      m4.compose(pos, quat, scl)
      mesh.setMatrixAt(i, m4)
    }
    mesh.instanceMatrix.needsUpdate = true
  }

  applyMatrices(0, 0)

  let drift = 0
  return {
    mesh,
    update(dt: number, elapsed: number) {
      drift = (drift + dt * 3.5) % 2400
      applyMatrices(drift, elapsed)
    },
    setLight(nextLight: Light, nextSunDir: THREE.Vector3, nextTheme: WorldTheme) {
      ;(uniforms.uSunDir.value as THREE.Vector3).copy(nextSunDir).normalize()
      ;(uniforms.uHorizonCol.value as THREE.Color).copy(nextLight.bot).lerp(nextLight.fog, 0.35)
      ;(uniforms.uCrownCol.value as THREE.Color).set('#fffef5').lerp(nextLight.sun, 0.25)
      ;(uniforms.uShadowCol.value as THREE.Color).set('#8cb3e2').lerp(nextLight.grade.shadow, 0.35)
      uniforms.uStyleMode.value = styleModeOf(nextTheme)
    },
    dispose() {
      geo.dispose()
      mat.dispose()
    },
  }
}
