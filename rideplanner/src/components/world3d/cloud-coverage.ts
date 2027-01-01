import * as THREE from 'three'
import { CLOUD_SHADOW } from '@terrae/engine/scene'

// A tilted ellipse contains its minor-axis circle and is contained by
// its major-axis circle. Within .62 of its normalised radius it casts
// solid shade. One solid shadow wins over every other contributor.
// The guard band accounts for rounding world coordinates on the GPU.
export function constantCoverage(
  result: THREE.Vector4,
  x: number,
  z: number,
  blobs: readonly THREE.Vector4[],
  count: number,
) {
  let clear = Infinity,
    solid = 0
  for (let i = 0; i < Math.min(blobs.length, count); i++) {
    const b = blobs[i]
    if (b.z <= 0) continue
    const dist = Math.hypot(b.x - x, b.y - z)
    clear = Math.min(clear, dist - Math.max(b.z, b.w))
    solid = Math.max(solid, 0.62 * Math.min(b.z, b.w) - dist)
  }
  const radius = Math.max(clear, solid) - 1
  // A negative squared radius forces the exact path, even at the centre.
  return result.set(x, z, radius > 0 ? Math.min(radius, 1e6) ** 2 : -1, solid > 0 ? 1 : 0)
}

// Four ellipses per vector. The CPU prepares each rotation and scale
// once per frame. Only the smallest squared radius needs the square root
// and edge falloff, since the original loop takes the strongest shade.
export const lanes = 4
export const stride = 7
export function packClouds(
  data: Float32Array,
  blobs: readonly THREE.Vector4[],
  turns: readonly THREE.Vector2[],
  count: number,
) {
  for (let i = 0; i < 16; i++) {
    const b = blobs[i],
      t = turns[i]
    const k = (i >> 2) * stride * lanes + (i & 3)
    const active = i < count && b.z > 0 && b.w > 0
    data[k] = b.x
    data[k + 4] = b.y
    data[k + 8] = active ? t.x / b.z : 0
    data[k + 12] = active ? t.y / b.z : 0
    data[k + 16] = active ? -t.y / b.w : 0
    data[k + 20] = active ? t.x / b.w : 0
    data[k + 24] = active ? 0 : 1
  }
}

// Keep procedural cloud cover, pigment and weather-off paths untouched.
// Older engines and the four-lane integrated shader pass through as is.
const shade = Array.from({ length: 4 }, (_, i) => {
  const k = i * stride
  return `{
   vec4 dx = vec4(vCsW.x) - cloudData[${k}];
   vec4 dz = vec4(vCsW.y) - cloudData[${k + 1}];
   vec4 u = dx * cloudData[${k + 2}] + dz * cloudData[${k + 3}];
   vec4 v = dx * cloudData[${k + 4}] + dz * cloudData[${k + 5}];
   nearestCloud = min(nearestCloud, u*u + v*v + cloudData[${k + 6}]);
 }`
}).join('\n')

export function localCloudShader(source: string) {
  const start = source.indexOf('float csS = 0.0;')
  const end = source.indexOf('vec2 cp = (vCsW + csDrift)', start)
  if (start < 0 || end <= start || !source.slice(start, end).includes('if (i >= csCount) break;')) return source
  return (
    'uniform vec4 rideCloudZone;\nuniform vec4 cloudData[28];\n' +
    source.slice(0, start) +
    `
  vec2 zoneDelta = vCsW - rideCloudZone.xy;
  float csS = rideCloudZone.w;
  if (dot(zoneDelta,zoneDelta) > rideCloudZone.z) {
    vec4 nearestCloud = vec4(1.);
    ${shade}
    vec2 pair = min(nearestCloud.xy,nearestCloud.zw);
    csS = 1. - smoothstep(.62,1.,sqrt(min(pair.x,pair.y)));
  }
  ` +
    source.slice(end)
  )
}

// The integrated shader combines four projected ellipses with two
// scales of a 128² filtered noise grid. A disk around the rider is
// constant only when we can also rule out a transition in that grid.
type PackedSky = {
  [K in 'csX' | 'csZ' | 'csXX' | 'csXZ' | 'csZX' | 'csZZ' | 'csEmpty']: THREE.IUniform<THREE.Vector4>
} & { csNoise: THREE.IUniform<THREE.DataTexture> }

function pixel(data: Uint8Array, x: number, z: number) {
  return data[((z & 127) << 7) + (x & 127)] / 255
}

