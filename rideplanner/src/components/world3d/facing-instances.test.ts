import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { dirtyInstances } from '../../../packages/terrae-worlds/instance-updates'
import { standMaterial, supporter } from '../../../packages/terrae-worlds/src/shared-scene/spectator'
import { cachePose, FrontRowView, useFacingInstances } from './facing-instances'
import { SceneryDraws } from './scenery-draws'

function stands(indexed = true, count = 192) {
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
  const stand = new THREE.InstancedMesh(g, material, count)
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

  it('keeps large crowds in the camera pass across the 1024 boundary with a separate shadow source', () => {
    const { stand, camera, queue, project } = stands(true, 1720)
    stand.geometry.userData.crowd = true
    camera.position.set(100, 5, 100)
    camera.updateMatrixWorld()
    const pages = new Set<THREE.InstancedMesh>()
    for (const count of [1025, 1720, 1000, 1720]) {
      stand.count = count
      const { original, page, parts } = project()
      expect(original).toBe(false)
      expect(page.castShadow).toBe(false)
      expect(stand.castShadow).toBe(true)
      pages.add(page)
      const ids = parts.flatMap((p) => Array.from({ length: p.count }, (_, i) => p.instanceColor!.getX(i)))
      expect(ids.sort((a, b) => a - b)).toEqual(Array.from({ length: count }, (_, i) => i))
      expect(page.instanceMatrix.array.subarray(0, count * 16)).toEqual(stand.instanceMatrix.array.subarray(0, count * 16))
    }
    expect(pages.size).toBe(1)
    queue.dispose()
  })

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

it('keeps each supporter and kit once across near, far and returning views', () => {
  const view = new THREE.Frustum()
  const geo = new THREE.BoxGeometry()
  geo.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count), 1))
  const detail = new THREE.SphereGeometry()
  const crowd = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), 12)
  const eye = new THREE.Vector3()
  for (let i = 0; i < crowd.count; i++) {
    crowd.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, 0, 10 * i))
    crowd.setColorAt(i, new THREE.Color(i, 0, 0))
  }
  useFacingInstances(crowd, eye, detail)
  for (const z of [0, 90, 300, 30, 0]) {
    eye.set(0, 1, z)
    expect(crowd.intersectsFrustum(view)).toBe(false)
    const people = []
    for (const page of crowd.children as THREE.InstancedMesh[]) {
      for (let i = 0; i < page.count; i++) {
        const id = page.instanceColor!.getX(i)
        expect(page.instanceMatrix.array[16 * i + 14]).toBe(10 * id)
        expect(page.geometry.index === detail.index).toBe(Math.abs(z - 10 * id) < 30)
        people.push(id)
      }
    }
    expect(people.sort((a, b) => a - b)).toEqual(Array.from({ length: crowd.count }, (_, i) => i))
  }
  crowd.dispose()
})

it('uses projected height for the last rows and restores their full geometry under a zoom', () => {
  const geo = new THREE.BoxGeometry()
  geo.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count), 1))
  const near = new THREE.SphereGeometry()
  const back = new THREE.TetrahedronGeometry()
  back.setIndex([0, 1, 2])
  const source = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), 2)
  source.matrixWorld.makeTranslation(0, 0, -10)
  for (let i = 0; i < 2; i++) {
    source.setColorAt(i, new THREE.Color('gold'))
    source.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, 0, -60 - i * 60))
  }
  const projection = new THREE.Vector4(0, 0, -1 / 1000, 0)
  useFacingInstances(source, new THREE.Vector3(), near, back, projection)
  const pages = source.children as THREE.InstancedMesh[]
  for (const [height, expected] of [
    [1000, 1],
    [2200, 0],
    [600, 2],
    [1000, 1],
  ]) {
    projection.z = -1 / height
    expect(source.intersectsFrustum(new THREE.Frustum())).toBe(false)
    expect(pages.reduce((n, m) => n + m.count, 0)).toBe(2)
    expect(pages[6].geometry.index).toBe(back.index)
    expect(pages[6].count).toBe(expected)
  }
  source.dispose()
})

