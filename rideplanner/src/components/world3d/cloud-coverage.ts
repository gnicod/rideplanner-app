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

export class CloudCoverage {
  private readonly packed = { value: new Float32Array(16 * stride) }
  private readonly zone = { value: new THREE.Vector4(0, 0, -1, 0) }
  private readonly tracked = new WeakSet<THREE.Material>()

  constructor() {
    this.update(0, 0)
  }

  update(x: number, z: number) {
    packClouds(this.packed.value, CLOUD_SHADOW.csBlobs.value, CLOUD_SHADOW.csTurn.value, CLOUD_SHADOW.csCount.value)
    constantCoverage(this.zone.value, x, z, CLOUD_SHADOW.csBlobs.value, CLOUD_SHADOW.csCount.value)
  }

  prepare(material: THREE.Material | THREE.Material[]) {
    if (CLOUD_SHADOW.csBlobs.value.length !== 16) return
    if (!(material instanceof THREE.MeshLambertMaterial) || this.tracked.has(material)) return
    this.tracked.add(material)
    const key = material.customProgramCacheKey()
    if (!key.includes('|cs-') || key.includes('|packed4')) return
    const compile = material.onBeforeCompile
    const zone = this.zone,
      packed = this.packed
    material.customProgramCacheKey = () => key + '|local-clouds'
    material.onBeforeCompile = function (sh, renderer) {
      compile.call(this, sh, renderer)
      if (sh.uniforms.csBlobs !== CLOUD_SHADOW.csBlobs) return
      const next = localCloudShader(sh.fragmentShader)
      if (next === sh.fragmentShader) return
      sh.uniforms.rideCloudZone = zone
      sh.uniforms.cloudData = packed
      sh.fragmentShader = next
    }
    material.needsUpdate = true
  }
}
