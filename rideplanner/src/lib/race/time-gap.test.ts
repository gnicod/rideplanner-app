import { describe, expect, it } from 'vitest'
import type { ElevationSample } from '../climbs'
import { syntheticProfile } from './profiles'
import { createRace, leaderTimeAt, restoreRace, serializeRace, step, timeGapBetween, timeGapToFront } from './race'
import { raceHud } from './race-view'

function climbDescentProfile(): ElevationSample[] {
  const out: ElevationSample[] = []
  // 500 m flat lead-in, 2 km climb at +8%, 2 km descent at -8%, 1 km flat run-in
  for (let d = 0; d <= 5500; d += 50) {
    let elev = 100
    if (d <= 500) elev = 100
    else if (d <= 2500) elev = 100 + (d - 500) * 0.08
    else if (d <= 4500) elev = 260 - (d - 2500) * 0.08
    else elev = 100
    out.push({ distance: d, elevation: elev })
  }
  return out
}

describe('leader passing-time trail and time gaps', () => {
  it('interpolates leadTrail accurately, handles live head, front rider, and missing/out-of-range fallbacks', () => {
    const profile = syntheticProfile('flat', 10, 10)
    const race = createRace({ size: 6, difficulty: 'amateur', user: { ftpW: 250, weightKg: 70 } }, profile, 1)

    // Exact linear interpolation along recorded trail
    race.data.leadTrail = [0, 0, 100, 20, 200, 30]
    race.data.t = 40
    for (const r of race.data.riders) r.d = 300

    expect(leaderTimeAt(race, 0)).toBe(0)
    expect(leaderTimeAt(race, 50)).toBeCloseTo(10, 6)
    expect(leaderTimeAt(race, 150)).toBeCloseTo(25, 6)
    expect(leaderTimeAt(race, 250)).toBeCloseTo(35, 6) // live tail: (200,30) -> (300,40)
    expect(leaderTimeAt(race, 300)).toBe(40)
    expect(leaderTimeAt(race, 350)).toBe(40) // ahead of or equal to frontD
    expect(timeGapToFront(race, 300, 10, 300)).toBe(0)
    expect(timeGapToFront(race, 150, 10, 300)).toBeCloseTo(15, 6)
    expect(timeGapBetween(race, 250, 150, 10)).toBeCloseTo(10, 6)
    expect(timeGapBetween(race, 100, 200, 10)).toBe(0)

    // d before trail[0] falls back to speed
    race.data.leadTrail = [100, 20, 200, 30]
    expect(leaderTimeAt(race, 50)).toBeNull()
    expect(timeGapToFront(race, 50, 10, 300)).toBeCloseTo(25, 6)

    // Missing leadTrail falls back without throwing
    delete race.data.leadTrail
    expect(leaderTimeAt(race, 150)).toBeNull()
    expect(timeGapToFront(race, 150, 10, 300)).toBeCloseTo(15, 6)

    // Unstepped mutation guard (frontD > lastD with t <= lastT)
    race.data.leadTrail = [0, 0]
    race.data.t = 0
    race.data.riders[0].d = 500
    expect(leaderTimeAt(race, 250)).toBeNull()
    expect(timeGapToFront(race, 250, 10, 500)).toBeCloseTo(25, 6)
  })

  it('stays smooth across a steep climb-to-descent transition', () => {
    const profile = climbDescentProfile()
    const race = createRace({ size: 8, difficulty: 'pro', user: { ftpW: 260, weightKg: 70 } }, profile, 42)
    const userId = race.data.userId

    // Let the user sit back on the climb so there is a real gap to the front group over the summit
    let slowV = Infinity
    let fastV = 0
    let crossedSummit = false
    const samples: Array<{ t: number; d: number; v: number; gapS: number }> = []

    for (let i = 0; i < 900 && !race.data.over; i++) {
      const u = race.data.riders[userId]
      if (u.finished) break
      const power = u.d < 2500 ? 180 : 280
      step(race, 1, power)
      if (u.d >= 2300 && u.d <= 2900) {
        const hud = raceHud(race)
        if (hud) samples.push({ t: race.data.t, d: u.d, v: u.v, gapS: hud.gapToFrontS })
        if (u.d < 2500) slowV = Math.min(slowV, u.v)
        if (u.d > 2500) {
          crossedSummit = true
          fastV = Math.max(fastV, u.v)
        }
      }
      if (u.d > 2950) break
    }

    expect(crossedSummit).toBe(true)
    expect(slowV * 3.6).toBeLessThan(20)
    expect(fastV * 3.6).toBeGreaterThan(45)

    // Verify no abrupt jump over any 15 s window across the summit transition
    let maxDropIn15s = 0
    let maxJumpIn15s = 0
    for (let i = 0; i < samples.length; i++) {
      for (let j = i + 1; j < samples.length && samples[j].t - samples[i].t <= 15; j++) {
        const delta = samples[j].gapS - samples[i].gapS
        maxDropIn15s = Math.max(maxDropIn15s, -delta)
        maxJumpIn15s = Math.max(maxJumpIn15s, delta)
      }
    }
    expect(maxDropIn15s).toBeLessThan(30)
    expect(maxJumpIn15s).toBeLessThan(40)
  })

  it('increases gap steadily when a solo chasing rider stops instead of spiking via speed floor', () => {
    const profile = syntheticProfile('flat', 10, 10)
    const race = createRace({ size: 6, difficulty: 'pro', user: { ftpW: 250, weightKg: 70 } }, profile, 7)

    // Build a solo chase gap behind the front group
    for (let i = 0; i < 60; i++) step(race, 1, 220)
    for (let i = 0; i < 120; i++) step(race, 1, 0)

    const gapBefore = raceHud(race)!.gapToFrontS
    expect(gapBefore).toBeGreaterThan(10)

    // Rider stays stopped for another 20 s
    for (let i = 0; i < 20; i++) step(race, 1, 0)
    const gapAfter = raceHud(race)!.gapToFrontS
    const diff = gapAfter - gapBefore

    // Time gap should advance by ~20 s (1 s per second), not explode to distance / 3 m/s
    expect(diff).toBeGreaterThanOrEqual(16)
    expect(diff).toBeLessThanOrEqual(24)
  })

  it('keeps chasing group gap positive and accurate after the winner finishes', () => {
    const profile = syntheticProfile('flat', 99, 2)
    const race = createRace({ size: 6, difficulty: 'pro', user: { ftpW: 250, weightKg: 70 } }, profile, 99)
    const userId = race.data.userId
    const finishLine = race.data.lines[race.data.lines.length - 1]

    let checkedBeforeFinish = false
    for (let i = 0; i < 1000 && !race.data.over; i++) {
      const u = race.data.riders[userId]
      const power = i < 40 ? 0 : 180
      step(race, 1, power)
      if (finishLine.crossed.length > 0 && !u.finished) {
        const winT = Math.min(...finishLine.crossed.map((c) => c.t))
        if (race.course.length - u.d < 30 && race.data.t - winT > 5) {
          const view0 = race.views[0]
          expect(view0.gapS).toBeGreaterThan(0)
          expect(Math.abs(view0.gapS - (race.data.t - winT))).toBeLessThan(3)
          checkedBeforeFinish = true
        }
      }
      if (u.finished) break
    }

    expect(checkedBeforeFinish).toBe(true)
  })

  it('preserves leadTrail across save/restore and handles legacy saves without leadTrail', () => {
    const profile = syntheticProfile('flat', 5, 10)
    const race = createRace({ size: 8, difficulty: 'amateur', user: { ftpW: 250, weightKg: 70 } }, profile, 12)
    for (let i = 0; i < 60; i++) step(race, 1, 200)

    const saved = serializeRace(race)
    const restored = restoreRace(saved, profile)
    expect(restored.data.leadTrail).toEqual(race.data.leadTrail)
    expect(restored.views.map((v) => v.gapS)).toEqual(race.views.map((v) => v.gapS))

    // Legacy save with leadTrail stripped
    const parsed = JSON.parse(saved)
    delete parsed.leadTrail
    const legacy = restoreRace(JSON.stringify(parsed), profile)
    expect(legacy.data.leadTrail).toBeUndefined()
    for (const v of legacy.views) expect(Number.isFinite(v.gapS)).toBe(true)

    step(legacy, 1, 200)
    expect(legacy.data.leadTrail?.length).toBeGreaterThanOrEqual(2)
    for (const v of legacy.views) expect(Number.isFinite(v.gapS)).toBe(true)
  })

  it('prunes old leadTrail samples behind the rearmost unfinished rider while keeping a bracket', () => {
    const profile = syntheticProfile('flat', 10, 10)
    const race = createRace({ size: 6, difficulty: 'amateur', user: { ftpW: 250, weightKg: 70 } }, profile, 5)

    for (let i = 0; i < 200; i++) step(race, 1, 240)

    const trail = race.data.leadTrail!
    expect(trail.length).toBeGreaterThanOrEqual(2)

    let tailD = Infinity
    for (const r of race.data.riders) if (!r.finished && r.d < tailD) tailD = r.d
    expect(tailD).toBeGreaterThan(500)
    // First sample must stay <= tailD (so interpolation is bracketed) and old start sample at 0 must be pruned
    expect(trail[0]).toBeGreaterThan(0)
    expect(trail[0]).toBeLessThanOrEqual(tailD)
  })
})