it('retains every camera-facing triangle and movable panel in the detailed rows', () => {
  const view = new THREE.Frustum()
  const geo = new THREE.SphereGeometry(0.65, 16, 8).translate(0, 1, 0)
  const pose = new Float32Array(geo.attributes.position.count)
  for (let i = 0; i < pose.length; i++) pose[i] = i % 13 === 1 ? -1 : i % 11 === 0 ? 8 : 2
  geo.setAttribute('aPart', new THREE.BufferAttribute(pose, 1))
  geo.userData.crowd = true
  const stand = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), 1)
  stand.setColorAt(0, new THREE.Color('gold'))
  const eye = new THREE.Vector3()
  const matrix = new THREE.Matrix4().makeRotationZ(0.11).scale(new THREE.Vector3(1.11, 0.9, 0.8))
  stand.setMatrixAt(0, matrix)
  const localEye = new THREE.Vector3()
  useFacingInstances(stand, eye, geo)
  const index = geo.index!
  const p = (i: number) => new THREE.Vector3().fromBufferAttribute(geo.attributes.position, i)
  const failures = []
  const parts = new Set<THREE.InstancedMesh>()
  for (let step = 0; step < 64; step++) {
    const angle = (step * Math.PI) / 32
    for (const [radius, rise] of [
      [2.9, 0],
      [3.3, 0.9],
      [12, -3.4],
      [12, 3.4],
      [14, 8],
    ]) {
      localEye.set(Math.cos(angle) * radius, 1 + rise, Math.sin(angle) * radius)
      eye.copy(localEye).applyMatrix4(matrix)
      stand.intersectsFrustum(view)
      const active = (stand.children as THREE.InstancedMesh[]).filter((m) => m.visible)
      expect(active).toHaveLength(1)
      const draw = active[0]
      parts.add(draw)
      const ix = draw.geometry.index!
      const tris = new Set<string>()
      for (let j = 0; j < ix.count; j += 3) tris.add([ix.getX(j), ix.getX(j + 1), ix.getX(j + 2)].join('/'))
      for (let j = 0; j < index.count; j += 3) {
        const ids = [index.getX(j), index.getX(j + 1), index.getX(j + 2)]
        if (tris.has(ids.join('/'))) continue
        const [a, b, c] = ids.map(p)
        if (ids.some((id) => pose[id] !== 2) || b.sub(a).cross(c.sub(a)).dot(localEye.clone().sub(a)) >= 0)
          failures.push([step, radius, j])
      }
    }
  }
  // A previous single-eye cut must not leak its six planes into stereo.
  const behind = new THREE.Frustum()
  behind.planes[0].constant = -50
  stand.intersectsFrustum(behind)
  expect(stand.children.some((m) => m.visible)).toBe(false)
  stand.intersectsFrustum(new THREE.FrustumArray())
  expect(stand.children.filter((m) => m.visible)).toHaveLength(1)
  expect(parts.size).toBe(9)
  expect([...parts].filter((m) => m.geometry.index!.count < index.count)).toHaveLength(8)
  expect(failures).toEqual([])
  stand.dispose()
})

it.each([true, false])('bounds each animated pose with the same sphere for all rows, clapping %s', (clap) => {
  const source = supporter(clap)
  const centre = new THREE.Vector3(0, 1, 0)
  const p = new THREE.Vector3()
  for (const model of [source, source.userData.frontRow, source.userData.backRow] as THREE.BufferGeometry[]) {
    const { position, aPart } = model.attributes
    if (model !== source) expect(position.count).toBeLessThan(model.index!.count)
    let reach = 0
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i)
      const pivot = new THREE.Vector3(Math.sign(p.x) * 0.187, 1.321, -0.03)
      // The waving forearm can rotate around the elbow before the shoulder turns.
      const elbow = p.y > 1.56 ? new THREE.Vector3(Math.sign(p.x) * 0.355, 1.557, -0.125) : null
      reach = Math.max(
        reach,
        aPart.getX(i) >= 0
          ? p.distanceTo(centre)
          : clap
            ? p.distanceTo(centre) + Math.hypot(.162, .14)
            : !elbow
              ? p.distanceTo(pivot) + pivot.distanceTo(centre)
              : p.distanceTo(elbow) + elbow.distanceTo(pivot) + pivot.distanceTo(centre),
      )
    }
    expect(reach).toBeLessThan(1.25)
  }
  source.dispose()
})

it('rejects offscreen rows and keeps every visible point under lean and nonuniform scaling', () => {
  const camera = new THREE.PerspectiveCamera(54, 16 / 9, 0.1, 95)
  const frustum = new THREE.Frustum().setFromProjectionMatrix(camera.projectionMatrix)
  const world = new THREE.Matrix4()
    .makeRotationY(0.52)
    .scale(new THREE.Vector3(0.6, 1.35, 1.7))
    .setPosition(-3, -1, -8)
  const view = new FrontRowView()
  view.set(frustum, world)
  const shell = new THREE.SphereGeometry(1.25, 18, 16).translate(0, 1, 0)
  const point = new THREE.Vector3()
  let rejected = 0,
    partial = 0
  for (let x = -28; x < 40; x += 0.5) {
    const local = new THREE.Matrix4()
      .makeRotationZ(x * 0.27)
      .scale(new THREE.Vector3(1.5, 0.9, 1.1))
      .setPosition(x, 0, 1)
    const visible = view.visible(local.elements, 0)
    if (!visible) rejected++
    let inside = 0
    const positions = shell.attributes.position
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(local).applyMatrix4(world)
      if (frustum.containsPoint(point)) inside++
    }
    if (inside) expect(visible).toBe(true)
    if (inside && inside < positions.count) partial++
  }
  expect(rejected).toBeGreaterThan(1)
  expect(partial).toBeGreaterThan(1)
  shell.dispose()
})

