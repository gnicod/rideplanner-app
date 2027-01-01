import { expect, it } from 'vitest'
import * as THREE from 'three'
import { CLOUD_SHADOW, roadShading } from '@terrae/engine/scene'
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
  expect(s).toContain('float flecks = texture2D(stageGrit, w * (7. / 256.))')
  expect(s).not.toContain('rpNoise(w / 28.0)')
  expect(s.match(/texture2D\(stageGrit, uv/g)).toHaveLength(2)
  expect(s).not.toContain('rpNoise(w * 23.0)')
  expect(s).toContain('float crack =')
  const otherSurfaces = (frag: string) => frag.slice(frag.indexOf('if (id < 1.5)'), frag.indexOf('void main()'))
  expect(otherSurfaces(s)).toBe(otherSurfaces(original.fragmentShader))
  expect(s).toContain('vec4 stone = texture2D(stageGrit, vRoadW.xz')
  expect(s).toContain('float gravel = smoothstep(')
  expect(s).toContain('float joint = ')
  const winter = 'if (vRoadUv.z < 0.0 && lifeSeason'
  expect(s.indexOf(winter)).toBeGreaterThan(s.indexOf('float gravel = smoothstep('))
  expect(s.slice(s.indexOf(winter))).toBe(original.fragmentShader.slice(original.fragmentShader.indexOf(winter)))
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

it('shares the road tile and moving cloud cover with the marking strips', () => {
  const road = roadShading(new THREE.MeshLambertMaterial())
  const paint = new THREE.MeshLambertMaterial({ vertexColors: true })
  const tile = stageAsphalt(road, paint)
  const shader = compile(paint)
  expect(paint.customProgramCacheKey()).toContain('/road-paint')
  expect(shader.uniforms.csK).toBe(CLOUD_SHADOW.csK)
  expect(shader.uniforms.stageGrit.value).toBe(compile(road).uniforms.stageGrit.value)
  expect(shader.uniforms.stageGrit.value).toBe(tile)
  expect(shader.vertexShader).toContain('vCsW = ')
  expect(shader.vertexShader).not.toContain('aRoad')
  expect(shader.fragmentShader).toContain('#include <color_fragment>')
  expect(shader.fragmentShader).toContain('diffuseColor.rgb *= coverage;')
  expect(compile(paint).fragmentShader).toBe(shader.fragmentShader)
  tile.dispose()
  paint.dispose()
  road.dispose()
})

it('preserves unfamiliar margin and tone functions without partially rewriting them', () => {
  const road = roadShading(new THREE.MeshLambertMaterial())
  const source = compile(road).fragmentShader
    .replace('rpNoise(w / 28.0)', 'rpNoise(w / 30.0)')
    .replace('diffuseColor.rgb *= bank * (', 'diffuseColor.rgb *= soil * (')
  const s = stagePaving(source)
  expect(s).toContain('rpNoise(w / 30.0)')
  expect(s).toContain('float dust = rpHash(')
  expect(s).not.toContain('vec4 stone = texture2D(stageGrit')
  expect(s).toContain('vec4 wear = texture2D(stageGrit, uv')
  road.dispose()
})
