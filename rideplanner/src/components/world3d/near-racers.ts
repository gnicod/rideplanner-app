import type { ShadowBounds } from './shadow-bounds'
import { cullRiderParts } from './rider-visibility'
import { paintInstance } from '../../../packages/terrae-worlds/instance-updates'
import { RideShadows } from './ride-shadows'
import type { RaceNumbers } from './race-numbers'
import * as THREE from 'three'
import { tintWhiteOnly, type makeToon } from '@terrae/engine/scene'
import type { RacerAppearance } from '../../lib/world3d/ghost-riders'
import type { PedalStroke } from '../../../packages/terrae-cycling/riding'
import { indexRigidPart, makeRider, RIDER_FRAME, type RiderKit, type RiderMotion } from '../../../packages/terrae-cycling/riders'

// tintWhiteOnly only recolours vertices where all three channels reach
// .98. Check once when a rigid part joins a batch. For plain equipment
// even the opponent shader can use baked colours, with no tint upload.
function acceptsTint(geometry: THREE.BufferGeometry) {
  const c = geometry.attributes.color
  if (!c) return true
  for (let i = 0; i < c.count; i++) {
    if (c.getX(i) >= .98 && c.getY(i) >= .98 && c.getZ(i) >= .98) return true
  }
  return false
}

