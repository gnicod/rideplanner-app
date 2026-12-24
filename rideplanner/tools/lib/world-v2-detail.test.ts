import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { setEngineDebug } from '@terrae/engine/core'
import { DETAIL_LEVELS, GEOMETRY, rockCapFor } from '@terrae/engine/tooling/shared/detail'
import { hillsideCards } from '@terrae/engine/tooling/v2-scene/hillside'
import { kitDensityOf } from '@terrae/engine/tooling/v2/verge-kit'
import { STRIPS_FROM_DENSITY } from '@terrae/engine/tooling/v2-scene/cell-epic'
import { POOL_CROWN_DEPTH, POOL_WALL_DEPTH, POOL_WALL_M } from '@terrae/engine/tooling/v2-scene/contact-ao'
import { paintedRelief } from '@terrae/engine/tooling/v2-scene/painted-relief'
import { shadeTerrain } from '@terrae/engine/tooling/v2-scene/terrain-look'
import { roadShading } from '@terrae/engine/tooling/shared-scene/road-material'
import { createRoadMaterial } from '@terrae/engine/tooling/v2-scene/cell-road-mesh'
import { farWindows } from '@terrae/engine/tooling/v2-scene/far-windows'
import { villageSurface } from '@terrae/engine/tooling/v2-scene/village-surface'
import { crownLight } from '@terrae/engine/tooling/v2-scene/tree-light'
import { waterV2Sources } from '@terrae/engine/tooling/v2-scene/water-v2'
import { patchPaintedSky } from '@terrae/engine/tooling/v2-scene/painted-sky'
import { softCloudy } from '@terrae/engine/tooling/v2-scene/gouache-air'
import { COMBINE_FRAG } from '@terrae/engine/tooling/shared-scene/post'
import { withWorldThemeFrag } from '@terrae/engine/tooling/shared-scene/world-theme-shader'

function runCompile(m: THREE.Material, extra: { vertex?: string; fragment?: string } = {}) {
  const sh = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: [
      '#include <begin_vertex>',
      '#include <project_vertex>',
      '#include <fog_vertex>',
      extra.vertex ?? '',
    ].join('\n'),
    fragmentShader: [
      'void main() {',
      '#include <color_fragment>',
      '#include <lights_lambert_pars_fragment>',
      '#include <lights_lambert_fragment>',
      '#include <lights_fragment_end>',
      '#include <normal_fragment_maps>',
      '#include <emissivemap_fragment>',
      '#include <fog_fragment>',
      '#include <dithering_fragment>',
      extra.fragment ?? '',
      '}',
    ].join('\n'),
  }
  m.onBeforeCompile(sh as never, {} as never)
  return sh
}

describe('World v2 low-spec detail rules', () => {
  it('enables rocks, higher anisotropy, wider medium shadows, hillside cards, verge kit and strips', () => {
    expect(GEOMETRY.low.rocks).toBe(true)
    expect(GEOMETRY.medium.rocks).toBe(true)
    expect(rockCapFor(GEOMETRY.low)).toBe(18)
    expect(rockCapFor(GEOMETRY.medium)).toBe(32)
    expect(rockCapFor(GEOMETRY.high)).toBe(48)
    expect(rockCapFor(GEOMETRY.ultra)).toBe(48)
    expect(rockCapFor(GEOMETRY.epic)).toBe(160)
    expect(rockCapFor({ rocks: false, strata: false })).toBe(0)

    expect(DETAIL_LEVELS.low.anisotropy).toBe(2)
    expect(DETAIL_LEVELS.medium.anisotropy).toBe(4)
    expect(DETAIL_LEVELS.medium.shadowReachM).toBe(64)

    expect(hillsideCards(GEOMETRY.low.treeDensity)).toBe(140)
    expect(hillsideCards(GEOMETRY.medium.treeDensity)).toBe(240)
    expect(hillsideCards(GEOMETRY.high.treeDensity)).toBe(414)

    expect(kitDensityOf(GEOMETRY.low.flowerDensity)).toBe(0.72)
    expect(kitDensityOf(GEOMETRY.medium.flowerDensity)).toBe(0.85)
    expect(kitDensityOf(GEOMETRY.high.flowerDensity)).toBe(1)

    expect(STRIPS_FROM_DENSITY).toBe(1.0)
  })

  it('deepens baked contact AO for grounded trees and houses', () => {
    expect(POOL_WALL_M).toBe(4.0)
    expect(POOL_CROWN_DEPTH).toEqual({ tall: 0.56, low: 0.38 })
    expect(POOL_WALL_DEPTH).toBe(0.46)
  })
})

