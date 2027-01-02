import * as THREE from 'three'
import { expect, it } from 'vitest'
import { backSlopeDepth, paintHillsides, shadeValleys } from './hillside-paint'

function terrain(id: string) {
  const land = new THREE.MeshLambertMaterial()
  paintHillsides(land, id)
  const shader = {
    ...THREE.ShaderLib.lambert,
    uniforms: {},
    fragmentShader: THREE.ShaderLib.lambert.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n// seasonal snow'),
  } as Parameters<typeof land.onBeforeCompile>[0]
  land.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  return shader
}

it.each(['alps', 'pyrenees', 'dolomites', 'norway'])('paints %s outcrops in terrain space before seasonal snow', (id) => {
  const { fragmentShader, vertexShader } = terrain(id)
  expect(vertexShader).toContain('vField=vec4(position,1.-normal.y)')
  expect(vertexShader).toContain('color.g-max(color.r,color.b)')
  expect(vertexShader).toContain('vField.w *= 1.-.94*pasture*shelf')
  expect(fragmentShader).not.toContain('pasture*shelf')
  expect(fragmentShader.match(/texture2D\(fieldMarks,/g)).toHaveLength(3)
  expect(fragmentShader).toContain('float cleft')
  expect(fragmentShader).toContain('float grass')
  expect(fragmentShader).toContain('ribs*(tuft.a-.35)')
  expect(fragmentShader).toContain('turf *= meadow')
  expect(fragmentShader.indexOf('turf *= meadow')).toBeLessThan(fragmentShader.indexOf('// seasonal snow'))
})

it('leaves moorland and unknown profiles alone', () => {
  expect(terrain('scotland').vertexShader).not.toContain('pasture*shelf')
  expect(terrain('scotland').fragmentShader).not.toContain('float cleft')
  expect(terrain('unknown').fragmentShader).not.toContain('fieldMarks')
})

it('resolves overlapping hills only in low reverse views, sharing the current clipped ribbon', () => {
  const ground = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }))
  ground.renderOrder = .125
  const release = backSlopeDepth(ground)
  const depth = ground.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  const camera = new THREE.PerspectiveCamera()
  function visible(x: number, y: number) {
    camera.lookAt(x, y, 0)
    camera.updateMatrixWorld()
    const projection = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    return depth.intersectsFrustum(new THREE.Frustum().setFromProjectionMatrix(projection))
  }
  expect(depth.geometry).toBe(ground.geometry)
  expect(depth.material).toMatchObject({ colorWrite: false, depthWrite: true, side: THREE.DoubleSide })
  expect(depth.castShadow).toBe(false)
  expect(depth.renderOrder).toBeLessThan(ground.renderOrder)
  expect(visible(-1, -.14)).toBe(true)
  expect(visible(-1, -1)).toBe(false)
  expect(visible(1, -.08)).toBe(false)
  ground.material.visible = false
  expect(visible(-1, 0)).toBe(false)
  ground.material.visible = true
  ground.geometry.setDrawRange(123, 0)
  expect(visible(-1, 0)).toBe(false)
  ground.geometry.setDrawRange(30, 78)
  expect(visible(-1, 0)).toBe(true)
  let released = 0
  depth.material.addEventListener('dispose', () => released++)
  ground.geometry.addEventListener('dispose', () => { throw Error('shared geometry belongs to the terrain') })
  release()
  expect(released).toBe(1)
  expect(ground.children).toHaveLength(0)
})

it('shades recessed slopes once and keeps flat banks, exposed ridges and the road intact', () => {
  const offsets = [-44, -12, -5, 0, 5, 12, 44]
  const vertices = offsets.length * 7
  const positions = new Float64Array(vertices * 3)
  const colours = new Float32Array(vertices * 3).fill(1)
  const grass: [number, number][] = []
  for (let k = 0; k < vertices; k++) {
    const z = offsets[k % offsets.length]
    positions.set([Math.floor(k / offsets.length) * 5, z * .5, z], k * 3)
    if (k % 2 === 0) grass.push([k, .8])
  }
  shadeValleys(positions, colours, offsets, grass)
  expect(colours.every(c => c === 1)).toBe(true)
  const bank = 3 * offsets.length + 1
  const road = bank + 2, crest = bank + 4
  positions[bank * 3 + 1] -= 8
  positions[road * 3 + 1] -= 8
  positions[crest * 3 + 1] += 8
  shadeValleys(positions, colours, offsets, grass)
  const factor = colours[bank * 3]
  expect(factor).toBeLessThan(.9)
  expect(factor).toBeGreaterThanOrEqual(.66)
  expect(grass.find(([k]) => k === bank)![1]).toBeCloseTo(.8 * factor)
  expect(colours[road * 3]).toBe(1)
  expect(colours[crest * 3]).toBe(1)
})

it('picks up a broad valley beyond the near samples without double shading the floor', () => {
  const offsets = [-180, -80, -40, -20, -8, 0, 8, 20, 40, 80, 180]
  const vertices = offsets.length * 25
  const positions = new Float64Array(vertices * 3)
  const colours = new Float32Array(vertices * 3).fill(1)
  const floor = 12 * offsets.length + 2
  const crest = floor + 6
  const grass: [number, number][] = [[floor, .85]]
  for (let k = 0; k < vertices; k++) {
    const z = offsets[k % offsets.length]
    const x = (Math.floor(k / offsets.length) - 12) * 5
    const rise = Math.max(0, Math.abs(x) - 20)
    positions.set([x, rise + (k === crest ? 10 : 0), z], k * 3)
  }
  shadeValleys(positions, colours, offsets, grass)
  const shade = colours[floor * 3]
  expect(shade).toBeCloseTo(1 - .34 * .26 * 80 / Math.hypot(60, 40))
  expect(grass[0][1]).toBeCloseTo(.85 * shade)
  expect(colours[crest * 3]).toBe(1)
  expect(colours[(floor + 3) * 3]).toBe(1)
})
