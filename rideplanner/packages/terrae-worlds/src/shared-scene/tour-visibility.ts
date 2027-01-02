import type { RidgeCover } from './ridge-cover'
import { StageBox } from '../../stage-box'
import { dirtyInstances } from '../../instance-updates'
import * as THREE from 'three'

// A stage is built in 320 m sectors. A single batch can straddle the camera,
// a hairpin and the shadow box. Cull smaller runs of instances independently
// in each pass. Keep the source intact for repainting, contacts and seeks.
type View = Parameters<THREE.Mesh['intersectsFrustum']>[0]
type Run = { first: number; end: number; bounds: THREE.Box3 }
const vertex = new THREE.Vector3()
const matrix = new THREE.Matrix4()
const box = new THREE.Box3()
const transformed = new THREE.Box3()

function translationOnly(m: THREE.Matrix4['elements']) {
  return m[0] === 1 && m[5] === 1 && m[10] === 1 && m[15] === 1 &&
    m[1] === 0 && m[2] === 0 && m[3] === 0 && m[4] === 0 && m[6] === 0 &&
    m[7] === 0 && m[8] === 0 && m[9] === 0 && m[11] === 0
}

function isIdentity({ elements: m }: THREE.Matrix4) {
  return translationOnly(m) && m[12] === 0 && m[13] === 0 && m[14] === 0
}

function inside(view: View, bounds: THREE.Box3, world: THREE.Matrix4 | null) {
  return view.intersectsBox(world ? transformed.copy(bounds).applyMatrix4(world) : bounds)
}

// Stands on a tile can stretch across a valley. Keep the sphere test
// for the entire row, then check the last visible box first. The hint is
// only an index. Every eye and shadow camera still tests its own planes.
export function clipPlacements(mesh: THREE.InstancedMesh, boxes: readonly THREE.Box3[]) {
  const shape = mesh.geometry
  const offset = new THREE.Vector3()
  const bounds = new THREE.Box3()
  let last = 0
  mesh.intersectsFrustum = view => {
    if (!view.intersectsObject(mesh)) return false
    if (mesh.geometry !== shape) return true
    const world = mesh.matrixWorld
    const m = world.elements
    // Translation is the usual ride origin. Transforming the eight
    // corners is only necessary for a more general world transform.
    const shift = translationOnly(m)
    if (shift) offset.setFromMatrixPosition(world)
    for (let i = 0, j = last; i < boxes.length; i++) {
      bounds.copy(boxes[j])
      if (view.intersectsBox(shift ? bounds.translate(offset) : bounds.applyMatrix4(world))) {
        last = j
        return true
      }
      if (++j === boxes.length) j = 0
    }
    return false
  }
}

type Bands = { boxes: THREE.Box3[]; limits: Float64Array }
const bandSize = 16
// Even a short stand can stay wholly in view through a bend. One box
// represents up to sixteen runs. Keep direct tests for the tiniest stands.
const minStand = 5
function groupBounds(runs: Run[], minimum = 2 * bandSize) {
  if (runs.length < minimum) return
  // The camera and sun revisit these same bounds. Store XYZ lows and
  // highs together so a crossing plane can walk the band in order.
  // Keep the original precision at the edge of the view.
  const boxes: THREE.Box3[] = []
  const limits = new Float64Array(runs.length * 6)
  for (let i = 0; i < runs.length; i += bandSize) {
    const bounds = new THREE.Box3()
    for (let j = i; j < Math.min(runs.length, i + bandSize); j++) {
      const box = runs[j].bounds
      bounds.union(box)
      box.min.toArray(limits, j * 6)
      box.max.toArray(limits, j * 6 + 3)
    }
    boxes.push(bounds)
  }
  return { boxes, limits }
}

