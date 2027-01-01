import * as THREE from 'three'
import { expect, it } from 'vitest'
import { FX, makeToon, patchFogChunks } from '@terrae/engine/scene'
import { branchTile } from '../../../packages/terrae-worlds/src/shared-scene/branch-tile'
import { canopyMaterial, canopyPair } from '../../../packages/terrae-worlds/src/shared-scene/canopy-light'
import { standMaterial } from '../../../packages/terrae-worlds/src/shared-scene/spectator'
import { StageLighting } from './stage-lighting'

function compile(material: THREE.Material) {
  const sh = { ...THREE.ShaderLib.lambert, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(sh, {} as THREE.WebGLRenderer)
  return sh
}

it('specializes shared race uniforms while preserving poses, print hooks and live theme switches', () => {
  const light = new StageLighting(false)
  const base = makeToon()({})
  const fans = standMaterial(base, false, { value: 0 }, { value: 1 })
  const key = fans.customProgramCacheKey()
  const original = compile(fans)
  expect(original.fragmentShader).toContain('uniform float uStyleMode;')
  expect(original.fragmentShader).toContain('float fxTexMac = .48')
  expect(compile(base).fragmentShader).toContain('vec4 txT0')
  expect(fans.flatShading).toBe(false)
  expect(base.flatShading).toBe(true)
  light.prepare(fans)
  light.prepare(fans)
  expect(fans.customProgramCacheKey()).toBe(key)
  light.setActive(true)
  expect(fans.customProgramCacheKey()).not.toBe(key)
  const active = compile(fans)
  expect(active.vertexShader).toBe(original.vertexShader)
  expect(active.fragmentShader).toMatch(/const float uStyleMode = [0-9]+\.[0-9]+;/)
  expect(active.fragmentShader).not.toContain('uniform float uStyleMode;')
  const version = fans.version
  light.setActive(true)
  expect(fans.version).toBe(version)
  light.setActive(false)
  expect(fans.version).toBe(version + 1)
  expect(fans.customProgramCacheKey()).toBe(key)
  expect(compile(fans).fragmentShader).toBe(original.fragmentShader)
  fans.dispose()
  light.setActive(true)
  expect(fans.version).toBe(version + 1)
  base.dispose()
})

it('leaves independent style controls and depth materials alone', () => {
  const light = new StageLighting(true)
  const surface = new THREE.MeshLambertMaterial()
  let privateStyle = true
  surface.onBeforeCompile = (shader) => {
    shader.uniforms.uStyleMode = privateStyle ? { value: FX.styleMode.value } : FX.styleMode
    shader.uniforms.uFacet = { value: FX.facet.value }
    shader.fragmentShader = 'uniform float uStyleMode; uniform float uFacet;'
  }
  light.prepare(surface)
  expect(compile(surface).fragmentShader).toBe('uniform float uStyleMode; uniform float uFacet;')
  privateStyle = false
  expect(compile(surface).fragmentShader).toContain('uniform float uFacet;')
  const depth = new THREE.MeshLambertMaterial({ colorWrite: false })
  light.prepare(depth)
  expect(depth.version).toBe(0)
  depth.dispose()
  surface.dispose()
})

it('skips only directional shadow reads where the Lambert weight is zero', () => {
  const prior = THREE.ShaderChunk.lights_fragment_begin
  const key = 'receiveShadow ) ? getShadow( directionalShadowMap'
  const gate = 'receiveShadow && dot( geometryNormal, directLight.direction ) > 0.0 ) ? getShadow( directionalShadowMap'
  const light = new StageLighting(true)
  const base = makeToon()({})
  light.prepare(base)
  const shader = compile(base).fragmentShader
  expect(shader).toContain(gate)
  expect(shader.replace(gate, key)).toContain(prior)
  expect(THREE.ShaderChunk.lights_fragment_begin).toBe(prior)
  light.setActive(false)
  expect(compile(base).fragmentShader).toContain('#include <lights_fragment_begin>')
  base.dispose()
})

it('preserves shadow receivers with a custom diffuse response', () => {
  const light = new StageLighting(true)
  const base = makeToon()({})
  const before = base.onBeforeCompile
  base.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_lambert_pars_fragment>',
      THREE.ShaderChunk.lights_lambert_pars_fragment.replace('saturate( dot(', 'saturate( 0.25 + dot('),
    )
  }
  light.prepare(base)
  const shader = compile(base).fragmentShader
  expect(shader).toContain('saturate( 0.25 + dot(')
  expect(shader).toContain('#include <lights_fragment_begin>')
  base.dispose()
})

