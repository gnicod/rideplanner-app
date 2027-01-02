import type { ShadowBounds } from './shadow-bounds'
import { CameraInstances, crownTips, stageDepth } from '../../../packages/terrae-worlds/scenery'
import { StageBox } from '../../../packages/terrae-worlds/stage-box'
import { dirtyInstances } from '../../../packages/terrae-worlds/instance-updates'
import * as THREE from 'three'
import { prepareFacingIndices, useFacingInstances as attachFacingInstances } from './facing-instances'

// World tiles and course sectors own their own animation, LOD and culling.
// Once Three has accepted a stand, submit it together with the other visible
// stands of the same model. The light collects a separate set of pages
// from the original casters after their own visibility and animation tests.
const pageSize = 1024
type Mesh = THREE.InstancedMesh
type Geometry = THREE.BufferGeometry
type Slot = { id: number; revision: number; offset: number; count: number; matrices: number; colors: number; fade: number }

// Per-stand aFade is the only attribute with a different value across views
// of one tree model. Every other attribute must be the same buffer.
function compatible(source: Geometry, view: Geometry) {
  if (source.index !== view.index || source.hasAttribute('aFade') !== view.hasAttribute('aFade')) return false
  let n = 0
  for (const key in source.attributes) {
    if (key !== 'aFade' && source.attributes[key] !== view.attributes[key]) return false
    n++
  }
  return n === Object.keys(view.attributes).length
}

// Crowds, overlapping tree crowns and city blocks shade the same pixels
// many times. Prime depth with the original vertex shader and transforms.
// Only the colour pass samples fabric, bark, stone, paint and moving shadows.
function depthMaterial(surface: THREE.MeshLambertMaterial) {
  const depth = new THREE.MeshLambertMaterial({
    vertexColors: surface.vertexColors,
    flatShading: surface.flatShading,
    colorWrite: false,
  })
  depth.customProgramCacheKey = () => 'scenery-depth-' + surface.customProgramCacheKey()
  depth.onBeforeCompile = (shader, renderer) => {
    surface.onBeforeCompile(shader, renderer)
    shader.fragmentShader = 'void main() { gl_FragColor = vec4(0.0); }'
  }
  return depth
}

// The instance offsets live in the draw's local frame. On long rides
// the world origin moves by kilometres while the camera stays near zero.
// Subtract that translation once per page. Only rotated or scaled parents
// need the full horizontal projection of each trunk or wall.
function distanceXZ2(a: THREE.InstancedBufferAttribute['array'], i: number, x: number, z: number, m: THREE.Matrix4['elements'] | null) {
  let dx = a[i] - x, dz = a[i + 2] - z
  if (m) {
    dx = m[0] * a[i] + m[4] * a[i + 1] + m[8] * a[i + 2] - x
    dz = m[2] * a[i] + m[6] * a[i + 1] + m[10] * a[i + 2] - z
  }
  return dx * dx + dz * dz
}

