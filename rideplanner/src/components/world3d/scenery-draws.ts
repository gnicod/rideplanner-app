import { dirtyInstances } from '../../../packages/terrae-worlds/instance-updates'
import * as THREE from 'three'
import { useFacingInstances } from './facing-instances'

// World tiles and course sectors own their own animation, LOD and culling.
// Once Three has accepted a stand, submit it together with the other visible
// stands of the same model. Keep the unmodified sources for the light's view.
const capacity = 1024
type Mesh = THREE.InstancedMesh
type Geometry = THREE.BufferGeometry
type Slot = { id: number; offset: number; count: number; matrices: number; colors: number; fade: number }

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

// Large, overlapping tree crowns can cover the same pixel many times.
// Write the closest canopy depth first. Both draws use identical vertex
// code, including wind, and the same index and transform buffers. Only
// the colour pass samples bark, needles, brush marks and moving shadows.
function canopyDepth(draw: Mesh, leaves: THREE.MeshLambertMaterial, eye: THREE.Vector3) {
  const geo = draw.geometry
  const depth = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, colorWrite: false })
  depth.customProgramCacheKey = () => 'canopy-depth-' + leaves.customProgramCacheKey()
  depth.onBeforeCompile = (shader, renderer) => {
    leaves.onBeforeCompile(shader, renderer)
    shader.fragmentShader = 'void main() { gl_FragColor = vec4(0.0); }'
  }
  const cover = new THREE.InstancedMesh(geo, depth, 0)
  cover.name = 'Canopy depth'
  cover.matrixAutoUpdate = cover.matrixWorldAutoUpdate = false
  cover.instanceMatrix = draw.instanceMatrix
  cover.instanceColor = draw.instanceColor
  cover.matrixWorld = draw.matrixWorld
  cover.renderOrder = draw.renderOrder - 0.001
  cover.intersectsFrustum = () => {
    // Thin or distant stands cost less to draw directly. This estimate
    // affects only whether to prefill depth, never which trees are drawn.
    if (draw.count < 24 || !Number.isFinite(eye.x) || draw.material !== leaves || leaves.wireframe) return false
    // A lone tree beside the road does not justify another pass over a
    // whole hillside. Look for a cluster within the first 65 metres.
    let nearby = 0
    const a = draw.instanceMatrix.array
    for (let i = 12; i < draw.count * 16; i += 16) {
      const dx = a[i] - eye.x,
        dz = a[i + 2] - eye.z
      if (dx * dx + dz * dz < 65 * 65 && ++nearby >= 16) {
        cover.count = draw.count
        cover.boundingSphere = draw.boundingSphere
        return true
      }
    }
    return false
  }
  draw.add(cover)
  draw.addEventListener('dispose', () => {
    depth.dispose()
    cover.dispose()
  })
}

class DrawPage {
  readonly draw: Mesh
  private readonly material: Mesh['material']
  private readonly fade?: THREE.InstancedBufferAttribute
  private readonly slots: Slot[] = []
  private used = 0

