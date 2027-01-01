import * as THREE from 'three'

type Terrain = THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>

const identity = new THREE.Matrix4()
const pad = 0.5
const reach = 1600
const step = 24
const rows = 384

// Look along the stage's positive X axis. A continuous rectangle of the
// two-sided terrain blocks a cone of rays if its four edges project strictly
// below, above, left and right of the cone, respectively. Every ray in that
// cone must hit the patch, even when the terrain folds back on itself.
// Only use complete strips of the static grid, never a circuit with gaps.
export class RidgeCover {
  private readonly eye = new THREE.Vector3()
  private readonly windows = new Float64Array(5 * rows / step)
  private count = 0

  private readonly ground: Terrain
  private readonly columns: number
  private readonly centre: number
  private readonly ridge: number

  constructor(ground: Terrain, columns: number, centre: number, ridge: number) {
    this.ground = ground
    this.columns = columns
    this.centre = centre
    this.ridge = ridge
  }

  begin(camera: THREE.Camera) {
    this.count = 0
    const { ground, columns, centre, ridge } = this
    const material = ground.material
    if (
      !(camera instanceof THREE.PerspectiveCamera) || camera instanceof THREE.ArrayCamera ||
      camera.near < 0.25 || camera.near > 1 || camera.view?.enabled || camera.filmOffset ||
      camera.projectionMatrix.elements[0] < 0.33 || camera.projectionMatrix.elements[5] < 1 ||
      camera.matrixWorld.getMaxScaleOnAxis() > 1.001 ||
      !ground.visible || !ground.layers.test(camera.layers) || !ground.matrixWorld.equals(identity) ||
      !material.visible || !material.depthWrite || !material.depthTest || material.transparent || material.wireframe ||
      material.side !== THREE.DoubleSide || material.clippingPlanes || material.alphaTest || material.alphaHash
    ) return
    const pos = ground.geometry.attributes.position
    if (centre < 0 || ridge < 0 || ridge === centre || ridge >= columns || centre >= columns ||
        columns <= 0 || pos.count % columns) return
    const eye = this.eye.setFromMatrixPosition(camera.matrixWorld)
    const side = ridge > centre ? 1 : -1
    // Find a starting cross-section. The subsequent checks include every
    // vertex, so a curve that disrupts the ordering can only miss a saving.
    let first = 0, end = pos.count / columns
    while (first < end) {
      const mid = (first + end) >>> 1
      if (pos.getX(mid * columns + centre) < eye.x + 16) first = mid + 1
      else end = mid
    }

    let bottom = -Infinity, top = Infinity, right = Infinity, far = 0
    const limit = Math.min(first + rows, pos.count / columns)
    // Ratios of linear coordinates attain their extrema at the vertices
    // of each edge when X is positive. Save only complete cross-sections.
    for (let i = first; i < limit; i++) {
      const a = i * columns + centre, b = i * columns + ridge
      // The centre and crest must bracket the entire vertical span.
      bottom = Math.max(bottom, (pos.getY(a) - eye.y + pad) / (pos.getX(a) - eye.x))
      top = Math.min(top, (pos.getY(b) - eye.y - pad) / (pos.getX(b) - eye.x))
      if (bottom >= top) break
      const edge = (i - first) % step === 0
      let left = -Infinity
      for (let j = a; j !== b + side; j += side) {
        const x = pos.getX(j) - eye.x
        // Keep the entire patch beyond the near clip plane.
        if (x < 8 || x > reach) return
        far = Math.max(far, x)
        if (!edge) continue
        const z = side * (pos.getZ(j) - eye.z)
        if (i === first) right = Math.min(right, (z - pad) / x)
        left = Math.max(left, (z + pad) / x)
      }
      if (!edge || left >= right) continue
      const k = this.count
      this.windows[k] = far
      this.windows[k + 1] = bottom
      this.windows[k + 2] = top
      this.windows[k + 3] = left
      this.windows[k + 4] = right
      this.count += 5
    }
  }

  hides(box: THREE.Box3) {
    if (!this.count) return false
    const { eye, windows } = this
    const near = box.min.x - eye.x, far = box.max.x - eye.x
    if (near < 100) return false
    const up = box.max.y - eye.y, down = box.min.y - eye.y
    const right = this.ridge > this.centre ? box.max.z - eye.z : eye.z - box.min.z
    const left = this.ridge > this.centre ? box.min.z - eye.z : eye.z - box.max.z
    const low = Math.min(down / near, down / far), high = Math.max(up / near, up / far)
    const lo = Math.min(left / near, left / far), hi = Math.max(right / near, right / far)
    // Keep a wide depth margin even for distant, almost parallel rays.
    if (low < -1 || high > 1 || lo < -1 || hi > 1) return false
    for (let i = 0; i < this.count; i += 5) {
      if (windows[i] >= near * 0.6) break
      if (low > windows[i + 1] && high < windows[i + 2] &&
          lo > windows[i + 3] && hi < windows[i + 4]) return true
    }
    return false
  }
}