// The shader folds shoots into their trunk at 49 m. Leave a metre
// for floating-point rounding in the GPU's world coordinates. A bend
// can put nearby firs at both ends of a page with distant ones between.
function drawTips(draw: Mesh, detail: Geometry, eye: THREE.Vector3) {
  const tips = new THREE.InstancedMesh(detail, draw.material, 0)
  tips.name = 'Fir shoots'
  tips.matrixAutoUpdate = tips.matrixWorldAutoUpdate = false
  tips.matrixWorld = draw.matrixWorld
  tips.renderOrder = draw.renderOrder
  const indices = new Uint32Array(draw.instanceMatrix.count)
  let packed = false, matrices = -1, colors = -1
  tips.intersectsFrustum = () => {
    if (!Number.isFinite(eye.x)) return false
    const m = draw.matrixWorld.elements
    const x = eye.x - m[12], z = eye.z - m[14]
    const basis = m[0] === 1 && m[10] === 1 && !m[2] && !m[4] && !m[6] && !m[8] ? null : m
    const a = draw.instanceMatrix.array
    let count = 0, from = tips.count
    for (let i = 0; i < draw.count; i++) {
      if (distanceXZ2(a, i * 16 + 12, x, z, basis) > 50 * 50) continue
      if (indices[count] !== i) {
        indices[count] = i
        from = Math.min(from, count)
      }
      count++
    }
    if (!count) return false
    // Borrow the page until the first gap. Then keep our own attributes
    // until disposal so the renderer can reuse their GPU buffers.
    if (!packed && indices[count - 1] + 1 === count) {
      tips.instanceMatrix = draw.instanceMatrix
      tips.instanceColor = draw.instanceColor
    } else {
      if (!packed) {
        tips.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(a.length), 16).setUsage(THREE.DynamicDrawUsage)
        if (draw.instanceColor)
          tips.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(draw.instanceColor.array.length), 3).setUsage(THREE.DynamicDrawUsage)
        packed = true
      }
      if (matrices !== draw.instanceMatrix.version || colors !== (draw.instanceColor?.version ?? -1)) from = 0
      if (from < count) {
        const color = draw.instanceColor?.array
        for (let i = from; i < count; i++) {
          const j = indices[i]
          tips.instanceMatrix.array.set(a.subarray(j * 16, j * 16 + 16), i * 16)
          if (color) tips.instanceColor!.array.set(color.subarray(j * 3, j * 3 + 3), i * 3)
        }
        dirtyInstances(tips.instanceMatrix, from, count - from)
        if (tips.instanceColor) dirtyInstances(tips.instanceColor, from, count - from)
        matrices = draw.instanceMatrix.version
        colors = draw.instanceColor?.version ?? -1
      }
    }
    tips.receiveShadow = draw.receiveShadow
    tips.count = count
    tips.boundingSphere = draw.boundingSphere
    return true
  }
  draw.add(tips)
  draw.addEventListener('dispose', () => tips.dispose())
}

// The presence of vertex normals changes Three's program key, even
// for a depth-only draw. Use the same attributes at startup and when
// the first front-row sector appears on the road.
function frontRowLayout(source: Geometry) {
  const view = new THREE.BufferGeometry()
  view.setAttribute('position', source.attributes.position)
  view.setAttribute('aPart', source.attributes.aPart)
  return view
}

// Only the index differs. Borrow the original buffers and keep every
// visible triangle in its camera sector, including the animated face.
// The sun uses its own silhouette and never passes through this path.
function frontRowDepth(sector: Geometry, model?: Geometry) {
  const corners = model?.userData.depthCorners
  if (!(corners instanceof Uint16Array) || !sector.index ||
    model?.attributes.position !== sector.attributes.position ||
    model?.attributes.aPart !== sector.attributes.aPart) return sector
  const view = frontRowLayout(sector)
  const src = sector.index.array
  const compact = new Uint16Array(src.length)
  for (let i = 0; i < src.length; i++) compact[i] = corners[src[i]]
  view.setIndex(new THREE.BufferAttribute(compact, 1))
  // Growing an instance buffer disposes the mesh but keeps its sector.
  sector.addEventListener('dispose', () => view.dispose())
  return view
}