it('allocates only occupied directions and refills a growing stand, even without a source change', () => {
  const shape = supporter()
  const back = shape.userData.backRow as THREE.BufferGeometry
  const stand = new THREE.InstancedMesh(shape, new THREE.MeshLambertMaterial(), 1024)
  for (let i = 0; i < stand.count; i++) {
    stand.setMatrixAt(i, new THREE.Matrix4().makeTranslation(55 + i * 0.1, 0, 170))
    stand.setColorAt(i, new THREE.Color(i, 0, 0))
  }
  const eye = new THREE.Vector3()
  const lens = new THREE.Frustum()
  for (const p of lens.planes) p.setComponents(1, 0, 0, 1000)
  useFacingInstances(stand, eye, shape.userData.frontRow, back, new THREE.Vector4(0, 0, 0.001, 0))
  const pages = stand.children as THREE.InstancedMesh[]
  const reserved = () => pages.reduce((n, p) => n + p.instanceMatrix.count, 0)
  expect(reserved()).toBe(0)
  const draw = (count: number) => {
    stand.count = count
    expect(stand.intersectsFrustum(lens)).toBe(false)
    const active = pages.filter((p) => p.visible)
    expect(active).toHaveLength(1)
    const page = active[0]
    expect(page.count).toBe(count)
    expect(page.instanceColor!.count).toBe(page.instanceMatrix.count)
    for (let i = 0; i < count; i++) {
      expect(page.instanceColor!.getX(i)).toBe(i)
      expect(page.instanceMatrix.array[i * 16 + 12]).toBe(stand.instanceMatrix.array[i * 16 + 12])
    }
    return page
  }
  const left = draw(12)
  expect(reserved()).toBe(32)
  let released = 0
  left.addEventListener('dispose', () => released++)
  expect(draw(410)).toBe(left)
  expect(released).toBe(1)
  expect(reserved()).toBe(512)
  const current = left.instanceMatrix
  const version = current.version
  draw(21)
  draw(410)
  expect(left.instanceMatrix).toBe(current)
  expect(left.instanceMatrix.version).toBe(version)
  eye.x = 200
  const right = draw(14)
  expect(right).not.toBe(left)
  expect(reserved()).toBe(544)
  eye.z = 300
  expect(draw(10).geometry.index).toBe(back.index)
  lens.planes[0].constant = -400
  stand.intersectsFrustum(lens)
  expect(pages.some((p) => p.visible)).toBe(false)
  expect(stand.count).toBe(10)
  stand.dispose()
  expect(released).toBe(2)
  shape.dispose()
})

it.each([true, false])('keeps animated and camera-facing triangles on both far verges, clapping %s', (clap) => {
  const shape = supporter(clap)
  const row = shape.userData.backRow as THREE.BufferGeometry
  const stand = new THREE.InstancedMesh(shape, new THREE.MeshLambertMaterial(), 1)
  stand.setColorAt(0, new THREE.Color('white'))
  const eye = new THREE.Vector3()
  useFacingInstances(stand, eye, shape.userData.frontRow, row, new THREE.Vector4(0, 0, 0, 1))
  const { position, aPart } = row.attributes
  const vertex = (i: number) => new THREE.Vector3().fromBufferAttribute(position, i)
  for (const side of [-1, 1]) {
    eye.set(55 * side, 4, -125)
    stand.intersectsFrustum(new THREE.FrustumArray())
    const page = stand.children.find((o) => o.visible) as THREE.InstancedMesh
    const index = page.geometry.index!
    expect(index.count).toBeLessThan(row.index!.count)
    const kept = new Set<string>()
    for (let i = 0; i < index.count; i += 3) kept.add(index.array.slice(i, i + 3).join())
    for (let i = 0; i < row.index!.count; i += 3) {
      const corners = Array.from(row.index!.array.slice(i, i + 3))
      if (kept.has(corners.join())) continue
      expect(corners.every((k) => aPart.getX(k) >= 0 && aPart.getX(k) < 7)).toBe(true)
      const [a, b, c] = corners.map(vertex)
      expect(b.sub(a).cross(c.sub(a)).dot(eye.clone().sub(a))).toBeLessThan(0)
    }
  }
  stand.dispose()
  shape.dispose()
})

