import * as THREE from 'three'
import { dirtyInstances } from '../../../packages/terrae-worlds/instance-updates'

type Gaze = { neck: number; pivot: number; sine: number; radius: number }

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
  const rigid = (i: number) => joint.getX(i) >= 0 && joint.getX(i) < 7
  for (let i = 0; i < (src?.count ?? pos.count); i += 3) {
    const j = src ? src.getX(i) : i,
      k = src ? src.getX(i + 1) : i + 1,
      l = src ? src.getX(i + 2) : i + 2
    // An animated vertex can rotate a triangle towards the camera.
    if (rigid(j) && rigid(k) && rigid(l)) {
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

// The local eye is at (0,1,0) + d*(forward + u*right + v*up).
// Test the worst facing at the edges of this sector once, at load time.
// The shirt, shoes and head are fixed. The clapping pose and accessories
// have extra possible positions, supplied by the same model as the shader.
const sectors = 8
const spread = Math.tan(Math.PI / sectors)
const pitch = 0.34
const start = 3
// A bit is set only when the triangle faces away throughout that sector.
// Compute the positions and normal once per pose for all eight directions.
const directions = Array.from({ length: sectors }, (_, i) => {
  const angle = (2 * Math.PI * i) / sectors
  return { x: Math.cos(angle), z: Math.sin(angle) }
})
function sectorIndices(g: THREE.BufferGeometry) {
  const pos = g.attributes.position
  const joint = g.attributes.aPart
  const src = g.index!
  const indices = Array.from({ length: sectors }, (): number[] => [])
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3()
  const gaze: Gaze | undefined = g.userData.crowdGaze
  // Widen the horizontal sector by the full head turn. The two
  // outside rays bound a cone of less than 180 degrees. A normal
  // negative on both stays negative throughout. Interior rays can
  // be shorter, so use their minimum length for the negative bound.
  const halfAngle = Math.atan(spread) + Math.asin(gaze?.sine ?? 0)
  const along = Math.cos(halfAngle), across = Math.sin(halfAngle)
  // The head turns about the neck, slightly behind the sector origin.
  const pad = gaze ? Math.sqrt(2 - 2 * Math.sqrt(1 - gaze.sine ** 2)) * Math.abs(gaze.pivot) / start : 0
  function hidden(turning: boolean) {
    const n = b.sub(a).cross(c.sub(a))
    const offset = n.y - n.dot(a)
    // A negative slope stays negative for every d >= start. Include
    // some slack at silhouettes for matrix and rasterizer rounding.
    const yaw = turning ? pad * Math.hypot(n.x, n.z) : 0
    const slope = pitch * Math.abs(n.y)
    const shift = Math.max(0, offset) / start
    const limit = -0.02 * n.length()
    let mask = 0
    for (let i = 0; i < sectors; i++) {
      const { x, z } = directions[i]
      const forward = n.x * x + n.z * z
      const lateral = n.z * x - n.x * z
      const facing = turning ? along * forward + across * Math.abs(lateral) : forward + spread * Math.abs(lateral)
      if (facing + slope + yaw + shift < limit) mask |= 1 << i
    }
    return mask
  }
  const posed = g.userData.crowdPose as undefined | ((p: THREE.Vector3, joint: number, pose: number) => void)
  function hiddenAt(i: number, j: number, k: number, band: number, pose: number) {
    a.fromBufferAttribute(pos, i)
    b.fromBufferAttribute(pos, j)
    c.fromBufferAttribute(pos, k)
    const turning = band >= 0 && gaze !== undefined && a.y > gaze.neck
    // Straddles the pivot line. The neck tapers from a fixed collar
    // to the rotating skull, so its faces do not move as a rigid unit.
    if (band >= 0 && gaze && (turning !== (b.y > gaze.neck) || turning !== (c.y > gaze.neck))) return 0
    if (pose) {
      posed!(a, band, pose)
      posed!(b, band, pose)
      posed!(c, band, pose)
    }
    return hidden(turning)
  }
  for (let i = 0; i < src.count; i += 3) {
    const j = src.getX(i),
      k = src.getX(i + 1),
      l = src.getX(i + 2)
    const band = joint.getX(j)
    let mask = 0
    if (band === joint.getX(k) && band === joint.getX(l)) {
      if (band >= 0 && band < 7) {
        mask = hiddenAt(j, k, l, band, 0)
      } else if (posed && band >= 7 && band <= 9) {
        // Test the sunglasses and the bare-eye variant. The temple
        // collapses to a point on the latter, so it only has one pose.
        mask = hiddenAt(j, k, l, band, 0)
        if (band !== 9 && mask) mask &= hiddenAt(j, k, l, band, 1)
      } else if (posed && band === 10) {
        // Mouth vertices move only along Y. The eye-side determinant
        // is affine in the opening, so both endpoints bound every pose.
        mask = hiddenAt(j, k, l, band, 1) & hiddenAt(j, k, l, band, 2)
      } else if (posed && g.userData.clapping && band < 0) {
        // Each corner moves by a fixed fraction of one displacement
        // vector. For an arm on one side, all quadratic terms cancel
        // from the signed volume with the eye. Its maximum over the
        // entire clap therefore occurs at one of four extreme poses.
        const side = Math.sign(pos.getX(j))
        if (side && side === Math.sign(pos.getX(k)) && side === Math.sign(pos.getX(l))) {
          mask = hiddenAt(j, k, l, band, 1)
          for (let pose = 2; pose <= 4 && mask; pose++) mask &= hiddenAt(j, k, l, band, pose)
        }
      }
    }
    for (let sector = 0; sector < sectors; sector++) {
      if (!(mask & (1 << sector))) indices[sector].push(j, k, l)
    }
  }
  return indices
}

// Pose matrices have three affine rows. Build the camera transform
// directly in the page cache, sharing the minors with the winding test.
// Retain the general path for projective transforms and near singularities.
export function cachePose(m: ArrayLike<number>, i: number, local: Float64Array, scratch: THREE.Matrix4) {
  const xx = m[i], xy = m[i + 1], xz = m[i + 2]
  const yx = m[i + 4], yy = m[i + 5], yz = m[i + 6]
  const zx = m[i + 8], zy = m[i + 9], zz = m[i + 10]
  const a = xx * yy - xy * yx, b = xx * yz - xz * yx, c = xy * yz - xz * yy
  const det = a * zz - b * zy + c * zx
  if (m[i + 3] || m[i + 7] || m[i + 11] || m[i + 15] !== 1 || Math.abs(det) < 1e-10) {
    scratch.fromArray(m, i)
    if (scratch.determinant() > 0) scratch.invert().toArray(local, i)
    else local[i + 15] = 0
    return
  }
  if (!(det > 0)) {
    local[i + 15] = 0
    return
  }
  const x = m[i + 12], y = m[i + 13], z = m[i + 14]
  const d = zx * y - zy * x, e = zx * z - zz * x, f = zy * z - zz * y
  const inv = 1 / det
  local[i] = (yy * zz - yz * zy) * inv
  local[i + 1] = (xz * zy - xy * zz) * inv
  local[i + 2] = c * inv
  local[i + 4] = (yz * zx - yx * zz) * inv
  local[i + 5] = (xx * zz - xz * zx) * inv
  local[i + 6] = -b * inv
  local[i + 8] = (yx * zy - yy * zx) * inv
  local[i + 9] = (xy * zx - xx * zy) * inv
  local[i + 10] = a * inv
  local[i + 12] = (yy * e - yx * f - yz * d) * inv
  local[i + 13] = (xx * f - xy * e + xz * d) * inv
  local[i + 14] = (y * b - x * c - z * a) * inv
  local[i + 15] = 1
}

function nearPage(local: Float64Array, i: number, eye: THREE.Vector3, first: number) {
  if (!local[i + 15]) return 5
  const x = local[i] * eye.x + local[i + 4] * eye.y + local[i + 8] * eye.z + local[i + 12]
  const y = local[i + 1] * eye.x + local[i + 5] * eye.y + local[i + 9] * eye.z + local[i + 13] - 1
  const z = local[i + 2] * eye.x + local[i + 6] * eye.y + local[i + 10] * eye.z + local[i + 14]
  const ax = Math.abs(x),
    az = Math.abs(z)
  const alongX = az <= spread * ax,
    alongZ = ax <= spread * az
  const d = alongX ? ax : alongZ ? az : (ax + az) * Math.SQRT1_2
  if (d < start || Math.abs(y) > pitch * d) return 5
  if (alongX) return first + (x > 0 ? 0 : 4)
  if (alongZ) return first + (z > 0 ? 2 : 6)
  return first + (x > 0 ? (z > 0 ? 1 : 7) : z > 0 ? 3 : 5)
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

const runSize = 16

// A stand can straddle the lens, even on a distant hairpin.
// Transform the frustum planes into stand coordinates once. Test the
// support of an animated local sphere under the full affine instance
// matrix, including lean, scale and shear. No test in the sun pass.
export class FrontRowView {
  private readonly planes = Array.from({ length: 6 }, () => new THREE.Vector4())
  private readonly transpose = new THREE.Matrix4()

  set(frustum: THREE.Frustum, world: THREE.Matrix4) {
    this.transpose.copy(world).transpose()
    for (let j = 0; j < 6; j++) {
      const { normal, constant } = frustum.planes[j]
      this.planes[j].set(normal.x, normal.y, normal.z, constant).applyMatrix4(this.transpose)
    }
  }

  private readonly bounds: Float64Array

  constructor(capacity = 0) {
    this.bounds = new Float64Array(6 * Math.ceil(capacity / runSize))
  }

  // These are bounds on the centres, not the animated bodies. Retain
  // double precision so cancellation near a plane matches visible().
  // Extending a partially filled run only grows its bounds. A shorter
  // draw can safely keep the larger box until the next pose change.
  includeCentre(index: number, m: ArrayLike<number>) {
    const bounds = this.bounds
    const i = index * 16
    const j = Math.floor(index / runSize) * 6
    const x = m[i + 12] + m[i + 4], y = m[i + 13] + m[i + 5], z = m[i + 14] + m[i + 6]
    if (index % runSize === 0) {
      bounds[j] = bounds[j + 3] = x
      bounds[j + 1] = bounds[j + 4] = y
      bounds[j + 2] = bounds[j + 5] = z
    } else {
      bounds[j] = Math.min(bounds[j], x)
      bounds[j + 1] = Math.min(bounds[j + 1], y)
      bounds[j + 2] = Math.min(bounds[j + 2], z)
      bounds[j + 3] = Math.max(bounds[j + 3], x)
      bounds[j + 4] = Math.max(bounds[j + 4], y)
      bounds[j + 5] = Math.max(bounds[j + 5], z)
    }
  }

  // If the corner nearest the outside is inside every plane, so is
  // every centre in this run. The full test below never rejects a
  // sphere whose centre is inside, even under shear or reflection.
  inside(first: number) {
    const bounds = this.bounds, i = (first / runSize) * 6
    for (let j = 0; j < 6; j++) {
      const p = this.planes[j]
      const x = bounds[i + (p.x < 0 ? 3 : 0)]
      const y = bounds[i + (p.y < 0 ? 4 : 1)]
      const z = bounds[i + (p.z < 0 ? 5 : 2)]
      if (p.x * x + p.y * y + p.z * z + p.w < 0) return false
    }
    return true
  }

  visible(m: ArrayLike<number>, k: number) {
    // All poses fit a 1.25 m radius sphere about (0, 1, 0). The hand
    // pivots at the shoulder, 0.38 m from this centre, with reach <0.82 m.
    const x = m[k + 12] + m[k + 4],
      y = m[k + 13] + m[k + 5],
      z = m[k + 14] + m[k + 6]
    for (let j = 0; j < 6; j++) {
      const p = this.planes[j]
      const d = p.x * x + p.y * y + p.z * z + p.w
      if (d >= 0) continue
      const u = p.x * m[k] + p.y * m[k + 1] + p.z * m[k + 2]
      const v = p.x * m[k + 4] + p.y * m[k + 5] + p.z * m[k + 6]
      const w = p.x * m[k + 8] + p.y * m[k + 9] + p.z * m[k + 10]
      if (d * d > 1.25 ** 2 * (u * u + v * v + w * w)) return false
    }
    return true
  }
}

// Match Three's reserved restart index. The typed storage is shared,
// while each page gets its own disposable BufferAttribute.
function compactIndex(ids: number[]) {
  for (let i = 0; i < ids.length; i++) if (ids[i] >= 65535) return new Uint32Array(ids)
  return new Uint16Array(ids)
}

// Only the immutable model determines which faces can be omitted. Prepare
// the lists when registering the stand, before a camera encounters it.
// Individual pages still own their GPU buffers and animated instance data.
export function prepareFacingIndices(g: THREE.BufferGeometry, frontRow?: THREE.BufferGeometry, backRow?: THREE.BufferGeometry) {
  const outer = backRow?.userData.crowd && backRow.index && backRow.hasAttribute('aPart') ? backRow : undefined
  const segmented = frontRow && frontRow.userData.crowd && frontRow.index && frontRow.hasAttribute('aPart')
  const main = Array.from({ length: full }, (_, i) => quadrantIndex(g, i & 1 ? 1 : -1, i & 2 ? 1 : -1))
  const front = segmented && frontRow ? sectorIndices(frontRow) : []
  const back = outer ? [quadrantIndex(outer, -1, -1), quadrantIndex(outer, 1, -1)] : []
  return { main: main.map(compactIndex), front: front.map(compactIndex), back: back.map(compactIndex) }
}

// A clipped stand can shift in the source page while most spectators
// keep exactly the same slot in their camera bucket. Keep the two upload
// ranges independent, including when a fan changes only their shirt.
function copyChangedSlot(to: THREE.InstancedBufferAttribute, dst: number, from: THREE.InstancedBufferAttribute, src: number) {
  const size = to.itemSize
  for (let k = 0; k < size; k++) {
    if (Object.is(to.array[dst * size + k], from.array[src * size + k])) continue
    to.copyAt(dst, from, src)
    return true
  }
  return false
}

// Only the shared camera page is partitioned. The sun still sees the
// original shadow casters. Three visits children even when this page
// rejects its own draw. A small or unsupported view draws the page as is.
export function useFacingInstances(
  source: THREE.InstancedMesh,
  eye: THREE.Vector3,
  frontRow?: THREE.BufferGeometry,
  backRow?: THREE.BufferGeometry,
  projection?: THREE.Vector4,
  onFrontRow?: (draw: THREE.InstancedMesh) => void,
  indices = prepareFacingIndices(source.geometry, frontRow, backRow),
) {
  const g = source.geometry
  if (!g.boundingBox) g.computeBoundingBox()
  const capacity = source.instanceMatrix.count
  // Reserve only two directional draws for the last row, where most
  // spectators face the rider from a verge on either side. Use the
  // uncut back row (slot 6) for the other directions, overhead and zoom.
  const outer = backRow?.userData.crowd && backRow.index && backRow.hasAttribute('aPart') ? backRow : undefined
  if (outer && !outer.boundingBox) outer.computeBoundingBox()
  // DrawPage shares the source attributes, not its userData. The detail
  // meshes retain the original pose limits even on a batched stand.
  const gaze: Gaze | undefined = frontRow?.userData.crowdGaze ?? g.userData.crowdGaze
  const attentionSq = gaze ? (gaze.radius + .05) ** 2 : 0
  const firstSector = backRow ? 7 : frontRow ? 6 : 5
  const segmented = indices.front.length > 0
  const last = firstSector + indices.front.length
  const parts = Array.from({ length: last + (outer ? 2 : 0) }, (_, i) => {
    const model = (i === 6 || i >= last) && backRow ? backRow : i >= 5 && frontRow ? frontRow : g
    const part = new THREE.BufferGeometry()
    for (const [key, attr] of Object.entries(model.attributes)) part.setAttribute(key, attr)
    if (i >= last) part.setIndex(new THREE.BufferAttribute(indices.back[i - last], 1))
    else if (i >= firstSector) part.setIndex(new THREE.BufferAttribute(indices.front[i - firstSector], 1))
    else if (i < full) part.setIndex(new THREE.BufferAttribute(indices.main[i], 1))
    else part.setIndex(model.index)
    // All directions share a single source. Never reserve a full stand
    // of matrices and colours for each direction before a fan enters it.
    const mesh = new THREE.InstancedMesh(part, source.material, 0)
    mesh.name = source.name + ' · ' + i
    mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = mesh.frustumCulled = false
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(0), 3)
    // On the two opaque race stands, draw the nearest supporters first.
    // The full sun pass is independent of the order of these camera pages.
    const opaque = source.material instanceof THREE.MeshLambertMaterial && !source.material.transparent
    const row = model === backRow ? 2 : model === frontRow ? 0 : 1
    const race = segmented && opaque && source.renderOrder === -0.125
    mesh.renderOrder = race ? -0.125 + row * 0.001 : source.renderOrder
    if (race && row === 0) onFrontRow?.(mesh)
    source.add(mesh)
    return { mesh, slots: new Int32Array(0), first: capacity, last: -1, firstTint: capacity, lastTint: -1 }
  })
  // Count first, then grow a bucket at most once per camera cut. Three owns
  // the GL buffers for a rendered instance mesh. Release the old pair
  // before replacing it and invalidate only this bucket's slot cache.
  function reserve(part: (typeof parts)[number]) {
    const { mesh, slots } = part
    if (mesh.count <= slots.length) return
    const n = Math.min(capacity, Math.max(32, THREE.MathUtils.ceilPowerOfTwo(mesh.count)))
    if (slots.length) mesh.dispose()
    mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(16 * n), 16).setUsage(THREE.DynamicDrawUsage)
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3 * n), 3).setUsage(THREE.DynamicDrawUsage)
    part.slots = new Int32Array(n).fill(-1)
  }
  const assignment = new Int8Array(capacity)
  const depth = new THREE.Vector4()
  const viewer = new THREE.Vector3(),
    inverse = new THREE.Matrix4()
  // Spectators lean towards the road. Retain the full inverse for each
  // pose so that a moving camera costs only a point transform per person.
  const local = new Float64Array(16 * capacity)
  let mapped = 0, mappedVersion = -1
  let version = -1,
    colorVersion = -1
  source.frustumCulled = true
  const view = segmented ? new FrontRowView(capacity) : undefined
  let previousCount = 0
  source.intersectsFrustum = (frustum) => {
    for (const part of parts) {
      part.mesh.count = 0
      part.mesh.visible = false
      part.first = part.firstTint = capacity
      part.last = part.lastTint = -1
    }
    if (
      (!frontRow && source.count < 128) ||
      !Number.isFinite(eye.x) ||
      !(source.material instanceof THREE.MeshLambertMaterial) ||
      source.material.side !== THREE.FrontSide ||
      source.material.wireframe ||
      source.matrixWorld.determinant() === 0
    )
      return true
    const rider = source.material.userData.cheerClock?.villageRider?.value as THREE.Vector2 | undefined
    const mat = source.instanceMatrix,
      colors = source.instanceColor!
    // If every retained spectator still belongs to the same bucket,
    // the packed buffers already contain the right prefix in source order.
    let reuse = source.count <= previousCount
    if (mat.version !== version || colors.version !== colorVersion) {
      reuse = false
      for (const { slots } of parts) slots.fill(-1)
      // Direct users can change a whole batch without reporting a
      // range. A skipped update invalidates every cached inverse.
      if (mat.version !== mappedVersion) {
        mapped = 0
        mappedVersion = mat.version
      }
      version = mat.version
      colorVersion = colors.version
    }
    // A cached trailing stand can reappear without a new buffer version.
    for (; mapped < source.count; mapped++) {
      const i = mapped * 16
      view?.includeCentre(mapped, mat.array)
      cachePose(mat.array, i, local, inverse)
      // Cache both distance thresholds in the unused bottom row of
      // this affine transform. They change only with the instance pose.
      const x = mat.array[i + 12]
      local[i + 3] = (30 + Math.abs(x % 7)) ** 2
      local[i + 7] = 10 - Math.abs(x % 2)
    }
    // A multi-view camera can see objects outside any one eye's frustum.
    const clip = !!view && 'planes' in frustum
    if (clip) view.set(frustum, source.matrixWorld)
    viewer.copy(eye).applyMatrix4(inverse.copy(source.matrixWorld).invert())
    if (backRow && projection) depth.copy(projection).applyMatrix4(inverse.copy(source.matrixWorld).transpose())
    let partial: FrontRowView | undefined
    for (let i = 0; i < source.count; i++) {
      if (clip && i % runSize === 0) partial = view.inside(i) ? undefined : view
      // Keep the detailed mesh on both sides of the road.
      // Offset the changeover per person, including after camera cuts.
      const k = i * 16
      const x = mat.array[k + 12],
        z = mat.array[k + 14]
      if (partial && !partial.visible(mat.array, k)) {
        if (assignment[i] !== -1) reuse = false
        assignment[i] = -1
        continue
      }
      const dx = x - viewer.x,
        dz = z - viewer.z
      let page: number
      if (frontRow && dx * dx + dz * dz < local[k + 3]) page = segmented ? nearPage(local, k, viewer, firstSector) : 5
      else {
        // A rider and a roadside TV camera can be far apart. Only the
        // rider triggers head turns. Keep the uncut model in that zone
        // and reuse the cheaper fixed-head quadrants everywhere else.
        const turning = rider && (x - rider.x) ** 2 + (z - rider.y) ** 2 < attentionSq
        if (
          backRow &&
          projection &&
          (depth.x * x + depth.y * mat.array[k + 13] + depth.z * z + depth.w) * local[k + 7] >
            Math.abs(mat.array[k + 5])
        ) {
          const side = outer && !turning ? quadrant(local, k, viewer, outer.boundingBox!) : full
          page = side < 2 ? last + side : 6
        } else page = turning ? full : quadrant(local, k, viewer, g.boundingBox!)
      }
      if (assignment[i] !== page) reuse = false
      assignment[i] = page
      parts[page].mesh.count++
    }
    previousCount = source.count
    if (!reuse) {
      for (const part of parts) {
        reserve(part)
        part.mesh.count = 0
      }
      for (let i = 0; i < source.count; i++) {
        const page = assignment[i]
        if (page < 0) continue
        const part = parts[page]
        const { mesh, slots } = part
        const dst = mesh.count++
        if (slots[dst] === i) continue
        slots[dst] = i
        if (copyChangedSlot(mesh.instanceMatrix, dst, mat, i)) {
          if (part.first === capacity) part.first = dst
          part.last = dst
        }
        if (copyChangedSlot(mesh.instanceColor!, dst, colors, i)) {
          if (part.firstTint === capacity) part.firstTint = dst
          part.lastTint = dst
        }
      }
    }
    for (const { mesh, first, last, firstTint, lastTint } of parts) {
      if (!mesh.count) continue
      mesh.receiveShadow = source.receiveShadow
      mesh.matrixWorld.copy(source.matrixWorld)
      mesh.visible = true
      mesh.boundingSphere = source.boundingSphere
      if (last >= first) dirtyInstances(mesh.instanceMatrix, first, last - first + 1)
      if (lastTint >= firstTint) dirtyInstances(mesh.instanceColor!, firstTint, lastTint - firstTint + 1)
    }
    return false
  }
  source.addEventListener('dispose', () => {
    for (const { mesh } of parts) {
      mesh.geometry.dispose()
      mesh.dispose()
    }
  })

  // The draw page knows where it wrote. A newly clipped section of
  // road need not invalidate the inverse transforms of earlier stands.
  // Restart at a run boundary to rebuild its exact centre bounds.
  return (first: number) => {
    const next = source.instanceMatrix.version
    mapped = next === mappedVersion + 1 ? Math.min(mapped, first - first % runSize) : 0
    mappedVersion = next
  }
}
