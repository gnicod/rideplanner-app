import { ShadowBounds } from './shadow-bounds'
import { expect, it, vi } from 'vitest'
import { BoxGeometry, Frustum, InstancedMesh, PerspectiveCamera, Matrix4, MeshBasicMaterial, Scene, Vector3 } from 'three'
import { makeToon } from '@terrae/engine/scene'
import { buildRacers } from './ghost-scene'
import { cullRiderParts } from './rider-visibility'

function view(x: number) {
  return new Frustum().setFromProjectionMatrix(new Matrix4().makeOrthographic(x - 3, x + 3, 5, -5, -8, 8))
}

it('keeps shell expansion inside the bound before applying instance and world transforms', () => {
  const mesh = new InstancedMesh(new BoxGeometry(0, 0, 0), new MeshBasicMaterial(), 2)
  cullRiderParts(mesh)
  mesh.position.x = 5
  mesh.updateMatrixWorld()
  mesh.setMatrixAt(0, new Matrix4().makeTranslation(30, 0, 0))
  mesh.setMatrixAt(1, new Matrix4().makeScale(3, 1, 1).setPosition(-1.975, 0, 0))
  expect(mesh.intersectsFrustum(view(0))).toBe(true)
  mesh.count = 1
  expect(mesh.intersectsFrustum(view(0))).toBe(false)
  expect(mesh.intersectsFrustum(view(35))).toBe(true)
  mesh.count = 0
  expect(mesh.intersectsFrustum(view(35))).toBe(false)
  mesh.geometry.dispose()
  mesh.material.dispose()
  mesh.dispose()
})

it('tests each camera and the sun against the latest poses, even after a cut or a bike swap', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  const s = Float64Array.from({ length: 201 }, (_, i) => i)
  const track = { s, x: s, n: s.length, total: 200, routeTotal: 200, truncated: false, baseAlt: 0,
    z: new Float64Array(s.length), y: new Float64Array(s.length), gradeY: new Float64Array(s.length) }
  const scene = new Scene()
  const rig = buildRacers(scene, track, makeToon(), 60, false, 1)
  const rider = { id: 1, distanceM: 50, speedMs: 8, lane: 0, colour: '#faba44' }
  const front = view(50), back = view(25), sun = view(120)
  try {
    for (const tt of [false, true, false]) {
      rig.setTT(tt)
      for (const x of [50, 120]) {
        rig.update([{ ...rider, distanceM: x }, { ...rider, id: 2, distanceM: x - 25 }], x, .033, false)
        scene.updateMatrixWorld()
        const meshes = scene.children.filter((m): m is InstancedMesh => m instanceof InstancedMesh && m.visible && !!m.count)
        expect(meshes.length).toBeGreaterThan(5)
        for (const part of meshes) {
          expect(part.frustumCulled).toBe(true)
          const count = part.count
          const v = part.instanceMatrix.version
          if (!part.boundingSphere) part.computeBoundingSphere()
          expect(part.intersectsFrustum(view(x)) || part.intersectsFrustum(view(x - 25))).toBe(true)
          if (x === 120) {
            expect(part.intersectsFrustum(front)).toBe(false)
            expect(part.intersectsFrustum(back)).toBe(false)
          } else {
            expect(part.intersectsFrustum(front)).not.toBe(part.intersectsFrustum(back))
            expect(part.intersectsFrustum(sun)).toBe(false)
          }
          expect(part.count).toBe(count)
          expect(part.instanceMatrix.version).toBe(v)
        }
        expect(rig.count()).toBe(2)
      }
    }
  } finally {
    rig.dispose()
    vi.unstubAllGlobals()
  }
})

it('trims different tails for the sun and the camera and restores the entire roster after both', () => {
  const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 5)
  const sun = view(30)
  cullRiderParts(mesh, sun)
  const draw = (shadow: boolean, count: number) => {
    const start = shadow ? mesh.onBeforeShadow : mesh.onBeforeRender
    const end = shadow ? mesh.onAfterShadow : mesh.onAfterRender
    ;(start as () => void)()
    expect(mesh.count).toBe(count)
    ;(end as () => void)()
    expect(mesh.count).toBe(5)
  }
  for (const [i, x] of [0, 10, 0, 30, 50].entries()) mesh.setMatrixAt(i, new Matrix4().makeTranslation(x, 0, 0))
  const original = mesh.instanceMatrix.array.slice()
  expect(mesh.intersectsFrustum(view(0))).toBe(true)
  expect(mesh.intersectsFrustum(sun)).toBe(true)
  draw(true, 4)
  draw(false, 3)
  expect(mesh.intersectsFrustum(view(50))).toBe(true)
  draw(false, 5)
  expect(mesh.intersectsFrustum(view(10))).toBe(true)
  draw(false, 2)
  mesh.frustumCulled = false
  draw(false, 5)
  expect(mesh.instanceMatrix.array).toEqual(original)
  mesh.geometry.dispose()
  mesh.material.dispose()
  mesh.dispose()
})

