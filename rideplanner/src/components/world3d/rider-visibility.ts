import type { ShadowBounds } from './shadow-bounds'
import { Matrix4, Sphere, type Frustum, type InstancedMesh } from 'three'

const pose = new Matrix4()
const bound = new Sphere()

// The kit stays put in the scene graph. Only the instance matrices move,
// so a sphere cached on the mesh describes the bunch at its first pose.
// Work from the back to find the last slot needed for this pass. Trimming
// the tail preserves bib numbers and poses without repacking GPU buffers.
export function cullRiderParts(mesh: InstancedMesh, sun?: Frustum, casters?: ShadowBounds) {
  let viewCount = 0, shadowCount = 0, fullCount = 0
  mesh.frustumCulled = true
  mesh.intersectsFrustum = (frustum) => {
    // Switching to the start ramp replaces the ordinary bike geometry.
    const geometry = mesh.geometry
    if (!geometry.boundingSphere) geometry.computeBoundingSphere()
    const part = geometry.boundingSphere!
    const receivers = frustum === sun ? casters : undefined
    for (let i = mesh.count - 1; i >= 0; i--) {
      mesh.getMatrixAt(i, pose)
      bound.copy(part)
      // The ink shader expands along the local normal by up to 9 mm.
      // Include it before applying the pose, even for stretched limbs.
      bound.radius += .02
      bound.applyMatrix4(pose).applyMatrix4(mesh.matrixWorld)
      // A bike can lie inside the rectangular sun map but cast its
      // entire shadow behind the camera. Test the ray, including the
      // part's full extent, before accepting this slot for the sun.
      if (frustum.intersectsSphere(bound) && (!receivers || receivers.intersectsSphere(bound))) {
        if (frustum === sun) shadowCount = i + 1
        else viewCount = i + 1
        return true
      }
    }
    return false
  }
  // Three builds the camera list, draws the directional sun, then draws
  // the camera. Keep the two limits independent and restore the complete
  // batch after each draw, including when another TV lens follows.
  if (!sun) return
  const trim = (limit: number) => {
    fullCount = mesh.count
    if (mesh.frustumCulled && limit > 0 && limit < fullCount) mesh.count = limit
  }
  mesh.onBeforeShadow = () => trim(shadowCount)
  mesh.onBeforeRender = () => trim(viewCount)
  mesh.onAfterShadow = mesh.onAfterRender = () => { mesh.count = fullCount }
}
