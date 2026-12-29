import { describe, expect, it } from 'vitest'
import { finishCamera } from './finish-camera'

describe('finish broadcast', () => {
  const focus = { x: 20, y: 120, z: -30, fx: 1, fz: 0 }
  it('orbits the finish with a fixed target, returning after 84 seconds', () => {
    const shot = (t: number) => finishCamera(focus, t, () => -Infinity)
    const start = shot(0)
    expect(shot(21).look).toEqual(start.look)
    expect(shot(21).pos.x).toBeCloseTo(focus.x)
    expect(shot(21).pos.z - focus.z).toBeCloseTo(start.pos.x - focus.x)
    expect(shot(84).pos.z).toBeCloseTo(start.pos.z)
    expect(shot(84).pos.x).toBeCloseTo(start.pos.x)
  })
  it('clears rising terrain and ignores missing elevation samples', () => {
    expect(finishCamera(focus, 0, () => 200).pos.y).toBeGreaterThan(200)
    expect(finishCamera(focus, 0, () => NaN).pos.y).toBeGreaterThan(focus.y)
  })
})
