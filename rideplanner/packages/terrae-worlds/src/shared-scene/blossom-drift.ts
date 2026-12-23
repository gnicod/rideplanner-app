import * as THREE from 'three'
import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'

// Fixed drifts along the cherry avenue. Only the nearest trees upload instances.
export function blossomDrift(root: THREE.Group, road: Track, material: THREE.Material) {
  const anchors: { x: number; y: number; z: number; tx: number; tz: number; m: number }[] = []
  for (let m = 2240; m < Math.min(road.total, 5530); m += 18) {
    const { x, y, z } = trackAt(road, m)
    const [tx, tz] = tangentAt(road, m)
    anchors.push({ x, y, z, tx, tz, m })
  }
  const geo = new THREE.OctahedronGeometry(1)
  const colour = new THREE.Color()
  const rgb = new Float32Array(geo.attributes.position.count * 3)
  for (let i = 0; i < rgb.length; i += 9) {
    colour.set(i % 2 ? '#ffadc9' : '#ffe5eb')
    for (let j = 0; j < 9; j += 3) colour.toArray(rgb, i + j)
  }
  geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3))
  const mesh = new THREE.InstancedMesh(geo, material, 480)
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  root.add(mesh)
  const obj = new THREE.Object3D()
  return {
    update(x: number, z: number, time: number) {
      mesh.count = 0
      for (const a of anchors) {
        if ((a.x - x) ** 2 + (a.z - z) ** 2 > 72 ** 2) continue
        for (let i = 0; i < 44 && mesh.count < mesh.instanceMatrix.count; i++) {
          const seed = a.m + i * 2.4
          const t = (time * (.11 + .019 * Math.sin(seed)) + seed * .618) % 1
          const phase = seed + time * 3
          const d = -8 + 13 * t + 2.6 * Math.sin(seed) + .6 * Math.sin(phase)
          const u = 8 * Math.cos(seed) + Math.cos(phase)
          obj.position.set(a.x + u * a.tx - d * a.tz, a.y + .16 + 6 * (1 - t), a.z + u * a.tz + d * a.tx)
          obj.scale.set(.052, .009, .032).multiplyScalar(Math.min(1, t * 9, (1 - t) * 9))
          obj.rotation.set(phase, seed, Math.sin(phase))
          obj.updateMatrix()
          mesh.setMatrixAt(mesh.count++, obj.matrix)
        }
      }
      mesh.visible = mesh.count > 0
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = true
    },
    dispose() { mesh.removeFromParent(); mesh.dispose(); geo.dispose() },
  }
}
