import * as THREE from 'three'
import { PlacementGroup } from './placement-group'
import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'
import { finishArt } from './finish-art'
import type { Stage } from './tour-banks'
import { clipBatch } from './tour-visibility'

export interface Guest {
  at: number
  side: number
  height: number
  shirt: THREE.Color
  clap: boolean
  turn: number
}
export interface StageStands {
  track: Track
  offset: number
  art?: ReturnType<typeof finishArt>
  circuit?: { lap: number; line: number; merge: number }
  create(guests: readonly Guest[]): THREE.Group
}

type Figure = { model: THREE.BufferGeometry; material: THREE.Material }

// Only the ridden part belongs on the finish rails. Sample once on scene
// creation and leave the identical two run-outs off the printed profile.
export function stageProfile(track: Track, offset: number) {
  const values = Array.from({ length: 61 }, (_, i) => trackAt(track, offset + (track.total - 2 * offset) * i / 60).y)
  const low = Math.min(...values)
  const range = Math.max(12, Math.max(...values) - low)
  return values.map(y => (y - low) / range)
}

// Borrow both the poses and the animation clock of the stage, including
// the local shirt designs. Only instance buffers belong to this stand.
export function stageStands(
  track: Track,
  offset: number,
  ground: (s: number, d: number) => { x: number; y: number; z: number },
  wave: Figure,
  clap: Figure,
  shadow: THREE.Frustum,
  casters?: Pick<THREE.Frustum, 'intersectsBox'>,
  mountAudience?: (guests: readonly Guest[]) => () => void,
  stage?: Stage,
  circuit?: StageStands['circuit'],
  settle?: (mesh: THREE.InstancedMesh) => void,
): StageStands {
  return {
    track,
    offset,
    art: stage && finishArt(stage, !!circuit, stageProfile(track, offset)),
    circuit,
    create(guests) {
      const group = new PlacementGroup()
      const pose = new THREE.Matrix4()
      const scale = new THREE.Vector3()
      for (const [clapping, figure] of [
        [false, wave],
        [true, clap],
      ] as const) {
        const people = guests.filter((person) => person.clap === clapping)
        if (!people.length) continue
        const batch = new THREE.InstancedMesh(figure.model, figure.material, people.length)
        batch.name = 'race-supporters'
        batch.matrixAutoUpdate = false
        batch.userData.caster = true
        batch.renderOrder = -0.125
        let i = 0
        for (const person of people) {
          const s = offset + person.at,
            d = person.side
          const p = ground(s, d)
          const [x, z] = tangentAt(track, s)
          const angle = -Math.atan2(z, x) + (d < 0 ? Math.PI : 0) + Math.sign(d) * person.turn
          pose.makeRotationY(angle).scale(scale.setScalar(person.height)).setPosition(p.x, p.y, p.z)
          batch.setMatrixAt(i, pose)
          batch.setColorAt(i++, person.shirt)
        }
        settle?.(batch)
        clipBatch(batch, shadow, casters)
        group.add(batch)
      }
      if (mountAudience) group.addEventListener('removed', mountAudience(guests))
      return group
    },
  }
}
