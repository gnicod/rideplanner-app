import { expect, test } from 'vitest'
import { INITIAL_WKG } from '../src/lib/race/adaptive-ftp'
import { DIFFICULTIES } from '../src/lib/race/difficulty'
import { syntheticProfile } from '../src/lib/race/profiles'
import { adaptedRaceFtp, createRace, results, step } from '../src/lib/race/race'

// Identical power traces for each pair. Never pace the human off the engine's estimate.
test('matched fixed and automatic races', () => {
  const rows = []
  for (const tier of DIFFICULTIES) {
    for (const kind of ['flat', 'rolling', 'mountain'] as const) {
      for (const [index, [kg, wkg]] of [[60, 1.5], [85, 2.5], [70, 3.5], [75, 5]].entries()) {
        for (const style of ['steady', 'attack', 'variable']) {
          const seed = 120 + index
          const ftp = Math.round(kg * wkg)
          const profile = syntheticProfile(kind, seed, 8)
          function run(adaptive: boolean) {
            const race = createRace({ size: 20, difficulty: 'amateur', tier, adaptive, user: { weightKg: kg, ftpW: adaptive ? Math.round(kg * INITIAL_WKG) : ftp } }, profile, seed)
            const { data } = race
            const me = data.riders[data.userId]
            while (!data.over && data.t < 7200) {
              const t = data.t
              const effort = style === 'attack' && t >= 120 && t < 140 ? 2 :
                style === 'variable' ? 0.96 + 0.17 * Math.sin(t / 7) : 0.96
              step(race, 1, ftp * (race.course.length - me.d < 200 ? 2.5 : effort))
            }
            const result = results(race).rows.find(r => r.id === data.userId)!
            if (!result.finished) throw Error('DNF')
            return { place: result.position, error: Math.abs((adaptedRaceFtp(race) ?? ftp) / ftp - 1) }
          }
          const fixed = run(false)
          const auto = run(true)
          rows.push({ tier, kind, style, wkg, fixed: fixed.place, auto: auto.place, gap: Math.abs(auto.place - fixed.place), error: auto.error })
        }
      }
    }
  }
  type Row = typeof rows[number]
  const mean = (key: 'fixed' | 'auto' | 'gap' | 'error', group: Row[]) => group.reduce((sum, row) => sum + row[key], 0) / group.length
  for (const key of ['tier', 'kind', 'style', 'wkg'] as const) {
    for (const value of new Set(rows.map(r => r[key]))) {
      const group = rows.filter(r => r[key] === value)
      console.log(value, 'fixed', mean('fixed', group).toFixed(2), 'auto', mean('auto', group).toFixed(2), 'gap', mean('gap', group).toFixed(2), 'error', mean('error', group).toFixed(3))
    }
  }
  const targets = { easy: [1, 5], normal: [4, 10], hard: [8, 15], pro: [12, 20] }
  for (const tier of DIFFICULTIES) {
    const group = rows.filter(r => r.tier === tier)
    for (const mode of ['auto', 'fixed'] as const) {
      expect(mean(mode, group), tier).toBeGreaterThanOrEqual(targets[tier][0])
      expect(mean(mode, group), tier).toBeLessThanOrEqual(targets[tier][1])
    }
    expect(Math.abs(mean('auto', group) - mean('fixed', group)), tier).toBeLessThan(2)
  }
  expect(mean('gap', rows)).toBeLessThan(3)
  expect(mean('auto', rows.filter(r => r.style === 'attack'))).toBeLessThan(
    mean('auto', rows.filter(r => r.style === 'steady')) + 1.5)
  expect(mean('error', rows)).toBeLessThan(0.06)
}, 300_000)

// Compare an attack just before the sprint trains launch with saving everything
// for the last 200 m. The same 20 seeded fields race both strategies.
test('a late attack can earn places without raising the field strength', () => {
  const finishes = [0, 0]
  for (let seed = 41; seed <= 60; seed++) {
    const profile = syntheticProfile(seed % 2 ? 'flat' : 'rolling', seed, 6)
    for (const attack of [0, 1]) {
      const race = createRace({ size: 20, difficulty: 'amateur', tier: 'normal', adaptive: true,
        user: { weightKg: 70, ftpW: 175 } }, profile, seed)
      const me = race.data.riders[race.data.userId]
      let locked = 0
      while (!race.data.over && race.data.t < 3600) {
        const left = race.course.length - me.d
        if (!locked && left < 1100) locked = adaptedRaceFtp(race)!
        step(race, 1, left < 200 ? 550 : attack && left < 500 ? 350 : 192)
      }
      expect(adaptedRaceFtp(race)).toBe(locked)
      const row = results(race).rows.find(r => r.id === me.id)!
      expect(row.finished).toBe(true)
      finishes[attack] += row.position
    }
  }
  console.log('Mean place with a sprint alone and with a late attack', finishes.map(sum => sum / 20))
  expect(finishes[1]).toBeLessThan(finishes[0])
}, 120_000)
