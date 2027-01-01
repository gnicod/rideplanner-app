import * as THREE from 'three'
import { FX } from '@terrae/engine/scene'

export interface RiderShell {
  part: THREE.Mesh
  ink: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  width: number
}

// The pose changes every frame, but positions and normals never change in
// part space. Preserve the original index order, including unindexed fabric.
function joinShells(shells: RiderShell[], starts: Uint32Array) {
  let vertices = 0
  let elements = 0
  for (const { part } of shells) {
    const g = part.geometry
    vertices += g.attributes.position.count
    elements += g.index?.count ?? g.attributes.position.count
  }
  const position = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3)
  const normal = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3)
  const slot = new THREE.BufferAttribute(new Float32Array(vertices * 2), 2)
  const indices = vertices < 65535 ? new Uint16Array(elements) : new Uint32Array(elements)
  let base = 0
  let cursor = 0
  shells.forEach(({ part, width }, i) => {
    starts[i] = cursor
    const { attributes, index } = part.geometry
    const count = attributes.position.count
    const p = attributes.position
    const normals = attributes.normal
    for (let j = 0; j < count; j++) {
      position.setXYZ(base + j, p.getX(j), p.getY(j), p.getZ(j))
      normal.setXYZ(base + j, normals.getX(j), normals.getY(j), normals.getZ(j))
      slot.setXY(base + j, i, width)
    }
    const n = index?.count ?? count
    for (let j = 0; j < n; j++) indices[cursor++] = base + (index ? index.getX(j) : j)
    base += count
  })
  starts[shells.length] = cursor
  return new THREE.BufferGeometry()
    .setAttribute('position', position)
    .setAttribute('normal', normal)
    .setAttribute('riderSlot', slot)
    .setIndex(new THREE.BufferAttribute(indices, 1))
}

function shown(part: THREE.Object3D, root: THREE.Group) {
  for (let p: THREE.Object3D | null = part; p !== root; p = p.parent) {
    if (!p?.visible) return false
  }
  return true
}

// One extruded back-face draw and one unextruded, double-sided sun draw.
// Keep Three's camera-relative multiply in double precision on the CPU,
// especially late in long rides where world coordinates can be large.
export function batchRiderInk(root: THREE.Group, shells: RiderShell[]) {
  const count = shells.length
  // Leave room for Three's uniforms on WebGL2's 256-vector minimum.
  if (count > 24) return
  const starts = new Uint32Array(count + 1)
  const geometry = joinShells(shells, starts)
  const view = new Float32Array(count * 16)
  const world = new Float32Array(count * 16)
  const mv = new THREE.Matrix4()
  const normal = new THREE.Matrix3()
  function pose(camera: THREE.Camera, layers: THREE.Layers, normals?: Float32Array) {
    let first = count
    for (let i = 0; i < count; i++) {
      const { part } = shells[i]
      const offset = i * 16
      if (!part.layers.test(layers) || !shown(part, root)) {
        // Collapse hidden parts (road frame during a TT, for example).
        view.fill(0, offset, offset + 16)
        view[offset + 15] = 1
        continue
      }
      if (first === count) first = i
      mv.multiplyMatrices(camera.matrixWorldInverse, part.matrixWorld).toArray(view, offset)
      part.matrixWorld.toArray(world, offset)
      if (normals) normal.getNormalMatrix(mv).toArray(normals, i * 9)
    }
    // A time trial hides the road bike, upper body and wheels together.
    // Skip those indices entirely, keeping the cranks and pedalling legs.
    geometry.setDrawRange(starts[first], starts[count] - starts[first])
    return first
  }

  const palette = `
    attribute vec2 riderSlot;
    uniform mat4 riderView[${count}];
    #define modelViewMatrix riderView[int(riderSlot.x)]
  `
  // Opaque draws with the same render order are sorted by material ID.
  // Keep the new surfaces ahead of their outline at equal-depth seams.
  const releasePaint = riderPaint(root, shells, geometry, starts, palette, view, world, pose)
  const ink = shells[0].ink.material.clone()
  ink.shadowSide = THREE.DoubleSide
  const depth = new THREE.MeshDepthMaterial({ colorWrite: false })
  depth.customProgramCacheKey = () => `rider-depth-${count}`
  depth.onBeforeCompile = (sh) => {
    sh.uniforms.riderView = { value: view }
    sh.vertexShader = palette + sh.vertexShader
  }
  ink.customProgramCacheKey = () => `rider-ink-${count}`
  ink.onBeforeCompile = (sh) => {
    sh.uniforms.riderView = { value: view }
    sh.uniforms.riderWorld = { value: world }
    sh.uniforms.hFog = FX.hFog
    // Height fog also needs the original world transform of each part.
    sh.vertexShader = palette + `
      uniform mat4 riderWorld[${count}];
      #define modelMatrix riderWorld[int(riderSlot.x)]
    ` + sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normal * riderSlot.y;')
  }

  const mesh = new THREE.Mesh(geometry, ink)
  mesh.name = 'Rider ink'
  mesh.frustumCulled = false // A static sphere cannot describe the articulated pose.
  mesh.customDepthMaterial = depth
  mesh.userData.caster = true
  mesh.onBeforeShadow = (_renderer, _scene, camera, sun) => pose(sun, camera.layers)
  mesh.onBeforeRender = (_renderer, _scene, camera) => pose(camera, camera.layers)
  for (const { ink, part } of shells) {
    ink.visible = false
    part.userData.caster = false
  }
  root.add(mesh)
  return {
    dispose() {
      releasePaint?.()
      root.remove(mesh)
      mesh.geometry.dispose()
      ink.dispose()
      depth.dispose()
    },
  }
}