// Pose one player rig repeatedly, batching each moving part across the pack.
// Only the white kit panels take the per-instance team colour.
export function buildNearRacers(scene: THREE.Scene, toon: ReturnType<typeof makeToon>, capacity: number, hiPoly: boolean, numbers: RaceNumbers, kit?: RiderKit, shared = new Map<string, THREE.InstancedMesh>(), sun?: THREE.Frustum, casters?: ShadowBounds) {
  // A teammate's paint is already baked into the player's chosen equipment.
  const rider = makeRider(kit ? toon : (opts, rim) => tintWhiteOnly(toon(opts, rim)), hiPoly ? 1 : 0.7,
    kit ?? { body: '#ffffff', band: '#222938', frame: '#ffffff', helmet: '#ffffff' })
  const shadows = new RideShadows()
  const parts = new Map<THREE.Mesh, THREE.InstancedMesh>()
  const batches = new Set<THREE.InstancedMesh>()
  const outlines = new Set<THREE.InstancedMesh>()
  let number: ReturnType<RaceNumbers['attach']>
  const world = new THREE.Matrix4()
  const identity = new THREE.Matrix4()
  const addPart = (source: THREE.Mesh) => {
    // The leg pair, wheels and spokes each share a geometry. Allocate one
    // slot per occurrence per rider, including parts hidden in the TT pose.
    const parent = source.parent
    const base = parent instanceof THREE.Mesh && source.geometry === parent.geometry &&
      source.matrix.equals(identity) && source.material instanceof THREE.MeshBasicMaterial
      ? parts.get(parent) : undefined
    // A shell and its paint share a pose buffer. Keep one entry for
    // each, including for paired parts like the wheels and legs.
    // Only the first rig owns, resets and disposes the resulting batches.
    const role = source.geometry.userData.roadPart
    const rigid = typeof role === 'string'
    const tint = !kit && (!rigid || acceptsTint(source.geometry))
    // The ink and paint must choose the same owner. A white custom
    // finish stays separate from a white panel tinted by the shader.
    const key = rigid ? (base ? 'ink/' : '') + (tint ? 'tint/' : '') + role : undefined
    const meshForKit = key && shared.get(key)
    if (meshForKit) {
      const mesh = meshForKit
      parts.set(source, mesh)
      if (base) outlines.add(mesh)
      return mesh
    }
    const matches = (part: THREE.Mesh) => part.geometry === source.geometry &&
      part.material === source.material && part.renderOrder === source.renderOrder
    for (const batch of batches) {
      if (matches(batch) && (base ? batch.instanceMatrix === base.instanceMatrix : !outlines.has(batch))) {
        parts.set(source, batch)
        return batch
      }
    }
    let copies = 0
    rider.group.traverse(part => {
      if (part instanceof THREE.Mesh && matches(part)) copies++
    })
    // Unlike the player's rig, this batch has its final kit before the
    // first draw. Identical corners on painted panels can now be reused.
    if (!base) indexRigidPart(source.geometry)
    const mesh = new THREE.InstancedMesh(source.geometry, source.material, capacity * copies)
    if (base) {
      // Ink children have identity local transforms and follow their parent
      // in traversal order. Use exactly the same GPU buffer for both draws.
      mesh.instanceMatrix = base.instanceMatrix
      outlines.add(mesh)
    }
    if (key) shared.set(key, mesh)
    batches.add(mesh)
    mesh.name = source.name
    if (source.name === 'rider-torso') number = numbers.attach(mesh, RIDER_FRAME.HIP, RIDER_FRAME.SH)
    // Only the instance matrices move. The batch itself stays at identity.
    mesh.matrixAutoUpdate = false
    mesh.renderOrder = source.renderOrder
    mesh.count = 0
    cullRiderParts(mesh, sun, casters)
    mesh.userData.kind = 'racers'
    mesh.userData.caster = source.material instanceof THREE.MeshLambertMaterial
    // These parts are added lazily, after the world's shadow setup.
    // Light the bunch from the first frame, even if the tier never changes.
    mesh.castShadow = mesh.userData.caster
    mesh.receiveShadow = mesh.userData.caster
    // These meshes arrive after the initial scene traversal. Establish
    // the final colour layout before selecting a stable sun material.
    if (tint && mesh.castShadow) mesh.setColorAt(0, new THREE.Color())
    shadows.prepare(mesh)
    parts.set(source, mesh)
    scene.add(mesh)
    return mesh
  }
  return {
    setJersey: rider.setJersey,
    // Index the finished paint and set up the parts before the champion
    // moves into the close group. Never publish a pose during warmup.
    prepare() {
      rider.group.traverseVisible(source => {
        if (source instanceof THREE.Mesh && !parts.has(source)) {
          const mesh = addPart(source)
          // A rider already drawn this frame can share the warmup mesh.
          if (!mesh.count) mesh.visible = false
        }
      })
    },
    reset() {
      // Empty kit and equipment batches otherwise still reach the render
      // list and shadow pass after a split or a change of time trial kit.
      for (const mesh of batches) {
        mesh.count = 0
        mesh.visible = false
      }
    },
    draw(id: number, matrix: THREE.Matrix4, colour: THREE.Color, equipment: THREE.Color, crank: number, wheel: number, standing: number, speed: number, tt: boolean, motion: RiderMotion, stroke: PedalStroke, reaction?: RacerAppearance['reaction']) {
      rider.setTT(tt)
      rider.pose(crank, wheel, standing, motion, speed, stroke, reaction && { ...reaction, poseOnly: true })
      // A visible traversal visits parents before children. Compose the pose
      // here once, skipping hidden kit and leaf outlines that reuse the
      // parent transform. Refresh newly visible parts before matching them.
      rider.group.traverseVisible(source => {
        if (!(source instanceof THREE.Mesh)) {
          source.updateWorldMatrix(false, false, true)
          return
        }
        const known = parts.get(source)
        if (!known) source.updateWorldMatrix(false, false, true)
        const mesh = known ?? addPart(source)
        const slot = mesh.count++
        mesh.visible = true
        const outline = outlines.has(mesh)
        if (known && (!outline || source.children.length)) source.updateWorldMatrix(false, false, true)
        if (outline) return
        if (source.name === 'rider-torso') number?.(slot, id)
        mesh.setMatrixAt(slot, world.multiplyMatrices(matrix, source.matrixWorld))
        if (slot === 0) mesh.instanceMatrix.needsUpdate = true
        if (mesh.instanceColor) {
          const equipmentPart = source.name === 'road-helmet' || source.name === 'tt-helmet' || source.name === 'bike-frame'
          const paint = equipmentPart ? equipment : colour
          paintInstance(mesh, slot, paint)
        }
      })
    },
    dispose() {
      for (const mesh of batches) {
        scene.remove(mesh)
        mesh.dispose()
      }
      shadows.dispose()
      rider.dispose()
    },
  }
}
