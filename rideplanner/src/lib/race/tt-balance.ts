// Balance harness for time trials (itt.ts): many seeded ITTs on flat, rolling and hilly courses,
// winners by personality, and the user's place riding steady FTP vs a good pacing plan.
// Run by tt-balance.test.ts (RACE_BALANCE=1). Pure.

import { climbNear, gradeAhead } from './course'
import { ttPower, ttTargetPower } from './itt'
import { syntheticProfile, type ProfileKind } from './profiles'
import { createRace, results, step, type Race } from './race'
import { DIFFICULTIES, type RaceDifficulty } from './difficulty'
import { PERSONALITIES, type Difficulty, type Personality } from './riders'

export type TTCourse = 'flat' | 'rolling' | 'hilly'

const KM: Record<TTCourse, number> = { flat: 25, rolling: 25, hilly: 20 }
const PROFILE: Record<TTCourse, ProfileKind> = { flat: 'flat', rolling: 'rolling', hilly: 'mountain' }
const FIELD = 30
const USER = { ftpW: 280, weightKg: 70 }

export function ttProfile(course: TTCourse, seed: number) {
  return syntheticProfile(PROFILE[course], seed, KM[course])
}

export interface TTCourseStats {
  course: TTCourse
  races: number
  winners: Record<Personality, number>
  /** The winner's average speed, km/h */
  kmh: number
  /** Riders blown at least once, share of all riders */
  blownShare: number
  /** Mean place of the last starter (the strongest on paper) */
  lastStarterPlace: number
}

function runAll(race: Race, power: (r: Race) => number): void {
  while (!race.data.over && race.data.t < 6 * 3600) step(race, 1, power(race))
}

export function ttCourseStats(course: TTCourse, races: number, seed0 = 1): TTCourseStats {
  const winners = Object.fromEntries(PERSONALITIES.map((p) => [p, 0])) as Record<Personality, number>
  let kmh = 0
  let blown = 0
  let last = 0
  for (let i = 0; i < races; i++) {
    const seed = seed0 + i
    const profile = ttProfile(course, seed)
    const race = createRace({ size: FIELD, difficulty: 'amateur', user: null, format: 'itt' }, profile, seed)
    runAll(race, () => 0)
    const res = results(race)
    const w = res.rows[0]
    winners[race.data.field.riders[w.id].personality]++
    kmh += (race.course.length / w.time) * 3.6
    blown += race.data.blownIds.length / FIELD
    const lastId = race.data.tt!.order[race.data.tt!.order.length - 1]
    last += res.rows.find((r) => r.id === lastId)?.position ?? FIELD
  }
  return { course, races, winners, kmh: kmh / races, blownShare: blown / races, lastStarterPlace: last / races }
}

export type TTBot = 'steady' | 'paced'

/** Steady FTP all the way (slowing when the battery empties) */
function steadyPower(race: Race): number {
  const u = race.data.riders[race.data.userId]
  return u.bat.blown ? Math.min(USER.ftpW, u.bat.cp * 0.85) : USER.ftpW
}

function climbLeftAt(race: Race, d: number): number {
  const c = climbNear(race.course, d, 0)
  return c && c.start <= d ? Math.max(0, c.end - d) : 0
}

/** A good plan: the AI riders' own pacing (threshold plus most of the battery, terrain-aware, emptied at the end) */
function pacedPower(race: Race): number {
  const u = race.data.riders[race.data.userId]
  const L = race.course.length
  const target = ttTargetPower(u.cp0, u.bat.wPrimeJ, L / 11)
  const p = ttPower({ target, pacing: 'even', progress: u.d / L, grade: gradeAhead(race.course, u.d, 200), toGoM: L - u.d, v: u.v, cp: u.bat.cp, wbal: u.bat.wbal, wPrimeJ: u.bat.wPrimeJ, climbLeftM: climbLeftAt(race, u.d) })
  // A human can't push through an empty battery either
  return u.bat.blown ? Math.min(p, u.bat.cp * 0.85) : p
}

export interface TTUserStats {
  course: TTCourse
  difficulty: Difficulty
  bot: TTBot
  races: number
  meanPlace: number
  meanTimeS: number
}

