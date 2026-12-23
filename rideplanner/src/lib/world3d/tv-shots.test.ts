import { describe, expect, it } from 'vitest'
import { raceGroupShot, raceTrackingPose } from './tv-shots'
import type { RaceGroupPosition, RaceRacerPosition } from './ghost-riders'

const group = (gapToPlayerS: number, isPlayer = false): RaceGroupPosition => ({ id: 7, label: 'break', gapToLeadS: 0, gapToPlayerS, isPlayer })
const racer = (id: number, distanceM: number, raceGroup: RaceGroupPosition): RaceRacerPosition => ({
  id,
  distanceM,
  lane: 0,
  colour: '#ffffff',
  raceGroup,
  focusGroupId: 7,
})

describe('raceGroupShot', () => {
  it('frames only the selected simulated group inside the racer draw window', () => {
    const meta = group(-30)
    const racers = [racer(1, 1100, meta), racer(2, 1080, meta), racer(3, 2000, meta)]
    expect(raceGroupShot(racers, 1000, (g) => g.id === 7)).toEqual({
      id: 7,
      label: 'break',
      s0: 1080,
      s1: 1100,
      n: 2,
      gapToPlayerS: -30,
    })
  })

  it('includes the player in their own group', () => {
    const meta = group(0, true)
    const racers = [racer(1, 1050, meta)]
    expect(raceGroupShot(racers, 1000, (g) => g.id === 7)).toMatchObject({ s0: 1000, s1: 1050, n: 2 })
  })

  it('does not infer player membership from a level gap', () => {
    const meta = group(0)
    expect(raceGroupShot([racer(1, 1050, meta)], 1000, (g) => g.id === 7)).toMatchObject({ s0: 1050, s1: 1050, n: 1 })
  })

  it('returns null when a selected group ahead is outside the draw window', () => {
    const meta = group(-50)
    const racers = [racer(1, 2000, meta), racer(2, 800, meta)]
    expect(raceGroupShot(racers, 1000, (g) => g.id === 7)).toBeNull()
  })

  it('returns null when the picked group does not exist', () => {
    expect(raceGroupShot([racer(1, 1050, group(0))], 1000, (g) => g.id === 99)).toBeNull()
  })
})

describe('race tracking', () => {
  it.each(['moto', 'drone-reveal', 'heli-track', 'heli-orbit'] as const)('moves %s with the rider and keeps the torso centred above uneven ground', kind => {
    for (const k of [0, 0.5, 1]) {
      const pose = (x: number) => raceTrackingPose(
        { kind, side: -1, anchor: null, seed: 0.5, a0: 0 },
        { k, dir: [0.6, 0.8], tSec: 8 * k, aspect: 16 / 9, still: false, subject: { x, y: 120, z: 2 } },
        () => 124,
      )
      const p = pose(0)
      expect(p.pos.y).toBeGreaterThan(124)
      expect(p.look).toEqual({ x: 0, y: 121, z: 2 })
      expect(pose(70).pos.x - p.pos.x).toBeCloseTo(70)
    }
  })
})

it('looks forward from behind the player on the run-in without reversing other moto shots', () => {
  for (const dir of [[1, 0], [0, -1], [-0.6, 0.8]] as const) {
    const subject = { x: 27, y: 460, z: -13 }
    const pose = (followMoto: boolean) => raceTrackingPose(
      { kind: 'moto', side: -1, anchor: null, seed: 0.5, a0: 0, followMoto },
      { k: 1, dir, tSec: 20, aspect: 16 / 9, still: false, subject },
      () => subject.y,
    )
    const along = (p: typeof subject) => (p.x - subject.x) * dir[0] + (p.z - subject.z) * dir[1]
    expect(along(pose(true).pos)).toBeCloseTo(-6)
    expect(along(pose(true).look)).toBeGreaterThan(0)
    expect(along(pose(false).pos)).toBeGreaterThan(0)
  }
})
