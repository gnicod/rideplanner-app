import { describe, expect, it } from 'vitest'
import { MotoMotion } from './moto-motion'

describe('moto response', () => {
  it('loses ground when the rider accelerates and catches up independently of frame rate', () => {
    const run = (fps: number) => {
      const motion = new MotoMotion(8)
      for (let i = 0; i < fps; i++) motion.step(1 / fps, 0, 11, 0.02, null)
      expect(motion.lag).toBeLessThan(-0.5)
      const lag = motion.lag
      for (let i = 0; i < fps * 7; i++) motion.step(1 / fps, 0, 11, 0, null)
      expect(motion.lag).toBeCloseTo(0)
      expect(motion.lean).toBeCloseTo(0)
      return lag
    }
    expect(run(24)).toBeCloseTo(run(120), 6)
  })

  it('limits steering corrections and ignores stationary riders', () => {
    const motion = new MotoMotion(22)
    motion.step(0.5, 120, 8, -0.5, [{ id: 1, lane: 0, distanceM: 118, speedMs: 16, still: true, colour: '#fff' }])
    expect(motion.pan).toBe(0)
    expect(motion.lag).toBeLessThanOrEqual(1.15)
    expect(motion.lean).toBeGreaterThanOrEqual(-0.4)
    expect(motion.lean).toBeLessThan(0)
  })
})
