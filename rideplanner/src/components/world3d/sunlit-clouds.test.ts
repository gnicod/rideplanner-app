import { expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { makeClouds, makeToon } from '@terrae/engine/scene'
import { lightCumulus } from './sunlit-clouds'

it('lights the shared ride sky within the original cloud budget and leaves horizon data intact', () => {
  const clouds = createClouds()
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

function createClouds() {
  const s = Float64Array.from({ length: 41 }, (_, i) => i * 50)
  const flat = new Float64Array(s.length)
  const track = { s, x: s, y: flat, z: flat, n: s.length, total: 2000, routeTotal: 2000, baseAlt: 0, truncated: false }
  return makeClouds(track, makeToon(), 1, false, 'cumulus', true)
}

function makeStageSky() {
  const clouds = createClouds()
  const atlas = new THREE.Texture<HTMLImageElement>()
  let complete: (() => void) | undefined
  vi.stubGlobal('document', {})
  const load = vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation((_url, done) => {
    complete = () => done?.(atlas)
    return atlas
  })
  try {
    const layer = lightCumulus(clouds)
    expect(load).toHaveBeenCalledOnce()
    return { clouds, layer: layer!, material: clouds.material as THREE.MeshLambertMaterial, atlas, ready: complete! }
  } finally {
    load.mockRestore()
    vi.unstubAllGlobals()
  }
}

it('keeps the original cumulus until ready and ignores late completions after leaving a stage', () => {
  const { clouds, material, ready, atlas } = makeStageSky()
  const release = vi.spyOn(atlas, 'dispose')
  expect(clouds.geometry.index!.count).toBe(360)
  expect(material.transparent).toBe(false)
  const fallback = material.customProgramCacheKey()
  material.dispose()
  ready()
  expect(release).toHaveBeenCalledOnce()
  expect(material.customProgramCacheKey()).toBe(fallback)
  expect(clouds.geometry.index!.count).toBe(360)
  clouds.geometry.dispose()
  clouds.dispose()
})

it('draws the banks first without changing the shadow field, visibility or fog when the weather changes', () => {
  const { clouds, layer, material, atlas, ready } = makeStageSky()
  const { aBank } = clouds.geometry.attributes
  ready()
  expect(clouds.geometry.attributes.aBank).toBe(aBank)
  expect(clouds.geometry.index!.count).toBe(12)
  expect(material.transparent).toBe(true)
  expect(material.depthWrite).toBe(false)
  expect(material.depthTest).toBe(true)
  expect(clouds.renderOrder).toBeLessThan(0)
  const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' } as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  expect(shader.uniforms.vapour.value).toBe(atlas)
  expect(shader.vertexShader).toContain('aBank')
  expect(shader.vertexShader).toContain('directionalLights')
  // Reflected projections must have the same silhouette and exchange the
  // left and right illumination channels, even on a change of heading.
  const hull = clouds.geometry.getAttribute('position')
  for (let i = 0; i < hull.count; i++) {
    const mirror = Array.from({ length: hull.count }, (_, j) => j)
      .find(j => hull.getX(j) === -hull.getX(i) && hull.getY(j) === hull.getY(i))
    expect(mirror).toBeDefined()
  }
  expect(shader.vertexShader).toContain('position.x * flip')
  expect(shader.vertexShader).toContain('dot(sun, right) * flip')
  expect(shader.vertexShader).not.toContain('gl_InstanceID')
  expect(shader.fragmentShader.match(/texture2D/g)).toHaveLength(1)
  for (const fair of [true, false, true]) {
    clouds.setFair(fair)
    const banks = clouds.setBanks!({
      dt: .1, rider: { x: 1200, y: 25, z: 30 }, sunAz: .4, sunElDeg: 35, want: 14, size: 1, drift: 0, offX: 0, offZ: 0,
    })
    const { active, instanceMatrix, count } = clouds
    const shadows = active.slice()
    const near = count - banks
    expect(banks).toBeGreaterThan(0)
    expect(near).toBeGreaterThan(0)
    const before = instanceMatrix.array.slice(0, 16 * count)
    const fog = aBank.array.slice(0, count)
    layer(banks)
    expect(clouds.count).toBe(count)
    expect(clouds.active).toEqual(shadows)
    expect(clouds.userData.backdrop.tris).toBe(banks * 4)
    expect(instanceMatrix.array.slice(0, banks * 16)).toEqual(before.slice(near * 16))
    expect(instanceMatrix.array.slice(banks * 16, count * 16)).toEqual(before.slice(0, near * 16))
    expect(aBank.array.slice(0, banks)).toEqual(fog.slice(near))
    expect(aBank.array.slice(banks, count)).toEqual(new Float32Array(near))
  }
  material.dispose()
  clouds.geometry.dispose()
  clouds.dispose()
})
