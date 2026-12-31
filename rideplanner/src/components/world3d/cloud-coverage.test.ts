import * as THREE from 'three'
import { expect, it } from 'vitest'
import { CLOUD_SHADOW, withCloudShadow } from '@terrae/engine/scene'
import { CloudCoverage, constantCoverage, localCloudShader, packClouds, stride } from './cloud-coverage'

it('matches the strongest soft-edged cloud at the centre, overlapping edges and clear sky', () => {
  const turns = Array.from({ length: 16 }, (_, i) => new THREE.Vector2(Math.cos(i * 0.8), Math.sin(i * 0.8)))
  const blobs = turns.map((_, i) => new THREE.Vector4(i * 37, (i % 3) * 23, i === 6 ? 0 : 68 - i, 17 + i * 2))
  const data = new Float32Array(16 * stride)
  const zone = new THREE.Vector4()
  for (const count of [16, 9, 4, 1, 0]) {
    packClouds(data, blobs, turns, count)
    let maxError = 0,
      clear = 0,
      solid = 0,
      edges = 0
    for (let x = -80; x < 660; x += 3) {
      constantCoverage(zone, x, 21, blobs, count)
      for (let z = -67; z < 107; z += 2) {
        let expected = 0,
          nearest = 1
        for (let i = 0; i < 16; i++) {
          const b = blobs[i],
            t = turns[i]
          if (i < count && b.z > 0) {
            const dx = x - b.x,
              dz = z - b.y
            const r = Math.hypot((dx * t.x + dz * t.y) / b.z, (-dx * t.y + dz * t.x) / b.w)
            expected = Math.max(expected, 1 - THREE.MathUtils.smoothstep(r, 0.62, 1))
          }
          const k = (i >> 2) * 28 + (i & 3),
            u = x - data[k],
            v = z - data[k + 4]
          const d =
            (u * data[k + 8] + v * data[k + 12]) ** 2 + (u * data[k + 16] + v * data[k + 20]) ** 2 + data[k + 24]
          nearest = Math.min(nearest, d)
        }
        let actual = 1 - THREE.MathUtils.smoothstep(Math.sqrt(nearest), 0.62, 1)
        if ((z - zone.y) ** 2 <= zone.z) {
          actual = zone.w
          if (actual) solid++
          else clear++
        } else if (actual > 0 && actual < 1) edges++
        maxError = Math.max(maxError, Math.abs(expected - actual))
      }
    }
    expect(maxError).toBeLessThan(0.000002)
    expect(clear).toBeGreaterThan(0)
    if (count === 16) {
      expect(solid).toBeGreaterThan(0)
      expect(edges).toBeGreaterThan(0)
    }
  }
})

it('only rewrites the full cloud loop and updates shared uniforms without recompiling', () => {
  const count = CLOUD_SHADOW.csCount
  const was = count.value
  try {
    count.value = 16
    const cover = new CloudCoverage()
    const compile = () => {
      const material = withCloudShadow(new THREE.MeshLambertMaterial())
      material.userData.paintLand = true
      cover.prepare(material)
      cover.prepare(material)
      const shader = {
        uniforms: {},
        fragmentShader: '#include <lights_fragment_end>',
        vertexShader: '#include <fog_vertex>',
      } as unknown as THREE.WebGLProgramParametersWithUniforms
      material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
      return shader
    }
    const full = compile()
    expect(full.fragmentShader).toContain('nearestCloud')
    expect(full.fragmentShader).toContain('csN(cp)')
    expect(full.fragmentShader).toContain('texture2D(csPaint')
    expect(full.fragmentShader).not.toContain('csBlobs[i]')
    expect(full.uniforms.cloudData.value).toHaveLength(112)
    cover.update(8, -35)
    expect(full.uniforms.rideCloudZone.value.toArray().slice(0, 2)).toEqual([8, -35])
    count.value = 4
    expect(compile().fragmentShader).not.toContain('nearestCloud')
    const legacy = 'float csS = 0.0; vec2 cp = (vCsW + csDrift)'
    expect(localCloudShader(legacy)).toBe(legacy)
  } finally {
    count.value = was
  }
})