function boundsFor(mesh: THREE.InstancedMesh, separate: boolean) {
  const geo = mesh.geometry
  if (!geo.boundingBox) geo.computeBoundingBox()
  const runs: Run[] = []
  // Runs are in the original order, including coplanar architectural details.
  // Never combine two buildings on opposite sides of the street.
  const crowd = geo.userData.crowd === true
  // One detailed crown can cost more than an entire roadside fence.
  // Keep the wind margin and test its own bounds in each pass instead of
  // sending four trees to the GPU when only one branch is on screen.
  const limit = separate ? 1 : mesh.name === 'box' ? 32 : 4
  let run: Run | undefined
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix)
    if (crowd) {
      // The instantaneous mesh box misses waving hands, but uniform
      // padding on every side also sweeps the next row into the sun
      // pass. Project the same animated sphere as FrontRowView through
      // the full instance transform (including lean and nonuniform size).
      const m = matrix.elements
      const x = m[12] + m[4], y = m[13] + m[5], z = m[14] + m[6]
      const dx = 1.25 * Math.sqrt(m[0] ** 2 + m[4] ** 2 + m[8] ** 2)
      const dy = 1.25 * Math.sqrt(m[1] ** 2 + m[5] ** 2 + m[9] ** 2)
      const dz = 1.25 * Math.sqrt(m[2] ** 2 + m[6] ** 2 + m[10] ** 2)
      box.min.set(x - dx, y - dy, z - dz)
      box.max.set(x + dx, y + dy, z + dz)
    } else box.copy(geo.boundingBox!).applyMatrix4(matrix)
    if (!run || i - run.first >= limit || run.bounds.distanceToPoint(box.getCenter(vertex)) > 18) {
      run = { first: i, end: i + 1, bounds: box.clone() }
      runs.push(run)
    } else {
      run.bounds.union(box)
      run.end++
    }
  }
  // Allow for the moving branches, sleeves, hats and feet in the vertex shaders.
  if (!crowd) for (const r of runs) r.bounds.expandByScalar(1.6)
  return runs
}

