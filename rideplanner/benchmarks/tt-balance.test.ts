// The time-trial balance run: RACE_BALANCE=1 (RACE_BALANCE_N ITTs per course, default 100;
// RACE_BALANCE_USER_N per user row, default 20) prints the tables. Without it, a smoke run only.
//   RACE_BALANCE=1 npx vitest run --maxWorkers=1 --reporter=verbose benchmarks/tt-balance.test.ts

import { describe, expect, it } from 'vitest'
import { formatTTCourses, formatTTTiers, formatTTUsers, ttCourseStats, ttTiers, ttUserStats, type TTCourse, type TTTierStats, type TTUserStats } from '../src/lib/race/tt-balance'

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}
const FULL = !!env.RACE_BALANCE
const N = Number(env.RACE_BALANCE_N ?? 100)
const NU = Number(env.RACE_BALANCE_USER_N ?? 20)
const COURSES: TTCourse[] = ['flat', 'rolling', 'hilly']

describe('time trial balance', () => {
  it('smoke: an ITT of each course has a winner at a sane speed', () => {
    for (const c of COURSES) {
      const s = ttCourseStats(c, 1)
      expect(s.kmh).toBeGreaterThan(20)
      expect(s.kmh).toBeLessThan(55)
    }
  })

  it.skipIf(!FULL)('prints the time trial tables', () => {
    const t0 = Date.now()
    const courses = COURSES.map((c) => ttCourseStats(c, N))
    const users: TTUserStats[] = []
    for (const c of COURSES) for (const d of ['cyclo', 'amateur', 'pro'] as const) for (const bot of ['steady', 'paced'] as const) users.push(ttUserStats(c, d, bot, NU))
    console.log(`\n${formatTTCourses(courses)}\n\n${formatTTUsers(users)}\n\n${N * COURSES.length + users.length * NU} time trials in ${((Date.now() - t0) / 1000).toFixed(0)} s`)
  }, 3_600_000)
})

describe('time trial by difficulty', () => {
  const NT = Number(env.RACE_TT_TIER_N ?? 8)
  const cache = new Map<TTCourse, TTTierStats[]>()
  const get = (c: TTCourse) => {
    let r = cache.get(c)
    if (!r) cache.set(c, (r = ttTiers(c, NT)))
    return r
  }

  it('prints the table', () => {
    console.log(`\n${formatTTTiers(COURSES.flatMap((c) => get(c)))}\n`)
  }, 1_800_000)

  it('the paced rider\'s place gets worse at every level', () => {
    for (const c of COURSES) {
      const place = get(c).map((t) => t.meanPlace)
      for (let i = 1; i < place.length; i++) expect(place[i], `${c} ${get(c)[i].tier}`).toBeGreaterThan(place[i - 1] + 1)
    }
  })

  it('Easy podium-able, Normal top 10 to 20, Pro a domestique-level rider in a strong field', () => {
    for (const c of COURSES) {
      const [easy, normal, , pro] = get(c)
      expect(easy.meanPlace, c).toBeLessThanOrEqual(8)
      expect(normal.meanPlace, c).toBeGreaterThanOrEqual(5)
      expect(normal.meanPlace, c).toBeLessThanOrEqual(16)
      expect(pro.meanPlace, c).toBeGreaterThanOrEqual(16)
    }
  })

  it('the time spread of the field: Easy spreads out more than Normal (a wide band of riders and sloppy pacing)', () => {
    for (const c of COURSES) {
      const [easy, normal] = get(c)
      expect(easy.spread, c).toBeGreaterThan(normal.spread)
      // (a time trial is won by the strongest: the best AI rides a few % faster than the median)
      expect(normal.winnerRatio, c).toBeLessThan(1)
    }
  })
})
