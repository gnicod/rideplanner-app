import { Group, PerspectiveCamera, Scene } from 'three'
import { expect, it, vi } from 'vitest'
import { RiderRig } from './rider-rig'
import type { Track } from '@terrae/engine/simulation'

// The bike texture needs a canvas. Keep the actual placement, pitch
// and ground probes in this Node test, with a plain group for the skin.
vi.mock('../shared-scene/rider', () => ({
  makeRider: () => ({ group: new Group(), pose: () => {} }),
}))

it('respects the drawn floor beneath either wheel and skips an unrelated upper deck', () => {
  let raised = .12
  const rider = new RiderRig(new Scene(), () => 1.8, 1, x => x > .5 ? raised : x < -.38 ? .06 : 0)
  const pose = { pos: { x: 0, y: 0, z: 0 }, fwd: { x: 1, z: 0 }, heading: 0, speed: 0, pitch: 0, grade: 0, s: 0 }
  rider.place(pose)
  expect(rider.group.position.y).toBeCloseTo(.19)
  raised = 8
  rider.place(pose)
  expect(rider.group.position.y).toBeCloseTo(.13)
  expect(pose.pos.y).toBe(0)
})

/** A straight track along +x at y=0, samples every 2 m */
function straightTrack(n = 64): Track {
  const s = Float64Array.from({ length: n }, (_, i) => i * 2)
  return {
    n,
    s,
    x: Float64Array.from({ length: n }, (_, i) => i * 2),
    z: new Float64Array(n),
    y: new Float64Array(n),
    gradeY: new Float64Array(n),
    baseAlt: 0,
    total: (n - 1) * 2,
    truncated: false,
    routeTotal: (n - 1) * 2,
  }
}

function chasePose(s: number) {
  return { pos: { x: s, y: 0, z: 0 }, fwd: { x: 1, z: 0 }, heading: 0, speed: 8, pitch: 0, grade: 0, s }
}

it('shortens the chase boom before climbing a bank behind the rider', () => {
  const track = straightTrack()
  const camera = new PerspectiveCamera(60, 1, 0.5, 2000)
  // Flat ground everywhere except a tall bank behind the rider (x < 17)
  const groundY = (x: number) => (x < 17 ? 50 : 0)
  const rider = new RiderRig(new Scene(), groundY, 1)
  rider.place(chasePose(20), track, 0, 3)
  rider.updateCamera(camera, chasePose(20), track, 0.016, false)

  // The bank at x<17 is 50 m high; the full 5.1 m boom would put the camera
  // at x=14.9 inside it. The boom must shorten so the camera stays at its
  // natural height (R.y + CHASE_UP_M) instead of rising up the bank.
  const naturalY = rider.group.position.y + 2.18
  expect(camera.position.y).toBeCloseTo(naturalY, 1)
  // And the camera must be closer than the full boom (x > 14.9)
  expect(camera.position.x).toBeGreaterThan(14.9)
})

it('keeps the full boom on flat ground', () => {
  const track = straightTrack()
  const camera = new PerspectiveCamera(60, 1, 0.5, 2000)
  const rider = new RiderRig(new Scene(), () => 0, 1)
  rider.place(chasePose(20), track, 0, 3)
  rider.updateCamera(camera, chasePose(20), track, 0.016, false)

  // On flat ground the camera sits at the full 5.1 m boom behind the rider
  expect(camera.position.x).toBeCloseTo(20 - 5.1, 1)
})

