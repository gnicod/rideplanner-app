import * as THREE from 'three'
import { expect, it } from 'vitest'
import { printSupporters, standMaterial } from '../../../packages/terrae-worlds/src/shared-scene/spectator'
import { banks, type Stage } from '../../../packages/terrae-worlds/src/shared-scene/tour-banks'
import { stageAudience } from '../../../packages/terrae-worlds/src/shared-scene/stage-audience'
import { assignProps, placardWords, highHand } from '../../../packages/terrae-worlds/src/shared-scene/tour-handhelds'

it('ties one cowbell to the nearest raised hand on the audible side, clear of the local sign', () => {
  const map = stageAudience(1100, { pass: true, giro: false })
  map.add(52, 1)
  map.add(156, -1)
  const owner = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 8)
  const fans = [
    [52, 1],
    [54, -1],
    [55, 1],
    [57, 1],
    [76, 1],
    [153, 1],
    [159, -1],
    [208, 1],
  ].map(([at, side], index) => ({ owner, index, hand: 1, row: 0, at, side, design: 2 }))
  const { boards, bells } = assignProps(fans, map, [46])
  expect(bells).toEqual([fans[2], fans[6]])
  expect(boards).toContainEqual({ ...fans[1], design: 0 })
  expect(boards).toContain(fans[4])
  expect(new Set([...bells, ...boards].map((v) => v.index)).size).toBe(boards.length + bells.length)
  const flat = stageAudience(1100, { pass: false, giro: true })
  flat.add(88, 1)
  expect(assignProps(fans, flat, []).bells).toEqual([])
  owner.dispose()
})

it('moves the bell and its stereo source together when the preferred verge has no raised hands', () => {
  const map = stageAudience(500, { pass: true, giro: false })
  for (const at of [52, 104, 156, 260]) {
    map.add(at, 1)
    map.add(at, -1)
  }
  const voice = map.at(104).cue
  const side = -map.at(52).cue!.side
  const front = { at: 52.3, side, row: 0 }
  const behind = { at: 156.5, side: -1, row: 1 }
  const distant = map.at(260).cue
  const bells = map.bindBells([
    { at: 52, side: -side, row: 1 }, front, behind, { ...front, at: 104 }, { ...front, at: 271 },
  ])
  expect([...bells]).toEqual([front, behind])
  expect(map.at(52).cue).toEqual({ at: front.at, side, clip: 'clang' })
  expect(map.at(156).cue).toEqual({ at: behind.at, side: -1, clip: 'rattle' })
  expect(map.at(104).cue).toEqual(voice)
  expect(map.at(260).cue).toEqual(distant)
})

it('finds a bell just inside a thinning crowd while leaving room for the audio lead', () => {
  const map = stageAudience(500, { pass: true, giro: false })
  for (const at of [42, 37, 34, 33, 146, 137]) map.add(at, -1)
  const hand = (at: number) => ({ at, side: -1, row: 0 })
  const best = hand(37)
  expect([...map.bindBells([hand(34), hand(33), best, hand(137)])]).toEqual([best])
  expect(map.at(29).cue?.at).toBe(37)
  expect(map.at(156).cue?.at).toBe(146)
})

it('reserves props for raised, outward arms through the waving cycle', () => {
  let seen = 0
  for (let x = -2000; x < 2000; x += 0.79) {
    const z = x * 1.27
    const hand = highHand(x, z)
    if (!hand) continue
    const phase = x * 0.691 + z * 0.123
    const pose = phase * 0.327 + hand * 0.241
    if (pose - Math.floor(pose) >= 0.64 || Math.sin(phase + hand) <= 0.5) throw Error('unfit hand')
    seen++
  }
  expect(seen).toBeGreaterThan(300)
})

it('uses each of the 42 stage slogans and local chants', () => {
  const keys = Object.keys(banks) as Stage[]
  expect(keys).toHaveLength(42)
  for (const key of keys) expect(placardWords(key)[0]).toBe(banks[key][0])
  expect(placardWords('gt-mende')).toContain('ALLEZ!')
  expect(placardWords('gt-zoncolan')).toContain('FORZA!')
  expect(placardWords('gt-koper')).toContain('GREMO!')
  expect(placardWords('gt-carlisle')).toContain('COME ON!')
})

