import { expect, it } from 'vitest'
import * as THREE from 'three'
import { makeClouds, makeToon } from '@terrae/engine/scene'
import { lightCumulus } from './sunlit-clouds'

it('lights the race sky within the original cloud budget and leaves horizon data intact', () => {
  const s = Float64Array.from({ length: 41 }, (_, i) => i * 50)
  const flat = new Float64Array(s.length)
  const track = { s, x: s, y: flat, z: flat, n: s.length, total: 2000, routeTotal: 2000, baseAlt: 0, truncated: false }
  const clouds = makeClouds(track, makeToon(), 1, false, 'cumulus', true)
  const geometry = clouds.geometry
  const { position, aBank } = geometry.attributes
  const material = clouds.material as THREE.MeshLambertMaterial
  const count = clouds.count
  lightCumulus(clouds)
  expect(geometry.index?.count).toBe(position.count)
  expect(geometry.attributes.position.count).toBeLessThan(position.count)
  expect(geometry.boundingBox!.min.y).toBeGreaterThanOrEqual(-0.11)
  const normal = geometry.attributes.normal
  for (let i = 0; i < normal.count; i++) {
    expect(new THREE.Vector3().fromBufferAttribute(normal, i).length()).toBeCloseTo(1)
  }
  expect(clouds.count).toBe(count)
  clouds.setFair(false)
  clouds.setWindow(1200)
  expect(geometry.attributes.aBank).toBe(aBank)
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.lambert.vertexShader,
    fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
  }
  material.onBeforeCompile(shader as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
  expect(shader.fragmentShader).toContain('vec3 dome = normalize(vNormal)')
  const index = geometry.index
  lightCumulus(clouds)
  expect(geometry.index).toBe(index)
  material.dispose()
  geometry.dispose()
  clouds.dispose()
})
