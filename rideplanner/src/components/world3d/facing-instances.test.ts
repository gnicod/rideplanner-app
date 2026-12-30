import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { dirtyInstances } from '../../../packages/terrae-worlds/instance-updates'
import { useFacingInstances } from './facing-instances'
import { SceneryDraws } from './scenery-draws'

function stands(indexed = true) {
  const shadow = new THREE.Frustum(),
    view = new THREE.Frustum()
  const queue = new SceneryDraws(shadow)
  const box = new THREE.BoxGeometry()
  const g = indexed ? box : box.toNonIndexed()
  g.clearGroups()
  const joints = new Float32Array(g.attributes.position.count)
  joints[0] = -1
  g.setAttribute('aPart', new THREE.BufferAttribute(joints, 1))
  const material = new THREE.MeshLambertMaterial()
  material.userData.rigidParts = true
  const stand = new THREE.InstancedMesh(g, material, 192)
  stand.userData.sharedScenery = true
  stand.receiveShadow = stand.castShadow = true
  stand.intersectsFrustum = () => true
  stand.matrixWorld.makeRotationY(0.35).setPosition(40, 4, -15)
  for (let i = 0; i < stand.count; i++) {
    const pose = new THREE.Matrix4()
      .makeRotationY(i * 0.41)
      .multiply(new THREE.Matrix4().makeRotationZ(0.11 * Math.sin(i)))
      .scale(new THREE.Vector3(0.5, 1.3, 1))
    stand.setMatrixAt(i, pose.setPosition((i % 16) - 8, 0, (i >> 4) - 6))
    stand.setColorAt(i, new THREE.Color(i, 0, 0))
  }
  queue.track(stand)
  const camera = new THREE.PerspectiveCamera()
  function project(lens: THREE.Camera = camera) {
    queue.begin(lens)
    expect(stand.intersectsFrustum(shadow)).toBe(true)
    expect(stand.intersectsFrustum(view)).toBe(false)
    const page = queue.children[0] as THREE.InstancedMesh
    const original = page.intersectsFrustum(view)
    const parts = page.children.filter((o) => o.visible) as THREE.InstancedMesh[]
    queue.end()
    return { original, page, parts }
  }
  return { stand, queue, project, camera }
}

