import * as THREE from 'three'

export interface GoldCsmUniforms {
  uCsm0Map: { value: THREE.Texture }
  uCsm1Map: { value: THREE.Texture }
  uCsm0Matrix: { value: THREE.Matrix4 }
  uCsm1Matrix: { value: THREE.Matrix4 }
  uCsm0TexelSize: { value: number }
  uCsm1TexelSize: { value: number }
}

/**
 * 2-Cascade Texel-Snapped Directional Shadow Rig tuned for cycling corridors:
 * - Cascade 0 (`sun`, 1024x1024, ±32 m around 16 m ahead): crisp bike, wall, rock & tree shadows (~6 cm texel)
 * - Cascade 1 (`sunFar`, 1024x1024, ±175 m around 95 m ahead): wide valley, village & cliff shadows (~34 cm texel)
 */
export class GoldCsmRig {
  readonly sun: THREE.DirectionalLight
  readonly sunFar: THREE.DirectionalLight
  readonly uniforms: GoldCsmUniforms

  private readonly fallbackTex: THREE.DataTexture
  private readonly closeRadius = 32
  private readonly farRadius = 175
  private readonly shadowSize = 1024
  private readonly tmpTarget = new THREE.Vector3()
  private readonly tmpCenter = new THREE.Vector3()
  private readonly snapView = new THREE.Matrix4()
  private readonly invSnapView = new THREE.Matrix4()
  private readonly biasMat = new THREE.Matrix4(
    0.5, 0, 0, 0.5,
    0, 0.5, 0, 0.5,
    0, 0, 0.5, 0.5,
    0, 0, 0, 1,
  )

  constructor(scene: THREE.Scene) {
    this.fallbackTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
    this.fallbackTex.needsUpdate = true

    this.sun = new THREE.DirectionalLight('#fff2d6', 1.45)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(this.shadowSize, this.shadowSize)
    this.sun.shadow.camera.left = -this.closeRadius
    this.sun.shadow.camera.right = this.closeRadius
    this.sun.shadow.camera.top = this.closeRadius
    this.sun.shadow.camera.bottom = -this.closeRadius
    this.sun.shadow.camera.near = 12
    this.sun.shadow.camera.far = 420
    this.sun.shadow.bias = -0.0005
    this.sun.shadow.normalBias = 0.025
    this.sun.shadow.radius = 1.4

    // Cascade 1 uses minimal non-zero intensity so Three.js builds its shadow map without adding double light to standard rider meshes
    this.sunFar = new THREE.DirectionalLight('#fff2d6', 0.001)
    this.sunFar.castShadow = true
    this.sunFar.shadow.mapSize.set(this.shadowSize, this.shadowSize)
    this.sunFar.shadow.camera.left = -this.farRadius
    this.sunFar.shadow.camera.right = this.farRadius
    this.sunFar.shadow.camera.top = this.farRadius
    this.sunFar.shadow.camera.bottom = -this.farRadius
    this.sunFar.shadow.camera.near = 20
    this.sunFar.shadow.camera.far = 960
    this.sunFar.shadow.bias = -0.0012
    this.sunFar.shadow.normalBias = 0.08
    this.sunFar.shadow.radius = 1.8

    scene.add(this.sun, this.sun.target, this.sunFar, this.sunFar.target)

    this.uniforms = {
      uCsm0Map: { value: this.fallbackTex },
      uCsm1Map: { value: this.fallbackTex },
      uCsm0Matrix: { value: new THREE.Matrix4() },
      uCsm1Matrix: { value: new THREE.Matrix4() },
      uCsm0TexelSize: { value: (this.closeRadius * 2) / this.shadowSize },
      uCsm1TexelSize: { value: (this.farRadius * 2) / this.shadowSize },
    }
  }

  private snapCascade(
    light: THREE.DirectionalLight,
    anchor: THREE.Vector3,
    sunDir: THREE.Vector3,
    radius: number,
    distBack: number,
    outMatrix: THREE.Matrix4,
  ): void {
    const texelWorld = (radius * 2) / this.shadowSize
    // Build stable light basis aligned to world Y so scrolling camera never causes shadow edge swimming
    this.tmpTarget.copy(anchor)
    this.tmpCenter.copy(anchor).addScaledVector(sunDir, distBack)
    light.position.copy(this.tmpCenter)
    light.target.position.copy(this.tmpTarget)
    light.target.updateMatrixWorld()

    this.snapView.lookAt(this.tmpCenter, this.tmpTarget, light.up)
    this.invSnapView.copy(this.snapView).invert()
    const anchorLs = this.tmpTarget.clone().applyMatrix4(this.invSnapView)
    anchorLs.x = Math.round(anchorLs.x / texelWorld) * texelWorld
    anchorLs.y = Math.round(anchorLs.y / texelWorld) * texelWorld
    const snappedTarget = anchorLs.applyMatrix4(this.snapView)

    light.target.position.copy(snappedTarget)
    light.position.copy(snappedTarget).addScaledVector(sunDir, distBack)
    light.updateMatrixWorld()
    light.target.updateMatrixWorld()
    light.shadow.camera.updateMatrixWorld()
    light.shadow.camera.updateProjectionMatrix()

    outMatrix
      .copy(this.biasMat)
      .multiply(light.shadow.camera.projectionMatrix)
      .multiply(light.shadow.camera.matrixWorldInverse)
  }

  update(camPos: THREE.Vector3, forwardXZ: THREE.Vector3, sunDir: THREE.Vector3): void {
    const closeAnchor = this.tmpCenter.copy(camPos).addScaledVector(forwardXZ, 16)
    this.snapCascade(this.sun, closeAnchor.clone(), sunDir, this.closeRadius, 180, this.uniforms.uCsm0Matrix.value)

    const farAnchor = this.tmpCenter.copy(camPos).addScaledVector(forwardXZ, 95)
    this.snapCascade(this.sunFar, farAnchor.clone(), sunDir, this.farRadius, 420, this.uniforms.uCsm1Matrix.value)

    if (this.sun.shadow.map?.texture) {
      this.uniforms.uCsm0Map.value = this.sun.shadow.map.texture
    }
    if (this.sunFar.shadow.map?.texture) {
      this.uniforms.uCsm1Map.value = this.sunFar.shadow.map.texture
    }
  }

  /** Overcast light softens both cascades (1 = crisp sun shadows, ~0.15 = flat grey day) */
  setShadowIntensity(k: number): void {
    const v = Math.min(1, Math.max(0, k))
    this.sun.shadow.intensity = v
    this.sunFar.shadow.intensity = v
  }

  dispose(): void {
    this.fallbackTex.dispose()
  }
}