export function clipBatch(
  source: THREE.InstancedMesh,
  shadow: THREE.Frustum,
  casters?: Pick<THREE.Frustum, 'intersectsBox'>,
  landform = false,
  cover?: RidgeCover,
) {
  if (!source.instanceColor || source.morphTexture) return
  // Small props don't need a second instance buffer, but repeat across
  // many sectors. Let their visible instances join the same camera page.
  // A single cliff section can contain over 11,000 triangles. Even a
  // short run can span both sides of a bend or most of the horizon.
  const canopy = source.geometry.hasAttribute('aLeaf')
  if (source.count < (landform ? 2 : canopy ? 4 : 12)) {
    source.userData.sharedScenery = true
    if (source.count > 1 && (canopy || source.name === 'chalet' || source.name === 'cottage'))
      source.userData.cameraInstances = true
    return
  }
  const caster = !!source.userData.caster
  const colors = source.instanceColor
  let runs: Run[] | undefined
  let bands: Bands | undefined
  // The full batch remains the transform and visibility parent. The two
  // instance buffers are populated only when this sector first comes into view.
  source.userData.caster = false
  source.intersectsFrustum = () => false
  function pass(depth: boolean) {
    // A standard, opaque depth pass only reads XYZ, so seams at the
    // borders of different pigments need not invoke the shader twice.
    const model = source.geometry
    const geometry = !depth ? model : model instanceof StageBox ? model.depth : stageDepth(model)
    const draw = new THREE.InstancedMesh(geometry, source.material, 0)
    draw.name = source.name + (depth ? '/depth' : '/view')
    draw.userData.caster = depth
    draw.userData.sharedScenery = !depth
    draw.userData.sharedCaster = depth
    // Both passes are identity children of the same stand. Keep their
    // transform in sync even when a hidden sector returns after a seek.
    draw.matrixAutoUpdate = draw.matrixWorldAutoUpdate = false
    draw.matrixWorld = source.matrixWorld
    draw.renderOrder = source.renderOrder
    source.add(draw)
    let masks: Uint16Array | undefined
    let colorVersion = -1
    draw.intersectsFrustum = (frustum) => {
      if (depth !== (frustum === shadow)) return false
      if (!runs) {
        runs = boundsFor(source, canopy || landform)
        bands = groupBounds(runs, minStand)
        if (!source.boundingSphere) source.computeBoundingSphere()
        source.boundingSphere!.radius += 1.6
      }
      draw.boundingSphere = source.boundingSphere
      // The box pass also needs this check. On an untransformed stand
      // the local sphere is already in world space for either camera.
      const world = isIdentity(draw.matrixWorld) ? null : draw.matrixWorld
      const sphere = draw.boundingSphere
      if (!world && sphere && frustum.intersectsObject === THREE.Frustum.prototype.intersectsObject) {
        if (!frustum.intersectsSphere(sphere)) return false
      } else if (!frustum.intersectsObject(draw)) return false
      if (!masks) {
        masks = new Uint16Array(Math.ceil(runs.length / bandSize))
        draw.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(source.count * 16), 16).setUsage(
          THREE.DynamicDrawUsage,
        )
        if (!depth)
          draw.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(source.count * 3), 3).setUsage(
            THREE.DynamicDrawUsage,
          )
      }
      const repaint = !depth && colors.version !== colorVersion
      // Record the exact surviving runs, including gaps. A turn can swap
      // two equally large sets. Camera and sun each keep their own masks.
      const groups = bands
      const packed = !!groups && !world && frustum instanceof THREE.Frustum
      let firstChanged = source.count
      for (let b = 0; b < masks.length; b++) {
        const first = b * bandSize, end = Math.min(first + bandSize, runs.length)
        const all = (1 << (end - first)) - 1
        let mask = packed ? ribbonMask(frustum, groups, first, end, all) : all
        // The receiving area and the nearest ridge can move even while
        // the same band stays in the camera. Recheck both before reuse.
        if (!packed || (depth ? casters : cover)) {
          for (let left = mask; left; left &= left - 1) {
            const bit = left & -left
            const run = runs[first + 31 - Math.clz32(bit)]
            const bounds = world ? transformed.copy(run.bounds).applyMatrix4(world) : run.bounds
            if ((!packed && !frustum.intersectsBox(bounds)) ||
                (depth && casters && !casters.intersectsBox(bounds)) ||
                (!depth && !world && cover?.hides(bounds))) mask &= ~bit
          }
        }
        const delta = masks[b] ^ mask
        if (delta) {
          if (firstChanged === source.count) firstChanged = runs[first + 31 - Math.clz32(delta & -delta)].first
          masks[b] = mask
        }
      }
      if (firstChanged === source.count && !repaint) return draw.count > 0
      let length = 0, from = 0
      for (let b = 0; b < masks.length; b++) {
        for (let bits = masks[b]; bits;) {
          // Consecutive runs also occupy adjacent source buffers. One
          // copy covers them all, without changing coplanar draw order.
          let bit = bits & -bits
          let i = b * bandSize + 31 - Math.clz32(bit)
          const first = runs[i].first
          bits ^= bit
          while (bits & (bit << 1)) {
            bit <<= 1
            bits ^= bit
            i++
          }
          const end = runs[i].end
          // Preserve the unchanged prefix even if a run grew into it.
          const update = Math.min(end, Math.max(first, firstChanged))
          from += update - first
          if (update < end)
            draw.instanceMatrix.array.set(source.instanceMatrix.array.subarray(update * 16, end * 16), (length + update - first) * 16)
          const tint = repaint ? first : update
          if (tint < end)
            draw.instanceColor?.array.set(colors.array.subarray(tint * 3, end * 3), (length + tint - first) * 3)
          length += end - first
        }
      }
      draw.count = length
      if (length > from) dirtyInstances(draw.instanceMatrix, from, length - from)
      if (draw.instanceColor) {
        const start = repaint ? 0 : from
        if (length > start) dirtyInstances(draw.instanceColor, start, length - start)
        colorVersion = colors.version
      }
      return length > 0
    }
  }
  pass(false)
  if (caster) pass(true)
}