it('borrows the correct two flag panels for the shirt without changing the shadow or other stands', () => {
  const base = new THREE.MeshLambertMaterial()
  const clock = { value: 0 }, motion = { value: 1 }
  const fans = standMaterial(base, false, clock, motion)
  const neighbours = standMaterial(base, false, clock, motion)
  const atlas = new THREE.Texture()
  const sunKey = fans.userData.crowdDepth.customProgramCacheKey()
  let disposals = 0
  atlas.addEventListener('dispose', () => disposals++)
  const compile = (material: THREE.Material) => {
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.lambert.vertexShader,
      fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
    } as THREE.WebGLProgramParametersWithUniforms
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
    return shader
  }
  expect(fans.customProgramCacheKey()).toBe(neighbours.customProgramCacheKey())
  printSupporters(fans, atlas, 5, 2)
  expect(fans.customProgramCacheKey()).not.toBe(neighbours.customProgramCacheKey())
  const shirt = compile(fans)
  expect(shirt.uniforms.jerseySheet.value).toBe(atlas)
  expect(shirt.uniforms.jerseyPanels.value.toArray()).toEqual([0.375, 0.625, 0.625, 0.875])
  expect(shirt.fragmentShader).toContain('textureGrad(jerseySheet')
  expect(compile(neighbours).fragmentShader).not.toContain('jerseySheet')
  expect(fans.userData.crowdDepth.customProgramCacheKey()).toBe(sunKey)
  expect(compile(fans.userData.crowdDepth).uniforms.jerseySheet).toBeUndefined()
  fans.dispose()
  neighbours.dispose()
  expect(disposals).toBe(0)
  atlas.dispose()
})

it.each([true, false])('poses the lit surface and shadow together (clapping %s)', (clap) => {
  const base = new THREE.MeshLambertMaterial()
  const clock = { value: 7.1 }, motion = { value: 1 }
  const rider = { value: new THREE.Vector2(652, -310) }
  const stand = standMaterial(base, clap, clock, motion, rider)
  const compile = (material: THREE.Material, lib: typeof THREE.ShaderLib.lambert) => {
    const shader = {
      uniforms: {},
      vertexShader: lib.vertexShader,
      fragmentShader: lib.fragmentShader,
    } as THREE.WebGLProgramParametersWithUniforms
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
    expect(shader.uniforms.villageTime).toBe(clock)
    expect(shader.uniforms.villageMotion).toBe(motion)
    expect(shader.uniforms.villageRider).toBe(rider)
    expect(shader.vertexShader).toContain('transformed.xz = pivot + turn')
    expect(shader.vertexShader).toContain('attention(villageRider-instanceMatrix[3].xz,phase)')
    expect(shader.vertexShader.match(/#include <begin_vertex>/g)).toHaveLength(1)
    return shader.vertexShader
  }
  const lit = compile(stand, THREE.ShaderLib.lambert)
  const sun = compile(stand.userData.crowdDepth, THREE.ShaderLib.depth)
  const pose = clap ? 'objectNormal.z += dot(objectNormal.xy,clap)' : 'cheer(transformed,side,phase,beats,objectNormal)'
  expect(lit.indexOf(pose)).toBeGreaterThan(lit.indexOf('#include <beginnormal_vertex>'))
  expect(lit.indexOf(pose)).toBeLessThan(lit.indexOf('#include <defaultnormal_vertex>'))
  expect(lit.indexOf(pose)).toBeLessThan(lit.indexOf('#include <project_vertex>'))
  expect(sun).toContain(pose)
  expect(sun).toContain('vec3 objectNormal = vec3(0.)')
  expect(sun).not.toContain('varying vec4 shirt')
  expect(lit.indexOf('transformed.xz = pivot + turn')).toBeGreaterThan(lit.indexOf('if (band==10.)'))
  expect(stand.userData.cheerClock.villageRider).toBe(rider)
  expect(lit).toContain('objectNormal /= vec3(.29,.39,.44)')
  stand.dispose()
  base.dispose()
})
