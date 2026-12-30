import * as THREE from 'three'
import { dirtyInstances } from '../../../packages/terrae-worlds/instance-updates'

// A quadrant is safe when the eye is outside both horizontal slabs of
// the local box, and the height difference is at most twice the smaller
// horizontal clearance. A non-positive dot product with both horizontal
// axes then dominates even the worst allowed vertical contribution.
function quadrantIndex(g: THREE.BufferGeometry, sx: number, sz: number) {
  const pos = g.attributes.position
  const joint = g.attributes.aPart
  const src = g.index
  const index: number[] = []
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3()
  for (let i = 0; i < (src?.count ?? pos.count); i += 3) {
    const j = src ? src.getX(i) : i,
      k = src ? src.getX(i + 1) : i + 1,
      l = src ? src.getX(i + 2) : i + 2
    // An animated vertex can rotate a triangle towards the camera.
    if (joint.getX(j) >= 0 && joint.getX(k) >= 0 && joint.getX(l) >= 0) {
      a.fromBufferAttribute(pos, j)
      b.fromBufferAttribute(pos, k).sub(a)
      c.fromBufferAttribute(pos, l).sub(a)
      const normal = b.cross(c)
      const nx = normal.x * sx,
        nz = normal.z * sz
      if (nx <= 0 && nz <= 0 && -nx - nz > 2.01 * Math.abs(normal.y)) continue
    }
    index.push(j, k, l)
  }
  return index
}

const full = 4
function quadrant(local: Float64Array, i: number, eye: THREE.Vector3, box: THREE.Box3) {
  if (!local[i + 15]) return full
  const x = local[i] * eye.x + local[i + 4] * eye.y + local[i + 8] * eye.z + local[i + 12]
  const y = local[i + 1] * eye.x + local[i + 5] * eye.y + local[i + 9] * eye.z + local[i + 13]
  const z = local[i + 2] * eye.x + local[i + 6] * eye.y + local[i + 10] * eye.z + local[i + 14]
  const { min, max } = box
  const limit = 0.12 + 0.5 * Math.max(y - min.y, max.y - y)
  const side = x > max.x + limit ? 1 : x < min.x - limit ? 0 : full
  const end = z > max.z + limit ? 2 : z < min.z - limit ? 0 : full
  return side === full || end === full ? full : side + end
}

// Only the shared camera page is partitioned. The sun still sees the
// original shadow casters. Three visits children even when this page
// rejects its own draw. A small or unsupported view draws the page as is.
export function useFacingInstances(source: THREE.InstancedMesh, eye: THREE.Vector3) {
  const g = source.geometry
  if (!g.boundingBox) g.computeBoundingBox()
  const capacity = source.instanceMatrix.count
  const parts = Array.from({ length: 5 }, (_, i) => {
    const part = new THREE.BufferGeometry()
    for (const [key, attr] of Object.entries(g.attributes)) part.setAttribute(key, attr)
    part.setIndex(i === full ? g.index : quadrantIndex(g, i & 1 ? 1 : -1, i & 2 ? 1 : -1))
    const mesh = new THREE.InstancedMesh(part, source.material, capacity)
    mesh.name = source.name + ' · ' + i
    mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3 * capacity), 3).setUsage(
      THREE.DynamicDrawUsage,
    )
    mesh.renderOrder = source.renderOrder
    source.add(mesh)
    return { mesh, slots: new Int32Array(capacity).fill(-1), first: capacity, last: -1 }
  })
  const viewer = new THREE.Vector3(),
    inverse = new THREE.Matrix4()
  // Spectators lean towards the road. Retain the full inverse for each
  // pose so that a moving camera costs only a point transform per person.
  const local = new Float64Array(16 * capacity)
  let mapped = 0
  let version = -1,
    colorVersion = -1
  source.frustumCulled = true
  source.intersectsFrustum = () => {
    for (const part of parts) {
      part.mesh.count = 0
      part.mesh.visible = false
      part.first = capacity
      part.last = -1
    }
    if (
      source.count < 128 ||
      !Number.isFinite(eye.x) ||
      !(source.material instanceof THREE.MeshLambertMaterial) ||
      source.material.side !== THREE.FrontSide ||
      source.material.wireframe ||
      source.matrixWorld.determinant() === 0
    )
      return true
    const mat = source.instanceMatrix,
      colors = source.instanceColor!
    if (mat.version !== version || colors.version !== colorVersion) {
      for (const { slots } of parts) slots.fill(-1)
      if (mat.version !== version) mapped = 0
      version = mat.version
      colorVersion = colors.version
    }
    // A cached trailing stand can reappear without a new buffer version.
    for (; mapped < source.count; mapped++) {
      const i = mapped * 16
      inverse.fromArray(mat.array, i)
      // Mirrored or singular poses cannot use the original winding.
      if (inverse.determinant() > 0) inverse.invert().toArray(local, i)
      else local[i + 15] = 0
    }
    viewer.copy(eye).applyMatrix4(inverse.copy(source.matrixWorld).invert())
    for (let i = 0; i < source.count; i++) {
      const part = parts[quadrant(local, i * 16, viewer, g.boundingBox!)]
      const { mesh, slots } = part
      const dst = mesh.count++
      if (slots[dst] === i) continue
      slots[dst] = i
      mesh.instanceMatrix.copyAt(dst, mat, i)
      mesh.instanceColor!.copyAt(dst, colors, i)
      if (part.first === capacity) part.first = dst
      part.last = dst
    }
    for (const { mesh, first, last } of parts) {
      if (!mesh.count) continue
      mesh.receiveShadow = source.receiveShadow
      mesh.matrixWorld.copy(source.matrixWorld)
      mesh.visible = true
      mesh.boundingSphere = source.boundingSphere
      if (last >= first) {
        dirtyInstances(mesh.instanceMatrix, first, last - first + 1)
        dirtyInstances(mesh.instanceColor!, first, last - first + 1)
      }
    }
    return false
  }
  source.addEventListener('dispose', () => {
    for (const { mesh } of parts) {
      mesh.geometry.dispose()
      mesh.dispose()
    }
  })
}
