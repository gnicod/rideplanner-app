import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeAdaptiveState, nextAdaptiveFtp, recordAdaptiveStep, scaleFieldToFtp } from './adaptive-ftp'
import { buildField } from './riders'
import { syntheticProfile } from './profiles'
import { createRace, restoreRace, results, serializeRace, step } from './race'
import { raceGoals } from './objectives'
import { setOwner } from '../access'
import { raceSeed, rateRace, rememberRace } from './rating'

function controller(start = 175, learned = false) {
  const state = makeAdaptiveState(start, learned)
  const defaults = { draft: 1, grade: 0, progress: 0.1, courseLengthM: 20000, easyRoad: false, dropped: false, isItt: false }
  return (seconds: number, watts: number, options: Partial<typeof defaults> = {}) => {
    const input = { state, ...defaults, ...options }
    for (let i = 0; i < seconds; i++) {
      recordAdaptiveStep(state, 1, watts, input.grade)
      state.currentFtpW = nextAdaptiveFtp(input)
    }
    return state.currentFtpW
  }
}

describe('automatic field', () => {
  it.each([30, 120, 400])('ignores a 20 s attack after %i s', seconds => {
    const ride = controller()
    const before = ride(seconds, 180)
    expect(before).toBeCloseTo(187.5)
    expect(ride(20, 400)).toBe(before)
    expect(ride(120, 180, { draft: 0.65 })).toBe(before)
  })
  it('ignores descents, coasting and protected recovery but helps a dropped rider', () => {
    const ride = controller()
    const before = ride(120, 240)
    expect(ride(100, 0)).toBe(before)
    expect(ride(80, 60, { grade: -0.05 })).toBe(before)
    expect(ride(90, 130, { draft: 0.65 })).toBe(before)
    expect(ride(60, 130, { dropped: true })).toBeLessThan(before)
  })
  it('retains a learned opening in the wheels', () => {
    expect(controller(250, true)(90, 140, { draft: 0.7 })).toBe(250)
  })
  it('uses current effort over history in a short Easy warm-up', () => {
    const short = { courseLengthM: 1000, draft: 0.7 }
    expect(controller(120, true)(15, 96, short)).toBe(120)
    expect(controller(120, true)(15, 96, { ...short, easyRoad: true })).toBeCloseTo(100)
    expect(controller(120, true)(15, 96, { ...short, easyRoad: true, courseLengthM: 8000 })).toBe(120)
  })
  it('corrects an easy training ride after sustained harder riding', () => {
    expect(controller(120, true)(120, 240)).toBeCloseTo(250)
  })
  it('limits late changes and locks even very short finishes', () => {
    const ride = controller()
    const before = ride(310, 192)
    expect(ride(400, 350)).toBeCloseTo(before * 1.05)
    expect(ride(120, 70, { isItt: true, progress: 0.8, courseLengthM: 800 })).toBeCloseTo(before * 1.05)
  })
  it('matches fixed AI sprint power and reserve at the same strength', () => {
    const field = (ftpW: number) => buildField({ size: 20, difficulty: 'amateur', user: { ftpW, weightKg: 65 } }, 72)
    const scaled = scaleFieldToFtp(field(240), 105)
    const fixed = field(105)
    for (const rider of scaled.riders) {
      expect(rider.sprintW).toBeCloseTo(fixed.riders[rider.id].sprintW)
      expect(rider.wPrimeJ).toBeCloseTo(fixed.riders[rider.id].wPrimeJ)
    }
  })
  it.each(['road', 'itt'] as const)('resumes %s calibration and scores two goals', format => {
    const profile = syntheticProfile('flat', 3, 4)
    const race = createRace({ size: 10, difficulty: 'amateur', adaptive: true, format, user: { weightKg: 70, ftpW: 175 } }, profile, 3)
    for (let i = 0; i < 160; i++) step(race, 0.25, 144)
    const copy = restoreRace(serializeRace(race), profile)
    for (const r of [race, copy]) {
      while (!r.data.over && r.data.t < 3000) step(r, 1, 144)
      expect(r.data.over).toBe(true)
      expect(r.data.adaptive?.currentFtpW).toBeCloseTo(150)
      expect(raceGoals(r, results(r))).toHaveLength(2)
      expect(rateRace(r, 1, null, 0)!.watts).toBeGreaterThan(rateRace(r, 10, null, 0)!.watts)
    }
    expect(results(copy)).toEqual(results(race))
  })
})

describe('race rating storage', () => {
  afterEach(() => {
    setOwner()
    vi.unstubAllGlobals()
  })
  it('learns on this device independently of profile FTP and other riders', () => {
    const entries = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => entries.set(key, value),
    })
    setOwner('first')
    expect(raceSeed(70, null)).toEqual({ ftpW: 175, learned: false })
    expect(raceSeed(70, 180)).toEqual({ ftpW: 180, learned: true })
    const race = createRace({ size: 10, difficulty: 'amateur', adaptive: true,
      user: { weightKg: 70, ftpW: 175 } }, syntheticProfile('flat', 3, 5), 3)
    for (let i = 0; i < 200; i++) step(race, 1, 200)
    const rating = rememberRace(race, 4)
    expect(rating?.races).toBe(1)
    expect(raceSeed(70, null)).toEqual({ ftpW: rating?.watts, learned: true })
    expect(entries.size).toBe(1)
    expect(entries.has('rideplanner:guest-ftp-w')).toBe(false)
    setOwner('second')
    expect(raceSeed(70, null).learned).toBe(false)
  })
})