function sceneryDepth(
  draw: Mesh,
  surface: THREE.MeshLambertMaterial,
  eye: THREE.Vector3,
  shared?: THREE.MeshLambertMaterial,
  geo = draw.geometry instanceof StageBox ? draw.geometry.depth : draw.geometry,
) {
  const house = draw.geometry.hasAttribute('aPane')
  const crowd = !!surface.userData.crowdDepth
  const canopy = shared && !house && !crowd
  const depth = shared ?? depthMaterial(surface)
  // Windows can change colour but never move. Reuse the sun's exact
  // position index across their glass, timber and plaster seams.
  const layout = house && surface.userData.fixedFacade ? stageDepth(geo) : geo
  const cover = new THREE.InstancedMesh(layout, depth, 0)
  // Shader preparation runs before the first sector has been clipped.
  // Advertise the RGB instance layout even before the draw has a buffer.
  cover.instanceColor = draw.instanceColor ?? new THREE.InstancedBufferAttribute(new Float32Array(0), 3)
  cover.name = crowd ? 'Crowd depth' : canopy ? 'Canopy depth' : 'Facade depth'
  cover.matrixAutoUpdate = cover.matrixWorldAutoUpdate = false
  cover.matrixWorld = draw.matrixWorld
  cover.renderOrder = draw.renderOrder - 0.001
  cover.intersectsFrustum = () => {
    if (!Number.isFinite(eye.x) || draw.material !== surface || surface.wireframe) return false
    if (
      surface.alphaMap || surface.transparent || surface.alphaTest || surface.alphaHash ||
      !surface.visible || !surface.depthWrite || !surface.depthTest || surface.depthFunc !== THREE.LessEqualDepth ||
      surface.polygonOffset || surface.side !== THREE.FrontSide || surface.clippingPlanes
    ) return false
    // A single supporter next to the rider can fill the frame. Only
    // replay opaque geometry and borrow the current buffers after the
    // directional buckets have grown and the camera has culled them.
    let count = draw.count
    if (count < (house || crowd || canopy ? 1 : 768)) return false
    if (house || canopy) {
      const m = draw.matrixWorld.elements
      const basis = m[0] === 1 && m[10] === 1 && !m[2] && !m[4] && !m[6] && !m[8] ? null : m
      const x = eye.x - m[12], z = eye.z - m[14]
      const a = draw.instanceMatrix.array
      if (house) {
        // The extra depth draw only pays for nearby walls. Houses can
        // loop back towards us, so keep through the last close one.
        // Leave the colour and sun draws and their buffers untouched.
        while (count && distanceXZ2(a, (count - 1) * 16 + 12, x, z, basis) >= 45 * 45) count--
        if (!count) return false
      } else {
        // Even a lone tree close to the lens can cover most of a hillside.
        // Track the last tree inside each reach as we count them. A bend
        // can bring a later tree back into view after several distant ones.
        let close = 0, nearby = 0, short = 0, long = 0
        let nearest = Infinity
        for (let j = 0; j < count; j++) {
          const d2 = distanceXZ2(a, j * 16 + 12, x, z, basis)
          if (d2 > 96 * 96) continue
          long = j + 1
          if (d2 < 65 * 65) nearby++
          if (d2 > 46 * 46) continue
          short = j + 1
          if (d2 < 24 * 24) close++
          nearest = Math.min(nearest, d2)
        }
        if (nearby >= 16 && count >= 24) count = long
        else if (close >= 3 || nearest < 18 * 18) count = short
        else return false
      }
    }
    cover.instanceMatrix = draw.instanceMatrix
    cover.instanceColor = draw.instanceColor
    cover.count = count
    cover.boundingSphere = draw.boundingSphere
    return true
  }
  draw.add(cover)
  draw.addEventListener('dispose', () => {
    if (!shared) depth.dispose()
    cover.dispose()
  })
}

class DrawPage {
  readonly draw: Mesh
  private readonly material: Mesh['material']
  private readonly fade?: THREE.InstancedBufferAttribute
  private readonly slots: Slot[] = []
  invalidateFacing?: (first: number) => void
  private used = 0
  private reusable = 0

