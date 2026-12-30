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
const identity = new THREE.Matrix4()

function inside(view: View, bounds: THREE.Box3, world: THREE.Matrix4 | null) {
  return view.intersectsBox(world ? transformed.copy(bounds).applyMatrix4(world) : bounds)
}

// Neighbouring road strips and spectator runs often lie entirely on one
// side of a frustum plane. Classify their union once. Only boundary groups
// need individual tests. A caster still has to pass the receiver test.
const bandSize = 16
function groupBounds(runs: Run[]) {
  if (runs.length < 2 * bandSize) return
  const bands: THREE.Box3[] = []
  for (let i = 0; i < runs.length; i += bandSize) {
    const bounds = new THREE.Box3()
    for (let j = i; j < Math.min(runs.length, i + bandSize); j++) bounds.union(runs[j].bounds)
    bands.push(bounds)
  }
  return bands
}

function classify(view: View, bounds: THREE.Box3) {
  if (!(view instanceof THREE.Frustum)) return 0
  const { min, max } = bounds
  let result = 1
  for (let i = 0; i < 6; i++) {
    const { normal: n, constant } = view.planes[i]
    if (n.x * (n.x > 0 ? max : min).x + n.y * (n.y > 0 ? max : min).y + n.z * (n.z > 0 ? max : min).z + constant < 0)
      return -1
    if (
      result &&
      n.x * (n.x > 0 ? min : max).x + n.y * (n.y > 0 ? min : max).y + n.z * (n.z > 0 ? min : max).z + constant < 0
    )
      result = 0
  }
  return result
}

function boundsFor(mesh: THREE.InstancedMesh) {
  const geo = mesh.geometry
  if (!geo.boundingBox) geo.computeBoundingBox()
  const runs: Run[] = []
  // Runs are in the original order, including coplanar architectural details.
  // Never combine two buildings on opposite sides of the street.
  const limit = mesh.name === 'box' ? 32 : mesh.name === 'summit-fans' ? 12 : 4
  let run: Run | undefined
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix)
    box.copy(geo.boundingBox!).applyMatrix4(matrix)
    if (!run || i - run.first >= limit || run.bounds.distanceToPoint(box.getCenter(vertex)) > 18) {
      run = { first: i, end: i + 1, bounds: box.clone() }
      runs.push(run)
    } else {
      run.bounds.union(box)
      run.end++
    }
  }
  // Allow for the moving branches, sleeves, hats and feet in the vertex shaders.
  for (const r of runs) r.bounds.expandByScalar(1.6)
  return runs
}

