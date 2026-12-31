import * as THREE from 'three'

// Static unit boxes for walls, shutters, cornices and street furniture.
// Keep the normals and UV seams for paint. The opaque depth passes only
// need the corner positions, shared by every sector on this stage.
export class StageBox extends THREE.BoxGeometry {
  readonly depth = new THREE.BufferGeometry()

  constructor() {
    super()
    this.clearGroups()
    const position = this.attributes.position
    const corners = new Float32Array(8 * 3)
    const indices = []
    for (const i of this.index!.array) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
      const corner = (x > 0 ? 1 : 0) | (y > 0 ? 2 : 0) | (z > 0 ? 4 : 0)
      corners[corner * 3] = x
      corners[corner * 3 + 1] = y
      corners[corner * 3 + 2] = z
      indices.push(corner)
    }
    this.depth.setAttribute('position', new THREE.BufferAttribute(corners, 3))
    this.depth.setIndex(indices)
  }

  override dispose() {
    this.depth.dispose()
    super.dispose()
  }
}
