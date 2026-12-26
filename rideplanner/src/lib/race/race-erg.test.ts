import { describe, expect, it } from 'vitest'
import {
  RACE_ERG_MAX_W,
  RACE_ERG_MIN_W,
  RACE_ERG_PRESETS,
  createRaceErg,
  nudgeWatts,
  presetPct,
  presetWatts,
  raceErgSnapshot,
  selectPreset,
  setRaceErgActive,
  stepPreset,
  targetWatts,
} from './race-erg'

describe('race-erg', () => {
  it('rounds preset watts to nearest 5 W and clamps low/high FTPs', () => {
    expect(presetWatts(250, 0)).toBe(165) // 162.5 -> 165
    expect(presetWatts(250, 1)).toBe(200) // 200
    expect(presetWatts(250, 2)).toBe(240) // 237.5 -> 240
    expect(presetWatts(250, 3)).toBe(265) // 265
    expect(presetWatts(250, 4)).toBe(315) // 315

    expect(presetWatts(40, 0)).toBe(RACE_ERG_MIN_W)
    expect(presetWatts(1200, 4)).toBe(RACE_ERG_MAX_W)
    expect(presetWatts(250, -3)).toBe(presetWatts(250, 0))
    expect(presetWatts(250, 99)).toBe(presetWatts(250, RACE_ERG_PRESETS.length - 1))
  })

  it('defaults to endurance on road races and tempo on ITT', () => {
    const road = createRaceErg(250, true, 'road')
    expect(road.presetIndex).toBe(1)
    expect(targetWatts(road)).toBe(200)

    const itt = createRaceErg(250, false, 'itt')
    expect(itt.presetIndex).toBe(2)
    expect(itt.active).toBe(false)
    expect(targetWatts(itt)).toBe(240)

    expect(createRaceErg(20, true, 'road').ftpW).toBe(RACE_ERG_MIN_W)
  })

  it('steps presets with clamping, clears trim, and activates ERG', () => {
    let s = createRaceErg(250, false, 'road')
    s = stepPreset(s, 1)
    expect(s.active).toBe(true)
    expect(s.presetIndex).toBe(2)
    expect(s.trimW).toBe(0)

    s = nudgeWatts(s, 10)
    expect(targetWatts(s)).toBe(250)

    s = stepPreset(s, 1)
    expect(s.presetIndex).toBe(3)
    expect(s.trimW).toBe(0)
    expect(targetWatts(s)).toBe(265)

    expect(stepPreset(s, 10).presetIndex).toBe(4)
    expect(stepPreset(s, -10).presetIndex).toBe(0)
    expect(selectPreset(s, 4).presetIndex).toBe(4)
  })

  it('nudges watts in ±5 W steps, clamps bounds, and no-ops when inactive', () => {
    const inactive = createRaceErg(250, false, 'road')
    expect(nudgeWatts(inactive, 5)).toBe(inactive)

    let s = createRaceErg(250, true, 'road')
    s = nudgeWatts(s, 5)
    expect(targetWatts(s)).toBe(205)
    s = nudgeWatts(s, -10)
    expect(targetWatts(s)).toBe(195)

    s = nudgeWatts(s, -1000)
    expect(targetWatts(s)).toBe(RACE_ERG_MIN_W)
    s = nudgeWatts(s, 5000)
    expect(targetWatts(s)).toBe(RACE_ERG_MAX_W)
  })

  it('preserves preset and trim across SIM/ERG toggles', () => {
    let s = createRaceErg(250, true, 'road')
    s = selectPreset(s, 3)
    s = nudgeWatts(s, 10)
    expect(targetWatts(s)).toBe(275)

    s = setRaceErgActive(s, false)
    expect(s.active).toBe(false)
    expect(s.presetIndex).toBe(3)
    expect(s.trimW).toBe(10)

    s = setRaceErgActive(s, true)
    expect(s.active).toBe(true)
    expect(targetWatts(s)).toBe(275)
  })

  it('computes pct and serializable snapshot', () => {
    const s = nudgeWatts(selectPreset(createRaceErg(250, true, 'road'), 2), 10) // 240 + 10 = 250
    expect(presetPct(s)).toBe(100)
    expect(raceErgSnapshot(s, true)).toEqual({
      available: true,
      active: true,
      preset: 'tempo',
      index: 2,
      total: 5,
      watts: 250,
      pct: 100,
    })
    expect(raceErgSnapshot(s, false)).toEqual({
      available: false,
      active: false,
      preset: 'tempo',
      index: 2,
      total: 5,
      watts: 250,
      pct: 100,
    })
  })
})
