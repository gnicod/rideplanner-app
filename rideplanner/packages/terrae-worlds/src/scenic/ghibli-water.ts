import * as THREE from 'three'
import type { WorldTheme } from '@terrae/engine/simulation'
import type { Light } from '@terrae/engine/scene-kit'
import { styleModeOf } from '@terrae/engine/scene-kit'
import type { ScenicWorldData } from './types'

export interface GhibliWaterHandle {
  mesh: THREE.Mesh
  update(elapsed: number): void
  setLight(light: Light, sunDir: THREE.Vector3, theme: WorldTheme): void
  dispose(): void
}

const VERT = `
attribute float aDepth;
attribute float aShore;
uniform float uTime;
varying vec3 vWorldPos;
varying float vDepth;
varying float vShore;
varying float vFD;
varying float vFH;

void main() {
  vDepth = aDepth;
  vShore = aShore;
  vec3 pos = position;
  // Gentle painterly sea swell vanishing cleanly at shoreline (no z-fighting against sand or quays)
  float swellMask = smoothstep(0.35, 3.0, aDepth);
  float swell = sin(pos.x * 0.045 + uTime * 1.15) * 0.09 + cos(pos.z * 0.065 - uTime * 0.85) * 0.07;
  pos.y += swell * swellMask;
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vFD = -mv.z;
  vFH = wp.y;
  gl_Position = projectionMatrix * mv;
}
`

const FRAG = `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uCameraPos;
uniform vec3 uShallowCol;
uniform vec3 uDeepCol;
uniform vec3 uHorizonCol;
uniform vec3 uGlintCol;
uniform float uGlitter;
uniform float uStyleMode;
uniform vec3 fogColor;
uniform float fogNear;
uniform float fogFar;
uniform vec2 hFog;

varying vec3 vWorldPos;
varying float vDepth;
varying float vShore;
varying float vFD;
varying float vFH;

float gwHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float gwNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(gwHash(i), gwHash(i + vec2(1.0, 0.0)), f.x),
    mix(gwHash(i + vec2(0.0, 1.0)), gwHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  vec2 xz = vWorldPos.xz;
  float depthK = smoothstep(0.15, 7.8, vDepth);

  // Studio Ghibli sunlit Mediterranean bay palette: clear emerald-turquoise cove fading to deep cobalt-cerulean
  vec3 shallowCol = uShallowCol;
  vec3 midCol = mix(uShallowCol, uDeepCol, 0.42);
  vec3 deepCol = uDeepCol;
  if (uStyleMode > 0.5 && uStyleMode < 1.5) {
    shallowCol = vec3(0.09, 0.72, 0.69); // crystal aquamarine cove
    midCol = vec3(0.06, 0.46, 0.65);     // mid-bay lagoon teal-blue
    deepCol = vec3(0.05, 0.28, 0.52);    // sunlit Mediterranean cerulean
  }

  vec3 col = mix(shallowCol, midCol, smoothstep(0.0, 0.48, depthK));
  col = mix(col, deepCol, smoothstep(0.45, 1.0, depthK));

  // Painted water caustics & shallow sand-dapple shimmer inside turquoise coves
  float coves = (1.0 - smoothstep(1.2, 6.8, vDepth)) * smoothstep(0.02, 0.55, vDepth);
  float causticA = gwNoise(xz * 0.14 + vec2(uTime * 0.35, -uTime * 0.22));
  float causticB = gwNoise(xz * 0.23 - vec2(uTime * 0.26, uTime * 0.31));
  float dapple = smoothstep(0.55, 0.88, causticA * 0.55 + causticB * 0.45);
  col += shallowCol * dapple * coves * 0.22;

  // View & sun vectors for painterly ripples and horizon Fresnel sky reflection
  vec3 V = normalize(uCameraPos - vWorldPos);
  float n1 = gwNoise(xz * 0.19 + vec2(uTime * 0.52, uTime * 0.18)) - 0.5;
  float n2 = gwNoise(xz * 0.41 + vec2(-uTime * 0.38, uTime * 0.44)) - 0.5;
  vec3 N = normalize(vec3((n1 * 0.14 + n2 * 0.10), 1.0, (n2 * 0.14 - n1 * 0.10)));

  float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.6);
  col = mix(col, uHorizonCol, fresnel * 0.48);

  // Subtle horizontal wave strokes (hand-painted Miyazaki ocean sheen)
  float bandNoise = gwNoise(vec2(xz.x * 0.055 + uTime * 0.42, xz.y * 0.24 - uTime * 0.16));
  float crest = smoothstep(0.68, 0.86, bandNoise) * smoothstep(0.5, 4.0, vDepth);
  col += vec3(0.18, 0.32, 0.36) * crest * (0.28 + 0.35 * fresnel);

  // Sun-path sparkle diamonds across open water
  vec3 H = normalize(normalize(uSunDir) + V);
  float spec = pow(max(dot(N, H), 0.0), 130.0);
  float sparkleMask = smoothstep(0.56, 0.85, gwNoise(xz * 0.72 + vec2(uTime * 1.4, -uTime * 0.9)));
  col += uGlintCol * (spec * 1.15 + spec * sparkleMask * 1.65) * clamp(uGlitter, 0.5, 1.8) * smoothstep(0.3, 2.0, vDepth);

  // Crisp Ghibli shoreline & sea-stack foam bands gently breathing in coves
  float wavePhase = sin(vShore * 22.0 - uTime * 1.6 + gwNoise(xz * 0.09) * 3.5);
  float mainFoam = smoothstep(0.56, 0.88, vShore + wavePhase * 0.08) * smoothstep(0.0, 0.15, vDepth + 0.06);
  float outerSurf = smoothstep(0.28, 0.62, vShore) * smoothstep(0.45, 0.92, wavePhase) * smoothstep(0.1, 2.6, vDepth);
  float foam = clamp(mainFoam + outerSurf * 0.55, 0.0, 1.0);
  col = mix(col, vec3(0.95, 0.98, 0.99), foam * 0.82);

  // Far atmospheric perspective so the open Mediterranean merges luminously into the horizon sky
  float fadeK = smoothstep(fogNear, fogFar * 1.4, vFD);
  float hazeH = hFog.x * exp(-max(vFH - hFog.y, 0.0) / 230.0) * (1.0 - exp(-max(vFD - 400.0, 0.0) / 2500.0));
  col = mix(col, fogColor, clamp(max(fadeK, hazeH), 0.0, 1.0));

  gl_FragColor = vec4(col, 1.0);
}
`

