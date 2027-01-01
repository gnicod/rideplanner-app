import { expect, it } from 'vitest'
import * as THREE from 'three'
import { REGIONAL_GROUND, roadGround } from '../../../packages/terrae-worlds/src/shared-scene/regional-ground'
import { GRAND_TOURS } from '../../ride/grand-tours'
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

it('uses the existing lengthwise wear texture on asphalt without changing the other surfaces', () => {
  const road = roadShading(new THREE.MeshLambertMaterial())
  const original = compile(road).fragmentShader
  const result = stagePaving(original)
  const start = result.indexOf('if (id < 0.5) {')
  const end = result.indexOf('if (id < 1.5)', start)
  const asphalt = result.slice(start, end)
  expect(asphalt).toContain('chip.a + wear.a')
  expect(asphalt).toContain('float rubber = polish *')
  expect(asphalt).toContain('1. - .67 * rubber')
  expect(asphalt.match(/texture2D\(/g)).toHaveLength(2)
  expect(result.slice(end)).not.toContain('rubber')
  expect(result.slice(result.indexOf('vec4 roadWet('), result.indexOf('vec3 roadSurface(')))
    .toBe(original.slice(original.indexOf('vec4 roadWet('), original.indexOf('vec3 roadSurface(')))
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

it('separates sealed patches and narrow splits without branching over screen derivatives', () => {
  const road = roadShading(new THREE.MeshLambertMaterial())
  const original = compile(road).fragmentShader
  const s = stagePaving(original)
  const width = s.indexOf('float edgeWidth = clamp(fwidth(')
  const fill = s.indexOf('if (key >= .77)')
  const cut = s.indexOf('else if (key >= .54 && key < .74)')
  const end = s.indexOf('float burnish = ', cut)
  expect(width).toBeGreaterThan(0)
  expect(fill).toBeGreaterThan(width)
  expect(cut).toBeGreaterThan(fill)
  expect(end).toBeGreaterThan(cut)
  expect(s.slice(fill, cut)).toContain('seal = (')
  expect(s.slice(fill, cut)).toContain('bead = (')
  expect(s.slice(cut, end)).toContain('crack = (')
  expect(s.slice(fill, end)).not.toMatch(/fwidth|dFdx|dFdy|texture|\bstep\(/)
  // A new engine may change either the activation range or the kind
  // of sample in the patch. Preserve the complete original repair then.
  for (const alternate of [
    original.replace('step(.77, key)', 'step(.8, key)'),
    original.replace('float jog = abs(', 'float jog = fwidth('),
  ]) {
    const changed = stagePaving(alternate)
    const panel = (shader: string, marker: string) => {
      const start = shader.indexOf('float station = uv.y')
      const stop = shader.indexOf(marker, start)
      expect(start).toBeGreaterThan(0)
      expect(stop).toBeGreaterThan(start)
      return shader.slice(start, stop).trimEnd()
    }
    // Wheel wear begins just after the unchanged patch and split code.
    expect(panel(changed, 'float burnish = ')).toBe(panel(alternate, 'float grit = '))
  }
  road.dispose()
})

it('shares shoulder colours with all stage and world palettes and leaves unknown sites alone', () => {
  for (const [region, profile] of Object.entries(REGIONAL_GROUND))
    expect(roadGround(region)).toBe(profile.colours)
  const roads = GRAND_TOURS.flatMap(tour => tour.stages)
  expect(roads).toHaveLength(42)
  for (const { style } of roads) expect(roadGround(style.biome)).toBeDefined()
  expect(roadGround('uluru')).toBe(roadGround('outback'))
  expect(roadGround('gardena')).toBe(roadGround('dolomites'))
  expect(roadGround('galibier')).toBe(roadGround('alps'))
  expect(roadGround('massif')).toBe(roadGround('catalunya'))
  expect(roadGround('cingles')).toBe(roadGround('catalunya'))
  expect(roadGround('city')).toBe('city')
  expect(roadGround('toString')).toBeUndefined()
  expect(roadGround()).toBeUndefined()
})

it('varies gravel without adding texture reads or sharing pigments between rides', () => {
  function surface(id?: string) {
    const road = roadShading(new THREE.MeshLambertMaterial())
    const tile = stageAsphalt(road, undefined, roadGround(id))
    const { uniforms, fragmentShader } = compile(road)
    const key = road.customProgramCacheKey()
    const bank = uniforms.stageVerge.value as THREE.Color
    expect(compile(road).uniforms.stageVerge.value).toBe(bank)
    const reads = fragmentShader.match(/texture2D\(stageGrit,/g)?.length
    tile.dispose()
    road.dispose()
    return { key, fragmentShader, bank, reads }
  }
  const ordinary = surface()
  const inland = surface('outback')
  const firs = surface('japan')
  const city = surface('city')
  expect(inland.key).toBe(firs.key)
  expect(inland.bank.r).toBeGreaterThan(inland.bank.g * 2)
  expect(firs.bank.g).toBeGreaterThan(firs.bank.r)
  expect(inland.fragmentShader).toBe(firs.fragmentShader)
  expect(city.key).not.toBe(firs.key)
  expect(city.fragmentShader).toContain('float arris = ')
  expect(city.fragmentShader).not.toContain('float gravel = smoothstep(.08, .37')
  expect(ordinary.key).not.toBe(firs.key)
  expect(ordinary.fragmentShader).toContain('vec3 bank = mix(vec3(')
  expect(firs.fragmentShader).toContain('vec3 bank = mix(stageShoulder, stageVerge, verge)')
  expect(ordinary.reads).toBe(6)
  for (const road of [inland, firs, city]) {
    expect(road.reads).toBe(ordinary.reads)
    expect(road.fragmentShader).toContain('float joint = ')
    expect(road.fragmentShader).toContain('float gutter = ')
    expect(road.fragmentShader).toContain('float rag = rpNoise(')
  }
})

it('beds gravel in local stone and keeps it off the city kerbs', () => {
  for (const [region, { colours }] of Object.entries(REGIONAL_GROUND)) {
    const road = roadShading(new THREE.MeshLambertMaterial())
    const tile = stageAsphalt(road, undefined, roadGround(region))
    const { uniforms, fragmentShader } = compile(road)
    const chips = uniforms.stageChips.value as THREE.Color
    const mineral = new THREE.Color(colours[2]).lerp(new THREE.Color(colours[3]), .62)
    expect(chips.toArray()).toEqual(mineral.multiplyScalar(.81).toArray())
    expect(fragmentShader).toContain('float grass = smoothstep(.19, .54')
    expect(fragmentShader.match(/texture2D\(stageGrit,/g)).toHaveLength(6)
    tile.dispose()
    road.dispose()
  }
  const road = roadShading(new THREE.MeshLambertMaterial())
  const tile = stageAsphalt(road, undefined, roadGround('city'))
  expect(compile(road).fragmentShader).not.toContain('float grass = smoothstep(.19, .54')
  tile.dispose()
  road.dispose()
})