it.each([true, false])('keeps the front of each moving arm and both eyewear styles in all eight sectors, clap %s', (clap) => {
  const shape = supporter(clap)
  const row: THREE.BufferGeometry = shape.userData.frontRow
  const stand = new THREE.InstancedMesh(shape, new THREE.MeshLambertMaterial(), 1)
  stand.setColorAt(0, new THREE.Color('white'))
  const eye = new THREE.Vector3()
  useFacingInstances(stand, eye, row)
  const { position, aPart } = row.attributes
  // Reconstruct the visible positions independently of the index builder.
  function vertex(i: number, x: number, y: number, glasses: boolean) {
    const p = new THREE.Vector3().fromBufferAttribute(position, i)
    const band = aPart.getX(i)
    const side = Math.sign(p.x)
    if (band < 0) {
      const reach = THREE.MathUtils.clamp((-.065 - p.z) * 4, 0, 1)
      p.x += side * reach * (.067 + .095 * x)
      p.y += reach * (-.02 + .12 * y)
    } else if (band === 10) {
      const t = (y + 1) / 2
      p.y = 1.52 + (p.y - 1.52) * (.57 + t * .99) + Math.abs(p.x) * (.22 - t * .185)
    } else if (!glasses) {
      const anchor = new THREE.Vector3(side * .052, 1.596, -.184)
      if (band === 7) p.sub(anchor).multiply(new THREE.Vector3(.29, .39, .44)).add(anchor)
      if (band === 8) {
        p.sub(anchor).multiply(new THREE.Vector3(.83, .94, .46)).add(anchor)
        p.y += .009
      }
      if (band === 9) p.copy(anchor)
    }
    return p
  }
  let arms = 0, lenses = 0, lips = 0, skull = 0
  const pages = new Set<THREE.Object3D>()
  for (let sector = 0; sector < 8; sector++) {
    for (const edge of [-1, 1]) {
      const angle = (sector + edge * .49) * Math.PI / 4
      eye.set(5 * Math.cos(angle), 1 + edge * 1.5, 5 * Math.sin(angle))
      stand.intersectsFrustum(new THREE.FrustumArray())
      const page = stand.children.find((o) => o.visible) as THREE.InstancedMesh
      pages.add(page)
      const kept = new Set<string>()
      const index = page.geometry.index!
      for (let i = 0; i < index.count; i += 3) kept.add(index.array.slice(i, i + 3).join())
      for (let i = 0; i < row.index!.count; i += 3) {
        const ids = Array.from(row.index!.array.slice(i, i + 3))
        const band = aPart.getX(ids[0])
        if (kept.has(ids.join())) continue
        if (band >= 0 && band < 7 && ids.every((id) => position.getY(id) <= 1.45)) continue
        if (band < 0) arms++
        else if (band === 10) lips++
        else if (band >= 7) lenses++
        else skull++
        for (const x of [-1, .2, 1]) {
          for (const y of [-1, .5, 1]) {
            const points = ids.map((k) => vertex(k, x, y, x > 0))
            for (const sine of band < 0 ? [0] : [-.5, -.17, 0, .28, .5]) {
              const cosine = Math.sqrt(1 - sine * sine)
              const [a, b, c] = points.map((p) => {
                if (band < 0 || p.y <= 1.45) return p.clone()
                const z = p.z + .058
                return new THREE.Vector3(cosine * p.x - sine * z, p.y, sine * p.x + cosine * z - .058)
              })
              const normal = b.sub(a).cross(c.sub(a))
              if (normal.lengthSq() && normal.dot(eye.clone().sub(a)) >= 0) throw Error('visible face omitted')
            }
          }
        }
      }
    }
  }
  expect(pages.size).toBe(8)
  expect(skull).toBeGreaterThan(0)
  expect(lips).toBeGreaterThan(0)
  expect(lenses).toBeGreaterThan(0)
  expect(arms > 0).toBe(clap)
  stand.dispose()
  shape.dispose()
})

