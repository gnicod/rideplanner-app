import * as THREE from 'three'

// A receiver in the camera frustum can see an offscreen object's shadow.
// Clip a box swept *away* from the sun, not just the caster's current box.
// The furthest corner along each plane gives a conservative time interval.
// Only reject if no distance along the light ray can satisfy all six planes.
export class ShadowBounds {
  private readonly camera = new THREE.Frustum()
  private readonly matrix = new THREE.Matrix4()
  private readonly speed = new Float64Array(6)
  private ready = false

  update(camera: THREE.Camera | null, toSun: THREE.Vector3) {
    // Reusable maps and multi-camera renders can have receivers outside
    // this lens. Clear the last lens even when no new bounds are needed.
    if (!camera || camera instanceof THREE.ArrayCamera) {
      this.ready = false
      return
    }
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.camera.setFromProjectionMatrix(this.matrix, camera.coordinateSystem, camera.reversedDepth)
    for (let i = 0; i < 6; i++) this.speed[i] = this.camera.planes[i].normal.dot(toSun)
    this.ready = true
  }

  // Sweep the sphere away from the light. Each plane either limits
  // how far the shadow can travel, or how far it must travel before
  // it could enter the picture. The same 2 m margin covers bias and PCF.
  intersectsSphere({ center, radius }: THREE.Sphere) {
    if (!this.ready) return true
    let enter = 0, exit = Infinity
    for (let i = 0; i < 6; i++) {
      const d = this.camera.planes[i].distanceToPoint(center) + radius + 2
      const rate = this.speed[i]
      if (rate > 0) exit = Math.min(exit, d / rate)
      else if (d < 0) {
        if (rate === 0) return false
        enter = Math.max(enter, d / rate)
      }
      if (enter > exit) return false
    }
    return true
  }

  intersectsBox(box: THREE.Box3) {
    if (!this.ready) return true
    let enter = 0,
      exit = Infinity
    const { min, max } = box
    for (let i = 0; i < 6; i++) {
      const { normal: n, constant } = this.camera.planes[i]
      // Leave room for normal bias, the shadow filter and camera jitter.
      const distance =
        constant +
        2 +
        n.x * (n.x < 0 ? min.x : max.x) +
        n.y * (n.y < 0 ? min.y : max.y) +
        n.z * (n.z < 0 ? min.z : max.z)
      const rate = this.speed[i]
      if (rate > 0) exit = Math.min(exit, distance / rate)
      else if (rate < 0) enter = Math.max(enter, distance / rate)
      else if (distance < 0) return false
      if (enter > exit) return false
    }
    return true
  }
}