  constructor(mesh: Mesh, material: THREE.MeshLambertMaterial) {
    this.material = material
    const geo = new THREE.BufferGeometry()
    for (const [key, attribute] of Object.entries(mesh.geometry.attributes)) {
      if (key === 'aFade') {
        this.fade = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage)
        geo.setAttribute(key, this.fade)
      } else geo.setAttribute(key, attribute)
    }
    geo.setIndex(mesh.geometry.index)
    const draw = (this.draw = new THREE.InstancedMesh(geo, material, capacity))
    draw.name = 'Scenery · ' + mesh.name
    draw.matrixAutoUpdate = draw.matrixWorldAutoUpdate = false
    draw.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    draw.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(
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

  append(source: Mesh, material: THREE.MeshLambertMaterial) {
    const draw = this.draw
    const offset = draw.count
    const count = source.count
    if (count + offset > capacity || this.material !== material || draw.renderOrder !== source.renderOrder) return false
    if (offset > 0) {
      if (draw.receiveShadow !== source.receiveShadow || !draw.matrixWorld.equals(source.matrixWorld)) return false
    } else {
      draw.receiveShadow = source.receiveShadow
      draw.matrixWorld.copy(source.matrixWorld)
      draw.boundingSphere = source.boundingSphere
      draw.visible = true
    }
    const mat = source.instanceMatrix
    const color = source.instanceColor!
    const fade = this.fade ? source.geometry.attributes.aFade.getX(0) : 1
    // Slots retain numbers only. Retiring a tile releases all of its meshes.
    const slot = (this.slots[this.used] ??= { id: -1, offset, count, matrices: -1, colors: -1, fade: 0 })
    const moved = source.id !== slot.id || offset !== slot.offset || count !== slot.count
    if (moved || mat.version !== slot.matrices) {
      draw.instanceMatrix.array.set(mat.count === count ? mat.array : mat.array.subarray(0, count * 16), offset * 16)
      dirtyInstances(draw.instanceMatrix, offset, count)
      slot.matrices = mat.version
    }
    if (moved || color.version !== slot.colors) {
      draw.instanceColor!.array.set(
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
  private readonly tracked = new WeakSet<Mesh>()
  private readonly views = new WeakMap<Geometry, DrawPage[]>()
  private active = false
  private readonly eye = new THREE.Vector3(NaN, 0, 0)

  private readonly light: THREE.Frustum

  private readonly prefill: boolean

  constructor(light: THREE.Frustum, prefill = false) {
    super()
    this.light = light
    this.prefill = prefill
    this.visible = false
  }

  begin(camera?: THREE.Camera) {
    if (camera instanceof THREE.PerspectiveCamera && !(camera instanceof THREE.ArrayCamera))
      this.eye.setFromMatrixPosition(camera.matrixWorld)
    else this.eye.x = NaN
    for (const group of this.pages.values()) for (const page of group) page.reset()
    this.visible = this.active = true
  }

  end() {
    this.visible = this.active = false
  }

  track(mesh: Mesh) {
    if (this.tracked.has(mesh) || !mesh.frustumCulled || mesh.morphTexture) return
    if (!mesh.geometry.hasAttribute('aFade') && !mesh.userData.sharedScenery) return
    if (
      mesh.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender ||
      mesh.onAfterRender !== THREE.Object3D.prototype.onAfterRender
    )
      return
    this.tracked.add(mesh)
    const accepts = mesh.intersectsFrustum
    mesh.intersectsFrustum = (view) => {
      if (!accepts.call(mesh, view)) return false
      return !this.active || view === this.light || !this.submit(mesh)
    }
  }

  private submit(mesh: Mesh) {
    const m = mesh.material
    if (
      !(m instanceof THREE.MeshLambertMaterial) ||
      m.transparent ||
      m.alphaHash ||
      !m.depthTest ||
      !m.depthWrite ||
      !m.visible ||
      !mesh.instanceColor ||
      mesh.instanceColor.normalized ||
      mesh.instanceColor.meshPerAttribute !== 1 ||
      mesh.instanceMatrix.meshPerAttribute !== 1 ||
      mesh.layers.mask !== 1 ||
      !mesh.count ||
      mesh.count > capacity
    )
      return false
    const g = mesh.geometry
    if (g.drawRange.start || g.drawRange.count !== Infinity) return false
    const fade = g.attributes.aFade
    if (fade && (!(fade instanceof THREE.InstancedBufferAttribute) || fade.meshPerAttribute < mesh.count)) return false
    let pages = this.views.get(g)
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
      pages = this.pages.get(attrs.position)
      if (!pages) this.pages.set(attrs.position, (pages = []))
      if (pages.length && !compatible(g, pages[0].draw.geometry)) return false
      this.views.set(g, pages)
    }
    // A single stand crossing the fade boundary used to force every
    // foreground tree of the species through a shader with discard. Keep
    // dithered stands separate, so opaque crowns can use early depth tests.
    const solid = fade && fade.getX(0) === 1 && m.userData.fullCoverage
    const material = solid instanceof THREE.MeshLambertMaterial ? solid : m
    for (const page of pages) if (page.append(mesh, material)) return true
    const page = new DrawPage(mesh, material)
    if (this.prefill && solid === material && g.hasAttribute('aLeaf') && m.userData.isFoliage)
      canopyDepth(page.draw, material, this.eye)
    if (m.userData.rigidParts && g.hasAttribute('aPart') && !fade) useFacingInstances(page.draw, this.eye)
    pages.push(page)
    this.add(page.draw)
    return page.append(mesh, material)
  }

  dispose() {
    this.end()
    for (const group of this.pages.values())
      for (const { draw } of group) {
        draw.geometry.dispose()
        draw.dispose()
      }
    this.pages.clear()
    this.clear()
  }
}