describe('Opaque race crowd on integrated graphics', () => {
  function audience(prefill: boolean, clap: boolean) {
    const shadow = new THREE.Frustum(), view = new THREE.Frustum()
    for (const plane of view.planes) plane.setComponents(1, 0, 0, 1000)
    const queue = new SceneryDraws(shadow, prefill)
    const material = standMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), clap, { value: 1 }, { value: 1 })
    const stand = new THREE.InstancedMesh(supporter(clap), material, 80)
    stand.userData.sharedScenery = true
    stand.intersectsFrustum = () => true
    stand.renderOrder = -0.125
    for (let i = 0; i < stand.count; i++) {
      stand.setColorAt(i, new THREE.Color(1, 0, 0))
      stand.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, 0, -9))
    }
    queue.track(stand)
    function cameraPage(count: number, distance = 0) {
      const camera = new THREE.PerspectiveCamera()
      camera.position.z = distance
      camera.updateMatrixWorld()
      stand.count = count
      queue.begin(camera)
      expect(stand.intersectsFrustum(shadow)).toBe(true)
      expect(stand.intersectsFrustum(view)).toBe(false)
      const page = queue.children[0] as THREE.InstancedMesh
      expect(page.intersectsFrustum(view)).toBe(false)
      const row = page.children.find(c => c.visible) as THREE.InstancedMesh
      queue.end()
      return row
    }
    return { queue, material, view, cameraPage }
  }

  it.each([true, false])('keeps the top of the head inside the hair or cap, clapping %s', (clap) => {
    const source = supporter(clap)
    const row = source.userData.frontRow as THREE.BufferGeometry
    const { position, aPart } = row.attributes
    const index = row.index!
    const point = (i: number) => new THREE.Vector3().fromBufferAttribute(position, i)
    const crown: THREE.Triangle[] = []
    const skull = new Set<number>()
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2)
      if (aPart.getX(a) === (clap ? 4 : 3)) crown.push(new THREE.Triangle(point(a), point(b), point(c)))
      if (aPart.getX(a) === 2) {
        for (const id of [a, b, c]) if (position.getY(id) > 1.65) skull.add(id)
      }
    }
    expect(skull.size).toBeGreaterThan(0)
    const hit = new THREE.Vector3()
    for (const id of skull) {
      const ray = new THREE.Ray(point(id), new THREE.Vector3(0, 1, 0))
      expect(crown.some(t => ray.intersectTriangle(t.a, t.b, t.c, false, hit))).toBe(true)
    }
    source.dispose()
  })

  it.each([true, false])('reuses the exact animated front row after growth, clapping %s', clap => {
    const { queue, material, view, cameraPage } = audience(true, clap)
    const [sample] = queue.shaderSamples()
    let released = 0
    sample.material.addEventListener('dispose', () => released++)
    const row = cameraPage(1)
    const cover = row.children[0] as THREE.InstancedMesh
    expect(cover.material).toBe(sample.material)
    expect(cover.material).not.toBe(material.userData.crowdDepth)
    expect(sample.material.colorWrite).toBe(false)
    const viewGeometry = cover.geometry
    // A normal on the detached sample would compile a different
    // program and leave the compact depth draw cold until race day.
    expect(Object.keys(sample.geometry.attributes)).toEqual(Object.keys(viewGeometry.attributes))
    expect(sample.geometry.hasAttribute('normal')).toBe(false)
    expect(row.geometry.hasAttribute('normal')).toBe(true)
    expect(sample.geometry.attributes.position).toBe(viewGeometry.attributes.position)
    expect(sample.geometry.attributes.aPart).toBe(viewGeometry.attributes.aPart)
    expect(sample.geometry.index).toBeNull()
    let releasedLayout = 0
    sample.geometry.addEventListener('dispose', () => releasedLayout++)
    const { position, aPart } = viewGeometry.attributes
    expect(position).toBe(row.geometry.attributes.position)
    expect(aPart).toBe(row.geometry.attributes.aPart)
    let retired = 0
    viewGeometry.addEventListener('dispose', () => retired++)
    // The full sector plus eight directional cuts share only the pose
    // buffers. Compare all four components in triangle order, including
    // the accessory variants that use different positive joint IDs.
    const sectors = row.parent!.children.filter(c => c.children.length) as THREE.InstancedMesh[]
    expect(sectors.length).toBeGreaterThan(1)
    const indices = new Set()
    function corners(g: THREE.BufferGeometry) {
      const { position: p, aPart: joint } = g.attributes
      return Array.from(g.index!.array, i => [p.getX(i), p.getY(i), p.getZ(i), joint.getX(i)])
    }
    for (const sector of sectors) {
      const geometry = (sector.children[0] as THREE.InstancedMesh).geometry
      expect(geometry.attributes.position).toBe(position)
      expect(geometry.attributes.aPart).toBe(aPart)
      expect(geometry.hasAttribute('normal')).toBe(false)
      expect(geometry.hasAttribute('color')).toBe(false)
      expect(new Set(geometry.index!.array).size).toBeLessThan(new Set(sector.geometry.index!.array).size)
      expect(corners(geometry)).toEqual(corners(sector.geometry))
      indices.add(geometry.index)
    }
    expect(indices.size).toBe(sectors.length)
    expect(cover.matrixWorld).toBe(row.matrixWorld)
    expect(cover.castShadow).toBe(false)
    expect(cover.renderOrder).toBeLessThan(row.renderOrder)
    expect(cover.intersectsFrustum(view)).toBe(true)
    const initial = cover.instanceMatrix
    expect(cameraPage(80)).toBe(row)
    expect(cover.intersectsFrustum(view)).toBe(true)
    expect(cover.instanceMatrix).not.toBe(initial)
    expect(cover.geometry).toBe(viewGeometry)
    expect(retired).toBe(0)
    expect(cover.instanceMatrix).toBe(row.instanceMatrix)
    expect(cover.instanceColor).toBe(row.instanceColor)
    expect(cover.count).toBe(80)
    material.alphaTest = 0.5
    expect(cover.intersectsFrustum(view)).toBe(false)
    material.alphaTest = 0
    material.depthFunc = THREE.LessDepth
    expect(cover.intersectsFrustum(view)).toBe(false)
    material.depthFunc = THREE.LessEqualDepth
    expect(cameraPage(80, 100).children).toHaveLength(0)
    expect(row.visible).toBe(false)
    expect(released).toBe(0)
    queue.dispose()
    expect(released).toBe(1)
    expect(releasedLayout).toBe(1)
    expect(retired).toBe(1)
  })

  it('does not prepare or submit extra geometry on the default render path', () => {
    const { queue, cameraPage } = audience(false, true)
    expect(queue.shaderSamples()).toHaveLength(0)
    expect(cameraPage(50).children).toHaveLength(0)
    queue.dispose()
  })
})


