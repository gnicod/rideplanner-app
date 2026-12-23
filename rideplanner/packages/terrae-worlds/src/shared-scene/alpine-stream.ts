import * as THREE from 'three'
import type { Track } from '@terrae/engine/simulation'
import { streamGround, stoneBridge, streamWater } from './stream-bed'

export const TORRENT_M = 630
const x0 = -4187.5, z0 = 1575
const level = (x: number) => 1213.1 + (x + 4070) * .046
const width = (x: number) => 6.3 + .82 * Math.sin(x * .16)
export function torrentZ(x: number) {
  const d = x + 4070
  return 1649 - 34 * Math.tanh(d / 17) + 4.5 * Math.sin(d / 9)
}
const inside = (x: number, z: number) => x >= x0 && x <= x0 + 237.5 && z >= z0 && z <= z0 + 150
export const torrentCell = (x: number, z: number) => inside(x + 6.25, z + 6.25)
export const inTorrent = (x: number, z: number) => inside(x, z) && Math.abs(z - torrentZ(x)) < width(x) + 10

function carve(x: number, z: number, y: number) {
  const bank = Math.abs(z - torrentZ(x)) - width(x)
  const fade = THREE.MathUtils.smoothstep(Math.min(x - x0, x0 + 237.5 - x, z - z0, z0 + 150 - z), 0, 20)
  const gravel = .16 * Math.sin(x * 1.77 + z * 2.8)
  return y + Math.min(0, level(x) + Math.max(-1.6, bank * .6) + gravel - y) * fade
}

export function torrentGround(
  root: THREE.Group, land: THREE.MeshLambertMaterial, coarse: (x: number, z: number) => number,
  paint: (x: number, z: number, y: number, slope: number, out: THREE.Color) => void,
) {
  return streamGround(x0, z0, 'Glacial gravel', level, carve, root, land, coarse, paint)
}

export function glacierStream(root: THREE.Group, track: Track, hero: THREE.MeshLambertMaterial) {
  const bridge = new THREE.Mesh(stoneBridge(track, TORRENT_M, 1.18), hero)
  bridge.name = 'Pont du Torrent'
  bridge.userData.caster = true
  const { river, flow, material } = streamWater(x0 + 6, level, torrentZ, width, true)
  river.name = 'Torrent des Glaciers'
  root.add(bridge, river)
  return {
    update(x: number, z: number, dt: number) {
      river.visible = bridge.visible = Math.hypot(x + 4070, z - 1649) < 730
      flow.value -= dt * 1.45
    },
    dispose() { material.dispose() },
  }
}
