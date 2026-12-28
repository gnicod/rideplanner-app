import * as THREE from 'three'
import { tintWhiteOnly, type makeToon } from '@terrae/engine/scene'
import type { RacerAppearance } from '../../lib/world3d/ghost-riders'
import type { PedalStroke } from '../../../packages/terrae-cycling/riding'
import { makeRider, type RiderKit, type RiderMotion } from '../../../packages/terrae-cycling/riders'

// Pose one player rig repeatedly, batching each moving part across the pack.
// Only the white kit panels take the per-instance team colour.
export function buildNearRacers(scene: THREE.Scene, toon: ReturnType<typeof makeToon>, capacity: number, hiPoly: boolean, kit?: RiderKit) {
  // A teammate's paint is already baked into the player's chosen equipment.
  const rider = makeRider(kit ? toon : (opts, rim) => tintWhiteOnly(toon(opts, rim)), hiPoly ? 1 : 0.7,
    kit ?? { body: '#ffffff', band: '#222938', frame: '#ffffff', helmet: '#ffffff' })
  const parts = new Map<THREE.Mesh, THREE.InstancedMesh>()
  const world = new THREE.Matrix4()
  const addPart = (source: THREE.Mesh) => {
    const mesh = new THREE.InstancedMesh(source.geometry, source.material, capacity)
    mesh.name = source.name
    mesh.renderOrder = source.renderOrder
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.userData.kind = 'racers'
    mesh.userData.caster = source.material instanceof THREE.MeshLambertMaterial
    parts.set(source, mesh)
    scene.add(mesh)
    return mesh
  }
  return {
    setJersey: rider.setJersey,
    reset() {
      // Empty kit and equipment batches otherwise still reach the render
      // list and shadow pass after a split or a change of time trial kit.
      for (const mesh of parts.values()) {
        mesh.count = 0
        mesh.visible = false
      }
    },
    draw(matrix: THREE.Matrix4, colour: THREE.Color, equipment: THREE.Color, crank: number, wheel: number, standing: number, speed: number, tt: boolean, motion: RiderMotion, stroke: PedalStroke, reaction?: RacerAppearance['reaction']) {
      rider.setTT(tt)
      rider.pose(crank, wheel, standing, motion, speed, stroke, reaction && { ...reaction, poseOnly: true })
      rider.group.updateMatrixWorld(true)
      rider.group.traverseVisible(source => {
        if (!(source instanceof THREE.Mesh)) return
        const mesh = parts.get(source) ?? addPart(source)
        mesh.setMatrixAt(mesh.count, world.multiplyMatrices(matrix, source.matrixWorld))
        if (!kit && source.material instanceof THREE.MeshLambertMaterial) {
          const equipmentPart = source.name === 'road-helmet' || source.name === 'tt-helmet' || source.name === 'bike-frame'
          mesh.setColorAt(mesh.count, equipmentPart ? equipment : colour)
        }
        if (mesh.count === 0) {
          mesh.visible = true
          mesh.instanceMatrix.needsUpdate = true
          if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
        }
        mesh.count++
      })
    },
    dispose() {
      for (const mesh of parts.values()) {
        scene.remove(mesh)
        mesh.dispose()
      }
      rider.dispose()
    },
  }
}