describe('Crowd rendering', () => {
  it.each([true, false])(
    'keeps every spectator, animated face and camera-facing triangle across cuts (indexed %s)',
    (indexed) => {
      const { stand, queue, project, camera } = stands(indexed)
      const {
        index,
        attributes: { position, aPart },
      } = stand.geometry
      const src = index?.array ?? Array.from({ length: position.count }, (_, i) => i)
      for (const eye of [
        [18, 2, 21],
        [-16, 1, -17],
        [0, 2, 1],
      ]) {
        camera.position.set(eye[0], eye[1], eye[2]).applyMatrix4(stand.matrixWorld)
        camera.updateMatrixWorld()
        const { original, parts } = project()
        expect(original).toBe(false)
        let saved = 0
        const seen = new Set<number>()
        for (const mesh of parts) {
          expect(mesh.receiveShadow).toBe(true)
          expect(mesh.castShadow).toBe(false)
          expect(mesh.matrixWorld.equals(stand.matrixWorld)).toBe(true)
          const indices = mesh.geometry.index?.array ?? src
          const triangles = new Set<string>()
          for (let i = 0; i < indices.length; i += 3) triangles.add(indices.slice(i, i + 3).join())
          saved += mesh.count * (src.length - indices.length)
          for (let i = 0; i < mesh.count; i++) {
            const id = mesh.instanceColor!.getX(i)
            seen.add(id)
            const pose = new THREE.Matrix4()
            stand.getMatrixAt(id, pose)
            const copy = new THREE.Matrix4()
            mesh.getMatrixAt(i, copy)
            expect(copy.equals(pose)).toBe(true)
            const local = camera.position.clone().applyMatrix4(pose.premultiply(stand.matrixWorld).invert())
            for (let j = 0; j < src.length; j += 3) {
              const face = src.slice(j, j + 3)
              if (triangles.has(face.join())) continue
              const [a, b, c] = Array.from(face, (k) => new THREE.Vector3().fromBufferAttribute(position, k))
              expect(Array.from(face, (k) => aPart.getX(k))).not.toContain(-1)
              expect(b.sub(a).cross(c.sub(a)).dot(local.clone().sub(a))).toBeLessThan(0)
            }
          }
        }
        expect(seen.size).toBe(stand.count)
        expect(saved).toBeGreaterThan(0)
      }
      queue.dispose()
    },
  )

  it('only changes buffers when needed, including a repaint and a pose change', () => {
    const { stand, queue, project, camera } = stands()
    camera.position.set(100, 5, 100)
    camera.updateMatrixWorld()
    const { parts } = project()
    const versions = parts.map((p) => [p.instanceMatrix.version, p.instanceColor!.version])
    expect(project().parts.map((p) => [p.instanceMatrix.version, p.instanceColor!.version])).toEqual(versions)
    stand.setColorAt(0, new THREE.Color(0, 1, 1))
    stand.instanceColor!.needsUpdate = true
    stand.setMatrixAt(0, new THREE.Matrix4().makeTranslation(3, 2, 9))
    stand.instanceMatrix.needsUpdate = true
    const changed = project().parts.find((p) => p.instanceColor!.getX(0) === 0)!
    expect(changed.instanceColor!.getY(0)).toBe(1)
    expect(changed.instanceMatrix.array[14]).toBe(9)
    queue.dispose()
  })

  it('projects a cached stand that reappears after a different buffer update', () => {
    const { stand } = stands()
    const eye = new THREE.Vector3(100, 5, 100)
    useFacingInstances(stand, eye)
    const view = new THREE.Frustum()
    const pose = new THREE.Matrix4().makeTranslation(200, 0, 180)
    stand.setMatrixAt(191, pose)
    stand.intersectsFrustum(view)
    const parts = stand.children as THREE.InstancedMesh[]
    const bucket = () =>
      parts.find((m) => m.visible && Array.from({ length: m.count }, (_, i) => m.instanceColor!.getX(i)).includes(191))
    const old = bucket()
    expect(old).toBeDefined()
    // A previous camera used the original (unsplit) page.
    stand.count = 48
    stand.setMatrixAt(191, new THREE.Matrix4())
    stand.instanceMatrix.needsUpdate = true
    expect(stand.intersectsFrustum(view)).toBe(true)
    stand.count = 130
    expect(stand.intersectsFrustum(view)).toBe(false)
    expect(bucket()).toBeUndefined()
    stand.count = 192
    stand.intersectsFrustum(view)
    expect(bucket()).toBeDefined()
    expect(bucket()).not.toBe(old)
    stand.dispose()
  })

  it('keeps the original winding for unsupported lenses, materials and poses', () => {
    const { stand, queue, project, camera } = stands()
    camera.position.set(150, 0, 80)
    camera.updateMatrixWorld()
    for (const [i, m] of [
      new THREE.Matrix4().makeScale(-1, 1, 1),
      new THREE.Matrix4().makeScale(0, 1, 1),
      new THREE.Matrix4().makeScale(1, 1, -1),
    ].entries())
      stand.setMatrixAt(i, m)
    const { parts } = project()
    const full = parts.find((m) => m.geometry.index === stand.geometry.index)!
    expect(full.count).toBeGreaterThanOrEqual(3)
    expect([0, 1, 2].map((i) => full.instanceColor!.getX(i))).toEqual([0, 1, 2])
    for (const lens of [new THREE.OrthographicCamera(), new THREE.ArrayCamera()]) {
      expect(project(lens)).toMatchObject({ original: true, parts: [] })
    }
    stand.material.side = THREE.DoubleSide
    expect(project()).toMatchObject({ original: true, parts: [] })
    stand.material.side = THREE.FrontSide
    stand.count = 10
    expect(project()).toMatchObject({ original: true, parts: [] })
    queue.dispose()
  })
})

it('merges pending attribute updates in components and resets after a GPU upload', () => {
  const attr = new THREE.InstancedBufferAttribute(new Float32Array(16 * 64), 16)
  dirtyInstances(attr, 23, 2)
  dirtyInstances(attr, 7, 3)
  dirtyInstances(attr, 10, 1)
  expect(attr.updateRanges).toEqual([{ start: 112, count: 288 }])
  attr.clearUpdateRanges()
  dirtyInstances(attr, 11, 1)
  expect(attr.updateRanges).toEqual([{ start: 176, count: 16 }])
  expect(attr.version).toBe(4)
})
