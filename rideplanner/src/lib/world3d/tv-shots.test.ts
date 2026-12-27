import { describe, expect, it } from 'vitest'
import { raceCameraRider, trackingYaw, raceGroupShot, raceTrackingPose } from './tv-shots'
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
  it.each(['drone-reveal', 'heli-track', 'heli-orbit'] as const)('moves %s with the rider and keeps the torso centred above uneven ground', kind => {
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

it('uses the same low shoulder view throughout landscape moto shots and keeps portrait run-ins behind', () => {
  for (const dir of [[1, 0], [0, -1], [-0.6, 0.8]] as const) {
    const subject = { x: 27, y: 460, z: -13 }
    const pose = (followMoto: boolean, aspect = 16 / 9, grade = 0, ground = subject.y) => raceTrackingPose(
      { kind: 'moto', side: -1, anchor: null, seed: 0.5, a0: 0, followMoto },
      { k: 1, dir, tSec: 20, aspect, grade, still: false, subject },
      () => ground,
    )
    const along = (p: typeof subject) => (p.x - subject.x) * dir[0] + (p.z - subject.z) * dir[1]
    const rear = pose(true)
    expect(rear).toEqual(pose(false))
    expect(rear.fov).toBe(46)
    expect(along(rear.pos)).toBeCloseTo(-4.8)
    expect((rear.pos.z - subject.z) * dir[0] - (rear.pos.x - subject.x) * dir[1]).toBeCloseTo(.87)
    expect(rear.pos.y - subject.y).toBeCloseTo(1.72)
    expect(rear.look.y - subject.y).toBeCloseTo(1.6)
    expect(along(rear.look)).toBeCloseTo(0)
    expect(pose(true, 1.78, .1).pos.y - subject.y).toBeCloseTo(1.24)
    expect(pose(false, 1.78, 0, 463).pos.y).toBeCloseTo(464.05)
    expect(along(pose(true, .6).pos)).toBeCloseTo(-6)
    expect(along(pose(true, .6).look)).toBeGreaterThan(0)
    expect(along(pose(false, .6).pos)).toBeGreaterThan(0)
  }
})

it('settles above the shoulder by 40 metres without restarting the move on a cut', () => {
  const shot = (raceMetres: number, still = false, k = 0) => raceTrackingPose(
    { kind: 'moto', side: 1, anchor: null, seed: .5, a0: 0 },
    { k, dir: [1, 0], tSec: 8 * k, aspect: 16 / 9, still, raceMetres, subject: { x: 0, y: 0, z: 0 } },
    () => 0,
  )
  const close = shot(40)
  expect(shot(0).pos.y).toBeGreaterThan(4)
  expect(shot(0, true)).toEqual(close)
  expect(shot(480)).toEqual(close)
  expect(shot(16)).toEqual(shot(0))
  for (let m = 16; m < 40; m++) {
    const current = shot(m)
    expect(current).toEqual(shot(m, false, 1))
    expect(current.pos.y).toBeGreaterThan(shot(m + 1).pos.y)
    expect(current.fov).toBe(close.fov)
  }
})

describe('race camera continuity', () => {
  it('holds a rider across overtakes and reacquires on a split or departure', () => {
    const riders = [racer(1, 100, group(-1)), racer(2, 102, group(-1))]
    expect(raceCameraRider(riders, 7, 100, 8, 2)?.id).toBe(2)
    expect(raceCameraRider(riders, 7, 100, 2, 2)?.id).toBe(1)
    riders[1].raceGroup = { ...group(-1), id: 8 }
    expect(raceCameraRider(riders, 7, 100, 8, 2)?.id).toBe(1)
    expect(raceCameraRider(riders, 9, 100, 8, 2)).toBeUndefined()
  })

  it('resets on a cut and takes the short turn at any frame rate', () => {
    const start = trackingYaw(undefined, 3.1, 0, true)
    const end = trackingYaw(start, -3.1, 1 / 30, true)
    expect(end).toBeGreaterThan(3.1)
    expect(end).toBeLessThan(3.19)
    expect(trackingYaw(trackingYaw(start, -3.1, 1 / 60, true), -3.1, 1 / 60, true)).toBeCloseTo(end, 10)
  })
})

it('sweeps the helicopter to the side and widens for a group without chasing distant riders', () => {
  const shot = (spreadM: number, k: number, still = false) => raceTrackingPose(
    { kind: 'heli-track', side: 1, anchor: null, seed: 0.5, a0: 0 },
    { k, dir: [1, 0], tSec: 8 * k, aspect: 16 / 9, still, spreadM, subject: { x: 0, y: 0, z: 0 } },
    () => 0,
  )
  expect(shot(0, 1).pos.z).toBeGreaterThan(shot(0, 0).pos.z)
  expect(shot(30, 0).pos.y).toBeGreaterThan(shot(0, 0).pos.y)
  expect(shot(30, 0).fov).toBeGreaterThan(shot(0, 0).fov)
  expect(shot(34, 1)).toEqual(shot(120, 1))
  expect(shot(0, 0, true)).toEqual(shot(0, 1, true))
})

describe('moving race moto', () => {
  const shot = (moto: 'climb' | 'side' | 'solo' | 'rear', k: number, still = false, finishAnchor?: { x: number; y: number; z: number }) =>
    raceTrackingPose({ kind: 'moto', moto, side: -1, anchor: null, seed: .5, a0: 0, finishAnchor },
      { subject: { x: 100, y: 0, z: 0 }, dir: [1, 0], aspect: 16 / 9, k, tSec: k * 8, still }, () => 0)

  it('comes alongside on climbs, tracks a bunch and leaves room on descents', () => {
    expect(shot('climb', 0).pos.x).toBeGreaterThan(103)
    expect(shot('climb', 1).pos.x).toBeCloseTo(100)
    expect(shot('side', 0).pos.z).toBeLessThan(-4)
    expect(shot('side', 1).pos.x).toBeGreaterThan(100)
    expect(shot('rear', 1).pos.x).toBeLessThan(94)
    expect(shot('solo', 1).pos.x).toBeGreaterThan(shot('solo', 0).pos.x)
    expect(shot('climb', 0, true)).toEqual(shot('climb', 1, true))
  })

  it('holds a roadside position only for an armed finish', () => {
    const anchor = { x: 108, y: 1.5, z: -2.85 }
    expect(shot('side', .4, false, anchor).pos).toEqual(anchor)
    expect(shot('side', .9, false, anchor).pos).toEqual(anchor)
  })
})
