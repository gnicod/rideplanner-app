import { PerspectiveCamera, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { createTvCamera } from './tv-camera'

function camera(grade = 0) {
  const n = 2001
  const s = Float64Array.from({ length: n }, (_, i) => i * 4)
  const track = { n, s, x: s.slice(), z: new Float64Array(n), y: s.map(x => grade * x), baseAlt: 0, total: 8000, routeTotal: 8000, truncated: false }
  return createTvCamera({
    track, fly: null, canvas: { dataset: {} } as HTMLCanvasElement, summits: [], stretches: [], townS: () => [], galleries: () => [],
    groundY: x => x * grade, liveHeight: x => x * grade, terrainY: x => x * grade, shownAt: () => true,
    clearFraction: () => 1, waterAt: () => false, laneSide: () => 1,
  }, 'often')
}

it('keeps the normal sprint view until the rider requests a roadside finish and honours a tap back', () => {
  const tv = camera()
  tv.setBusy(true)
  const frame = (x: number, armed: boolean) => tv.frame({
    s: x, v: 12, dt: 1, rider: { x, y: 0, z: 1.3 }, riding: true, held: false, low: true,
    still: false, aspect: 16 / 9, powerW: 500, riderPos: { x: x - 5, y: 2, z: 1.3 },
    riderLook: { x, y: 1, z: 1.3 }, riderFov: 50,
    racers: [{ id: 2, lane: 0, distanceM: x + 1, colour: '#fff', cadence: 110, finishCameraM: armed ? 8000 : undefined }],
  })
  expect(frame(7952, false)).toBeNull()
  expect(frame(7964, true)?.pos.x).toBeCloseTo(7997)
  expect(tv.interrupt()).toBe(true)
  expect(frame(7976, true)).toBeNull()
})

it('alternates rear and front moto shots even for a lone time trial rider', () => {
  const tv = camera()
  const frame = () => tv.frame({
    s: 1000, v: 12, dt: 0.1, rider: { x: 1000, y: 0, z: 1.3 }, riding: true, held: false, low: false,
    still: false, aspect: 16 / 9, powerW: 300, riderPos: { x: 995, y: 2, z: 1.3 },
    riderLook: { x: 1000, y: 1, z: 1.3 }, riderFov: 50, racers: [], timeTrial: true,
  })
  frame()
  expect(tv.force('moto')).toBe(true)
  expect(frame()?.pos.x).toBeLessThan(1000)
  tv.interrupt()
  expect(tv.force('moto')).toBe(true)
  expect(frame()?.pos.x).toBeGreaterThan(1000)
})

it('cuts away from a distant group and holds the avatar through a decisive move', () => {
  const tv = camera()
  tv.setPick('always')
  const frame = (x: number, personal: boolean) => tv.frame({
    s: x, v: 10, dt: 1, rider: { x, y: 0, z: 1.3 }, riding: true, held: false, low: false,
    still: false, aspect: 16 / 9, powerW: 260, riderPos: { x: x - 5, y: 2, z: 1.3 },
    riderLook: { x, y: 1, z: 1.3 }, riderFov: 50,
    racers: [{ id: 2, lane: 0, distanceM: x + 120, colour: '#fff', cadence: 96, playerMoment: personal,
      raceGroup: { id: 5, label: 'break', gapToLeadS: 0, gapToPlayerS: -12, isPlayer: false },
      cameraCue: personal ? { title: 'playerAction' } : { title: 'attack', group: 5 } }],
  })
  expect(frame(1000, false)!.look.x).toBeGreaterThan(1080)
  for (let x = 1010; x < 1110; x += 10) {
    const pose = frame(x, true)!
    expect(pose.pos.x).toBeCloseTo(x - 4.8, 1)
    expect(pose.look.x).toBeCloseTo(x, 1)
    expect(pose.pos.y).toBeGreaterThan(2.5)
  }
  expect(tv.interrupt()).toBe(true)
  expect(frame(1110, true)).toBeNull()
  tv.setPick('off')
  expect(frame(1120, true)).toBeNull()
})
it.each([-.14, 0, .15])('keeps the wheels and helmet inside the frame on a %s grade', grade => {
  for (const aspect of [16 / 9, 9 / 16]) {
    const tv = camera(grade)
    tv.setPick('always')
    const x = 1200, y = x * grade
    const pose = tv.frame({
      s: x, v: 10, dt: 1, rider: { x, y, z: 1.3 }, riding: true, held: false, low: false,
      still: false, aspect, powerW: 260, riderPos: { x: x - 5, y: y + 2, z: 1.3 },
      riderLook: { x, y: y + 1, z: 1.3 }, riderFov: 50,
      racers: [{ id: 2, lane: 0, distanceM: x - 2, colour: '#fff', cadence: 96, playerMoment: true }],
    })!
    const lens = new PerspectiveCamera(pose.fov, aspect, pose.near, 2000)
    lens.position.copy(pose.pos)
    lens.lookAt(new Vector3().copy(pose.look))
    lens.updateMatrixWorld()
    for (const [along, high] of [[-.95, 0], [.95, 0], [0, 1.95]]) {
      const probe = new Vector3(x + along, y + high + grade * along, 1.3).project(lens)
      expect(Math.abs(probe.x)).toBeLessThan(.65)
      expect(Math.abs(probe.y)).toBeLessThan(.8)
      expect(Math.abs(probe.z)).toBeLessThan(1)
    }
  }
})

it('holds the solo rider at a split and the finish, honouring camera opt-out', () => {
  for (const x of [1150, 1220, 7920]) {
    const tv = camera()
    tv.setPick('always')
    const frame = () => tv.frame({
      s: x, v: 10, dt: 1, rider: { x, y: 0, z: 1.3 }, riding: true, held: false, low: false,
      still: false, aspect: 16 / 9, powerW: 260, riderPos: { x: x - 5, y: 2, z: 1.3 },
      riderLook: { x, y: 1, z: 1.3 }, riderFov: 50, racers: [], timeTrial: true, timeChecks: [{ atM: 1200 }],
    })
    expect(frame()?.look.x).toBeCloseTo(x, 1)
    expect(tv.hud()?.kind).toBe('moto')
    tv.setPick('off')
    expect(frame()).toBeNull()
  }
})

it('uses the moving field clearance on the player shot without raising the finish camera', () => {
  const tv = camera(.1)
  tv.setPick('always')
  const frame = (x: number, chaseSlope: number) => tv.frame({
    s: x, v: 10, dt: 1 / 30, rider: { x, y: .1 * x, z: 1.3 }, riding: true, held: false, low: false,
    still: false, aspect: 16 / 9, powerW: 400, riderPos: { x: x - 5, y: .1 * x + 2, z: 1.3 },
    riderLook: { x, y: .1 * x + 1, z: 1.3 }, riderFov: 50, chaseSlope,
    racers: [{ id: 2, lane: 1.3, distanceM: x - 1.5, colour: '#fff', cadence: 96, playerMoment: true, finishCameraM: 8000 }],
  })!
  const clear = frame(7940, 0)
  const packed = frame(7940, .4)
  expect(packed.pos.y).toBeGreaterThan(clear.pos.y + .35)
  expect(packed.look).toEqual(clear.look)
  expect(packed.fov).toBe(clear.fov)
  expect(frame(7970, .4).pos.x).toBe(7997)
})
