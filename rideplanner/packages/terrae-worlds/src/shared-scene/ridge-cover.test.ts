import * as THREE from 'three'
import { expect, it } from 'vitest'
import { RidgeCover } from './ridge-cover'
import { clipBatch } from './tour-visibility'

function hillside(sign: number) {
  const pos = []
  const indices = []
  for (let i = 0; i < 145; i++) {
    for (let j = 0; j < 3; j++) {
      const t = sign > 0 ? j : 2 - j
      pos.push(20 + i * 10 + Math.sin(i + j), -20 + t * 65 + Math.sin(i) * 2, sign * (15 + t * 130))
      if (i && j) {
        const a = i * 3 + j
        indices.push(a - 4, a - 3, a - 1, a - 3, a, a - 1)
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(indices)
  const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }))
  const cover = new RidgeCover(ground, 3, sign > 0 ? 0 : 2, sign > 0 ? 2 : 0)
  return { ground, cover }
}

const cameraAtOrigin = () => {
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.3, 125000)
  camera.lookAt(1600, 60, 800)
  camera.updateMatrixWorld()
  return camera
}

it('only skips landforms completely behind the actual terrain triangles', () => {
  for (const sign of [-1, 1]) {
    const { ground, cover } = hillside(sign)
    const camera = cameraAtOrigin()
    const eye = camera.position
    const ray = new THREE.Raycaster()
    const size = new THREE.Vector3(45, 50, 30)
    const dir = new THREE.Vector3()
    let hidden = 0
    for (const offset of [0, 15, 85]) {
      camera.position.x = offset
      camera.updateMatrixWorld()
      cover.begin(camera)
      for (let z = 120; z < 1800; z += 94) {
        for (const y of [-20, 40, 100, 220]) {
          const box = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(1600, y, sign * z), size)
          if (!cover.hides(box)) continue
          hidden++
          for (const x of [box.min.x, box.max.x]) {
            for (const y of [box.min.y, box.max.y]) {
              for (const z of [box.min.z, box.max.z]) {
                dir.set(x, y, z).sub(eye)
                ray.far = dir.length() * 0.6
                ray.set(eye, dir.normalize())
                expect(ray.intersectObject(ground).length).toBeGreaterThan(0)
              }
            }
          }
        }
      }
    }
    expect(hidden).toBeGreaterThan(3)
    ground.geometry.dispose()
    ground.material.dispose()
  }
})

it('keeps partially visible peaks and invalidates cover on every camera change', () => {
  const { ground, cover } = hillside(1)
  const camera = cameraAtOrigin()
  const box = new THREE.Box3(new THREE.Vector3(1570, 40, 790), new THREE.Vector3(1640, 80, 810))
  cover.begin(camera)
  expect(cover.hides(box)).toBe(true)
  expect(cover.hides(box.clone().expandByPoint(new THREE.Vector3(1590, 500, 800)))).toBe(false)
  expect(cover.hides(box.clone().translate(new THREE.Vector3(-1440, 0, -720)))).toBe(false)
  cover.begin(new THREE.OrthographicCamera())
  expect(cover.hides(box)).toBe(false)
  camera.position.y = 250
  camera.updateMatrixWorld()
  cover.begin(camera)
  expect(cover.hides(box)).toBe(false)
  ground.material.wireframe = true
  cover.begin(cameraAtOrigin())
  expect(cover.hides(box)).toBe(false)
  ground.material.dispose()
  ground.geometry.dispose()
})

it('clips a small group of mountains independently and preserves their colours when the camera turns', () => {
  const source = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial(), 3)
  const camera = new THREE.OrthographicCamera(-4, 4, 4, -4, .1, 50)
  const world = new THREE.Matrix4()
  for (let i = 0; i < 3; i++) {
    source.setMatrixAt(i, world.makeTranslation(12 * i, 0, -14))
    source.setColorAt(i, new THREE.Color(i / 2, 0.5, 1))
  }
  const sun = new THREE.Frustum()
  clipBatch(source, sun, undefined, true)
  const view = source.children[0] as THREE.InstancedMesh
  const frustum = new THREE.Frustum()
  for (const i of [1, 0, 2, 1]) {
    camera.position.x = i * 12
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(world.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    expect(view.intersectsFrustum(frustum)).toBe(true)
    expect(view.count).toBe(1)
    expect(view.instanceColor!.getX(0)).toBe(i / 2)
    expect(view.intersectsFrustum(sun)).toBe(false)
    expect(source.count).toBe(3)
  }
  source.geometry.dispose()
  source.material.dispose()
  view.dispose()
  source.dispose()
})


it('retains the original shadow casters and bypasses ridge cover on transformed props', () => {
  const { ground, cover } = hillside(1)
  const camera = cameraAtOrigin()
  const view = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  )
  const shadow = view.clone()
  const source = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial(), 2)
  source.userData.caster = true
  for (let i = 0; i < 2; i++) {
    source.setMatrixAt(i, new THREE.Matrix4().makeTranslation(1600, 60 + i, 800))
    source.setColorAt(i, new THREE.Color(1, 0, 0))
  }
  clipBatch(source, shadow, undefined, true, cover)
  const [colour, depth] = source.children as THREE.InstancedMesh[]
  cover.begin(camera)
  expect(colour.intersectsFrustum(view)).toBe(false)
  expect(depth.intersectsFrustum(shadow)).toBe(true)
  expect(depth.count).toBe(2)
  source.position.y = 1
  source.updateMatrixWorld()
  expect(colour.intersectsFrustum(view)).toBe(true)
  expect(colour.count).toBe(2)
  for (const mesh of [source, colour, depth]) mesh.dispose()
  source.geometry.dispose()
  source.material.dispose()
  ground.geometry.dispose()
  ground.material.dispose()
})
