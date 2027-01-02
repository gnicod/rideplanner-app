import { describe, expect, it } from 'vitest'
import type { ProfileGroup } from '../../lib/race/race-view'
import { allowTvProfile, layoutBroadcastPins, selectBroadcastGroups, tvDistance } from './tv-race-profile'

const ys = Float32Array.from([90, 70, 50, 30, 10])

const makeGroup = (id: number, label: ProfileGroup['label'], atM: number, size: number, hasUser = false): ProfileGroup => ({
  id,
  label,
  atM,
  size,
  gapS: id * 15,
  hasUser,
  colour: hasUser ? '#e0187a' : label === 'peloton' ? '#38bdf8' : '#FFD200',
  jerseys: [],
})

describe('selectBroadcastGroups', () => {
  it('returns all groups when within maxPins', () => {
    const groups = [makeGroup(1, 'break', 800, 2), makeGroup(2, 'peloton', 500, 18, true)]
    expect(selectBroadcastGroups(groups, 5)).toEqual(groups)
  })

  it('caps at maxPins while keeping user, front, and largest peloton in front-to-back order', () => {
    const groups = [
      makeGroup(1, 'break', 950, 1),
      makeGroup(2, 'chase', 820, 2),
      makeGroup(3, 'chase', 700, 3),
      makeGroup(4, 'peloton', 550, 20),
      makeGroup(5, 'gruppetto', 400, 2),
      makeGroup(6, 'gruppetto', 300, 1, true),
    ]
    const picked = selectBroadcastGroups(groups, 4)
    expect(picked).toHaveLength(4)
    expect(picked.map((g) => g.id)).toEqual([1, 3, 4, 6])
  })
})

describe('layoutBroadcastPins', () => {
  it('returns empty for empty groups, non-positive total, or empty ys', () => {
    const g = makeGroup(1, 'peloton', 500, 20, true)
    expect(layoutBroadcastPins([], 1000, ys)).toEqual([])
    expect(layoutBroadcastPins([g], 0, ys)).toEqual([])
    expect(layoutBroadcastPins([g], 1000, new Float32Array(0))).toEqual([])
  })

  it('staggers tightly packed groups across up to three tiers with non-crossing monotonic labels and no overlap per tier', () => {
    const boxFrac = 0.135
    const gapFrac = 0.012
    const groups = [
      makeGroup(1, 'break', 525, 2),
      makeGroup(2, 'chase', 515, 3),
      makeGroup(3, 'peloton', 505, 25, true),
      makeGroup(4, 'gruppetto', 495, 4),
      makeGroup(5, 'gruppetto', 485, 2),
    ]
    const pins = layoutBroadcastPins(groups, 1000, ys, { maxPins: 5, boxFrac, gapFrac })
    expect(pins).toHaveLength(5)
    const tiers = new Set(pins.map((p) => p.tier))
    expect(tiers.has(0)).toBe(true)
    expect(tiers.has(1)).toBe(true)
    expect(tiers.has(2)).toBe(true)

    for (let i = 1; i < pins.length; i++) {
      expect(pins[i].labelFrac).toBeGreaterThanOrEqual(pins[i - 1].labelFrac - 1e-6)
    }

    for (const tier of [0, 1, 2] as const) {
      const row = pins.filter((p) => p.tier === tier).sort((a, b) => a.labelFrac - b.labelFrac)
      for (let i = 1; i < row.length; i++) {
        expect(row[i].labelFrac - row[i - 1].labelFrac).toBeGreaterThanOrEqual(boxFrac + gapFrac - 1e-6)
      }
    }
  })

  it('clamps all callout labels within [half, 1 - half] near the start and finish', () => {
    const boxFrac = 0.135
    const half = boxFrac / 2
    const groups = [
      makeGroup(1, 'break', 995, 2),
      makeGroup(2, 'chase', 990, 2),
      makeGroup(3, 'peloton', 985, 20),
      makeGroup(4, 'gruppetto', 10, 3, true),
      makeGroup(5, 'gruppetto', 5, 2),
    ]
    const pins = layoutBroadcastPins(groups, 1000, ys, { maxPins: 5, boxFrac, gapFrac: 0.012 })
    for (const pin of pins) {
      expect(pin.labelFrac).toBeGreaterThanOrEqual(half - 1e-6)
      expect(pin.labelFrac).toBeLessThanOrEqual(1 - half + 1e-6)
    }
  })
})

it('keeps the large TT profile off small screens and limits it to four seconds after a check', () => {
  const lastCheck = { n: 1, timeS: 300, place: 2, gapBestS: 5, gapPrevS: null, rivals: [] }
  expect(allowTvProfile(null, 390, 844)).toBe(true)
  expect(allowTvProfile({ lastCheck: null, elapsedS: 280 }, 1280, 720)).toBe(false)
  expect(allowTvProfile({ lastCheck, elapsedS: 300 }, 390, 844)).toBe(false)
  expect(allowTvProfile({ lastCheck, elapsedS: 300 }, 1024, 480)).toBe(false)
  expect(allowTvProfile({ lastCheck, elapsedS: 303.9 }, 1280, 720)).toBe(true)
  expect(allowTvProfile({ lastCheck, elapsedS: 304 }, 1280, 720)).toBe(false)
})

it('counts down to the actual finish even within the last metre', () => {
  expect([1300, 1000, 987.4, 25, .01, 0, -.1].map(tvDistance)).toEqual(['1.3 km', '1.0 km', '988 m', '25 m', '1 m', '0 m', '0 m'])
})
