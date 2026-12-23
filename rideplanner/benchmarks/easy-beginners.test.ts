import { expect, test } from 'vitest'
import { INITIAL_WKG } from '../src/lib/race/adaptive-ftp'
import { syntheticProfile, type ProfileKind } from '../src/lib/race/profiles'
import { adaptedRaceFtp, createRace, results, step } from '../src/lib/race/race'

const courses: [ProfileKind | 'level' | 'steep', number][] = [
  ['level', 0.5], ['level', 1], ['steep', 1], ['steep', 2],
  ['flat', 0.5], ['flat', 1], ['flat', 3], ['rolling', 4],
  ['hillclimb', 0.5], ['hillclimb', 1], ['hillclimb', 3], ['mountain', 5],
]
const riders = [[60, 75], [80, 110], [65, 120], [90, 180]]
const styles = ['steady', 'ramp', 'fade'] as const
const env = (globalThis as { process?: { env: Record<string, string> } }).process?.env
const offset = Number(env?.EASY_SEED ?? 0)
const size = Number(env?.EASY_SIZE ?? 20)
// EASY_SEED changes the three fields, EASY_SIZE selects 10/20/40, and
// EASY_RETURNING exercises a learned rating without a supplied FTP.
const learned = env?.EASY_RETURNING === '1'

// The simulated rider never sees the field reference. Include riders without
// a finishing kick, slow starts, sensor gaps and fatigue on longer climbs.
test('Easy road races for beginners with no FTP', () => {
  const rows: { course: string; style: string; kg: number; place: number; gap: number; at80: number }[] = []
  for (const [kind, km] of courses) {
    for (const [kg, ftp] of riders) {
      for (const style of styles) {
        for (const seed of [21 + offset, 74 + offset, 115 + offset]) {
          const profile = kind === 'level' || kind === 'steep'
            ? [{ distance: 0, elevation: 0 }, { distance: km * 1000, elevation: kind === 'steep' ? km * 90 : 0 }]
            : syntheticProfile(kind, seed, km)
          const race = createRace({ size, tier: 'easy', difficulty: 'amateur', adaptive: true, learned,
            user: { weightKg: kg, ftpW: Math.round(learned ? ftp * 1.04 : kg * INITIAL_WKG) } }, profile, seed)
          const { data } = race
          const me = data.riders[data.userId]
          let locked = 0
          let at80 = 0
          while (!data.over && data.t < 7200) {
            const t = data.t
            const progress = me.d / race.course.length
            const effort = style === 'steady' ? 0.91 : style === 'ramp' ?
              0.4 + 0.56 * Math.min(1, t / 300) + (progress > 0.93 ? 0.35 : 0) :
              0.65 + 0.31 * Math.min(1, t / 90) - 0.14 * Math.max(0, (progress - 0.6) / 0.4)
            const watts = style !== 'steady' && t % 137 < 3 ? 0 : Math.round(ftp * (effort + 0.035 * Math.sin(t / 7)))
            step(race, 1, watts)
            if (!locked && me.d >= race.course.length * 0.8) {
              locked = adaptedRaceFtp(race)!
              at80 = 1 + data.riders.filter(r => r.d > me.d).length
            }
          }
          const finish = results(race).rows
          const row = finish.find(r => r.id === data.userId)!
          expect(row.finished).toBe(true)
          expect(adaptedRaceFtp(race)).toBe(locked)
          if (row.position > 5 && env?.EASY_DEBUG) console.log('miss', kind, km, kg, style, seed, row.position, at80, locked)
          rows.push({ course: kind + km, style, kg, place: row.position, at80, gap: row.rawTime - finish[0].rawTime })
        }
      }
    }
  }
  function report(name: string | number, group: typeof rows) {
    const count = (n: number) => group.filter(r => r.place <= n).length
    const mean = (key: 'at80' | 'place' | 'gap') => (group.reduce((sum, r) => sum + r[key], 0) / group.length).toFixed(1)
    console.log(name, group.length, 'mean', mean('place'), 'win', count(1), 'podium', count(3), 'top5', count(5), 'worst', Math.max(...group.map(r => r.place)), 'at80', mean('at80'), 'gap', mean('gap'))
  }
  for (const key of ['course', 'style', 'kg'] as const) {
    for (const value of new Set(rows.map(r => r[key]))) report(value, rows.filter(r => r[key] === value))
  }
  report('total', rows)
  const share = (group: typeof rows, n: number) => group.filter(r => r.place <= n).length / group.length
  expect(share(rows, 3)).toBeGreaterThanOrEqual(0.85)
  expect(share(rows, 5)).toBeGreaterThanOrEqual(0.95)
  // Check each course independently so strong flat results cannot mask a bad climb.
  for (const [kind, km] of courses) {
    const group = rows.filter(r => r.course === kind + km)
    expect.soft(share(group, 5), kind + km).toBeGreaterThanOrEqual(0.85)
  }
}, 240_000)
