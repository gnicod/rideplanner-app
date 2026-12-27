import { describe, expect, it } from 'vitest'
import { emptySnapshot } from '../../lib/indoor/indoor-session'
import { nextFinish, RaceStartGate } from './sequence'

function packet(at: number, powerW: number, cadenceRpm = 0) {
  const snap = emptySnapshot(true)
  snap.powerFrom = 'trainer'
  snap.cadenceFrom = 'cadence'
  Object.assign(snap.trainer, { powerW, powerAt: at })
  Object.assign(snap.cadence, { cadenceRpm, cadenceAt: at })
  return snap
}

describe('race start', () => {
  it.each([[20, 0], [0, 30]])('requires a full second of fresh effort at %i W or %i rpm', (w, rpm) => {
    const gate = new RaceStartGate(1000)
    expect(gate.update(packet(500, w, rpm))).toBe(false)
    expect(gate.update(packet(1500, w, rpm))).toBe(false)
    expect(gate.update(packet(2499, w, rpm))).toBe(false)
    expect(gate.update(packet(2500, w, rpm))).toBe(true)
  })
  it('ignores repeated packets, isolated spikes, silence and disconnected sensors', () => {
    const gate = new RaceStartGate(0)
    for (const sample of [packet(20, 150), packet(20, 150), packet(4000, 150),
      packet(4800, 19, 29), packet(5100, 60), emptySnapshot(true), packet(6300, 80)]) {
      expect(gate.update(sample)).toBe(false)
    }
  })
})

describe('finish direction', () => {
  it('shows the rider before revealing the podium and holds longer for a medal', () => {
    expect(nextFinish('coast', true, false)).toEqual(['place', 4500])
    expect(nextFinish('place', true, false)?.[0]).toBe('fade')
    expect(nextFinish('fade', true, false)?.[0]).toBe('podium')
    expect(nextFinish('podium', true, false)).toEqual(['results', 6000])
    expect(nextFinish('podium', false, false)).toEqual(['results', 3000])
    expect(nextFinish('results', false, false)).toBeNull()
  })
  it('skips the camera sweep and fade under reduced motion', () => {
    expect(nextFinish('coast', true, true)).toEqual(['place', 0])
    expect(nextFinish('place', true, true)?.[0]).toBe('podium')
  })
})
