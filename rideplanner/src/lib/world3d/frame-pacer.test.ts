import { describe, expect, it } from 'vitest'
import { RaceFramePacer } from './frame-pacer'

describe('race frame pacing', () => {
  it.each([30, 60, 90, 120, 144])('keeps 30 draws per second at %i Hz', hz => {
    const pacer = new RaceFramePacer()
    const ticks = Array.from({ length: 10 * hz }, (_, i) => Math.round(i * 1000 / hz))
    expect(ticks.filter(t => pacer.due(t))).toHaveLength(300)
  })

  it('resumes immediately without trying to catch up missed frames', () => {
    const pacer = new RaceFramePacer()
    expect([0, 17, 33, 9000, 9017, 9033].map(t => pacer.due(t)))
      .toEqual([true, false, true, true, false, true])
  })
})