// Reject the whole band before testing a single tile. Each remaining
// plane only needs the furthest corner of each box along its normal.
function ribbonMask(view: THREE.Frustum, bands: Bands, first: number, end: number, mask: number) {
  const { min, max } = bands.boxes[first / bandSize]
  let crossing = 0
  for (let j = 0; j < 6; j++) {
    const { normal: n, constant } = view.planes[j]
    const x = n.x > 0, y = n.y > 0, z = n.z > 0
    if (n.x * (x ? max : min).x + n.y * (y ? max : min).y + n.z * (z ? max : min).z + constant < 0) return 0
    if (n.x * (x ? min : max).x + n.y * (y ? min : max).y + n.z * (z ? min : max).z + constant < 0) crossing |= 1 << j
  }
  const limits = bands.limits
  for (; crossing; crossing &= crossing - 1) {
    const { normal: n, constant } = view.planes[31 - Math.clz32(crossing & -crossing)]
    const x = n.x > 0 ? 3 : 0, y = n.y > 0 ? 4 : 1, z = n.z > 0 ? 5 : 2
    for (let i = first; i < end; i++) {
      const offset = i * 6
      if (n.x * limits[offset + x] + n.y * limits[offset + y] + n.z * limits[offset + z] + constant < 0)
        mask &= ~(1 << (i - first))
    }
    if (!mask) return 0
  }
  return mask
}

// Some tiles share a camera draw even when only a few of their trees
// are on screen. Reuse the stage bounds and the ribbon's plane masks,
// but gather directly into the camera page. Shadow passes, contacts,
// seasonal repainting and the two tree silhouettes keep the full source.
export class CameraInstances {
  private runs: Run[] = []
  private bands?: Bands
  private masks: number[] = []
  private readonly world = new THREE.Matrix4()
  private geometry?: THREE.BufferGeometry
  private matrices?: THREE.InstancedBufferAttribute
  private version = -1
  count = 0
  revision = 0

  update(mesh: THREE.InstancedMesh, view: THREE.Frustum, casters?: Pick<THREE.Frustum, 'intersectsBox'>) {
    if (
      mesh.geometry !== this.geometry || this.matrices !== mesh.instanceMatrix ||
      mesh.instanceMatrix.version !== this.version || mesh.count !== this.runs.length ||
      !mesh.matrixWorld.equals(this.world)
    ) {
      this.geometry = mesh.geometry
      this.matrices = mesh.instanceMatrix
      this.version = mesh.instanceMatrix.version
      this.world.copy(mesh.matrixWorld)
      this.runs = boundsFor(mesh, true)
      if (!isIdentity(this.world)) for (const run of this.runs) run.bounds.applyMatrix4(this.world)
      this.bands = groupBounds(this.runs, minStand)
      this.masks.length = 0
      this.count = 0
      this.revision++
    }
    const runs = this.runs, bands = this.bands, masks = this.masks
    let changed = false
    for (let first = 0, b = 0; first < runs.length; first += bandSize, b++) {
      const end = Math.min(first + bandSize, runs.length)
      let mask = (1 << (end - first)) - 1
      if (bands) mask = ribbonMask(view, bands, first, end, mask)
      // A cut can change the receivers even with an unchanged light.
      // Compare only after both visibility tests, including tiny stands.
      if (!bands || casters) {
        for (let bits = mask; bits; bits &= bits - 1) {
          const bit = bits & -bits
          const bounds = runs[first + 31 - Math.clz32(bit)].bounds
          if ((!bands && !view.intersectsBox(bounds)) || (casters && !casters.intersectsBox(bounds))) mask ^= bit
        }
      }
      if (mask !== masks[b]) {
        masks[b] = mask
        changed = true
      }
    }
    if (!changed) return
    this.revision++
    // Store just the 16-bit selections. Most frames retain the same
    // order, and a completely visible stand uses the source directly.
    let count = 0
    for (let b = 0; b < masks.length; b++) {
      for (let bits = masks[b]; bits; bits &= bits - 1) count++
    }
    this.count = count
  }

  copy(source: THREE.InstancedBufferAttribute, target: THREE.InstancedBufferAttribute, offset: number) {
    const stride = source.itemSize
    let dest = offset * stride
    for (let b = 0; b < this.masks.length; b++) {
      for (let bits = this.masks[b]; bits; bits &= bits - 1) {
        const start = (b * bandSize + 31 - Math.clz32(bits & -bits)) * stride
        for (let j = 0; j < stride; j++) target.array[dest++] = source.array[start + j]
      }
    }
  }
}

