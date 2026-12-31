import * as THREE from 'three'

// Hidden route sectors don't contribute to either the camera or shadow pass.
// Three normally descends through all of them to refresh matrixWorld. Force
// the whole visible path on re-entry, including frozen local transforms, so
// a seek or a moving ancestor cannot leave a stale transform behind.
function updateBranch(node: THREE.Object3D) {
  if (!node.visible) return
  const children = node.children
  if (
    !node.matrixWorldAutoUpdate &&
    !node.matrixAutoUpdate &&
    !children.length &&
    node.updateMatrixWorld === THREE.Object3D.prototype.updateMatrixWorld
  )
    return
  if (!children.length || node.updateMatrixWorld !== THREE.Object3D.prototype.updateMatrixWorld) {
    node.updateMatrixWorld(true)
    return
  }
  node.updateWorldMatrix(false, false, true)
  for (let i = 0; i < children.length; i++) updateBranch(children[i])
}

export class SceneryRoot extends THREE.Group {
  override updateMatrixWorld(force = false) {
    this.updateWorldMatrix(false, false, force)
    for (const child of this.children) updateBranch(child)
  }
}
