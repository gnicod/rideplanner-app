import * as THREE from 'three'
import { tangentAt, type Track } from '@terrae/engine/simulation'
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
): StageStands {
  return {
    track,
    offset,
    art: stage && finishArt(stage, !!circuit),
    circuit,
    create(guests) {
      const group = new THREE.Group()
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
        clipBatch(batch, shadow, casters)
        group.add(batch)
      }
      if (mountAudience) group.addEventListener('removed', mountAudience(guests))
      return group
    },
  }
}