export function makeGhibliWaterMesh(data: ScenicWorldData, light: Light, sunDir: THREE.Vector3, theme: WorldTheme): GhibliWaterHandle {
  // Build shore-conforming coastal sea strip: high resolution near bays/headlands/marinas, fanning smoothly to 16 km horizon
  const xSamples: number[] = []
  let cx = -1500
  while (cx <= 13_400) {
    xSamples.push(cx)
    const inPort = (cx > -450 && cx < 1100) || (cx > 2600 && cx < 3500) || (cx > 5050 && cx < 6100) || (cx > 10600 && cx < 11900)
    cx += inPort ? 16 : 38
  }

  // Z offsets seaward from coastZ(x) - 22 m (buried neatly under land/beaches) to +15,500 m
  const dzBands: number[] = []
  for (let d = -24; d <= 180; d += 12) dzBands.push(d)
  for (let d = 205; d <= 460; d += 26) dzBands.push(d)
  for (let d = 540; d <= 1300; d += 95) dzBands.push(d)
  dzBands.push(1900, 2900, 4600, 7600, 11500, 16000)

  const nx = xSamples.length
  const nz = dzBands.length
  const vCount = nx * nz
  const positions = new Float32Array(vCount * 3)
  const depthAttr = new Float32Array(vCount)
  const shoreAttr = new Float32Array(vCount)

  const marinaFeatures = data.marinas
  for (let ix = 0; ix < nx; ix++) {
    const px = xSamples[ix]
    const cz = data.coastZ(px)
    for (let iz = 0; iz < nz; iz++) {
      const idx = ix * nz + iz
      const dz = dzBands[iz]
      const pz = cz + dz
      positions[idx * 3] = px
      positions[idx * 3 + 1] = 0
      positions[idx * 3 + 2] = pz

      const d = dz <= 0 ? 0.05 : data.waterDepth(px, pz)
      depthAttr[idx] = d

      let shore = dz <= 0 ? 1.0 : Math.exp(-Math.max(0, dz) / 14)
      for (const m of marinaFeatures) {
        for (const [bx, bz] of m.breakwaterPts) {
          const distBw = Math.hypot(px - bx, pz - bz)
          if (distBw < 28) shore = Math.max(shore, Math.exp(-distBw / 11))
        }
      }
      shoreAttr[idx] = shore
    }
  }

  const indices: number[] = []
  for (let ix = 0; ix < nx - 1; ix++) {
    for (let iz = 0; iz < nz - 1; iz++) {
      const a = ix * nz + iz
      const b = (ix + 1) * nz + iz
      const c = ix * nz + (iz + 1)
      const d = (ix + 1) * nz + (iz + 1)
      indices.push(a, c, b, b, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('aDepth', new THREE.BufferAttribute(depthAttr, 1))
  geo.setAttribute('aShore', new THREE.BufferAttribute(shoreAttr, 1))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  geo.computeBoundingSphere()

  const uniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 },
    uSunDir: { value: sunDir.clone().normalize() },
    uCameraPos: { value: new THREE.Vector3() },
    uShallowCol: { value: light.water.shallow.clone() },
    uDeepCol: { value: light.water.deep.clone() },
    uHorizonCol: { value: light.mid.clone().lerp(light.bot, 0.4) },
    uGlintCol: { value: light.glint.clone() },
    uGlitter: { value: light.water.glitter },
    uStyleMode: { value: styleModeOf(theme) },
    fogColor: { value: light.fog.clone() },
    fogNear: { value: 750 },
    fogFar: { value: 18_500 },
    hFog: { value: new THREE.Vector2(light.haze, 40) },
  }

  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms,
    side: THREE.DoubleSide,
  })

  const mesh = new THREE.Mesh(geo, mat)
  mesh.frustumCulled = false
  mesh.renderOrder = -1

  return {
    mesh,
    update(elapsed: number) {
      uniforms.uTime.value = elapsed
    },
    setLight(nextLight: Light, nextSunDir: THREE.Vector3, nextTheme: WorldTheme) {
      ;(uniforms.uSunDir.value as THREE.Vector3).copy(nextSunDir).normalize()
      ;(uniforms.uShallowCol.value as THREE.Color).copy(nextLight.water.shallow)
      ;(uniforms.uDeepCol.value as THREE.Color).copy(nextLight.water.deep)
      ;(uniforms.uHorizonCol.value as THREE.Color).copy(nextLight.mid).lerp(nextLight.bot, 0.4)
      ;(uniforms.uGlintCol.value as THREE.Color).copy(nextLight.glint)
      uniforms.uGlitter.value = nextLight.water.glitter
      uniforms.uStyleMode.value = styleModeOf(nextTheme)
      ;(uniforms.fogColor.value as THREE.Color).copy(nextLight.fog)
      ;(uniforms.hFog.value as THREE.Vector2).set(nextLight.haze, 40)
    },
    dispose() {
      geo.dispose()
      mat.dispose()
    },
  }
}
