import { describe, expect, it, vi } from 'vitest'
import type { RaceViewMode } from '../lib/world3d/view-prefs'
import { applyScene, type SceneControls } from './scene'

function controls(raceMode: RaceViewMode | null): SceneControls {
  return {
    state: { weather: 'clear', season: 'summer', time: 'midday', solar: null, night: false, live: true, raceMode },
    weather: vi.fn(), season: vi.fn(), time: vi.fn(), solar: vi.fn(), raceMode: vi.fn(),
  }
}

describe('companion race view mode', () => {
  it('accepts TV and Data mode only during a road race', () => {
    const current = controls('data')
    applyScene(current, 'raceMode', 'tv')
    expect(current.raceMode).toHaveBeenCalledWith('tv')
    applyScene(current, 'raceMode', 'invalid')
    expect(current.raceMode).toHaveBeenCalledTimes(1)

    const outside = controls(null)
    applyScene(outside, 'raceMode', 'tv')
    expect(outside.raceMode).not.toHaveBeenCalled()
  })
})
