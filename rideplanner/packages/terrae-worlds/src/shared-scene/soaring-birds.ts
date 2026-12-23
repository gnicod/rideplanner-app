import * as THREE from 'three'
import { expandRideModel } from './world-model'
import { WIND_UNIFORMS } from '@terrae/engine/scene-kit'
import { birds } from '@terrae/engine/scene-kit'

type Species = keyof typeof birds
type Ground = (x: number, z: number) => number | null
export type FlightSite = { kind: Species; count: number; x: number; y: number; z: number; phase: number }

const GRID = 380
const RADIUS = 350
const TWO_PI = Math.PI * 2

// Sample only when a new part of the landscape comes into view. Avoid
// inferring habitat from missing heights, especially on the edge of a stage.
export function flightSite(ix: number, iz: number, ground: Ground, shoreline: number | null, baseAlt: number): FlightSite | null {
  const seed = Math.imul(ix + 673, 73856093) ^ Math.imul(iz - 243, 19349663)
  const x = ix * GRID + (seed & 63) - 32
  const z = iz * GRID + ((seed >>> 6) & 63) - 32
  let top = -Infinity, low = Infinity
  for (let i = 0; i <= 12; i++) {
    const a = i * TWO_PI / 12
    const radius = i === 12 ? 0 : 66
    const h = ground(x + radius * Math.cos(a), z + radius * Math.sin(a))
    if (h === null || !Number.isFinite(h)) return null
    top = Math.max(top, h)
    low = Math.min(low, h)
  }
  const sea = shoreline !== null && low <= shoreline + 1 && top < shoreline + 68
  const relief = top - low
  // Leave flat inland towns and permanent high ice quiet.
  if (!sea && (top + baseAlt > 4050 || (relief < 24 && top + baseAlt < 960))) return null
  const y = sea ? Math.max(top, shoreline ?? top) + 24 : top + 36
  const phase = ((seed >>> 14) % 1024) * TWO_PI / 1024
  return { kind: sea ? 'gull' : 'raptor', count: sea ? 3 + ((seed >>> 12) & 1) : 1 + Number(phase > 4.7), x, y, z, phase }
}

/** World axes are Y up, nose along local -Z. A coordinated turn banks
 * into the circle by atan(v² / gr). The wings relax on the straightening
 * part of the ellipse. The slower climb and descent change pitch. */
export function glidePose(out: THREE.Object3D, site: FlightSite, index: number, elapsed: number, wind: THREE.Vector2, force: number) {
  const sea = site.kind === 'gull'
  const phase = site.phase + index * (sea ? .31 : 2.2)
  const a = (sea ? 48 : 56) - index * 3
  const b = (sea ? 30 : 49) + index * 1.5
  const w = (sea ? .242 : .207) * (site.phase < Math.PI ? -1 : 1)
  const angle = elapsed * w + phase
  const c = Math.cos(angle), s = Math.sin(angle)
  const lift = elapsed * .18 + phase
  const drift = force * 3.2 * Math.sin(lift)
  const dv = force * .576 * Math.cos(lift)
  const rise = sea ? 2 : 6
  const dx = -a * w * s + wind.x * dv, dz = b * w * c + wind.y * dv
  const dy = rise * .18 * Math.cos(lift)
  const speed = Math.hypot(dx, dz)
  const bank = Math.atan((dx * (-b * w * w * s) + dz * a * w * w * c) / (9.81 * speed))
  out.position.set(site.x + a * c + wind.x * drift, site.y + rise * Math.sin(lift) + index * 1.6,
    site.z + b * s + wind.y * drift)
  out.rotation.set(Math.atan2(dy, speed), Math.atan2(-dx, -dz), -bank, 'YXZ')
}