describe('World v2 shader patches', () => {
  it('adds low-altitude cliffs, strata, crag fissures, micro-detail and derivative relief bump in paintedRelief', () => {
    const m = paintedRelief(new THREE.MeshLambertMaterial({ vertexColors: true }))
    expect(m.customProgramCacheKey()).toContain('|painted-relief5')
    const sh = runCompile(m)
    expect(sh.fragmentShader).toContain('vec2 relGrad = vec2(0.0);')
    expect(sh.fragmentShader).toContain('float cliff = smoothstep(.11,.28,vRelief.w);')
    expect(sh.fragmentShader).toContain('localStone')
    expect(sh.fragmentShader).toContain('float bedding =')
    expect(sh.fragmentShader).toContain('float sward =')
    expect(sh.fragmentShader).toContain('float talus =')
    expect(sh.fragmentShader).toContain('strata')
    expect(sh.fragmentShader).toContain('crag')
    expect(sh.fragmentShader).toContain('microVar')
    expect(sh.fragmentShader).toContain('smoothstep(.18, 1.35, footprint)')
    expect(sh.fragmentShader).toContain('distanceAir')
    expect(sh.fragmentShader).toContain('prDet')
    expect(sh.fragmentShader).toContain('relT * relGrad.x + relB * relGrad.y')
    m.dispose()
  })

  it('enables mown verge crease under paintedRelief in shadeTerrain', () => {
    setEngineDebug({ paintedRelief: true })
    try {
      const m = shadeTerrain(new THREE.MeshLambertMaterial({ vertexColors: true }), false, false)
      expect(m.customProgramCacheKey()).toContain('c')
      const sh = runCompile(m)
      expect(sh.fragmentShader).toContain('gcr')
      m.dispose()
    } finally {
      setEngineDebug(null)
    }
  })

  it('keeps roadShading and createRoadMaterial anchors intact with asphalt micro-bump and smooth wear', () => {
    setEngineDebug({ road2Off: false })
    const m = createRoadMaterial()
    const sh = runCompile(m)
    expect(sh.fragmentShader).toContain('chipFade')
    expect(sh.fragmentShader).toContain('float trackDist =')
    expect(sh.fragmentShader).toContain('rpNoise(w * 11.0)')
    expect(sh.fragmentShader).toContain('rpNoise(vRoadW.xz * 0.9)')
    expect(sh.fragmentShader).toContain('vec3(.30,.39,.19)')
    expect(sh.fragmentShader).toContain('float rWheelS')
    expect(sh.fragmentShader).toContain('1.71 + dashAA')
    expect(sh.fragmentShader).toContain('exp(-rWheelD * rWheelD)')
    m.dispose()

    const plain = roadShading(new THREE.MeshLambertMaterial({ vertexColors: true }), true)
    const psh = runCompile(plain)
    expect(psh.fragmentShader).toContain('chipNear')
    plain.dispose()
  })

  it('patches farWindows facade with plinth shading, glazed sky reflections, mullions and night spill intact', () => {
    setEngineDebug({ farWinOff: false, nightOff: false })
    const m = farWindows(new THREE.MeshLambertMaterial({ vertexColors: true }), true)
    const sh = runCompile(m)
    expect(sh.fragmentShader).toContain('fwSpill')
    expect(sh.fragmentShader).toContain('smoothstep(0.0, 0.85, vWin.y)')
    expect(sh.fragmentShader).toContain('fcGlassCol')
    expect(sh.fragmentShader).toContain('fcMullion')
    m.dispose()
  })

  it('extends villageSurface masonry distance with roof-tile ribs, variation and derivative bump', () => {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true })
    villageSurface(m)
    const sh = runCompile(m)
    expect(sh.vertexShader).toContain('smoothstep(75.0, 220.0, -mvPosition.z)')
    expect(sh.fragmentShader).toContain('roofTint')
    expect(sh.fragmentShader).toContain('roofRib')
    expect(sh.fragmentShader).toContain('arDet')
    m.dispose()
  })

  it('adds dappled foliage and boosted backlit translucency in crownLight', () => {
    const m = crownLight(new THREE.MeshLambertMaterial({ vertexColors: true }), 'tree')
    expect(m.customProgramCacheKey()).toContain('-crown2treet')
    const sh = runCompile(m)
    expect(sh.fragmentShader).toContain('cwLeaf')
    expect(sh.fragmentShader).toContain('cwBack')
    expect(sh.fragmentShader).toContain('cwSunL')
    m.dispose()
  })

  it('builds waterV2Sources cleanly with multi-octave ripples, coast reflections and sun diamonds', () => {
    const { vertex, fragment } = waterV2Sources()
    expect(vertex).toContain('vRefl = wRefl;')
    expect(fragment).toContain('sunPath = pow(max(dot(R, L), 0.0), 36.0)')
    expect(fragment).toContain('close * 0.38')
    expect(fragment).toContain('n4 = mix(0.5, n4, fineWave)')
    expect(fragment.indexOf('vec3 waterBase = col')).toBeGreaterThan(0)
    expect(fragment.indexOf('vec3 sheen = col - waterBase')).toBeGreaterThan(fragment.indexOf('col += sunColor * glint'))
    expect(fragment.indexOf('col = mix(col, foamColor, shoreAmt)')).toBeGreaterThan(fragment.indexOf('vec3 sheen = col - waterBase'))
    expect(fragment).toContain('coastBand')
    expect(fragment).toContain('pow(max(dot(R, L), 0.0), 190.0)')
    expect(fragment).toContain('frothy')
  })

  it('adds procedural cirrus wisps in patchPaintedSky and billowing rim-lit clouds in softCloudy', () => {
    const skyMat = new THREE.ShaderMaterial({
      uniforms: {},
      fragmentShader: 'void main(){ vec3 c=vec3(0.0); vec3 d=vec3(0.0,1.0,0.0); vec3 sunDir=vec3(0.0,1.0,0.0); vec3 sunCol=vec3(1.0); vec3 top=vec3(0.0); vec3 bot=vec3(0.0); vec2 ramp=vec2(0.0,1.0); float h=0.0; float s=0.0; gl_FragColor=vec4(c,1.0); }',
    })
    patchPaintedSky(skyMat)
    expect(skyMat.fragmentShader).toContain('sdCirrus')
    expect(skyMat.fragmentShader).toContain('sdNoise')
    skyMat.dispose()

    const cloudMat = softCloudy(new THREE.MeshLambertMaterial())
    const csh = runCompile(cloudMat)
    expect(csh.fragmentShader).toContain('cdPuff')
    expect(csh.fragmentShader).toContain('0.78')
    cloudMat.dispose()
  })

  it('patches COMBINE_FRAG with low-spec crease AO, clarity, vibrance and sun-directional aerial haze for mode 6', () => {
    const frag = withWorldThemeFrag(COMBINE_FRAG)
    expect(frag).toContain('aoOcc')
    expect(frag).toContain('clAvg')
    expect(frag).toContain('gVib')
    expect(frag).toContain('smoothstep(vec3(0.0), vec3(1.0), ground)')
    expect(frag).toContain('max(dist - 90.0, 0.0)')
    expect(frag).toContain('sunScatter')
    expect(frag).toContain('farAirTint')
    expect(frag).toContain('daySun')
  })
})
