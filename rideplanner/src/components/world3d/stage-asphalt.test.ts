import { expect, it } from 'vitest'
import * as THREE from 'three'
import { roadShading } from '@terrae/engine/scene'
import { aggregateTile, stageAsphalt, stagePaving } from './stage-asphalt'

function compile(material: THREE.Material) {
  const shader = {
    ...THREE.ShaderLib.lambert,
    uniforms: {},
  } as Parameters<THREE.Material['onBeforeCompile']>[0]
  material.onBeforeCompile(shader, null!)
  return shader
}

it('shares a filtered aggregate field across recompiles and retains the other road surfaces', () => {
  const road = roadShading(new THREE.MeshLambertMaterial())
  const original = compile(road)
  const key = road.customProgramCacheKey()
  const tile = stageAsphalt(road)
  const shader = compile(road)
  expect(road.customProgramCacheKey()).not.toBe(key)
  expect(shader.uniforms.rdWet).toBe(original.uniforms.rdWet)
  expect(shader.uniforms.stageGrit.value).toBe(tile)
  expect(compile(road).uniforms.stageGrit.value).toBe(tile)
  const s = shader.fragmentShader
  expect(s.match(/texture2D\(stageGrit,/g)).toHaveLength(2)
  expect(s).not.toContain('rpNoise(w * 23.0)')
  expect(s).toContain('float crack =')
  expect(s.slice(s.indexOf('if (id < 1.5)'))).toBe(original.fragmentShader.slice(original.fragmentShader.indexOf('if (id < 1.5)')))
  expect(tile.generateMipmaps).toBe(true)
  expect(tile.minFilter).toBe(THREE.LinearMipmapLinearFilter)
  expect([tile.wrapS, tile.wrapT]).toEqual([THREE.RepeatWrapping, THREE.RepeatWrapping])
  const again = aggregateTile()
  const a = tile.image.data, b = again.image.data
  if (!(a instanceof Uint8Array && b instanceof Uint8Array)) throw Error('Expected RGBA8 data')
  expect(a.byteLength).toBe(256 * 256 * 4)
  expect(a.every((v, i) => v === b[i])).toBe(true)
  again.dispose()
  tile.dispose()
  road.dispose()
})

it('leaves unpainted roads and unfamiliar shader layouts alone', () => {
  for (const painted of [false, true]) {
    const road = roadShading(new THREE.MeshLambertMaterial(), painted)
    const source = compile(road).fragmentShader.replace('float station = uv.y / ', 'float station = distanceM / ')
    expect(stagePaving(source)).toBe(source)
    road.dispose()
  }
})