export function clipBatch(
  source: THREE.InstancedMesh,
  shadow: THREE.Frustum,
  casters?: Pick<THREE.Frustum, 'intersectsBox'>,
) {
  if (source.count < 12 || !source.instanceColor || source.morphTexture) return
  const caster = !!source.userData.caster
  const colors = source.instanceColor
  let runs: Run[] | undefined
  let bands: THREE.Box3[] | undefined
  // The full batch remains the transform and visibility parent. The two
  // instance buffers are populated only when this sector first comes into view.
  source.userData.caster = false
  source.intersectsFrustum = () => false
  function pass(depth: boolean) {
    // A standard, opaque depth pass only reads XYZ, so seams at the
    // borders of different pigments need not invoke the shader twice.
    const geometry = depth ? (depthModels.get(source.geometry.attributes.position) ?? source.geometry) : source.geometry
    const draw = new THREE.InstancedMesh(geometry, source.material, 0)
    draw.name = source.name + (depth ? '/depth' : '/view')
    draw.userData.caster = depth
    draw.userData.sharedScenery = !depth
    draw.matrixAutoUpdate = false
    draw.renderOrder = source.renderOrder
    source.add(draw)
    let visible: Uint8Array | undefined
    let colorVersion = -1
    draw.intersectsFrustum = (frustum) => {
      if (depth !== (frustum === shadow)) return false
      if (!runs) {
        runs = boundsFor(source)
        bands = groupBounds(runs)
        if (!source.boundingSphere) source.computeBoundingSphere()
        source.boundingSphere!.radius += 1.6
      }
      draw.boundingSphere = source.boundingSphere
      if (!frustum.intersectsObject(draw)) return false
      if (!visible) {
        visible = new Uint8Array(runs.length)
        draw.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(source.count * 16), 16).setUsage(
          THREE.DynamicDrawUsage,
        )
        if (!depth)
          draw.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(source.count * 3), 3).setUsage(
            THREE.DynamicDrawUsage,
          )
      }
      let changed = !depth && colors.version !== colorVersion
      const world = draw.matrixWorld.equals(identity) ? null : draw.matrixWorld
      let length = 0
      let from = 0,
        band = 0
      for (let i = 0; i < runs.length; i++) {
        const run = runs[i]
        const bounds = world ? transformed.copy(run.bounds).applyMatrix4(world) : run.bounds
        if (bands && !world && i % bandSize === 0) band = classify(frustum, bands[i / bandSize])
        const show =
          (band > 0 || (band === 0 && frustum.intersectsBox(bounds))) &&
          (!depth || !casters || casters.intersectsBox(bounds))
            ? 1
            : 0
        if (visible[i] !== show) {
          visible[i] = show
          if (!changed) from = length
          changed = true
        }
        if (!show) continue
        if (changed) {
          draw.instanceMatrix.array.set(source.instanceMatrix.array.subarray(run.first * 16, run.end * 16), length * 16)
          draw.instanceColor?.array.set(colors.array.subarray(run.first * 3, run.end * 3), length * 3)
        }
        length += run.end - run.first
      }
      draw.count = length
      if (changed && length > from) {
        dirtyInstances(draw.instanceMatrix, from, length - from)
        if (draw.instanceColor) dirtyInstances(draw.instanceColor, from, length - from)
        colorVersion = colors.version
      }
      return length > 0
    }
  }
  pass(false)
  if (caster) pass(true)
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
    for (let i = 0; i < rows; i += 24)
      for (let j = 0; j < columns - 1; j += 6)
        tile(i * row + j * 6, row, Math.min(6, columns - 1 - j) * 6, Math.min(24, rows - i))
  } else {
    for (let j = 0; j < source.length; j += 768) tile(j, 0, Math.min(768, source.length - j), 1)
  }
  const bands = groupBounds(runs)
  const clipped = new THREE.BufferAttribute(source.slice(), 1).setUsage(THREE.DynamicDrawUsage)
  g.setIndex(clipped)
  const visible = new Uint8Array(runs.length)
  mesh.intersectsFrustum = (frustum) => {
    const world = mesh.matrixWorld.equals(identity) ? null : mesh.matrixWorld
    let count = 0,
      band = 0,
      changed = false,
      from = 0
    for (let i = 0; i < runs.length; i++) {
      const run = runs[i]
      if (bands && !world && i % bandSize === 0) band = classify(frustum, bands[i / bandSize])
      const show = band > 0 || (band === 0 && inside(frustum, run.bounds, world)) ? 1 : 0
      if (visible[i] !== show) {
        visible[i] = show
        if (!changed) from = count
        changed = true
      }
      if (!show) continue
      if (changed) clipped.array.set(ordered.subarray(run.first, run.end), count)
      count += run.end - run.first
    }
    if (changed && count > from) {
      clipped.clearUpdateRanges()
      clipped.addUpdateRange(from, count - from)
      clipped.needsUpdate = true
    }
    g.setDrawRange(0, count)
    return count > 0
  }
}

// Blender exports face corners. Reuse an existing corner only if *every*
// attribute matches (including normals, joint IDs and material colours).
// Keep the full vertex attributes for the engine's seasonal colour passes.
const depthModels = new WeakMap<THREE.BufferGeometry['attributes'][string], THREE.BufferGeometry>()
export function indexStageModel(g: THREE.BufferGeometry) {
  if (g.index || g.attributes.position.count < 48) return
  const attributes = Object.values(g.attributes)
  const pos = g.attributes.position
  const byPosition = new Map<string, number>()
  const xyz: number[] = [],
    depthIndex: number[] = []
  const indices: number[] = []
  const table = new Map<string, number>()
  for (let i = 0; i < g.attributes.position.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    const location = x + ',' + y + ',' + z
    let corner = byPosition.get(location)
    if (corner === undefined) {
      corner = xyz.length / 3
      byPosition.set(location, corner)
      xyz.push(x, y, z)
    }
    depthIndex.push(corner)
    let key = ''
    for (const attr of attributes) {
      for (let j = 0; j < attr.itemSize; j++) key += attr.array[i * attr.itemSize + j] + ','
    }
    const match = table.get(key)
    if (match === undefined) table.set(key, i)
    indices.push(match ?? i)
  }
  if (table.size < 0.95 * indices.length) g.setIndex(indices)
  // Trees have per-stand fade attributes, but share the same position
  // attribute and can all use one depth buffer throughout the stage.
  if (byPosition.size < table.size) {
    const depth = new THREE.BufferGeometry()
    depth.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
    depth.setIndex(depthIndex)
    depthModels.set(pos, depth)
    g.addEventListener('dispose', () => {
      depthModels.delete(pos)
      depth.dispose()
    })
  }
}