it('keeps the palms together at impact without crossing on any row', () => {
  const shape = supporter(true)
  for (const model of [shape, shape.userData.frontRow, shape.userData.backRow] as THREE.BufferGeometry[]) {
    const { position, aPart } = model.attributes
    const contact = [Infinity, Infinity]
    for (let i = 0; i < position.count; i++) {
      if (aPart.getX(i) >= 0) continue
      const p = new THREE.Vector3().fromBufferAttribute(position, i)
      const side = Math.sign(p.x)
      shape.userData.frontRow.userData.crowdPose(p, aPart.getX(i), 1)
      const hand = side > 0 ? 1 : 0
      contact[hand] = Math.min(contact[hand], side * p.x)
    }
    for (const distance of contact) expect(distance).toBeCloseTo(0, 6)
  }
  shape.dispose()
})

it('refreshes near and far thresholds after moving a spectator in the same slot', () => {
  const shape = supporter(true)
  const stand = new THREE.InstancedMesh(shape, new THREE.MeshLambertMaterial(), 1)
  stand.setColorAt(0, new THREE.Color('white'))
  const eye = new THREE.Vector3()
  const projection = new THREE.Vector4(0, 0, 0, .106)
  const view = new THREE.FrustumArray()
  const front = shape.userData.frontRow, back = shape.userData.backRow
  useFacingInstances(stand, eye, front, back, projection)
  const row = (x: number, d: number) => {
    stand.setMatrixAt(0, new THREE.Matrix4().makeTranslation(x, 0, -d))
    stand.instanceMatrix.needsUpdate = true
    expect(stand.intersectsFrustum(view)).toBe(false)
    return (stand.children.find(o => o.visible) as THREE.InstancedMesh).geometry.attributes.position
  }
  expect(row(0, 32)).toBe(back.attributes.position)
  expect(row(-5, 32)).toBe(front.attributes.position)
  expect(row(-5, 60)).toBe(shape.attributes.position)
  expect(row(0, 60)).toBe(back.attributes.position)
  stand.dispose()
  shape.dispose()
})

it.each([false, true])('protects turning heads when the rider passes a remote camera, far %s', (far) => {
  const shape = supporter()
  const rider = { value: new THREE.Vector2(80, 90) }
  const material = standMaterial(new THREE.MeshLambertMaterial(), false, { value: 0 }, { value: 1 }, rider)
  const stand = new THREE.InstancedMesh(shape, material, 1)
  stand.setColorAt(0, new THREE.Color('white'))
  const eye = new THREE.Vector3(62, 1, -100)
  const depth = new THREE.Vector4(0, 0, 0, far ? 1 : 0)
  useFacingInstances(stand, eye, shape.userData.frontRow, shape.userData.backRow, depth)
  const view = new THREE.FrustumArray()
  function visible() {
    stand.intersectsFrustum(view)
    return stand.children.find(o => o.visible) as THREE.InstancedMesh
  }
  const fixed = visible()
  rider.value.set(5, 0)
  const turning = visible()
  expect(turning).not.toBe(fixed)
  expect(turning.geometry.attributes.position).toBe(fixed.geometry.attributes.position)
  expect(turning.geometry.index).toBe((far ? shape.userData.backRow : shape).index)
  rider.value.set(0, 27.1)
  expect(visible()).toBe(fixed)
  stand.dispose()
  shape.dispose()
  material.dispose()
})