  constructor(mesh: Mesh, model: Geometry, material: THREE.MeshLambertMaterial, capacity: number, shadow: boolean) {
    this.material = material
    const geo = new THREE.BufferGeometry()
    for (const [key, attribute] of Object.entries(model.attributes)) {
      if (key === 'aFade') {
        // Keep the layout for compatible(). Neither the sun nor the
        // solid camera shader reads the per-stand transition mask.
        if (shadow || material !== mesh.material) {
          geo.setAttribute(key, new THREE.InstancedBufferAttribute(new Float32Array([1]), 1, false, capacity))
          continue
        }
        this.fade = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage)
        geo.setAttribute(key, this.fade)
      } else geo.setAttribute(key, attribute)
    }
    geo.setIndex(model.index)
    const draw = (this.draw = new THREE.InstancedMesh(geo, material, capacity))
    draw.name = 'Scenery · ' + mesh.name
    draw.matrixAutoUpdate = draw.matrixWorldAutoUpdate = false
    draw.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    if (!shadow && mesh.instanceColor) draw.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(
      THREE.DynamicDrawUsage,
    )
    draw.frustumCulled = false
    draw.renderOrder = mesh.renderOrder
    this.reset()
  }

  reset() {
    // A longer first group can overwrite an absent second group's range.
    // Only reuse slots from the last nonempty layout. Keep the spare slot
    // objects allocated for when the camera or the sun brings a group back.
    if (this.used) this.reusable = this.used
    this.used = this.draw.count = 0
    this.draw.visible = false
  }

  append(source: Mesh, material: THREE.MeshLambertMaterial, selection?: CameraInstances) {
    const draw = this.draw
    const offset = draw.count
    const count = selection?.count ?? source.count
    const revision = selection?.revision ?? 0
    if (count + offset > draw.instanceMatrix.count || this.material !== material || draw.renderOrder !== source.renderOrder) return false
    if (offset > 0) {
      if (draw.receiveShadow !== source.receiveShadow || !draw.matrixWorld.equals(source.matrixWorld)) return false
    } else {
      draw.receiveShadow = source.receiveShadow
      draw.matrixWorld.copy(source.matrixWorld)
      draw.boundingSphere = source.boundingSphere
      draw.visible = true
    }
    const mat = source.instanceMatrix
    const color = source.instanceColor
    const fade = this.fade ? source.geometry.attributes.aFade.getX(0) : 1
    // Slots retain numbers only. Retiring a tile releases all of its meshes.
    const slot = (this.slots[this.used] ??= { id: -1, revision, offset, count, matrices: -1, colors: -1, fade: 0 })
    const moved = this.used >= this.reusable || revision !== slot.revision ||
      source.id !== slot.id || offset !== slot.offset || count !== slot.count
    if (moved || mat.version !== slot.matrices) {
      if (selection) selection.copy(mat, draw.instanceMatrix, offset)
      else draw.instanceMatrix.array.set(mat.count === count ? mat.array : mat.array.subarray(0, count * 16), offset * 16)
      dirtyInstances(draw.instanceMatrix, offset, count)
      this.invalidateFacing?.(offset)
      slot.matrices = mat.version
    }
    if (color && draw.instanceColor && (moved || color.version !== slot.colors)) {
      if (selection) selection.copy(color, draw.instanceColor, offset)
      else draw.instanceColor.array.set(
        color.count === count ? color.array : color.array.subarray(0, count * 3),
        offset * 3,
      )
      dirtyInstances(draw.instanceColor, offset, count)
      slot.colors = color.version
    }
    if (this.fade && (moved || fade !== slot.fade)) {
      this.fade.array.fill(fade, offset, offset + count)
      dirtyInstances(this.fade, offset, count)
      slot.fade = fade
    }
    slot.id = source.id
    slot.revision = revision
    slot.offset = offset
    slot.count = count
    this.used++
    draw.count += count
    return true
  }
}

// This group must follow the world in scene order. Collection is confined
// to one render, including in multi-camera TV mode.
export class SceneryDraws extends THREE.Group {
  private readonly pages = new Map<Geometry['attributes'][string], DrawPage[]>()
  private readonly sunDepth = new THREE.MeshDepthMaterial({ colorWrite: false })
  private readonly sunPages = new Map<Geometry['attributes'][string], DrawPage[]>()
  private readonly sunViews = new WeakMap<Geometry, DrawPage[]>()
  private readonly tracked = new WeakSet<Mesh>()
  private readonly facing = new WeakMap<Geometry, ReturnType<typeof prepareFacingIndices>>()
  private readonly views = new WeakMap<Geometry, DrawPage[]>()
  private active = false
  private readonly projection = new THREE.Vector4(0, 0, 0, 0)
  private readonly eye = new THREE.Vector3(NaN, 0, 0)

  private readonly light: THREE.Frustum
  private readonly casters?: ShadowBounds

  private readonly prefill: boolean
  private readonly depthSamples = new Map<
    THREE.MeshLambertMaterial,
    THREE.InstancedMesh<Geometry, THREE.MeshLambertMaterial>
  >()

  constructor(light: THREE.Frustum, prefill = false, casters?: ShadowBounds) {
    super()
    this.light = light
    this.casters = casters
    this.prefill = prefill
    this.visible = false
  }

