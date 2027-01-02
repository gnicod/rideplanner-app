import * as THREE from 'three'
import { expect, it } from 'vitest'
import { paintedBackdrop, ridges, type BackdropLayer } from './painted-backdrop'

const range: BackdropLayer = {
  r: 9400, colour: '#687e98', haze: .21, relief: 'alpine', snow: 1920,
  height: a => ridges(a, 760, 1740, 15, 9),
}

function sample(layers: BackdropLayer[]) {
  const mesh = paintedBackdrop(layers, -285).children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(54, 16 / 9, .1, 32000)
  const { geometry } = mesh
  const p = geometry.attributes.position
  const index = geometry.index!
  function draw(angle: number, tilt = 0) {
    camera.rotation.set(tilt, angle, 0, 'YXZ')
    camera.updateMatrixWorld()
    mesh.onBeforeRender({} as THREE.WebGLRenderer, scene, camera, geometry, mesh.material, null as never)
    const { count } = geometry.drawRange
    const list = index.array.subarray(0, count)
    // Keep each original triangle intact, in the same order as the
    // uncut mesh. A hidden section must never overwrite a later one.
    let last = -1
    for (let i = 0; i < count; i += 3) {
      const first = list[i]
      if (first % 3 || first <= last || list[i + 1] !== first + 1 || list[i + 2] !== first + 2 || first + 2 >= p.count) {
        throw Error('Invalid triangle at ' + i)
      }
      last = first
    }
    // Independent check in world coordinates. Discard a triangle only
    // if all three vertices lie behind a common clipping plane.
    const matrix = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse)
    const { planes } = new THREE.Frustum().setFromProjectionMatrix(matrix)
    const points = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    let at = 0
    for (let i = 0; i < p.count; i += 3) {
      if (list[at] === i) { at += 3; continue }
      for (let j = 0; j < 3; j++) points[j].fromBufferAttribute(p, i + j).applyMatrix4(mesh.matrixWorld)
      if (!planes.some(plane => points.every(v => plane.distanceToPoint(v) < 0))) throw Error('Missing triangle at ' + i)
    }
    return count / p.count
  }
  return { draw, index, camera }
}

it('keeps visible triangles across the rear seam, a camera cut and a helicopter pan', () => {
  const { draw, index, camera } = sample([range, { ...range, r: 17000 }])
  expect(index.array).toBeInstanceOf(Uint16Array)
  expect(draw(Math.PI / 2)).toBeLessThan(.4)
  const version = index.version
  camera.position.set(4512, 0, -8654)
  draw(Math.PI / 2)
  expect(index.version).toBe(version)
  for (const yaw of [-1.6, 2.7, 1.59, -.2, 1.56, 1.6, -1.6]) {
    camera.position.y += 117
    expect(draw(yaw, -.28)).toBeLessThan(.5)
  }
  expect(draw(0, -Math.PI / 2)).toBe(0)
  expect(draw(0)).toBeGreaterThan(0)
})

it('preserves partial island arcs and addresses the full index range of layered granite', () => {
  const granite = { ...range, relief: 'granite' as const }
  const { draw, index, camera } = sample([granite, { ...granite, r: 14200 }, { ...range, arc: [-.14, .2] }])
  expect(index.array).toBeInstanceOf(Uint32Array)
  camera.aspect = .6
  camera.updateProjectionMatrix()
  expect(draw(-Math.PI / 2)).toBeLessThan(.28)
  expect(index.array.some(v => v > 65535)).toBe(true)
  expect(draw(Math.PI / 2)).toBeLessThan(.28)
})
