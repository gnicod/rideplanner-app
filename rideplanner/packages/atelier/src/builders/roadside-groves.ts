import * as THREE from 'three'
import { rideModel } from '@terrae/engine/content'
import type { AtelierSeason, AtelierWorldData } from '../types'
import { sampleTrackPoint } from './mesh-acc'
import { footprint, type ScenicPlacement } from './placement'
import type { VillagePlan } from './village-layout'

function species(data: AtelierWorldData) {
  switch (data.biomeMode) {
    case 'catalan-forest':
      return 'chestnut'
    case 'catalan-cingles':
      return 'holm-oak'
    case 'dolomites-limestone':
      return 'larch'
    case 'pyrenees-alpine':
      return 'spruce'
    case 'santorini-caldera':
      return 'olive'
    case 'cappadocia-tuff':
      return 'shrub'
    case 'lavender':
      return 'cypress'
    case 'fuji-volcano':
      return 'beech'
    case 'volcanic':
      return 'pine'
  }
  if (data.worldKind === 'coastal') return 'parasol'
  if (data.regionStyle?.startsWith('jura-')) return 'fir'
  if (data.forestZone?.palette === 'alpine-pine') return 'spruce'
  return 'oak'
}

// The same Blender silhouettes as live rides, in short batches so a bend or a
// camera turn culls whole rows. Only the crown vertices change with the season.
export function buildRoadsideGroves(
  data: AtelierWorldData,
  placement: ScenicPlacement,
  plan: VillagePlan,
  material: THREE.Material,
  compact: boolean,
) {
  const group = new THREE.Group()
  const kind = species(data)
  const model = rideModel(kind)
  const color = model.getAttribute('color')
  const crown = model.getAttribute('aCrown')
  const deciduous = ['oak', 'beech', 'chestnut', 'larch'].includes(kind)
  const blossom = data.forestZone?.palette === 'sakura'
  const summer = kind === 'olive' ? '#8e9952' : deciduous ? '#789238' : kind === 'parasol' ? '#81912e' : '#446c3e'
  function setSeason(season: AtelierSeason) {
    const palette = {
      winter: deciduous ? '#bfc6c3' : '#668679',
      autumn: deciduous ? '#ce7128' : summer,
      spring: blossom ? '#ffb9cf' : deciduous ? '#a4bb44' : summer,
      summer,
    }
    const ink = new THREE.Color(palette[season])
    for (let i = 0; i < color.count; i++) {
      if (crown.getX(i)) color.setXYZ(i, ink.r, ink.g, ink.b)
    }
    color.needsUpdate = true
  }
  setSeason('summer')
  model.computeBoundingBox()
  const box = model.boundingBox!
  const radius = Math.hypot(Math.max(-box.min.x, box.max.x), Math.max(-box.min.z, box.max.z))
  let seed = 127
  for (const c of data.id) seed = (seed * 31 + c.charCodeAt(0)) >>> 0
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const rows = new Map<number, THREE.Matrix4[]>()
  const tree = new THREE.Object3D()
  let count = 0
  for (let s = 12; s < data.track.total; s += 10 + rand() * (compact ? 24 : 14)) {
    if (data.regionStyle === 'paris-boulevard') break
    const forest = data.regionStyle === 'flanders-pave' && s > 2400 && s < 6000
    if (!forest && Math.sin(s / 89) + Math.cos(s / 43) < -0.5) continue
    if (data.bridgeSpans?.some((span) => s > span.sStart - 12 && s < span.sEnd + 12)) continue
    const p = sampleTrackPoint(data, s)
    const b = sampleTrackPoint(data, s + 2)
    const heading = Math.atan2(b.z - p.z, b.x - p.x)
    const first = data.worldKind === 'coastal' || rand() < 0.5 ? -1 : 1
    for (const sign of forest ? [-1, 1] : [first]) {
      const k = (0.73 + rand() * 0.35) * (forest ? 1.24 : 1)
      const reach = radius * k
      const d = sign * (4.65 + reach + rand() * 2.4)
      const x = p.x - Math.sin(heading) * d
      const z = p.z + Math.cos(heading) * d
      const y = data.groundHeight(x, z)
      if (Math.abs(y - p.y) > 2 || data.waterDepth(x, z) > 0 || (data.snowLineY && y > data.snowLineY - 70)) continue
      if (plan.isInsideHouse(x, z, reach) || plan.isOnStreetOrPlaza(x, z, 2)) continue
      if (!placement.reserve(footprint(x, z, 0, 2 * reach, 2 * reach))) continue
      tree.rotation.y = rand() * Math.PI * 2
      tree.position.set(x, y - 0.22, z)
      tree.scale.set(k, forest ? k * 1.18 : k, k)
      tree.updateMatrix()
      const key = Math.floor(s / 400)
      if (!rows.has(key)) rows.set(key, [])
      rows.get(key)!.push(tree.matrix.clone())
      count++
    }
  }
  for (const matrices of rows.values()) {
    const batch = new THREE.InstancedMesh(model, material, matrices.length)
    matrices.forEach((matrix, i) => batch.setMatrixAt(i, matrix))
    batch.castShadow = true
    batch.receiveShadow = true
    batch.computeBoundingSphere()
    group.add(batch)
  }
  function update(eye: THREE.Vector3) {
    for (const batch of group.children) {
      if (!(batch instanceof THREE.InstancedMesh) || !batch.boundingSphere) continue
      const { center, radius } = batch.boundingSphere
      batch.visible = eye.distanceToSquared(center) < ((compact ? 340 : 740) + radius) ** 2
    }
  }
  return {
    group,
    count,
    setSeason,
    update,
    dispose() {
      for (const batch of group.children) if (batch instanceof THREE.InstancedMesh) batch.dispose()
      model.dispose()
    },
  }
}
