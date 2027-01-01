import * as THREE from 'three'
import { expect, it } from 'vitest'
import { CLOUD_SHADOW, makeToon, withCloudShadow } from '@terrae/engine/scene'
import { CloudCoverage, constantCoverage, localCloudShader, packClouds, packedCoverage, stride } from './cloud-coverage'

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

function packedField() {
  const component = () => ({ value: new THREE.Vector4(0, 0, 0, 0) })
  const data = new Uint8Array(128 * 128)
  const texture = new THREE.DataTexture(data, 128, 128, THREE.RedFormat)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  return {
    data, texture,
    sky: {
      csNoise: { value: texture },
      csX: component(), csZ: component(), csXX: component(), csXZ: component(), csZX: component(), csZZ: component(),
      csEmpty: { value: new THREE.Vector4(1, 1, 1, 1) },
    },
  }
}

it('keeps the filtered sky active at partial cover and at the noise tile seam', () => {
  const { sky, data, texture } = packedField()
  const wind = new THREE.Vector2()
  const zone = new THREE.Vector4()
  const sample = () => packedCoverage(zone, 0, 0, sky, wind, .8)
  expect(sample().toArray()).toEqual([0, 0, 191 ** 2, 0])
  data.fill(255)
  expect(sample().toArray()).toEqual([0, 0, 191 ** 2, 1])
  data.fill(155)
  expect(sample().z).toBe(-1)
  data.fill(0)
  // One hot grid point on the negative side of the wrap. Neither
  // the centre nor a neighbouring cell's average bounds that point.
  data[0] = 255
  for (const turn of [-1, 0, 1]) {
    wind.x = (128 * turn - .01) * 340
    expect(sample().z).toBe(-1)
    wind.x -= 155
    expect(sample().z).toBeGreaterThan(0)
    expect(sample().z).toBeLessThan(155 ** 2)
  }
  texture.magFilter = THREE.NearestFilter
  expect(sample().z).toBe(-1)
  expect(packedCoverage(zone, NaN, 0, sky, wind, .8).z).toBe(-1)
  texture.dispose()
})

it('bounds a long tilted shadow in all directions without flattening its penumbra', () => {
  const { sky, texture } = packedField()
  sky.csEmpty.value.x = 0
  sky.csXX.value.x = .8 / 240
  sky.csXZ.value.x = .6 / 240
  sky.csZX.value.x = -.6 / 54
  sky.csZZ.value.x = .8 / 54
  const wind = new THREE.Vector2()
  const zone = new THREE.Vector4()
  let valid = 0, edges = 0, error = 0
  for (let x = -270; x < 280; x += 16) {
    for (let z = -194; z < 195; z += 13) {
      packedCoverage(zone, x, z, sky, wind, .3)
      if (zone.z < 0) {
        edges++
        continue
      }
      valid++
      const r = Math.sqrt(zone.z)
      for (let i = 0; i < 32; i++) {
        const a = i * Math.PI / 16
        const u = x + r * Math.cos(a), v = z + r * Math.sin(a)
        const d = Math.hypot((.8 * u + .6 * v) / 240, (-.6 * u + .8 * v) / 54)
        const expected = 1 - THREE.MathUtils.smoothstep(d, .62, 1)
        error = Math.max(error, Math.abs(zone.w - expected))
      }
    }
  }
  expect(valid).toBeGreaterThan(0)
  expect(edges).toBeGreaterThan(0)
  expect(error).toBe(0)
  texture.dispose()
})

it.each([4, 16])('anchors the projected sky to the terrain while the rider climbs with %i clouds', (n) => {
  const prior = CLOUD_SHADOW.csCount.value
  CLOUD_SHADOW.csCount.value = n
  const cover = new CloudCoverage()
  const trees = withCloudShadow(makeToon()({}))
  try {
    cover.prepare(trees)
    const shader = { ...THREE.ShaderLib.lambert, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms
    trees.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
    expect(shader.fragmentShader).toContain('vCsW - (vFxW.y - rideCloudPlane.z) * rideCloudPlane.xy')
    expect(shader.fragmentShader).toContain('vec2 cp = (onPlane + rideCloudDrift)')
    expect(shader.fragmentShader).toContain('vec2 zoneDelta = onPlane')
    expect(shader.vertexShader).toContain('vCsW = ')
    if (n === 4) {
      expect(shader.fragmentShader).toContain('textureLod(csNoise,')
      expect(shader.fragmentShader).toContain('csDx = vec4(onPlane.x)')
    } else {
      expect(shader.fragmentShader).toContain('vec4 dx = vec4(onPlane.x)')
    }
    const sun = new THREE.Vector3(3, 4, -2).normalize()
    const plane = shader.uniforms.rideCloudPlane.value
    const drift = shader.uniforms.rideCloudDrift.value
    const wind = CLOUD_SHADOW.csDrift.value
    for (const height of [-67, 45, 1220]) {
      cover.update(10, -20, height, sun)
      // A wall at (35, 18, 8) and the ground point along the same ray
      // must always see the same point in the moving noise field.
      expect(35 - (18 - plane.z) * plane.x + drift.x).toBeCloseTo(21.5 + wind.x)
      expect(8 - (18 - plane.z) * plane.y + drift.y).toBeCloseTo(17 + wind.y)
    }
    cover.update(0, 0, 900, new THREE.Vector3(1, 0, 0))
    expect(plane.toArray()).toEqual([0, 0, 0])
    expect(drift.toArray()).toEqual(wind.toArray())
  } finally {
    trees.dispose()
    CLOUD_SHADOW.csCount.value = prior
  }
})
