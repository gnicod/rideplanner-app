import { Group, Matrix4 } from 'three'

// For completed stands whose child transforms stay fixed in group space.
// Wind, poses, fades and moving instances still update their own buffers.
// The group itself can move (e.g. a new tile origin or a passing train).
export class PlacementGroup extends Group {
  private readonly placed = new Matrix4()
  private ready = false

  constructor() {
    super()
    this.addEventListener('childadded', () => { this.ready = false })
  }

  override updateMatrixWorld(force = false) {
    this.updateWorldMatrix(false, false, force)
    if (this.ready && this.placed.equals(this.matrixWorld)) return
    // Include hidden silhouettes and shadow views now. A fade or seek can
    // reveal them without any further change to the group's world matrix.
    for (const child of this.children) child.updateMatrixWorld(true)
    this.placed.copy(this.matrixWorld)
    this.ready = true
  }
}
