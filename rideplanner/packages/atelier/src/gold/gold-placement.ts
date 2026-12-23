import * as THREE from 'three'
import { footprint, type ScenicPlacement } from '../builders/placement'
import type { GoldCc0Part, GoldInstanceXform } from './gold-cc0'

export function isGoldBuilding(key: string) {
  return /^(house_|tower_house|church|sanctuary_shrine|pergola_cafe|watchtower_|windmill)/.test(key)
}

/** Mirror addChunkedInstances' YXZ rotation order. Keep the final yaw separate
 * for oriented rectangle tests, including models with an off-centre origin. */
export function clearGoldInstances(
  space: ScenicPlacement,
  key: string,
  parts: readonly Pick<GoldCc0Part, 'geometry'>[],
  list: readonly GoldInstanceXform[],
) {
  if (key === 'stone_bridge') return list
  const box = new THREE.Box3()
  for (const { geometry } of parts) {
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    if (geometry.boundingBox) box.union(geometry.boundingBox)
  }
  if (box.isEmpty()) return []
  const scaled = new THREE.Box3()
  const euler = new THREE.Euler()
  const matrix = new THREE.Matrix4()
  const scale = new THREE.Vector3()
  const center = new THREE.Vector3()
  const size = new THREE.Vector3()
  const building = isGoldBuilding(key)
  const edge = key === 'stone_wall_seg' || key === 'roadside_milestone'
  return list.filter(t => {
    scale.set(t.sx ?? t.s, t.sy ?? t.s, t.sz ?? t.s)
    matrix.makeRotationFromEuler(euler.set(t.pitch ?? 0, 0, t.roll ?? 0, 'YXZ')).scale(scale)
    scaled.copy(box).applyMatrix4(matrix)
    scaled.getCenter(center)
    scaled.getSize(size)
    const r = footprint(t.x, t.z, t.yaw, size.x, size.z)
    r.cx += r.ux * center.x - r.uz * center.z
    r.cz += r.uz * center.x + r.ux * center.z
    if (building) return space.reserve(r, 0.3)
    // Edge furniture is allowed on the gravel shoulder, never on asphalt.
    return !space.overRoad(r, 0, edge ? 0.9 : 0) && !space.overlaps(r)
  })
}