it('shares wind, pigment and sky between solid and dissolving crowns', () => {
  const tile = branchTile()
  for (const rounded of [true, false]) {
    const { leaves, solidLeaves } = canopyPair(makeToon(), tile, rounded)
    expect(leaves.userData.fullCoverage).toBe(solidLeaves)
    expect(leaves.customProgramCacheKey()).not.toBe(solidLeaves.customProgramCacheKey())
    const solid = compile(solidLeaves)
    const fading = compile(leaves)
    expect(solid.vertexShader).not.toContain('aFade')
    expect(fading.vertexShader).toContain('aFade')
    expect(fading.fragmentShader).toContain('vLodFade')
    expect(solid.fragmentShader).not.toContain('vLodFade')
    for (const key of ['leafMarks', 'windK', 'lifeTime', 'windDir']) {
      expect(solid.uniforms[key].value).toBe(fading.uniforms[key].value)
    }
    for (const sh of [solid, fading]) {
      expect(sh.vertexShader).toContain('instanceColor.rgb,aLeaf')
      expect(sh.fragmentShader.match(/texture2D\(leafMarks,/g)).toHaveLength(rounded ? 3 : 1)
    }
    leaves.dispose()
    solidLeaves.dispose()
  }
  tile.dispose()
})

it('wraps the street foliage around rounded crowns and keeps the single lookup on mountain trees', () => {
  const tile = branchTile()
  const toon = makeToon()
  const slope = canopyMaterial(toon, false, tile)
  const avenue = canopyMaterial(toon, false, tile, true)
  const fade = canopyMaterial(toon, true, tile, true)
  expect(new Set([slope, avenue, fade].map(m => m.customProgramCacheKey())).size).toBe(3)
  const mountain = compile(slope)
  expect(mountain.fragmentShader.match(/texture2D\(leafMarks,/g)).toHaveLength(1)
  for (const surface of [avenue, fade]) {
    const sh = compile(surface)
    expect(sh.uniforms.leafMarks.value).toBe(tile)
    expect(sh.vertexShader).toContain('vBlend = normal * normal')
    expect(sh.fragmentShader.match(/texture2D\(leafMarks,/g)).toHaveLength(3)
    expect(sh.fragmentShader).toContain('tips,vTwig.w')
  }
  for (const surface of [slope, avenue, fade]) surface.dispose()
  tile.dispose()
})

it('uses the moving branch for painterly relief and leaves other texture sources alone', () => {
  const tile = branchTile()
  const toon = makeToon()
  const generic = new THREE.Texture()
  const world = 'vec4 txF0 = texture2D(uTexFoliage,'
  for (const rounded of [true, false]) {
    const { leaves, solidLeaves } = canopyPair(toon, tile, rounded)
    for (const material of [leaves, solidLeaves]) {
      const shader = compile(material).fragmentShader
      const begin = shader.indexOf('if (uStyleMode > 0.5 && uStyleMode < 1.5)')
      const next = shader.indexOf('else if (uStyleMode > 1.5', begin)
      expect(begin).toBeGreaterThan(shader.indexOf('vec4 leafStroke = texture2D(leafMarks,'))
      expect(next).toBeGreaterThan(begin)
      expect(shader.slice(begin, next)).toContain('vec4 txF0 = leafStroke;')
      expect(shader.slice(begin, next)).not.toContain(world)
      expect(shader.slice(next)).toContain(world)
      expect(shader).toContain('float pad = leafStroke.a;')
      expect(shader).toContain('dFdx(txF0.a)')
      material.dispose()
    }
  }
  const ordinary = canopyMaterial(toon, false, generic)
  const plain = compile(ordinary).fragmentShader
  expect(plain).toContain(world)
  expect(plain).not.toContain('vec4 txF0 = leafStroke;')
  ordinary.dispose()
  generic.dispose()
  tile.dispose()
})

it('skips only zero-weight haze, preserving facet fill and the live fog boundary', () => {
  patchFogChunks()
  const original = THREE.ShaderChunk.fog_fragment
  const light = new StageLighting(true)
  const base = makeToon()({})
  light.prepare(base)
  const { fragmentShader: fragment } = compile(base)
  const guard = 'if (vFD > min(fogNear, 400.0)) {\n'
  expect(fragment).toContain(guard)
  expect(fragment).toContain('max(vFD - 400.0, 0.0)')
  expect(fragment.indexOf(guard)).toBeGreaterThan(fragment.indexOf('float ffShade'))
  expect(fragment.replace(guard, '').replace('fogFactor);\n}\n#endif', 'fogFactor);\n#endif')).toContain(original)
  expect(THREE.ShaderChunk.fog_fragment).toBe(original)
  light.setActive(false)
  expect(compile(base).fragmentShader).toContain('#include <fog_fragment>')
  base.dispose()
})

it('keeps the painted midtone and sky bounce when skipping the unused sun band', () => {
  const previous = FX.styleMode.value
  const surface = makeToon()({})
  try {
    FX.styleMode.value = 1
    const light = new StageLighting(true)
    const original = compile(surface).fragmentShader
    light.prepare(surface)
    const active = compile(surface).fragmentShader
    const split = active.indexOf('if (bandMid < 1.0)')
    expect(split).toBeGreaterThan(0)
    expect(active.indexOf('float bounce =')).toBeLessThan(split)
    expect(active.indexOf('vec3 celSh =')).toBeGreaterThan(split)
    expect(active).toContain('col = mix(celMid, celHi, bandHi);')
    expect(active).toContain('col = mix(celSh, celMid, bandMid);')
    light.setActive(false)
    expect(compile(surface).fragmentShader).toBe(original)
  } finally {
    FX.styleMode.value = previous
    surface.dispose()
  }
})

it('preserves both blends when a material has overlapping sun bands', () => {
  const previous = FX.styleMode.value
  const surface = makeToon()({})
  try {
    FX.styleMode.value = 1
    const compilePaint = surface.onBeforeCompile
    surface.onBeforeCompile = function (shader, renderer) {
      compilePaint.call(this, shader, renderer)
      shader.fragmentShader = shader.fragmentShader.replace('0.38, 0.52, fxNdL', '0.04, 0.52, fxNdL')
    }
    new StageLighting(true).prepare(surface)
    const active = compile(surface).fragmentShader
    expect(active).not.toContain('if (bandMid < 1.0)')
    expect(active).toContain('col = mix(col, celHi, bandHi);')
  } finally {
    FX.styleMode.value = previous
    surface.dispose()
  }
})