  begin(camera?: THREE.Camera, height = 0) {
    // Scale view depth by the focal length in pixels. Re-evaluate for
    // every camera, including telephoto and rotated broadcast views.
    if (camera instanceof THREE.PerspectiveCamera && height > 0) {
      const m = camera.matrixWorldInverse.elements
      this.projection
        .set(-m[2], -m[6], -m[10], -m[14])
        .multiplyScalar(2 / (height * camera.projectionMatrix.elements[5]))
    } else this.projection.set(0, 0, 0, 0)
    if (camera instanceof THREE.PerspectiveCamera && !(camera instanceof THREE.ArrayCamera))
      this.eye.setFromMatrixPosition(camera.matrixWorld)
    else this.eye.x = NaN
    for (const group of this.pages.values()) for (const page of group) page.reset()
    for (const group of this.sunPages.values()) for (const page of group) page.reset()
    this.visible = this.active = true
  }

  end() {
    this.visible = this.active = false
  }

  // Camera pages first appear during culling. Expose a zero-length sample
  // with the exact instancing layout to the opening shader compilation.
  // Never attach it to the scene or allocate a full page for an unseen model.
  private sharedDepth(surface: THREE.MeshLambertMaterial, geometry: Geometry) {
    let sample = this.depthSamples.get(surface)
    if (!sample) {
      const compact = surface.userData.crowdDepth && geometry.userData.depthCorners instanceof Uint16Array
        && geometry.index && geometry.hasAttribute('aPart')
      const layout = compact ? frontRowLayout(geometry) : geometry
      sample = new THREE.InstancedMesh(layout, depthMaterial(surface), 0)
      if (compact) sample.addEventListener('dispose', () => layout.dispose())
      sample.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(0), 3)
      this.depthSamples.set(surface, sample)
    }
    return sample.material
  }

  shaderSamples() {
    return Array.from(this.depthSamples.values())
  }

  track(mesh: Mesh) {
    if (this.tracked.has(mesh) || !mesh.frustumCulled || mesh.morphTexture) return
    const cameraPage = mesh.geometry.hasAttribute('aFade') || mesh.userData.sharedScenery
    if (!cameraPage && !mesh.userData.sharedCaster) return
    if (
      mesh.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender ||
      mesh.onAfterRender !== THREE.Object3D.prototype.onAfterRender
    )
      return
    this.tracked.add(mesh)
    const leaves = mesh.material
    const g = mesh.geometry
    if (cameraPage && leaves instanceof THREE.MeshLambertMaterial && leaves.userData.rigidParts &&
      g.userData.crowd && g.hasAttribute('aPart') && !g.hasAttribute('aFade') && !this.facing.has(g)) {
      this.facing.set(g, prepareFacingIndices(g, g.userData.frontRow, g.userData.backRow))
    }
    if (
      this.prefill &&
      leaves instanceof THREE.MeshLambertMaterial &&
      leaves.userData.isFoliage &&
      leaves.userData.fullCoverage instanceof THREE.MeshLambertMaterial &&
      mesh.geometry.hasAttribute('aLeaf') &&
      mesh.geometry.hasAttribute('aFade')
    )
      this.sharedDepth(leaves.userData.fullCoverage, mesh.geometry)
    if (this.prefill && leaves instanceof THREE.MeshLambertMaterial && mesh.geometry.hasAttribute('aPane'))
      this.sharedDepth(leaves, mesh.geometry)
    if (
      this.prefill &&
      leaves instanceof THREE.MeshLambertMaterial &&
      leaves.userData.crowdDepth &&
      mesh.geometry.userData.frontRow?.userData.crowd
    )
      this.sharedDepth(leaves, mesh.geometry.userData.frontRow)
    // Large wall sectors can exceed the camera page capacity. Prime
    // them on their own clipped view. The sibling handles sun shadows.
    if (
      this.prefill &&
      mesh.name === 'box/view' &&
      mesh.geometry instanceof THREE.BoxGeometry &&
      mesh.parent instanceof THREE.InstancedMesh &&
      mesh.parent.count >= 960 &&
      mesh.material instanceof THREE.MeshLambertMaterial
    )
      sceneryDepth(mesh, mesh.material, this.eye)
    const twin = mesh.parent instanceof THREE.InstancedMesh && mesh.parent.userData.cameraInstances &&
      mesh.instanceMatrix === mesh.parent.instanceMatrix && mesh.geometry.hasAttribute('aFade')
    const selection = mesh.userData.cameraInstances || twin ? new CameraInstances() : undefined
    let casters: CameraInstances | undefined
    const accepts = mesh.intersectsFrustum
    mesh.intersectsFrustum = (view) => {
      if (!accepts.call(mesh, view)) return false
      if (!this.active) return true
      if (view === this.light) {
        // A short row or an open-world stand can cross the edge of the
        // sun map. Keep an independent order for the light, since a tree
        // outside the camera can still shade the rider. Only fixed poses
        // with the plain, unanimated depth shader can take this shortcut.
        const clip = selection && mesh.count > 1 && mesh.count <= pageSize &&
          view instanceof THREE.Frustum && mesh.customDepthMaterial?.userData.sharedDepth
        return !this.submit(mesh, clip ? (casters ??= new CameraInstances()) : undefined, true)
      }
      if (!cameraPage) return true
      if (selection && mesh.count > 1 && mesh.count <= pageSize && view instanceof THREE.Frustum) {
        selection.update(mesh, view)
        if (!selection.count) return false
        if (selection.count < mesh.count) return !this.submit(mesh, selection)
      }
      return !this.submit(mesh)
    }
  }

  private submit(mesh: Mesh, selection?: CameraInstances, shadow = false) {
    const m = mesh.material
    if (
      !(m instanceof THREE.MeshLambertMaterial) ||
      m.transparent ||
      m.alphaHash ||
      !m.depthTest ||
      !m.depthWrite ||
      !m.visible ||
      (!shadow && !mesh.instanceColor) ||
      (mesh.instanceColor && (mesh.instanceColor.normalized || mesh.instanceColor.meshPerAttribute !== 1 ||
        mesh.instanceColor.itemSize !== 3 || !(mesh.instanceColor.array instanceof Float32Array))) ||
      mesh.instanceMatrix.meshPerAttribute !== 1 ||
      mesh.layers.mask !== 1 ||
      !mesh.count ||
      (mesh.count > pageSize && !mesh.geometry.userData.crowd)
    )
      return false
    const source = mesh.geometry
    if (source.drawRange.start || source.drawRange.count !== Infinity) return false
    const fade = source.attributes.aFade
    if (fade && (!(fade instanceof THREE.InstancedBufferAttribute) || fade.meshPerAttribute < mesh.count)) return false
    const depth = mesh.customDepthMaterial
    if (shadow && (
      !mesh.castShadow || !(depth instanceof THREE.MeshDepthMaterial) || (!depth.userData.sharedDepth && depth !== m.userData.crowdDepth) ||
      mesh.onBeforeShadow !== THREE.Object3D.prototype.onBeforeShadow ||
      mesh.onAfterShadow !== THREE.Object3D.prototype.onAfterShadow ||
      m.wireframe || m.clipShadows || m.alphaMap || m.alphaTest || m.alphaToCoverage || m.map
    )) return false
    // Only the plain and crowd sun shaders above qualify. Both use
    // poses, neither reads dye. Keep the animated crowd shader, and
    // give all plain pages one uncoloured layout of their own so the
    // direct, coloured casters never have to switch programs.
    const caster = shadow && depth?.userData.sharedDepth ? this.sunDepth : depth
    // Camera pages always draw the original colours. The optional
    // facade depth pass chooses its own layout in sceneryDepth.
    const g = shadow && caster === this.sunDepth ? stageDepth(source) : source
    const views = shadow ? this.sunViews : this.views
    const groups = shadow ? this.sunPages : this.pages
    let pages = views.get(g)
    if (!pages) {
      const attrs = g.attributes
      if (source.groups.length || !attrs.position || Object.keys(source.morphAttributes).length) return false
      for (const key in attrs) {
        const a = attrs[key]
        if (
          a instanceof THREE.InterleavedBufferAttribute ||
          (a instanceof THREE.InstancedBufferAttribute && (key !== 'aFade' || a.itemSize !== 1 || a.count !== 1))
        )
          return false
      }
      pages = groups.get(attrs.position)
      if (!pages) groups.set(attrs.position, (pages = []))
      if (pages.length && !compatible(g, pages[0].draw.geometry)) return false
      views.set(g, pages)
    }
    if (shadow && selection) {
      selection.update(mesh, this.light, this.casters)
      if (!selection.count) return true
      if (selection.count === mesh.count) selection = undefined
    }
    // A single stand crossing the fade boundary used to force every
    // foreground tree of the species through a shader with discard. Keep
    // dithered stands separate, so opaque crowns can use early depth tests.
    // lodFade uses 1 for a fully visible near stand and -2 for a fully
    // visible distant twin. Intermediate values need complementary masks.
    const coverage = shadow ? undefined : fade?.getX(0)
    const solid = !shadow && (coverage === 1 || coverage === -2) && m.userData.fullCoverage
    const material = solid instanceof THREE.MeshLambertMaterial ? solid : m
    for (const page of pages) {
      if (shadow && page.draw.customDepthMaterial !== caster) continue
      if (page.append(mesh, material, selection)) return true
    }
    // A long straight can bring more than one normal page of supporters
    // into the same view. Keep the camera-facing meshes active through
    // that threshold. Allocate for this stand only, including after a
    // camera cut. Other scenery still uses the fixed-size pages.
    // The sun often sees several crowd sectors together. Most other
    // models only need a handful of slots for all nearby casters.
    const capacity = shadow ? Math.max(m.userData.crowdDepth ? pageSize : 256, THREE.MathUtils.ceilPowerOfTwo(mesh.count))
      : mesh.count > pageSize ? mesh.instanceMatrix.count : pageSize
    const page = new DrawPage(mesh, g, material, capacity, shadow)
    if (shadow) {
      // The world precedes this group in the scene. The camera has
      // already built its render list when Three visits the sun casters.
      const draw = page.draw
      draw.name = 'Sun · ' + mesh.name
      draw.castShadow = draw.userData.caster = true
      draw.customDepthMaterial = caster
      draw.frustumCulled = true
      draw.intersectsFrustum = view => view === this.light && draw.count > 0
      pages.push(page)
      this.add(draw)
      return page.append(mesh, material, selection)
    }
    if (this.prefill && (g.hasAttribute('aPane') || (solid === material && g.hasAttribute('aLeaf') && m.userData.isFoliage)))
      sceneryDepth(page.draw, material, this.eye, this.sharedDepth(material, g))
    if (solid === material && m.userData.isFoliage) {
      const detail = crownTips(g)
      if (detail) drawTips(page.draw, detail, this.eye)
    }
    if (m.userData.rigidParts && g.hasAttribute('aPart') && !fade) {
      // Use the exact animated camera mesh and pose. The sun's crowdDepth
      // material is for a different silhouette and stays on the caster.
      const depth = m.userData.crowdDepth && this.depthSamples.get(material)
      page.invalidateFacing = attachFacingInstances(
        page.draw,
        this.eye,
        g.userData.frontRow,
        g.userData.backRow,
        this.projection,
        depth ? (draw) => sceneryDepth(draw, material, this.eye, depth.material,
          frontRowDepth(draw.geometry, g.userData.frontRow)) : undefined,
        this.facing.get(g),
      )
    }
    pages.push(page)
    this.add(page.draw)
    return page.append(mesh, material, selection)
  }

  dispose() {
    this.end()
    for (const pages of [this.pages, this.sunPages]) {
      for (const group of pages.values()) {
        for (const { draw } of group) {
          draw.geometry.dispose()
          draw.dispose()
        }
      }
      pages.clear()
    }
    for (const sample of this.depthSamples.values()) {
      sample.material.dispose()
      sample.dispose()
    }
    this.sunDepth.dispose()
    this.depthSamples.clear()
    this.clear()
  }
}