// Cubic coordinate easing is monotone. Between consecutive grid lines,
// the bilinear surface reaches its extrema at the four clipped corners.
// Include every such corner, including across the texture's repeat seam.
function peakNoise(data: Uint8Array, x: number, z: number, radius: number, invert: boolean) {
  let maximum = 0
  for (let v = z - radius; ; v = Math.min(z + radius, Math.floor(v) + 1)) {
    const j = Math.floor(v), b = v - j, t = b * b * (3 - 2 * b)
    for (let u = x - radius; ; u = Math.min(x + radius, Math.floor(u) + 1)) {
      const i = Math.floor(u), a = u - i, s = a * a * (3 - 2 * a)
      const lo = pixel(data, i, j) * (1 - s) + pixel(data, i + 1, j) * s
      const hi = pixel(data, i, j + 1) * (1 - s) + pixel(data, i + 1, j + 1) * s
      const value = lo * (1 - t) + hi * t
      maximum = Math.max(maximum, invert ? 1 - value : value)
      if (u >= x + radius) break
    }
    if (v >= z + radius) break
  }
  return maximum
}

export function packedCoverage(
  result: THREE.Vector4, x: number, z: number, sky: PackedSky,
  drift: THREE.Vector2, cover: number,
) {
  result.set(x, z, -1, 0)
  const noise = sky.csNoise.value
  const grid = noise?.image
  if (!(grid?.data instanceof Uint8Array) || grid.width !== 128 || grid.height !== 128 ||
      grid.data.length !== 128 * 128 || noise.flipY || noise.format !== THREE.RedFormat || noise.type !== THREE.UnsignedByteType ||
      noise.wrapS !== THREE.RepeatWrapping || noise.wrapT !== THREE.RepeatWrapping ||
      noise.minFilter !== THREE.LinearFilter || noise.magFilter !== THREE.LinearFilter ||
      !(Math.max(Math.abs(x), Math.abs(z), Math.abs(drift.x), Math.abs(drift.y)) < 100000)) return result

  let clear = 192, solid = 0
  for (let i = 0; i < 4; i++) {
    if (sky.csEmpty.value.getComponent(i) === 1) continue
    const dx = x - sky.csX.value.getComponent(i), dz = z - sky.csZ.value.getComponent(i)
    const a = sky.csXX.value.getComponent(i), b = sky.csXZ.value.getComponent(i)
    const c = sky.csZX.value.getComponent(i), d = sky.csZZ.value.getComponent(i)
    // The largest singular value bounds the change in normalized
    // distance per metre, even along the narrow axis of a tilted cloud.
    const stretch = (Math.hypot(a + d, b - c) + Math.hypot(a - d, b + c)) * .5
    if (!(stretch > 0) || !Number.isFinite(dx + dz + stretch)) return result
    const distance = Math.hypot(a * dx + b * dz, c * dx + d * dz)
    clear = Math.min(clear, (distance - 1) / stretch)
    solid = Math.max(solid, (.62 - distance) / stretch)
  }
  // The maximum of all contributions is already one inside a solid
  // ellipse. Outside them, bound both octaves with room for filter and
  // coordinate rounding. A partial shadow always takes the original path.
  if (solid > 2) return result.set(x, z, (solid - 1) ** 2, 1)
  const u = (x + drift.x) / 340, v = (z + drift.y) / 340
  // The two noise fields combine with weights summing to one. The
  // maximum of their complements bounds the darkest end of the ramp.
  const edge = 1 - cover * .62
  const dark = edge < .82 && .65 * peakNoise(grid.data, u, v, 0, false)
    + .35 * peakNoise(grid.data, u * 2.3 + 5.2, v * 2.3 + 5.2, 0, false) >= edge + .16
  const limit = dark ? 1 - (edge + .16) : edge
  for (let radius = dark ? 192 : clear; radius >= 5; radius *= .5) {
    const r = radius / 340
    const large = peakNoise(grid.data, u, v, r, dark)
    const small = peakNoise(grid.data, u * 2.3 + 5.2, v * 2.3 + 5.2, r * 2.3, dark)
    if (.65 * large + .35 * small + .02 < limit)
      return result.set(x, z, (radius - 1) ** 2, dark ? 1 : 0)
  }
  return result
}

export function packedCloudShader(source: string) {
  const start = source.indexOf('vec4 csDx = vec4(vCsW.x) - csX;')
  const end = source.indexOf('reflectedLight.directDiffuse *= 1.0 - csK * csS;', start)
  const sample = 'texture2D(csNoise, (floor(p) + f * f * (3.0 - 2.0 * f) + 0.5) / 128.0)'
  if (start < 0 || end <= start || !source.includes(sample) ||
      !source.includes('float csS = 1.0 - smoothstep(0.62, 1.0, sqrt(min(csNear.x, csNear.y)));') ||
      !source.includes('float cn = csN(cp) * 0.65 + csN(cp * 2.3 + 5.2) * 0.35;') ||
      !source.includes('float edge = 1.0 - csCover * 0.62;') ||
      !source.slice(start, end).includes('csS = max(csS, smoothstep(edge, edge + .16, cn));')) return source
  // The noise grid has only level zero. Its reads can occur inside
  // a nonuniform branch without relying on implicit screen derivatives.
  return 'uniform vec4 rideCloudZone;\n' + source.slice(0, start)
    .replace(sample, 'textureLod(csNoise, (floor(p) + f * f * (3.0 - 2.0 * f) + 0.5) / 128.0, 0.0)') + `
  vec2 zoneDelta = vCsW - rideCloudZone.xy;
  float csS = rideCloudZone.w;
  if (dot(zoneDelta,zoneDelta) > rideCloudZone.z) {
    ${source.slice(start, end).replace('float csS =', 'csS =')}
  }
  ` + source.slice(end)
}