function flightMesh(kind: Species) {
  const geometry = expandRideModel(kind, birds[kind])
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  const clock = { value: 0 }
  const sea = kind === 'gull'
  const mesh = new THREE.InstancedMesh(geometry, mat, 9 * (sea ? 4 : 2))
  mesh.name = 'soaring-' + kind
  mesh.count = 0
  mesh.visible = false
  mesh.frustumCulled = false
  mesh.userData.lookSkip = true
  const beats = new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count), 1)
  geometry.setAttribute('aBeat', beats)
  mat.customProgramCacheKey = () => 'flight-' + kind
  mat.onBeforeCompile = sh => {
    sh.uniforms.flightClock = clock
    sh.vertexShader = 'uniform float flightClock; attribute float aBeat;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float span = max(0.,abs(position.x) - .18);
        float effort = smoothstep(.44,.9,sin(flightClock * ${sea ? '1.27' : '.66'} + aBeat));
        float angle = effort * .59 * sin(flightClock * ${sea ? '20.5' : '15.7'} + aBeat*3. - span*.88);
        transformed.y += span*sin(angle);
        transformed.x += sign(position.x)*span*(cos(angle)-1.);`)
  }
  return { mesh, beats, clock }
}

/** One bounded set of anchors per sky, independent of streamed props.
 * A site stays world-locked even while the rider changes roads or turns back. */
export function soaringBirds(parent: THREE.Object3D, ground: Ground, shoreline: number | null, baseAlt = 0) {
  const batches = { raptor: flightMesh('raptor'), gull: flightMesh('gull') }
  const all = Object.values(batches)
  for (const { mesh } of all) parent.add(mesh)
  const pose = new THREE.Object3D()
  let elapsed = 0
  let oldX = Infinity, oldZ = Infinity
  const sites = new Map<string, { site: FlightSite; arrival: number }>()
  let visibility = 0
  return {
    update(x: number, z: number, dt: number, fair: boolean) {
      if (dt <= 0) {
        for (const { mesh } of all) mesh.visible = false
        return
      }
      elapsed += dt
      visibility = THREE.MathUtils.clamp(visibility + (fair ? dt * .55 : -dt), 0, 1)
      if (!visibility) {
        for (const { mesh } of all) mesh.visible = false
        return
      }
      const cx = Math.round(x / GRID), cz = Math.round(z / GRID)
      if (cx !== oldX || cz !== oldZ) {
        const keep = new Set<string>()
        for (let i = cx - 1; i <= cx + 1; i++) {
          for (let j = cz - 1; j <= cz + 1; j++) {
            const key = i + ':' + j
            keep.add(key)
            if (sites.has(key)) continue
            const site = flightSite(i, j, ground, shoreline, baseAlt)
            if (site) sites.set(key, { site, arrival: elapsed - dt })
          }
        }
        for (const key of sites.keys()) if (!keep.has(key)) sites.delete(key)
        oldX = cx
        oldZ = cz
      }
      for (const { mesh } of all) mesh.count = 0
      for (const { site, arrival } of sites.values()) {
        const d = Math.hypot(x - site.x, z - site.z)
        if (d >= RADIUS) continue
        const batch = batches[site.kind]
        const scale = Math.min(visibility, (elapsed - arrival) * .55) * (1 - THREE.MathUtils.smoothstep(d, 215, RADIUS))
        for (let i = 0; i < site.count; i++) {
          glidePose(pose, site, i, elapsed, WIND_UNIFORMS.windDir.value, WIND_UNIFORMS.windK.value)
          pose.scale.setScalar(scale * (site.kind === 'gull' ? .85 : 1))
          pose.updateMatrix()
          const k = batch.mesh.count++
          batch.mesh.setMatrixAt(k, pose.matrix)
          batch.beats.setX(k, site.phase + i * 1.73)
        }
      }
      for (const { mesh, clock, beats } of all) {
        mesh.visible = mesh.count > 0
        if (!mesh.visible) continue
        clock.value = elapsed
        beats.needsUpdate = true
        mesh.instanceMatrix.needsUpdate = true
      }
    },
    dispose() {
      for (const { mesh } of all) {
        mesh.removeFromParent()
        mesh.geometry.dispose()
        mesh.material.dispose()
        mesh.dispose()
      }
      sites.clear()
    },
  }
}
