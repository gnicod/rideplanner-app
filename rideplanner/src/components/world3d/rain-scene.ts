// Falling rain for the scenic worlds: short streaks in a box that wraps around the camera (one
// draw call, no textures), like snowfall.ts. Each drop is two vertices sharing a head position so
// the wrap never splits a streak. setIntensity(0) hides it; 0.6 rain, 1 storm.

import * as THREE from 'three'
import { waterTimeScale } from '../../../packages/terrae-cycling/riding'

const BOX = new THREE.Vector3(56, 30, 56)

const VERT = `
uniform vec3 camPos;
uniform vec3 box;
uniform float time;
uniform vec2 wind;
uniform float density;
attribute float aSeed;
attribute float aEnd;
varying float vA;
void main(){
  float fall = 9.0 + 3.5 * aSeed;
  vec3 p = position;
  p.y -= time * fall;
  p.xz += wind * time * 2.4;
  vec3 rel = mod(p - camPos + box * 0.5, box) - box * 0.5;
  vec3 vel = normalize(vec3(wind.x * 2.4, -fall, wind.y * 2.4));
  vec3 wp = camPos + rel - vel * aEnd * (0.6 + 0.45 * aSeed);
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mv;
  float d = -mv.z;
  vA = (1.0 - smoothstep(12.0, 28.0, d)) * smoothstep(0.6, 2.4, d) * step(aSeed, density);
}`

const FRAG = `
uniform float raining;
uniform vec3 tint;
varying float vA;
void main(){
  if (raining < 0.5 || vA < 0.01) discard;
  gl_FragColor = vec4(tint, vA * 0.42);
}`

export interface Rainfall {
  mesh: THREE.LineSegments
  /** 0 dry .. 1 storm */
  setIntensity(k: number): void
  /** Where the wind blows to (world x/z) and how hard (1 = breeze) */
  setWind(toX: number, toZ: number, strength: number): void
  dispose(): void
}

export function makeRainfall(count = 3600): Rainfall {
  const pos = new Float32Array(count * 6)
  const seed = new Float32Array(count * 2)
  const end = new Float32Array(count * 2)
  let s = 98765
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < count; i++) {
    const x = r() * BOX.x
    const y = r() * BOX.y
    const z = r() * BOX.z
    const sd = r()
    for (let k = 0; k < 2; k++) {
      pos[(i * 2 + k) * 3] = x
      pos[(i * 2 + k) * 3 + 1] = y
      pos[(i * 2 + k) * 3 + 2] = z
      seed[i * 2 + k] = sd
      end[i * 2 + k] = k
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
  g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1))
  const m = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    uniforms: {
      camPos: { value: new THREE.Vector3() },
      box: { value: BOX.clone() },
      time: { value: 0 },
      wind: { value: new THREE.Vector2(0.3, 0.2) },
      density: { value: 0 },
      raining: { value: 0 },
      tint: { value: new THREE.Color(0.74, 0.79, 0.86) },
    },
  })
  const mesh = new THREE.LineSegments(g, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 3
  const reduced = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  let last = performance.now()
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    const now = performance.now()
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000))
    last = now
    m.uniforms.time.value = (m.uniforms.time.value + dt * waterTimeScale(reduced)) % 3600
    m.uniforms.camPos.value.copy(camera.position)
  }
  return {
    mesh,
    setIntensity: (k) => {
      const v = Math.min(1, Math.max(0, k))
      m.uniforms.density.value = v
      m.uniforms.raining.value = v > 0.01 ? 1 : 0
      mesh.visible = v > 0.01
    },
    setWind: (toX, toZ, strength) => {
      const l = Math.hypot(toX, toZ) || 1
      const k = Math.min(1.6, Math.max(0.15, strength)) * 0.45
      m.uniforms.wind.value.set((toX / l) * k, (toZ / l) * k)
    },
    dispose: () => {
      g.dispose()
      m.dispose()
    },
  }
}