it('matches individual clipping through camera cuts, growing runs and repainted or moved fans', () => {
  const shape = supporter(true)
  const stand = new THREE.InstancedMesh(shape, new THREE.MeshLambertMaterial(), 81)
  const eye = new THREE.Vector3()
  const camera = new THREE.PerspectiveCamera(54, 16 / 9, 0.1, 150)
  const frustum = new THREE.Frustum().setFromProjectionMatrix(camera.projectionMatrix)
  const individual = new FrontRowView()
  const place = (i: number, x: number) => {
    const pose = new THREE.Matrix4().makeRotationZ(i * .05)
      .scale(new THREE.Vector3(.73, 1.43, 1.15)).setPosition(x, i % 3, -18)
    stand.setMatrixAt(i, pose)
  }
  for (let i = 0; i < stand.count; i++) {
    place(i, i < 32 ? 3 : (i - 52) * 1.2)
    stand.setColorAt(i, new THREE.Color(i, 0, 0))
  }
  useFacingInstances(stand, eye, shape.userData.frontRow, shape.userData.backRow, new THREE.Vector4())
  function check(count: number, pan: number) {
    stand.count = count
    stand.matrixWorld.makeTranslation(pan, -1, 0)
    individual.set(frustum, stand.matrixWorld)
    const expected = []
    for (let i = 0; i < count; i++) {
      if (individual.visible(stand.instanceMatrix.array, i * 16)) expected.push(i)
    }
    expect(stand.intersectsFrustum(frustum)).toBe(false)
    const actual: number[] = []
    for (const page of stand.children as THREE.InstancedMesh[]) {
      if (!page.visible) continue
      for (let j = 0; j < page.count; j++) {
        const color = page.instanceColor!
        const i = color.getX(j)
        expect(color.getY(j)).toBe(stand.instanceColor!.getY(i))
        expect(page.instanceMatrix.getComponent(j, 12)).toBe(stand.instanceMatrix.getComponent(i, 12))
        actual.push(i)
      }
    }
    expect(actual.sort((a, b) => a - b)).toEqual(expected)
  }
  check(11, 0)
  check(81, 0)
  check(81, 0)
  check(79, 0)
  check(35, 29)
  check(81, -24)
  check(81, 0)
  stand.setColorAt(3, new THREE.Color(3, 1, 0))
  stand.instanceColor!.needsUpdate = true
  check(81, 0)
  place(5, 47)
  place(80, 2)
  stand.instanceMatrix.needsUpdate = true
  check(8, 0)
  check(81, 0)
  stand.dispose()
  shape.dispose()
  stand.material.dispose()
})

it.each([false, true])('prepares the crowd pose once before any camera sees a stand, clapping %s', (clap) => {
  const shape = supporter(clap)
  const front = shape.userData.frontRow as THREE.BufferGeometry
  const pose = front.userData.crowdPose
  let tests = 0
  front.userData.crowdPose = (p: THREE.Vector3, joint: number, at: number) => {
    tests++
    pose(p, joint, at)
  }
  const queue = new SceneryDraws(new THREE.Frustum(), true)
  const camera = new THREE.PerspectiveCamera()
  const lens = new THREE.Frustum()
  const groups = [0, 1].map(() => {
    const m = standMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), clap, { value: 1 }, { value: 1 })
    const stand = new THREE.InstancedMesh(shape, m, 1)
    stand.userData.sharedScenery = true
    stand.intersectsFrustum = () => true
    stand.renderOrder = -.125
    stand.setColorAt(0, new THREE.Color('red'))
    return stand
  })
  queue.track(groups[0])
  const prepared = tests
  expect(prepared).toBeGreaterThan(0)
  queue.track(groups[1])
  expect(queue.children).toHaveLength(0)
  for (const z of [-5, 12, 100, -5]) {
    camera.position.z = z
    camera.updateMatrixWorld()
    queue.begin(camera)
    for (const stand of groups) expect(stand.intersectsFrustum(lens)).toBe(false)
    expect(queue.children).toHaveLength(2)
    for (const page of queue.children as THREE.InstancedMesh[]) {
      expect(page.intersectsFrustum(lens)).toBe(false)
      expect(page.children.some(row => row.visible)).toBe(true)
    }
    queue.end()
    expect(tests).toBe(prepared)
  }
  queue.dispose()
  for (const stand of groups) {
    stand.dispose()
    stand.material.userData.crowdDepth.dispose()
    stand.material.dispose()
  }
  shape.dispose()
})

