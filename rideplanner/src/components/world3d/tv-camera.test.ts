import { expect, it } from 'vitest'
import { createTvCamera } from './tv-camera'

function camera() {
  const n = 2001
  const s = Float64Array.from({ length: n }, (_, i) => i * 4)
  const track = { n, s, x: s.slice(), z: new Float64Array(n), y: new Float64Array(n), baseAlt: 0, total: 8000, routeTotal: 8000, truncated: false }
  return createTvCamera({
    track, fly: null, canvas: { dataset: {} } as HTMLCanvasElement, summits: [], stretches: [], townS: () => [], galleries: () => [],
    groundY: () => 0, liveHeight: () => 0, terrainY: () => 0, shownAt: () => true,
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
