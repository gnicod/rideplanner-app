import * as THREE from 'three'

// Three shares a single sun-depth material across the whole scene. Alternating
// ordinary, instanced and per-instance-coloured geometry makes it recalculate
// shader parameters and keys for each transition, even with a warm GL cache.
// Keep the default shader and give each layout its own stable material.
export class RideShadows {
  private readonly plain = new THREE.MeshDepthMaterial()
  private readonly painted = new THREE.MeshDepthMaterial()

  prepare(mesh: THREE.Mesh) {
    if (!mesh.castShadow || !(mesh instanceof THREE.InstancedMesh) || mesh.customDepthMaterial || mesh.morphTexture)
      return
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
    mesh.customDepthMaterial = mesh.instanceColor ? this.painted : this.plain
  }

  dispose() {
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
export function prepareRiderShadows(rider: THREE.Group) {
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
  })
}
