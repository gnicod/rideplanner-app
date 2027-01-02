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

// Look along the sun, not the rider. Every possible caster for a visible
// receiver projects onto the same (u,v), even from behind the camera.
export class SunCoverage {
  camera: THREE.Camera | null = null
  cropped = false
  private readonly viewToSun = new THREE.Matrix4()
  private readonly rect = new THREE.Vector4()

  // In r186 the shadow pass refreshes the light matrix and all six planes
  // immediately before clearing the target. Restrict only the following
  // depth draws. setRenderTarget restores the next pass's own scissor.
  afterClear(renderer: THREE.WebGLRenderer, sun: THREE.DirectionalLightShadow, map: THREE.WebGLRenderTarget) {
    this.cropped = false
    const camera = this.camera
    if (
      !(camera instanceof THREE.PerspectiveCamera) ||
      camera instanceof THREE.ArrayCamera ||
      map.scissorTest ||
      sun.getViewportCount() !== 1 ||
      !sun.autoUpdate ||
      renderer.shadowMap.type !== THREE.PCFShadowMap
    ) return
    const p = camera.projectionMatrix.elements
    if (p[1] || p[4] || p[3] || p[7] || p[12] || p[13] || p[11] !== -1 || p[15] !== 0) return
    const e = this.viewToSun.multiplyMatrices(sun.matrix, camera.matrixWorld).elements
    const { width, height } = map
    const u = 1 / (sun.camera.right - sun.camera.left)
    const v = 1 / (sun.camera.top - sun.camera.bottom)
    // Each corner ray is affine in the camera-space depth. If all four
    // travel the same way along a map axis, we can bound the other axis
    // too. Extend them to the far edge of the *padded* map. At that edge
    // every interior ray lands between the four projections (a weighted
    // average since all denominators have the same sign).
    const ux = e[0] / p[0], uy = e[4] / p[5]
    const vx = e[1] / p[0], vy = e[5] / p[5]
    const du = ux * p[8] + uy * p[9] - e[8]
    const dv = vx * p[8] + vy * p[9] - e[9]
    const eyeU = e[12], eyeV = e[13]
    // A metre for animation plus bias and filtering on both edges.
    const extra = 1 + Math.abs(sun.normalBias)
    const filter = (3 + 2 * sun.radius) / Math.min(width, height)
    const padU = extra * u + filter, padV = extra * v + filter
    const across = Math.abs(du) > Math.abs(ux) + Math.abs(uy) + 1e-10
    const along = Math.abs(dv) > Math.abs(vx) + Math.abs(vy) + 1e-10
    if (!across && !along) return
    const reachU = (du > 0 ? 1 + padU : -padU) - eyeU
    const reachV = (dv > 0 ? 1 + padV : -padV) - eyeV
    let minU = 0, maxU = 0, minV = 0, maxV = 0
    for (let i = 0; i < 4; i++) {
      const a = du + (i & 1 ? ux : -ux) + (i & 2 ? uy : -uy)
      const b = dv + (i & 1 ? vx : -vx) + (i & 2 ? vy : -vy)
      if (across) {
        const d = b * (reachU / a)
        minV = Math.min(minV, d)
        maxV = Math.max(maxV, d)
      }
      if (along) {
        const d = a * (reachV / b)
        minU = Math.min(minU, d)
        maxU = Math.max(maxU, d)
      }
    }
    const x = along || (across && du > 0) ? Math.max(0, Math.floor((eyeU + minU - padU) * width)) : 0
    const y = across || (along && dv > 0) ? Math.max(0, Math.floor((eyeV + minV - padV) * height)) : 0
    const right = along || (across && du < 0) ? Math.min(width, Math.ceil((eyeU + maxU + padU) * width)) : width
    const top = across || (along && dv < 0) ? Math.min(height, Math.ceil((eyeV + maxV + padV) * height)) : height
    const w = right - x, h = top - y
    if (!(w > 0 && h > 0 && w * h < .97 * width * height)) return
    const planes = sun.getFrustum().planes
    planes[0].constant -= (width - right) / (width * u)
    planes[1].constant -= x / (width * u)
    planes[2].constant -= y / (height * v)
    planes[3].constant -= (height - top) / (height * v)
    renderer.state.scissor(this.rect.set(x, y, w, h))
    renderer.state.setScissorTest(true)
    this.cropped = true
  }
}

// WebGLShadowMap calls renderer.clear() on every pass, including the
// 4096² PCF map. Only depth is sampled there. Scope the fast path to
// this sun's comparison texture and preserve explicit depth=false.
export function installDepthClear(
  renderer: THREE.WebGLRenderer,
  sun: THREE.DirectionalLightShadow,
  covered?: WeakSet<THREE.WebGLRenderTarget>,
  coverage?: SunCoverage,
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
    if (target && target === sun.map && target.depthTexture?.compareFunction != null) {
      clear.call(renderer, false, depth, false)
      if (depth !== false) coverage?.afterClear(renderer, sun, target)
    } else clear.call(renderer, color, depth, stencil)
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

  constructor() {
    this.plain.userData.sharedDepth = this.painted.userData.sharedDepth = true
  }

  private readonly opening = new Map<THREE.Material, THREE.InstancedMesh>()

  private motor?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshDepthMaterial>

  warmOpening(scene: THREE.Scene, prepare: (samples: THREE.Mesh[]) => void) {
    if (!this.opening.size && !this.motor) return
    // Three draws the sun pass with no scene fog. Its presence changes
    // the program key even for depth-only materials. Compile collects
    // the keys synchronously, before waiting for parallel linking.
    const fog = scene.fog
    try {
      scene.fog = null
      const samples: THREE.Mesh[] = [...this.opening.values()]
      if (this.motor) {
        // The race motorbike may stay out of the sun map until the
        // finish. Three alternates its two-pose and rigid depth programs.
        // Borrow the buffers for compilation only, with no scene draws.
        const { geometry, material } = this.motor
        const fixed = new THREE.BufferGeometry()
        fixed.setAttribute('position', geometry.getAttribute('position'))
        fixed.setAttribute('normal', geometry.getAttribute('normal'))
        samples.push(this.motor, new THREE.Mesh(fixed, material))
      }
      prepare(samples)
    } finally {
      scene.fog = fog
    }
  }

  prepare(mesh: THREE.Mesh) {
    if (!mesh.castShadow) return
    if (!(mesh instanceof THREE.InstancedMesh)) {
      if (!this.motor && mesh.userData.kind === 'race-props' && mesh.geometry.morphAttributes.position?.length === 2) {
        // Match the back faces drawn by the directional PCF sun pass.
        this.motor = new THREE.Mesh(mesh.geometry, new THREE.MeshDepthMaterial({ side: THREE.BackSide }))
      }
      return
    }
    if (mesh.morphTexture) return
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
    this.motor?.material.dispose()
    this.motor = undefined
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