// No decimation. Partition the original triangles into small tiles, keeping
// shared normals and the simulation's complete, immutable road-contact index.
export function clipRibbon(mesh: THREE.Mesh, columns?: number) {
  const g = mesh.geometry,
    pos = g.getAttribute('position'),
    index = g.index
  if (!index || index.count < 1500) return
  const source = index.array
  const ordered = source.slice()
  const runs: Run[] = []
  let length = 0
  function tile(base: number, stride: number, width: number, height: number) {
    const first = length,
      bounds = new THREE.Box3()
    for (let i = 0; i < height; i++) {
      const start = base + stride * i
      for (let j = start; j < start + width; j++) {
        const k = source[j]
        bounds.expandByPoint(vertex.fromBufferAttribute(pos, k))
        ordered[length++] = k
      }
    }
    runs.push({ first, end: length, bounds: bounds.expandByScalar(0.35) })
  }
  if (columns) {
    const row = (columns - 1) * 6,
      rows = source.length / row
    // On dense valley grids draw the near slopes across the road
    // before going deeper. Wider tiles keep the number of visibility
    // checks close to that of the narrow ribbons.
    const dense = columns > 48
    const width = dense ? 14 : 6, height = dense ? 8 : 24
    for (let i = 0; i < rows; i += height)
      for (let j = 0; j < columns - 1; j += width)
        tile(i * row + j * 6, row, Math.min(width, columns - 1 - j) * 6, Math.min(height, rows - i))
  } else {
    for (let j = 0; j < source.length; j += 768) tile(j, 0, Math.min(768, source.length - j), 1)
  }
  const bands = groupBounds(runs)
  const clipped = new THREE.BufferAttribute(source.slice(), 1).setUsage(THREE.DynamicDrawUsage)
  g.setIndex(clipped)
  // A tile entering at the near end used to shift the entire visible
  // index buffer. Slide the draw range instead. Keep the longest stretch
  // of unchanged bands at its existing address, without reordering faces.
  const groups = Math.ceil(runs.length / bandSize)
  const masks = new Uint16Array(groups)
  const sizes = new Uint32Array(groups)
  g.setDrawRange(0, 0)
  mesh.intersectsFrustum = (frustum) => {
    const world = isIdentity(mesh.matrixWorld) ? null : mesh.matrixWorld
    let count = 0,
      previous = g.drawRange.start
    let unchanged = 0,
      keep = 0,
      start = previous,
      prefix = 0
    let changed = false
    for (let b = 0; b < groups; b++) {
      const first = b * bandSize
      const end = Math.min(first + bandSize, runs.length)
      const all = (1 << (end - first)) - 1
      let mask = 0
      if (bands && !world && frustum instanceof THREE.Frustum) {
        mask = ribbonMask(frustum, bands, first, end, all)
      } else {
        for (let i = first; i < end; i++) if (inside(frustum, runs[i].bounds, world)) mask |= 1 << (i - first)
      }
      previous += sizes[b]
      if (masks[b] === mask) {
        count += sizes[b]
        unchanged += sizes[b]
        if (unchanged > keep) {
          keep = unchanged
          prefix = count - keep
          start = previous - count
        }
        continue
      }
      changed = true
      unchanged = 0
      masks[b] = mask
      let size = 0
      if (mask === all) size = runs[end - 1].end - runs[first].first
      else if (mask) {
        for (let i = first; i < end; i++) if (mask & (1 << (i - first))) size += runs[i].end - runs[i].first
      }
      sizes[b] = size
      count += size
    }
    if (!changed) return count > 0
    // First view, a jump, or a full buffer. Leave triangle-aligned
    // headroom at both ends for the next movements of the camera.
    if (!keep || start < 0 || start + count > source.length) {
      start = Math.floor((source.length - count) / 6) * 3
      prefix = count
      keep = 0
    }
    g.setDrawRange(start, count)
    if (keep === count) return count > 0
    let at = 0
    for (let b = 0; b < groups; b++) {
      const mask = masks[b]
      if (!mask) continue
      if (at >= prefix && at < prefix + keep) {
        at += sizes[b]
        continue
      }
      const first = b * bandSize
      const end = Math.min(first + bandSize, runs.length)
      if (mask === (1 << (end - first)) - 1) {
        clipped.array.set(ordered.subarray(runs[first].first, runs[end - 1].end), start + at)
        at += sizes[b]
      } else {
        for (let i = first; i < end; i++) {
          if (!(mask & (1 << (i - first)))) continue
          const run = runs[i]
          clipped.array.set(ordered.subarray(run.first, run.end), start + at)
          at += run.end - run.first
        }
      }
    }
    clipped.clearUpdateRanges()
    if (prefix) clipped.addUpdateRange(start, prefix)
    if (count > prefix + keep) clipped.addUpdateRange(start + prefix + keep, count - prefix - keep)
    clipped.needsUpdate = true
    return true
  }
}