// The engine projects each cloud onto a horizontal plane through
// the rider. Follow the same light ray from the actual surface back to
// this plane. Keep vCsW untouched for paint, timber and ground pigments.
function slopeShade(shader: string) {
  const start = shader.indexOf('vec2 zoneDelta = vCsW - rideCloudZone.xy;')
  const end = shader.indexOf('vec2 cp = (vCsW + csDrift) / 340.0;', start)
  if (start < 0 || end < 0 || !shader.includes('varying vec3 vFxW;')) return shader
  return 'uniform vec3 rideCloudPlane;\nuniform vec2 rideCloudDrift;\n' +
    shader.slice(0, start) +
    'vec2 onPlane = vCsW - (vFxW.y - rideCloudPlane.z) * rideCloudPlane.xy;\n  ' +
    shader.slice(start, end).replaceAll('vCsW', 'onPlane') +
    shader.slice(end).replace('(vCsW + csDrift)', '(onPlane + rideCloudDrift)')
}

export class CloudCoverage {
  private readonly plane = { value: new THREE.Vector3() }
  private readonly drift = { value: new THREE.Vector2() }
  private sky?: PackedSky
  private readonly packed = { value: new Float32Array(16 * stride) }
  private readonly zone = { value: new THREE.Vector4(0, 0, -1, 0) }
  private readonly tracked = new WeakSet<THREE.Material>()

  constructor() {
    this.update(0, 0)
  }

  update(x: number, z: number, height = 0, sun?: THREE.Vector3) {
    const plane = this.plane.value
    if (sun && sun.y > .05) plane.set(sun.x / sun.y, sun.z / sun.y, height)
    else plane.set(0, 0, 0)
    // Anchor the procedural layer to a fixed elevation. Riding uphill
    // must not drag the weather over a stationary house.
    const wind = CLOUD_SHADOW.csDrift.value
    this.drift.value.set(wind.x - plane.x * height, wind.y - plane.y * height)
    if (CLOUD_SHADOW.csCount.value === 4) {
      this.zone.value.set(x, z, -1, 0)
      if (this.sky) packedCoverage(this.zone.value, x, z, this.sky, this.drift.value, CLOUD_SHADOW.csCover.value)
      return
    }
    packClouds(this.packed.value, CLOUD_SHADOW.csBlobs.value, CLOUD_SHADOW.csTurn.value, CLOUD_SHADOW.csCount.value)
    constantCoverage(this.zone.value, x, z, CLOUD_SHADOW.csBlobs.value, CLOUD_SHADOW.csCount.value)
  }

  prepare(material: THREE.Material | THREE.Material[]) {
    if (CLOUD_SHADOW.csBlobs.value.length !== 16) return
    if (!(material instanceof THREE.MeshLambertMaterial) || this.tracked.has(material)) return
    this.tracked.add(material)
    const key = material.customProgramCacheKey()
    if (!key.includes('|cs-')) return
    const fast = key.includes('|packed4')
    const compile = material.onBeforeCompile
    material.customProgramCacheKey = () => key + '|local-clouds'
    material.onBeforeCompile = (sh, renderer) => {
      compile.call(material, sh, renderer)
      if (sh.uniforms.csBlobs !== CLOUD_SHADOW.csBlobs) return
      const next = fast ? packedCloudShader(sh.fragmentShader) : localCloudShader(sh.fragmentShader)
      if (next === sh.fragmentShader) return
      const projected = slopeShade(next)
      if (fast) {
        if (projected === next || !sh.uniforms.csNoise || !sh.uniforms.csEmpty) return
        const sky = sh.uniforms as PackedSky
        if (this.sky && this.sky.csX !== sky.csX) return
        this.sky = sky
      } else sh.uniforms.cloudData = this.packed
      if (projected !== next) {
        sh.uniforms.rideCloudPlane = this.plane
        sh.uniforms.rideCloudDrift = this.drift
      }
      sh.uniforms.rideCloudZone = this.zone
      sh.fragmentShader = projected
    }
    material.needsUpdate = true
  }
}
