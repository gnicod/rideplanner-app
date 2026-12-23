import { expect, test } from 'vitest'
import { IBD, mergeBikeData, parseIndoorBikeData } from '../src/lib/indoor/ftms'
import { INITIAL_WKG } from '../src/lib/race/adaptive-ftp'
import { syntheticProfile } from '../src/lib/race/profiles'
import { adaptedRaceFtp, createRace, results, step } from '../src/lib/race/race'

// The rider follows a power plan independent of the field. Measure both the
// opening separation and the error after the rider has reached cruising pace.
// Simulate split Indoor Bike Data packets from a trainer, including
// zero-power packets, through the same parser as the Bluetooth adapter.
function trainerPower(watts: number) {
  const cadence = parseIndoorBikeData(new DataView(Uint8Array.of(IBD.MORE_DATA | IBD.CADENCE, 150, 0).buffer))
  const power = new DataView(new ArrayBuffer(4))
  power.setUint16(0, IBD.MORE_DATA | IBD.POWER, true)
  power.setInt16(2, Math.round(watts), true)
  return mergeBikeData(cadence, parseIndoorBikeData(power)).powerW!
}

test.each([false, true])('beginners warming up without FTP, returning rider %s', learned => {
  for (const ramp of [120, 300, 600]) {
    const rows = []
    for (const terrain of ['flat', 'rolling', 'mountain'] as const) {
      for (const [kg, ftp] of [[60, 75], [80, 110], [65, 120], [90, 180]]) {
        for (const seed of [31, 57, 98]) {
          const race = createRace({ size: 20, difficulty: 'amateur', tier: 'normal', adaptive: true, learned, teammates: seed === 57 ? 2 : 0,
            user: { weightKg: kg, ftpW: learned ? Math.round(ftp * 1.04) : kg * INITIAL_WKG } }, syntheticProfile(terrain, seed, 10), seed)
          const { data } = race
          const me = data.riders[data.userId]
          let openingGap = 0
          let locked = 0
          while (!data.over && data.t < 7200) {
            const t = data.t
            const effort = 0.4 + 0.56 * Math.min(1, t / ramp) + 0.04 * Math.sin(t / 9)
            const watts = t % 123 < 4 ? 0 : t >= 200 && t < 215 ? ftp * 1.65 : ftp * effort
            step(race, 1, trainerPower(race.course.length - me.d < 180 ? 2 * ftp : watts))
            if (t <= 90) {
              const bunch = data.groups.reduce((a, b) => a.members.length >= b.members.length ? a : b)
              openingGap = Math.max(openingGap, data.riders[bunch.members[0]].d - me.d)
            }
            if (!locked && me.d >= race.course.length * 0.8) locked = adaptedRaceFtp(race)!
          }
          const row = results(race).rows.find(r => r.id === data.userId)!
          expect(row.finished).toBe(true)
          expect(adaptedRaceFtp(race)).toBe(locked)
          rows.push({ place: row.position, openingGap, error: Math.abs(locked / ftp - 1) })
        }
      }
    }
    const mean = (key: keyof typeof rows[number]) => rows.reduce((sum, r) => sum + r[key], 0) / rows.length
    console.log(learned ? 'returning' : 'new', ramp, 'seconds', rows.length, 'races, mean place', mean('place').toFixed(2), 'mean peak opening gap (m)', mean('openingGap').toFixed(1), 'mean error', mean('error').toFixed(3), 'last', rows.filter(r => r.place === 20).length)
    // A passing warm-up should still leave a competitive Normal race.
    expect.soft(mean('place')).toBeGreaterThan(4)
    expect.soft(mean('place')).toBeLessThan(14)
    expect.soft(rows.filter(r => r.place === 20).length).toBeLessThan(rows.length / 5)
    expect.soft(mean('error')).toBeLessThan(0.08)
    expect.soft(mean('openingGap')).toBeLessThan(35)
  }
}, 240_000)
