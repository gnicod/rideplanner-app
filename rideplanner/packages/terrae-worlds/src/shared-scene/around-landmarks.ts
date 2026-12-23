import * as THREE from 'three'
import { tangentAt, trackAt } from '@terrae/engine/simulation'
import { isCrossing } from '../shared/open-world/worlds/crossings'
import type { CompiledWorld } from '../shared/open-world/world-map'
import type { OpenWorldApi, OpenWorldShape as Shape } from './open-world-landscape'
import type { Sight } from './sight-plan'

// The two supports are checked separately, including the other arms of a fork.
// A stop owns one tile and the entire line of pennants in either approach.
export function celebrationSites(w: CompiledWorld, sites: Sight[]) {
  const anchors: { x: number; z: number; y: number; yaw: number; crest: boolean }[] = []
  const festival = (road: string, s: number, crest: boolean) => {
    const t = w.roads.get(road)!.track
    if (s < 40 || s > t.total - 40) return
    const { x, y, z } = trackAt(t, s)
    const [dx, dz] = tangentAt(t, s)
    const yaw = Math.atan2(-dz, dx)
    if (anchors.some((p) => Math.hypot(p.x - x, p.z - z) < 11)) return
    if (w.def.places.some((p) => Math.hypot(p.x - x, p.z - z) < 48)) return
    for (const v of [-7, 7]) {
      const u = x - dz * v,
        q = z + dx * v,
        r = w.roadNear(u, q)
      if (r.id !== road || r.d < 6.5 || Math.abs(w.heightAt(u, q) - y) > 1.3) return
    }
    anchors.push({ x, y, z, yaw, crest })
  }
  for (const p of sites) {
    if (p.scene === 'market' || p.kind === 'market' || p.scene === 'bazaar') {
      for (const u of [-34, 0, 34]) festival(p.road, p.s + u, false)
    }
  }
  if (!isCrossing(w.def.id)) {
    const first = w.def.roads[0].id
    const col = w.def.id === 'catalunya' ? 'coll' : 'pass'
    const t = w.roads.get(col)?.track
    if (t) festival(col, t.total - 64, true)
    const length = w.roads.get(first)!.track.total
    // Older maps without a sequence of markets have a village fair instead.
    if (!anchors.some((p) => !p.crest)) for (const u of [-24, 0, 24]) festival(first, length * 0.38 + u, false)
  }
  return anchors
}

export function celebrate(
  p: ReturnType<typeof celebrationSites>[number],
  api: OpenWorldApi,
  occupied: (x: number, z: number) => boolean,
) {
  const { w, H, prop } = api
  const dx = Math.cos(p.yaw),
    dz = -Math.sin(p.yaw)
  const at = (u: number, v: number) => ({ x: p.x + u * dx - v * dz, z: p.z + u * dz + v * dx })
  if (p.crest) {
    for (const side of [1, -1]) {
      const { x, z } = at(0, side * 9)
      if (w.roadNear(x, z).d < 8 || occupied(x, z) || Math.abs(H(x, z) - p.y) > 1.3) continue
      prop('col-sun', x, H(x, z), z, 1.22, 1.22, 1.22, '#ffffff', p.yaw + Math.PI / 2)
      break
    }
    return
  }
  prop('fiesta', p.x, p.y, p.z, 1, 1, 1, '#ffffff', p.yaw)
  for (const v of [-1, 1])
    for (const u of [-8, 7]) {
      const { x, z } = at(u, 6.45 * v)
      if (w.roadNear(x, z).d < 6 || Math.abs(H(x, z) - p.y) > 1.75 || occupied(x, z)) continue
      prop('walker', x, H(x, z), z, 1, 1, 1, u < 0 ? '#fea824' : '#20b59b', p.yaw + (v > 0 ? Math.PI : 0))
    }
}

// A single train on the Border Abbeys route. The moving steam follows the
// engine chimney in deck coordinates. Freezing the scene freezes both.
export function borderRailway(
  root: THREE.Group,
  { w, prop }: OpenWorldApi,
  shape: (k: Shape) => THREE.BufferGeometry,
  material: THREE.Material,
) {
  if (w.def.id !== 'marches') return
  const t = w.roads.get('pass')!.track
  const s = t.total * 0.43
  const p = trackAt(t, s)
  const [dx, dz] = tangentAt(t, s)
  const yaw = Math.atan2(-dx, -dz)
  for (let i = -5; i <= 5; i++) {
    prop('dale-arch', p.x - 32 * i * dz, p.y, p.z + 32 * i * dx, 1, 1, 1, '#ffffff', yaw)
  }
  const rail = new THREE.Group()
  rail.position.set(p.x, p.y + 33.07, p.z)
  rail.rotation.y = yaw
  root.add(rail)
  const cars = new THREE.Mesh(shape('dale-train'), material)
  const engine = new THREE.Mesh(shape('border-engine'), material)
  const steamMat = new THREE.MeshBasicMaterial({ color: '#fff8eb', transparent: true, opacity: 0.46, depthWrite: false })
  const steam = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), steamMat, 18)
  steam.frustumCulled = false
  const pose = new THREE.Object3D()
  rail.add(cars, engine, steam)
  return {
    update(x: number, z: number, time: number) {
      rail.visible = Math.hypot(p.x - x, p.z - z) < 950
      if (!rail.visible) return
      const phase = time * 0.026 + 0.42
      const dir = Math.floor(phase) % 2 ? -1 : 1
      const u = ((phase % 1) - 0.5) * 410
      rail.visible = Math.abs(u) < 140
      engine.rotation.y = dir === 1 ? 0 : Math.PI
      cars.position.x = dir * (u - 15.5)
      engine.position.x = dir * (u + 15.5)
      for (let i = 0; i < steam.count; i++) {
        const a = (i / steam.count + time * 0.33) % 1
        pose.position.set(dir * (u + 19.1 - a * 33), 4.6 + 10 * a, 1.4 * Math.sin(a * 8))
        pose.scale.setScalar((0.45 + 3 * a) * (1 - a ** 5))
        pose.updateMatrix()
        steam.setMatrixAt(i, pose.matrix)
      }
      steam.instanceMatrix.needsUpdate = true
    },
    dispose() {
      steam.geometry.dispose()
      steamMat.dispose()
    },
  }
}