// The numbered jersey, sleeves and helmet can be repainted mid-ride.
// Draw them as before. Use the same positions and normals as the ink for
// the rigid, indexed pieces of the road bike, shoes and moving limbs.
function riderPaint(
  root: THREE.Group,
  shells: RiderShell[],
  source: THREE.BufferGeometry,
  starts: Uint32Array,
  palette: string,
  view: Float32Array,
  world: Float32Array,
  pose: (camera: THREE.Camera, layers: THREE.Layers, normals: Float32Array) => number,
) {
  const count = shells.length
  const base = shells.find(({ part }) => part.name === 'bike-frame')?.part.material
  // Two mat4s and a mat3 per slot. Reserve at least 58 vertex uniform
  // vectors for Three's lights, camera and the rest of the ride shader.
  if (count > 18 || !(base instanceof THREE.MeshLambertMaterial) || !base.vertexColors || base.transparent) return
  const ranges = new Uint32Array(count + 1)
  const indices = source.index!.array
  const parts: THREE.Mesh[] = []
  let size = 0
  for (let i = 0; i < count; i++) {
    const { part } = shells[i]
    const g = part.geometry
    // Only the rigid parts are indexed by the bike builder. The helmet
    // is also indexed, but receives the current classification colour.
    const color = g.attributes.color
    if (g.index && color instanceof THREE.BufferAttribute && color.itemSize === 3 &&
        color.array instanceof Float32Array && color.count === g.attributes.position.count &&
        part.material === base && part.name !== 'rider-torso' && part.name !== 'road-helmet' &&
        !part.renderOrder && part.frustumCulled && part.intersectsFrustum === THREE.Mesh.prototype.intersectsFrustum) {
      parts.push(part)
      size += starts[i + 1] - starts[i]
    }
    ranges[i + 1] = size
  }
  if (parts.length < 2) return
  const subset = indices instanceof Uint16Array ? new Uint16Array(size) : new Uint32Array(size)
  const colors = new Float32Array(source.attributes.position.count * 3)
  let offset = 0
  for (let i = 0; i < count; i++) {
    const { attributes } = shells[i].part.geometry
    if (ranges[i] !== ranges[i + 1]) {
      subset.set(indices.subarray(starts[i], starts[i + 1]), ranges[i])
      colors.set(attributes.color.array, offset)
    }
    offset += attributes.position.count * 3
  }
  const geometry = new THREE.BufferGeometry()
  for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute)
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geometry.setIndex(new THREE.BufferAttribute(subset, 1))
  const material = base.clone()
  const key = base.customProgramCacheKey()
  const compile = base.onBeforeCompile
  const normals = new Float32Array(count * 9)
  material.customProgramCacheKey = () => key + '|rider-paint-' + count
  material.onBeforeCompile = (sh, renderer) => {
    compile.call(base, sh, renderer)
    sh.uniforms.riderWorld = { value: world }
    sh.uniforms.riderView = { value: view }
    sh.uniforms.riderNormal = { value: normals }
    sh.vertexShader = palette + `
      uniform mat4 riderWorld[${count}];
      uniform mat3 riderNormal[${count}];
      #define modelMatrix riderWorld[int(riderSlot.x)]
      #define normalMatrix riderNormal[int(riderSlot.x)]
    ` + sh.vertexShader
  }
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Rider paint'
  // Resolve coincident edges in the same order as the original frame,
  // just ahead of the jersey, helmet and ink at render order zero.
  mesh.renderOrder = -.0001
  mesh.frustumCulled = false
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    const first = pose(camera, camera.layers, normals)
    geometry.setDrawRange(ranges[first], size - ranges[first])
  }
  // Suppress only the original surface draw. Its transform, children,
  // visibility and layers still control both passes of the shared rig.
  const skip = () => false
  for (const part of parts) part.intersectsFrustum = skip
  root.add(mesh)
  return () => {
    for (const part of parts) {
      if (part.intersectsFrustum === skip) part.intersectsFrustum = THREE.Mesh.prototype.intersectsFrustum
    }
    root.remove(mesh)
    geometry.dispose()
    material.dispose()
  }
}
