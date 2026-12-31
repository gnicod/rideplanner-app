import * as THREE from 'three'
import { batchRiderInk, type RiderShell } from './rider-ink'

// PCF in Three r186 samples the comparison depth texture exclusively. Keep
// its exact bit depth and hardware filtering. The unused colour attachment
// needs only R8, saving 48 MiB per 4096² sun map compared with RGBA8.
export function sunTarget(size: number, reversed: boolean) {
  const depth = new THREE.DepthTexture(size, size, THREE.UnsignedIntType)
  depth.compareFunction = reversed ? THREE.GreaterEqualCompare : THREE.LessEqualCompare
  depth.minFilter = depth.magFilter = THREE.LinearFilter
  depth.name = 'Ride.sunDepth'
  return new THREE.WebGLRenderTarget(size, size, {
    format: THREE.RedFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    generateMipmaps: false,
    depthTexture: depth,
  })
}

// WebGLShadowMap calls renderer.clear() on every pass, including the
// 4096² PCF map. Only depth is sampled there. Scope the fast path to
// this sun's comparison texture and preserve explicit depth=false.
export function useDepthClear(
  renderer: THREE.WebGLRenderer,
  sun: THREE.DirectionalLightShadow,
  covered?: WeakSet<THREE.WebGLRenderTarget>,
) {
  const clear = renderer.clear
  renderer.clear = (color, depth, stencil) => {
    const target = renderer.getRenderTarget()
    // The full-screen pass overwrites every pixel in these colour-only
    // buffers. Leave partial viewports and all other render targets alone.
    if (target && covered?.has(target) && !target.scissorTest) {
      const v = target.viewport
      if (v.x === 0 && v.y === 0 && v.z === target.width && v.w === target.height) return
    }
    if (target && target === sun.map && target.depthTexture?.compareFunction != null)
      clear.call(renderer, false, depth, false)
    else clear.call(renderer, color, depth, stencil)
  }
  return () => {
    renderer.clear = clear
  }
}

// Three shares a single sun-depth material across the whole scene. Alternating
// ordinary, instanced and per-instance-coloured geometry makes it recalculate
// shader parameters and keys for each transition, even with a warm GL cache.
// Keep the default shader and give each layout its own stable material.
export class RideShadows {
  private readonly plain = new THREE.MeshDepthMaterial({ colorWrite: false })
  private readonly painted = new THREE.MeshDepthMaterial({ colorWrite: false })

  private readonly opening = new Map<THREE.Material, THREE.InstancedMesh>()

  warmOpening(scene: THREE.Scene, prepare: (samples: THREE.InstancedMesh[]) => void) {
    if (!this.opening.size) return
    // Three draws the sun pass with no scene fog. Its presence changes
    // the program key even for depth-only materials. Compile collects
    // the keys synchronously, before waiting for parallel linking.
    const fog = scene.fog
    try {
      scene.fog = null
      prepare([...this.opening.values()])
    } finally {
      scene.fog = fog
    }
  }

  prepare(mesh: THREE.Mesh) {
    if (!mesh.castShadow || !(mesh instanceof THREE.InstancedMesh) || mesh.morphTexture) return
    const depth = mesh.customDepthMaterial
    if (depth) {
      // Only opt-in shaders whose map and winding already match the sun pass.
      // No new geometry, instance data or draws, even on a packed climb.
      if (depth.userData.warmShadow && !this.opening.has(depth))
        this.opening.set(depth, new THREE.InstancedMesh(mesh.geometry, depth, 0))
      return
    }
    const m = mesh.material
    // Leave custom depth, foliage cutouts, displacement, clipping and multi-
    // material geometries to Three's normal per-material variant handling.
    if (
      !(m instanceof THREE.MeshLambertMaterial || m instanceof THREE.MeshBasicMaterial) ||
      m.alphaTest ||
      m.alphaToCoverage ||
      m.alphaMap ||
      m.map ||
      m.clipShadows ||
      ('displacementMap' in m && m.displacementMap) ||
      mesh.geometry.morphAttributes.position
    )
      return
    mesh.customDepthMaterial = m.userData.crowdDepth ?? (mesh.instanceColor ? this.painted : this.plain)
  }

  dispose() {
    this.opening.clear()
    this.plain.dispose()
    this.painted.dispose()
  }
}

// The rider's ink is an identity child. Its extrusion exists only in
// the colour shader. In the sun map it draws the exact opposite winding
// of the same triangles. Submit both faces in one pass, keeping both
// camera draws and the original rider hierarchy.
const bothSides: THREE.Mesh['onBeforeShadow'] = (_r, _o, _c, _s, _g, depth) => {
  depth.side = THREE.DoubleSide
}
export function prepareRiderShadows(rider: THREE.Group, batchInk = false) {
  const shells: RiderShell[] = []
  rider.traverse((o) => {
    o.userData.caster = true
    if (
      !(o instanceof THREE.Mesh) ||
      !(o.material instanceof THREE.MeshBasicMaterial) ||
      o.material.side !== THREE.BackSide
    )
      return
    const parent = o.parent
    if (
      !(parent instanceof THREE.Mesh) ||
      parent.geometry !== o.geometry ||
      !(parent.material instanceof THREE.MeshLambertMaterial) ||
      parent.material.side !== THREE.FrontSide ||
      parent.material.shadowSide !== null ||
      o.material.shadowSide !== null ||
      parent.customDepthMaterial ||
      o.customDepthMaterial ||
      parent.onBeforeShadow !== THREE.Object3D.prototype.onBeforeShadow ||
      !o.visible ||
      !o.material.visible ||
      o.position.lengthSq() ||
      o.quaternion.w !== 1 ||
      o.scale.x !== 1 ||
      o.scale.y !== 1 ||
      o.scale.z !== 1
    )
      return
    parent.onBeforeShadow = bothSides
    o.userData.caster = false
    const width = o.material.userData.riderInkWidth
    if (batchInk && width > 0) shells.push({ part: parent, ink: o, width })
  })
  if (shells.length > 1) return batchRiderInk(rider, shells)
}