it('keeps pose and colour uploads independent when the source stand moves or is repainted', () => {
  const { stand, queue, project, camera } = stands()
  camera.position.set(100, 5, 100)
  camera.updateMatrixWorld()
  const { parts } = project()
  const versions = () => parts.map(p => [p.instanceMatrix.version, p.instanceColor!.version])
  const first = versions()
  stand.instanceMatrix.needsUpdate = stand.instanceColor!.needsUpdate = true
  project()
  expect(versions()).toEqual(first)
  stand.setColorAt(0, new THREE.Color(0, 1, 0))
  stand.instanceColor!.needsUpdate = true
  project()
  const tint = versions()
  expect(tint.map(v => v[0])).toEqual(first.map(v => v[0]))
  expect(tint.filter((v, i) => v[1] !== first[i][1])).toHaveLength(1)
  const pose = new THREE.Matrix4()
  stand.getMatrixAt(0, pose)
  pose.elements[13] += .001
  stand.setMatrixAt(0, pose)
  stand.instanceMatrix.needsUpdate = true
  project()
  const moved = versions()
  expect(moved.map(v => v[1])).toEqual(tint.map(v => v[1]))
  expect(moved.filter((v, i) => v[0] !== tint[i][0])).toHaveLength(1)
  queue.dispose()
})

it('reuses unchanged stands before a clipped row and recovers from missing range reports', () => {
  const shape = supporter(true)
  const material = new THREE.MeshLambertMaterial()
  const stand = new THREE.InstancedMesh(shape, material, 68)
  const view = new THREE.Frustum()
  const eye = new THREE.Vector3()
  const write = (i: number, x: number) => stand.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, -6))
  for (let i = 0; i < stand.count; i++) {
    write(i, 0)
    stand.setColorAt(i, new THREE.Color(i, 0, 0))
  }
  const changed = useFacingInstances(stand, eye, shape.userData.frontRow, shape.userData.backRow, new THREE.Vector4())
  const updated = vi.spyOn(FrontRowView.prototype, 'includeCentre')
  function check(hidden: number[], work: number) {
    updated.mockClear()
    stand.intersectsFrustum(view)
    expect(updated).toHaveBeenCalledTimes(work)
    const seen: number[] = []
    for (const part of stand.children as THREE.InstancedMesh[]) {
      for (let i = 0; i < part.count; i++) seen.push(part.instanceColor!.getX(i))
    }
    expect(seen.sort((a, b) => a - b)).toEqual(Array.from({ length: stand.count }, (_, i) => i).filter(i => !hidden.includes(i)))
  }
  function change(i: number, report = true) {
    write(i, -50)
    stand.instanceMatrix.needsUpdate = true
    if (report) changed(i)
  }
  try {
    check([], 68)
    change(67)
    check([67], 4)
    change(52)
    change(65)
    check([52, 65, 67], 20)
    change(4, false)
    change(66)
    check([4, 52, 65, 66, 67], 68)
    change(2, false)
    check([2, 4, 52, 65, 66, 67], 68)
    stand.count = 37
    change(55)
    check([2, 4], 0)
    stand.count = 68
    check([2, 4, 52, 55, 65, 66, 67], 20)
  } finally {
    updated.mockRestore()
    stand.dispose()
    shape.dispose()
    material.dispose()
  }
})

it('matches the full inverse for translated, rotated, sheared and exceptional spectator poses', () => {
  const local = new Float64Array(32)
  const input = new Float32Array(32)
  const scratch = new THREE.Matrix4()
  const check = (pose: THREE.Matrix4) => {
    pose.toArray(input, 16)
    const source = new THREE.Matrix4().fromArray(input, 16)
    cachePose(input, 16, local, scratch)
    if (source.determinant() <= 0) {
      expect(local[31]).toBe(0)
      return
    }
    const expected = source.invert().elements
    for (const j of [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14, 15]) {
      expect(local[16 + j]).toBeCloseTo(expected[j], 9)
    }
  }
  for (let i = 0; i < 128; i++) {
    const pose = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(i * .05, i * .31, -.04 * i))
    pose.multiply(new THREE.Matrix4().makeShear(.04, .1, -.1, .21, -.12, .02))
    pose.scale(new THREE.Vector3(.5 + i / 80, 1.4 - i / 200, 1))
    check(pose.setPosition(78 * i, i - 130, -95 * i))
  }
  check(new THREE.Matrix4().makeScale(-1, 1, 1))
  check(new THREE.Matrix4().makeScale(0, 1, 1))
  check(new THREE.Matrix4().makeScale(1e-12, 1, 1))
  const projective = new THREE.Matrix4().makeTranslation(3, -1, 2)
  projective.elements[3] = .125
  check(projective)
})