const depthModels = new WeakMap<THREE.BufferGeometry['attributes'][string], {
  index: THREE.BufferGeometry['index']
  depth: THREE.BufferGeometry
}>()

// A short stand may go straight to the shared sun draw without clipBatch.
// Its colour and depth indices must still describe the same triangles.
// A view with its own index can select a different subset of the model.
export function stageDepth(model: THREE.BufferGeometry) {
  const view = depthModels.get(model.attributes.position)
  if (!view || view.index !== model.index || model.groups.length || model.morphAttributes.position) return model
  if (model.drawRange.start || model.drawRange.count !== Infinity) return model
  return view.depth
}

// Blender exports face corners. Reuse an existing corner only if *every*
// attribute matches (including normals, joint IDs and material colours).
// Keep the full vertex attributes for the engine's seasonal colour passes.
export function indexStageModel(g: THREE.BufferGeometry) {
  if (g.index || g.attributes.position.count < 48) return
  const pos = g.attributes.position
  const attributes = Object.values(g.attributes).filter((a) => a !== pos)
  // Only process the per-vertex, tightly packed arrays from the model kit.
  if (attributes.some((a) => a instanceof THREE.InterleavedBufferAttribute || a.count !== pos.count)) return
  const count = pos.count
  const crowd = g.userData.crowd
  const xyz: number[] = [], depthPose: number[] = []
  const indices = new Array<number>(count)
  const depthIndex = new Array<number>(count)

  // A bucket only narrows the search. Check exact XYZ, arm pose and
  // attributes before sharing a corner. Link only distinct vertices so
  // repeated faces can't make a long chain. Preserve first occurrence order.
  const buckets = new Int32Array(2 ** Math.ceil(Math.log2(count))).fill(-1)
  const links = new Int32Array(count)
  let distinct = 0
  for (let i = 0; i < count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const pose = crowd && g.attributes.aPart.getX(i) < 0 ? -1 : 0
    const key = Math.imul(x * 1000, 73856093) ^ Math.imul(y * 1000, 19349663) ^ Math.imul(z * 1000, 83492791)
    const slot = key & (buckets.length - 1)
    let corner = -1, match = -1
    search: for (let k = buckets[slot]; k !== -1; k = links[k]) {
      if (pos.getX(k) !== x || pos.getY(k) !== y || pos.getZ(k) !== z) continue
      if (crowd && depthPose[depthIndex[k]] !== pose) continue
      corner = depthIndex[k]
      for (const { array, itemSize } of attributes) {
        for (let j = 0; j < itemSize; j++)
          if (array[k * itemSize + j] !== array[i * itemSize + j]) continue search
      }
      match = k
      break
    }
    if (corner === -1) {
      corner = xyz.length / 3
      xyz.push(x, y, z)
      if (crowd) depthPose.push(pose)
    }
    depthIndex[i] = corner
    if (match === -1) {
      distinct++
      links[i] = buckets[slot]
      buckets[slot] = match = i
    }
    indices[i] = match
  }
  if (distinct < 0.95 * count) g.setIndex(indices)
  // Trees have per-stand fade attributes, but share the same position
  // attribute and can all use one depth buffer throughout the stage.
  if (xyz.length / 3 < distinct) {
    const depth = new THREE.BufferGeometry()
    depth.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
    if (g.userData.crowd) depth.setAttribute('aPart', new THREE.Float32BufferAttribute(depthPose, 1))
    depth.setIndex(depthIndex)
    depthModels.set(pos, { index: g.index, depth })
    g.addEventListener('dispose', () => {
      depthModels.delete(pos)
      depth.dispose()
    })
  }
}