it('sends riders in sight first after a camera cut and keeps the sun and race order independent', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  const s = Float64Array.from({ length: 201 }, (_, i) => i)
  const track = { s, x: s, n: s.length, total: 200, routeTotal: 200, truncated: false, baseAlt: 0,
    z: new Float64Array(s.length), y: new Float64Array(s.length), gradeY: new Float64Array(s.length) }
  const scene = new Scene()
  const camera = new PerspectiveCamera(52, 1, .1, 200)
  camera.position.set(100, 1, 0)
  const sun = view(86)
  const rig = buildRacers(scene, track, makeToon(), 60, false, 4, undefined, undefined, sun, camera)
  const racers = [85, 115, 87, 117].map((distanceM, id) => ({ id, distanceM, speedMs: 8, lane: 0, colour: '#faba44' }))
  try {
    rig.update(racers, 100, .033, false)
    for (const forward of [true, false]) {
      camera.lookAt(forward ? 150 : 50, 1, 0)
      rig.update(racers, 100, .033, false)
      scene.updateMatrixWorld()
      const lens = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
      const parts = scene.children.filter((m): m is InstancedMesh => m instanceof InstancedMesh && m.visible && m.count === 4)
      expect(parts.length).toBeGreaterThan(5)
      for (const mesh of parts) {
        expect(mesh.intersectsFrustum(lens)).toBe(true)
        expect(mesh.intersectsFrustum(sun)).toBe(true)
        ;(mesh.onBeforeShadow as () => void)()
        expect(mesh.count).toBe(forward ? 4 : 2)
        ;(mesh.onAfterShadow as () => void)()
        ;(mesh.onBeforeRender as () => void)()
        expect(mesh.count).toBe(2)
        ;(mesh.onAfterRender as () => void)()
        expect(mesh.count).toBe(4)
      }
      expect(racers.map(r => r.distanceM)).toEqual([85, 115, 87, 117])
    }
  } finally {
    rig.dispose()
    vi.unstubAllGlobals()
  }
})

it('keeps shadows reaching the road from behind the camera and trims only the hidden end', () => {
  const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 3)
  const camera = new PerspectiveCamera(60, 1, .1, 200)
  const receivers = new ShadowBounds()
  const sun = new Frustum().setFromProjectionMatrix(new Matrix4().makeOrthographic(-40, 40, 40, -40, -50, 50))
  cullRiderParts(mesh, sun, receivers)
  // The second rider lies between the light and a visible receiver at
  // (0, 0, -10). The third rider's shadow travels wide of the camera.
  for (const [i, p] of [[0, 0, -10], [0, 20, 10], [0, -20, 10]].entries())
    mesh.setMatrixAt(i, new Matrix4().makeTranslation(p[0], p[1], p[2]))
  const count = (n: number) => {
    expect(mesh.intersectsFrustum(sun)).toBe(true)
    ;(mesh.onBeforeShadow as () => void)()
    expect(mesh.count).toBe(n)
    ;(mesh.onAfterShadow as () => void)()
    expect(mesh.count).toBe(3)
  }
  count(3)
  const toLight = new Vector3(0, 1, 1).normalize()
  receivers.update(camera, toLight)
  count(2)
  const lens = new Frustum().setFromProjectionMatrix(camera.projectionMatrix)
  expect(mesh.intersectsFrustum(lens)).toBe(true)
  ;(mesh.onBeforeRender as () => void)()
  expect(mesh.count).toBe(1)
  ;(mesh.onAfterRender as () => void)()
  camera.lookAt(0, -20, 10)
  camera.updateMatrixWorld()
  receivers.update(camera, toLight)
  count(3)
  receivers.update(null, toLight)
  count(3)
  mesh.geometry.dispose()
  mesh.material.dispose()
  mesh.dispose()
})