it('uses the carved road even in reduced motion and ignores the roof inside a tunnel', () => {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) })
  try {
    let terrain = 0
    const rider = new RiderRig(new Scene(), () => 18, 1, () => terrain)
    const camera = new PerspectiveCamera()
    const pose = chasePose(20)
    const track = straightTrack()
    rider.place(pose, track)
    rider.updateCamera(camera, pose, track, 0, false)
    expect(camera.position.x).toBeCloseTo(14.9)
    expect(camera.position.y).toBeCloseTo(2.25)
    terrain = 18
    rider.updateCamera(camera, pose, track, .1, true)
    expect(camera.position.y).toBeCloseTo(2.25)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('clears a newly loaded bank immediately, then eases out and resets on seek', () => {
  const track = straightTrack()
  const camera = new PerspectiveCamera()
  let bank = false
  const rider = new RiderRig(new Scene(), x => bank && x < 17 ? 15 : 0, 1, () => NaN)
  const frame = (s: number) => {
    const pose = chasePose(s)
    rider.place(pose, track, 1 / 60)
    rider.updateCamera(camera, pose, track, 1 / 60, false)
    expect(camera.position.y).toBeCloseTo(2.25)
    return s - camera.position.x
  }
  expect(frame(20)).toBeCloseTo(5.1)
  bank = true
  const short = frame(20.1)
  expect(short).toBeGreaterThan(3)
  expect(camera.position.x).toBeGreaterThanOrEqual(17)
  bank = false
  expect(frame(20.2)).toBeLessThan(short + .3)
  rider.snap()
  expect(frame(90)).toBeCloseTo(5.1)
})

it('clears the higher wheel contact on a sloped road without altering the ride grade', () => {
  const pose = { ...chasePose(0), pitch: .12 }
  const rider = new RiderRig(new Scene(), () => -2, 1, () => -2, undefined,
    (x, _z, expected) => expected + (x > .3 ? .11 : .04))
  rider.place(pose)
  expect(rider.group.position.y).toBeCloseTo(.07 + .11 + .015)
  expect(pose.pos.y).toBe(0)
  expect(pose.pitch).toBe(.12)
})

it('fits the tyre contacts on a sloping lane even when the centre profile is flat', () => {
  const rider = new RiderRig(new Scene(), () => -1, 1, () => -1, undefined, x => .07 + (x - 20) * .1)
  const pose = chasePose(20)
  rider.place(pose, straightTrack())
  expect(rider.group.position.y).toBeCloseTo(.085)
  expect(rider.group.rotation.z).toBeCloseTo(Math.atan(.1), 3)
  expect(pose.pitch).toBe(0)
})

it('follows the pavement through a tunnel mouth even where the hill rises across the tyres', () => {
  const rider = new RiderRig(new Scene(), () => .36, 1, () => .36, undefined, () => .07)
  rider.place(chasePose(20), straightTrack(), 0, 3, true)
  expect(rider.group.position.y).toBeCloseTo(.085, 4)
})

it('keeps the chase camera outside the hill when fast playback clears a tunnel', () => {
  const track = straightTrack()
  const camera = new PerspectiveCamera()
  const rider = new RiderRig(new Scene(), x => x < 30 ? 18 : 0)
  for (const s of [20, 26, 32, 39]) {
    const pose = chasePose(s)
    rider.place(pose, track, .05, 3, s < 30)
    rider.updateCamera(camera, pose, track, .05, s < 38)
    expect(s - camera.position.x).toBeCloseTo(5.1)
    expect(camera.position.y).toBeCloseTo(2.25)
  }
})

it('follows changes in road height without shortening the boom on a fast climb', () => {
  const track = straightTrack()
  const height = (x: number) => .08 * Math.min(x, 100 - x)
  track.y.set(track.x.map(height))
  const camera = new PerspectiveCamera()
  const rider = new RiderRig(new Scene(), height)
  for (const s of [20, 35, 50, 65, 80]) {
    const pose = chasePose(s)
    pose.pos.y = height(s)
    pose.grade = s <= 50 ? .08 : -.08
    rider.place(pose, track, .1)
    rider.updateCamera(camera, pose, track, .1, false)
    expect(s - camera.position.x).toBeCloseTo(5.1)
    expect(camera.position.y - rider.group.position.y).toBeGreaterThan(2)
    expect(camera.position.y - rider.group.position.y).toBeLessThan(3)
  }
})
