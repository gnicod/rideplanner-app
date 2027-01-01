import { CameraInstances } from '../../../packages/terrae-worlds/scenery'
import { StageBox } from '../../../packages/terrae-worlds/stage-box'
import { dirtyInstances } from '../../../packages/terrae-worlds/instance-updates'
import * as THREE from 'three'
import { useFacingInstances as attachFacingInstances } from './facing-instances'

// World tiles and course sectors own their own animation, LOD and culling.
// Once Three has accepted a stand, submit it together with the other visible
// stands of the same model. The light collects a separate set of pages
// from the original casters after their own visibility and animation tests.
const pageSize = 1024
const identity = new THREE.Matrix4()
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

function sceneryDepth(
  draw: Mesh,
  surface: THREE.MeshLambertMaterial,
  eye: THREE.Vector3,
  shared?: THREE.MeshLambertMaterial,
) {
  const house = draw.geometry.hasAttribute('aPane')
  const crowd = !!surface.userData.crowdDepth
  const canopy = shared && !house && !crowd
  const depth = shared ?? depthMaterial(surface)
  const geo = draw.geometry instanceof StageBox ? draw.geometry.depth : draw.geometry
  const cover = new THREE.InstancedMesh(geo, depth, 0)
  // Shader preparation runs before the first sector has been clipped.
  // Advertise the RGB instance layout even before the draw has a buffer.
  cover.instanceColor = draw.instanceColor ?? new THREE.InstancedBufferAttribute(new Float32Array(0), 3)
  cover.name = crowd ? 'Crowd depth' : canopy ? 'Canopy depth' : 'Facade depth'
  cover.matrixAutoUpdate = cover.matrixWorldAutoUpdate = false
  cover.matrixWorld = draw.matrixWorld
  cover.renderOrder = draw.renderOrder - 0.001
  cover.intersectsFrustum = () => {
    if (!Number.isFinite(eye.x) || draw.material !== surface || surface.wireframe) return false
    let count = draw.count
    if (!canopy) {
      // A single supporter next to the rider can fill the frame. Only
      // replay opaque geometry and borrow the current buffers after the
      // directional buckets have grown and the camera has culled them.
      if (
        draw.count < (house || crowd ? 1 : 768) ||
        surface.alphaMap ||
        surface.transparent ||
        surface.alphaTest ||
        surface.alphaHash ||
        !surface.visible ||
        !surface.depthWrite ||
        !surface.depthTest ||
        surface.depthFunc !== THREE.LessEqualDepth ||
        surface.polygonOffset ||
        surface.side !== THREE.FrontSide ||
        surface.clippingPlanes
      )
        return false
      // At street level a single house can cover a quarter of the
      // image. Test for a nearby wall before repeating the vertex pass.
      if (house) {
        const a = draw.instanceMatrix.array
        let close = false
        for (let i = 12; i < draw.count * 16; i += 16) {
          const dx = a[i] - eye.x, dz = a[i + 2] - eye.z
          if (dx * dx + dz * dz < 45 * 45) {
            close = true
            break
          }
        }
        if (!close) return false
      }
    } else {
      // The front few firs can cover most of a valley even if the rest
      // of the stand is distant. Use a short depth pass for that case.
      if (draw.count < 3) return false
      let nearby = 0, close = 0
      const a = draw.instanceMatrix.array
      for (let i = 12; i < draw.count * 16; i += 16) {
        const dx = a[i] - eye.x, dz = a[i + 2] - eye.z
        const d2 = dx * dx + dz * dz
        if (d2 < 24 * 24) close++
        if (d2 < 65 * 65 && ++nearby >= 16 && draw.count >= 24) break
      }
      const dense = nearby >= 16 && draw.count >= 24
      if (!dense && close < 3) return false
      const reach2 = dense ? 96 * 96 : 46 * 46
      // Only the foreground needs an occluder. Sectors usually arrive in
      // road order, so trim the tail without sorting or changing buffers.
      // Keep any distant trees interleaved by a bend. Every tree still
      // writes depth and colour in the main pass and casts the same shadow.
      if (draw.matrixWorld.equals(identity)) {
        while (count > (dense ? 16 : 3)) {
          const i = count * 16 - 4
          const dx = a[i] - eye.x, dz = a[i + 2] - eye.z
          if (dx * dx + dz * dz <= reach2) break
          count--
        }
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
  private used = 0

  constructor(mesh: Mesh, material: THREE.MeshLambertMaterial, capacity: number) {
    this.material = material
    const geo = new THREE.BufferGeometry()
    for (const [key, attribute] of Object.entries(mesh.geometry.attributes)) {
      if (key === 'aFade') {
        // Keep the attribute layout for compatible(), but a solid program
        // never reads the mask. Skip allocating and filling its page buffer.
        if (material !== mesh.material) {
          geo.setAttribute(key, new THREE.InstancedBufferAttribute(new Float32Array([1]), 1, false, capacity))
          continue
        }
        this.fade = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage)
        geo.setAttribute(key, this.fade)
      } else geo.setAttribute(key, attribute)
    }
    geo.setIndex(mesh.geometry.index)
    const draw = (this.draw = new THREE.InstancedMesh(geo, material, capacity))
    draw.name = 'Scenery · ' + mesh.name
    draw.matrixAutoUpdate = draw.matrixWorldAutoUpdate = false
    draw.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    if (mesh.instanceColor) draw.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(
      THREE.DynamicDrawUsage,
    )
    draw.frustumCulled = false
    draw.renderOrder = mesh.renderOrder
    this.reset()
  }

  reset() {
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
    const moved = revision !== slot.revision || source.id !== slot.id || offset !== slot.offset || count !== slot.count
    if (moved || mat.version !== slot.matrices) {
      if (selection) selection.copy(mat, draw.instanceMatrix, offset)
      else draw.instanceMatrix.array.set(mat.count === count ? mat.array : mat.array.subarray(0, count * 16), offset * 16)
      dirtyInstances(draw.instanceMatrix, offset, count)
      slot.matrices = mat.version
    }
    if (color && (moved || color.version !== slot.colors)) {
      if (selection) selection.copy(color, draw.instanceColor!, offset)
      else draw.instanceColor!.array.set(
        color.count === count ? color.array : color.array.subarray(0, count * 3),
        offset * 3,
      )
      dirtyInstances(draw.instanceColor!, offset, count)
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
  private readonly sunPages = new Map<Geometry['attributes'][string], DrawPage[]>()
  private readonly sunViews = new WeakMap<Geometry, DrawPage[]>()
  private readonly tracked = new WeakSet<Mesh>()
  private readonly views = new WeakMap<Geometry, DrawPage[]>()
  private active = false
  private readonly projection = new THREE.Vector4(0, 0, 0, 0)
  private readonly eye = new THREE.Vector3(NaN, 0, 0)

  private readonly light: THREE.Frustum

  private readonly prefill: boolean
  private readonly depthSamples = new Map<
    THREE.MeshLambertMaterial,
    THREE.InstancedMesh<Geometry, THREE.MeshLambertMaterial>
  >()

  constructor(light: THREE.Frustum, prefill = false) {
    super()
    this.light = light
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
      sample = new THREE.InstancedMesh(geometry, depthMaterial(surface), 0)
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
    const accepts = mesh.intersectsFrustum
    mesh.intersectsFrustum = (view) => {
      if (!accepts.call(mesh, view)) return false
      if (!this.active) return true
      if (view === this.light) return !this.submit(mesh, undefined, true)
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
    const g = mesh.geometry
    if (g.drawRange.start || g.drawRange.count !== Infinity) return false
    const fade = g.attributes.aFade
    if (fade && (!(fade instanceof THREE.InstancedBufferAttribute) || fade.meshPerAttribute < mesh.count)) return false
    const depth = mesh.customDepthMaterial
    if (shadow && (
      !mesh.castShadow || !(depth instanceof THREE.MeshDepthMaterial) || (!depth.userData.sharedDepth && depth !== m.userData.crowdDepth) ||
      mesh.onBeforeShadow !== THREE.Object3D.prototype.onBeforeShadow ||
      mesh.onAfterShadow !== THREE.Object3D.prototype.onAfterShadow ||
      m.wireframe || m.clipShadows || m.alphaMap || m.alphaTest || m.alphaToCoverage || m.map
    )) return false
    const views = shadow ? this.sunViews : this.views
    const groups = shadow ? this.sunPages : this.pages
    let pages = views.get(g)
    if (!pages) {
      const attrs = g.attributes
      if (g.groups.length || !attrs.position || Object.keys(g.morphAttributes).length) return false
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
    // A single stand crossing the fade boundary used to force every
    // foreground tree of the species through a shader with discard. Keep
    // dithered stands separate, so opaque crowns can use early depth tests.
    // lodFade uses 1 for a fully visible near stand and -2 for a fully
    // visible distant twin. Intermediate values need complementary masks.
    const coverage = fade?.getX(0)
    const solid = !shadow && (coverage === 1 || coverage === -2) && m.userData.fullCoverage
    const material = solid instanceof THREE.MeshLambertMaterial ? solid : m
    for (const page of pages) {
      if (shadow && (page.draw.customDepthMaterial !== depth || !!page.draw.instanceColor !== !!mesh.instanceColor)) continue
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
    const page = new DrawPage(mesh, material, capacity)
    if (shadow) {
      // The world precedes this group in the scene. The camera has
      // already built its render list when Three visits the sun casters.
      const draw = page.draw
      draw.name = 'Sun · ' + mesh.name
      draw.castShadow = draw.userData.caster = true
      draw.customDepthMaterial = depth
      draw.frustumCulled = true
      draw.intersectsFrustum = view => view === this.light && draw.count > 0
      pages.push(page)
      this.add(draw)
      return page.append(mesh, material)
    }
    if (this.prefill && (g.hasAttribute('aPane') || (solid === material && g.hasAttribute('aLeaf') && m.userData.isFoliage)))
      sceneryDepth(page.draw, material, this.eye, this.sharedDepth(material, g))
    if (m.userData.rigidParts && g.hasAttribute('aPart') && !fade) {
      // Use the exact animated camera mesh and pose. The sun's crowdDepth
      // material is for a different silhouette and stays on the caster.
      const depth = m.userData.crowdDepth && this.depthSamples.get(material)
      attachFacingInstances(
        page.draw,
        this.eye,
        g.userData.frontRow,
        g.userData.backRow,
        this.projection,
        depth ? (draw) => sceneryDepth(draw, material, this.eye, depth.material) : undefined,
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
    this.depthSamples.clear()
    this.clear()
  }
}