export function ttUserStats(course: TTCourse, difficulty: Difficulty, bot: TTBot, races: number, seed0 = 7000): TTUserStats {
  let place = 0
  let time = 0
  for (let i = 0; i < races; i++) {
    const seed = seed0 + i
    const race = createRace({ size: FIELD, difficulty, user: USER, format: 'itt' }, ttProfile(course, seed), seed)
    runAll(race, bot === 'steady' ? steadyPower : pacedPower)
    const row = results(race).rows.find((r) => r.id === race.data.userId)!
    place += row.position
    time += row.time
  }
  return { course, difficulty, bot, races, meanPlace: place / races, meanTimeS: time / races }
}

const pct = (x: number) => `${(x * 100).toFixed(0)} %`

export function formatTTCourses(rows: TTCourseStats[]): string {
  const out = ['| ITT course | Races | Winner km/h | Riders blown | Last starter (strongest) mean place | Winners by personality |', '|---|---|---|---|---|---|']
  for (const s of rows) {
    const w = PERSONALITIES.filter((p) => s.winners[p] > 0).sort((a, b) => s.winners[b] - s.winners[a]).map((p) => `${p} ${pct(s.winners[p] / s.races)}`).join(', ')
    out.push(`| ${s.course} | ${s.races} | ${s.kmh.toFixed(1)} | ${pct(s.blownShare)} | ${s.lastStarterPlace.toFixed(1)} | ${w} |`)
  }
  return out.join('\n')
}

export function formatTTUsers(rows: TTUserStats[]): string {
  const out = [`| ITT course | Difficulty | User | Races | Mean place (of ${FIELD}) | Mean time |`, '|---|---|---|---|---|---|']
  for (const s of rows) out.push(`| ${s.course} | ${s.difficulty} | ${s.bot === 'steady' ? 'steady FTP' : 'paced (threshold + battery, terrain)'} | ${s.races} | ${s.meanPlace.toFixed(1)} | ${Math.floor(s.meanTimeS / 60)}:${String(Math.round(s.meanTimeS % 60)).padStart(2, '0')} |`)
  return out.join('\n')
}

export interface TTTierStats {
  course: TTCourse
  tier: RaceDifficulty
  races: number
  /** The paced rider's mean place of FIELD */
  meanPlace: number
  podium: number
  top10: number
  /** The AI field's time spread: 10th to 90th percentile of the finishing times over the median, mean over the races */
  spread: number
  /** Winner's time over the median's (how far the best rides ahead of the field) */
  winnerRatio: number
}

/** A time trial at one difficulty: the user riding the AI's own pacing plan, and how spread out the field's times are */
export function ttTierStats(course: TTCourse, tier: RaceDifficulty, races: number, seed0 = 7000): TTTierStats {
  let place = 0
  let podium = 0
  let top10 = 0
  let spread = 0
  let winner = 0
  for (let i = 0; i < races; i++) {
    const seed = seed0 + i
    const race = createRace({ size: FIELD, difficulty: 'amateur', tier, user: USER, format: 'itt' }, ttProfile(course, seed), seed)
    runAll(race, pacedPower)
    const rows = results(race).rows
    const pos = rows.find((r) => r.id === race.data.userId)!.position
    place += pos
    if (pos <= 3) podium++
    if (pos <= 10) top10++
    const ai = rows.filter((r) => r.id !== race.data.userId && r.finished).map((r) => r.time).sort((a, b) => a - b)
    const at = (q: number) => ai[Math.min(ai.length - 1, Math.floor(q * ai.length))]
    const med = at(0.5)
    spread += (at(0.9) - at(0.1)) / med
    winner += ai[0] / med
  }
  return { course, tier, races, meanPlace: place / races, podium: podium / races, top10: top10 / races, spread: spread / races, winnerRatio: winner / races }
}

export function ttTiers(course: TTCourse, races: number, seed0 = 7000): TTTierStats[] {
  return DIFFICULTIES.map((tier) => ttTierStats(course, tier, races, seed0))
}

export function formatTTTiers(rows: TTTierStats[]): string {
  const out = [`| ITT course | Difficulty | Races | Paced rider's mean place (of ${FIELD}) | Podium | Top 10 | Field spread (P10–P90 over the median) | Best AI over the median |`, '|---|---|---|---|---|---|---|---|']
  for (const s of rows) out.push(`| ${s.course} | ${s.tier} | ${s.races} | ${s.meanPlace.toFixed(1)} | ${pct(s.podium)} | ${pct(s.top10)} | ${(s.spread * 100).toFixed(1)} % | ${(s.winnerRatio * 100).toFixed(1)} % |`)
  return out.join('\n')
}
