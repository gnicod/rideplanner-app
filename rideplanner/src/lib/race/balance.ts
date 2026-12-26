// Balance harness: many seeded headless races, outcome stats. Run by balance.test.ts
// (RACE_BALANCE=1) and printed as a table. Pure: no timers, no I/O.

import { CRR } from '../ride-time'
import { steadyPower } from '../../../packages/terrae-cycling/riding'
import { batteryShare } from './battery'
import { climbNear, gradeAhead, gradeAt, lastClimb } from './course'
import { syntheticProfile, type ProfileKind } from './profiles'
import { createRace, results, step, timeGapBetween, type Race } from './race'
import { PERSONALITIES, type Difficulty, type Personality } from './riders'

export interface TerrainStats {
  kind: ProfileKind
  races: number
  /** The early break (up the road at half-way and at 5 km to go) won */
  breakWins: number
  /** The winner's finish group held at least 30 % of the field */
  bunchSprints: number
  /** Everything else: a selection, a late attack */
  selections: number
  winners: Record<Personality, number>
  /** Riders blown at least once, share of all riders */
  blownShare: number
  /** Races with at least one blow-up */
  racesWithBlowUp: number
  attacksPerRace: number
  avgKmh: number
}

export interface UserStats {
  kind: ProfileKind
  difficulty: Difficulty
  /** The user bot: a steady share of FTP all race, or a wheel-sitter who sprints */
  bot: UserBot
  races: number
  /** Mean finishing place */
  meanPlace: number
  /** Mean place as a share of the field (0 = winner, 1 = last) */
  meanPlaceShare: number
  wins: number
}

const FIELD = 30
const USER = { ftpW: 280, weightKg: 70 }

function frontIds(race: Race): Set<number> | null {
  const groups = race.data.groups
  if (groups.length < 2) return null
  let pel = groups[0]
  for (const g of groups) if (g.members.length > pel.members.length) pel = g
  if (pel === groups[0]) return null
  return new Set(groups[0].members)
}

/** One AI-only race; returns the outcome class and the winner */
export function runOne(kind: ProfileKind, seed: number) {
  const profile = syntheticProfile(kind, seed)
  const race = createRace({ size: FIELD, difficulty: 'amateur', user: null }, profile, seed)
  const L = race.course.length
  let half: Set<number> | null = null
  let late: Set<number> | null = null
  let tookHalf = false
  let tookLate = false
  while (!race.data.over && race.data.t < 8 * 3600) {
    step(race, 1, 0)
    const lead = race.data.riders[race.data.groups[0]?.members[0] ?? 0]
    if (!tookHalf && lead.d >= L / 2) {
      tookHalf = true
      half = frontIds(race)
    }
    if (!tookLate && lead.d >= L - 5000) {
      tookLate = true
      late = frontIds(race)
    }
  }
  const res = results(race)
  const win = res.rows[0]
  const sameTime = res.rows.filter((r) => r.finished && r.time === win.time).length
  const isBreak = !!half && !!late && half.has(win.id) && late.has(win.id)
  const outcome: 'break' | 'bunch' | 'selection' = isBreak ? 'break' : sameTime >= FIELD * 0.3 ? 'bunch' : 'selection'
  return {
    outcome,
    winner: race.data.field.riders[win.id].personality,
    blown: race.data.blownIds.length,
    attacks: race.data.attacks,
    kmh: (L / win.time) * 3.6,
  }
}

export function terrainStats(kind: ProfileKind, races: number, seed0 = 1): TerrainStats {
  const winners = Object.fromEntries(PERSONALITIES.map((p) => [p, 0])) as Record<Personality, number>
  const s: TerrainStats = { kind, races, breakWins: 0, bunchSprints: 0, selections: 0, winners, blownShare: 0, racesWithBlowUp: 0, attacksPerRace: 0, avgKmh: 0 }
  for (let i = 0; i < races; i++) {
    const o = runOne(kind, seed0 + i)
    if (o.outcome === 'break') s.breakWins++
    else if (o.outcome === 'bunch') s.bunchSprints++
    else s.selections++
    winners[o.winner]++
    s.blownShare += o.blown / FIELD
    if (o.blown > 0) s.racesWithBlowUp++
    s.attacksPerRace += o.attacks
    s.avgKmh += o.kmh
  }
  s.blownShare /= races
  s.attacksPerRace /= races
  s.avgKmh /= races
  return s
}

export type UserBot = 'steady' | 'smart'

/** Steady FTP: the same watts all race, until the battery says no (a human slows down too) */
export function steadyUserPower(race: Race): number {
  const u = race.data.riders[race.data.userId]
  return u.bat.blown ? Math.min(USER.ftpW, u.bat.cp * 0.85) : USER.ftpW
}

/**
 * Smart racing, as a good amateur rides:
 * - on the flat, sit on the wheel ahead (the power the physics asks for, up to 150 % CP while
 *   the battery lasts), never lead a group unless the rotation asks, move up in the last 2 km;
 * - on climbs, stay on the wheel while it costs no more than 112 % CP and the battery is above
 *   a third, else ride your own threshold (CP) and let the surge go;
 * - alone: wait for a group close behind on the flat, else time-trial at threshold; dropped
 *   within 2 min of a group, chase back;
 * - the final kick: empty the battery over the last kilometre of a climb, sprint the last
 *   300 m (fading like the AI riders')
 */
export function smartUserPower(race: Race): number {
  const data = race.data
  const u = data.riders[data.userId]
  const p = data.field.riders[data.userId]
  const toGo = race.course.length - u.d
  const grade = gradeAt(race.course, Math.max(0, u.d))
  const v = Math.max(3, u.v)
  if (!u.bat.blown) {
    if (toGo < 300) return u.bat.cp + (p.sprintW - u.bat.cp) * Math.exp(-(300 - toGo) / v / 15)
    // A summit finish: spread what is left of the battery over the last kilometre
    if (toGo < 1000 && gradeAhead(race.course, u.d, toGo) > 0.03) return Math.min(p.sprintW, u.bat.cp + u.bat.wbal / Math.max(10, toGo / v))
  }
  const share = batteryShare(u.bat)
  const cap = u.bat.blown ? u.bat.cp * 0.85 : share > 0.25 ? u.bat.cp * 1.5 : u.bat.cp
  const climbing = grade > 0.03
  const threshold = Math.min(cap, u.bat.cp * (climbing ? 1 : 0.97))
  const me = { weightKg: p.weightKg, cda: p.cda * u.draft, crr: CRR }
  const gi = data.groups.findIndex((x) => x.id === u.group)
  const g = gi >= 0 ? data.groups[gi] : null
  const k = g ? g.members.indexOf(u.id) : -1
  if (g && k === 0 && g.members.length > 1) {
    if (data.userTurn === g.id) return Math.min(cap, u.bat.cp * g.pace)
    // Not my turn: ease and let the bunch come by, back into the shelter
    return Math.min(cap, steadyPower(Math.max(1, g.paceV - 1.2), grade, me))
  }
  if (g && g.members.length === 1) {
    const behind = data.groups[gi + 1]
    const gapBehind = behind ? timeGapBetween(race, u.d, data.riders[behind.members[0]].d, v) : Infinity
    return gapBehind < 20 && !climbing ? Math.min(cap, u.bat.cp * 0.6) : threshold
  }
  // Dropped behind the bunch (a gruppetto) within 5 min of the group ahead: chase back rather
  // than sit in. Never from the bunch itself or a chasing group: there the wheels do the work
  if (g && gi > 0 && g.mode === 'gruppetto' && toGo > 3000 && share > 0.3) {
    const gapAhead = timeGapBetween(race, data.riders[data.groups[gi - 1].members.at(-1) ?? 0].d, u.d, v)
    if (gapAhead > 3 && gapAhead < 300) return Math.min(cap, u.bat.cp * 1.02)
  }
  const ahead = g && k > 0 ? data.riders[g.members[k - 1]] : null
  // A gap to the wheel ahead (up to 80 m) is closed down at once, before the group is gone
  if (!ahead || ahead.d - u.d > 80 || (ahead.d - u.d > 25 && share < 0.3)) return threshold
  // Stay in the front third of the bunch (the back wheels are the ones that get dropped), pass a
  // rider who is fading, and move up for the sprint in the last 2 km
  const size = g ? g.members.length : 1
  const fading = ahead.bat.blown || batteryShare(ahead.bat) < 0.15
  const moveUp = (toGo < 2000 && k > 3) || fading ? 1 : k > Math.max(3, size / 3) && share > 0.4 ? 0.5 : 0
  const s = Math.max(1, Math.min(15, ahead.v + moveUp + Math.min(2.5, 0.2 * (ahead.d - 2.2 - u.d))))
  let need = steadyPower(s, grade, me)
  // Near the front of a big group without a turn to take: drift back into the shelter
  if (g && k > 0 && k < 3 && g.members.length > 6 && data.userTurn !== g.id && toGo > 2000) need = steadyPower(Math.max(1, s - 0.5), grade, me)
  // In a gruppetto, never dawdle: ride at least close to threshold
  if (g && g.mode === 'gruppetto' && toGo > 1000) need = Math.max(need, u.bat.cp * 0.92)
  if (climbing) {
    // Near the top (or on a short climb), dig in to stay on the wheel while the battery lasts;
    // on a long climb, hold on only while it costs little more than threshold
    const climb = climbNear(race.course, Math.max(0, u.d), 0)
    const left = climb ? climb.end - u.d : 0
    // The day's last climb: ride it at threshold at least, past whoever slows (the race is on)
    const last = lastClimb(race.course)
    if (climb && last && climb.id === last.id && race.course.length - climb.end < 15_000) return Math.max(threshold, Math.min(cap, u.bat.cp * 1.12, need))
    if (left < 1500 && share > 0.15) return Math.max(0, Math.min(cap, need))
    return need <= u.bat.cp * 1.12 && share > 0.33 ? Math.max(0, Math.min(cap, u.bat.cp * 1.25, need)) : threshold
  }
  // Behind an attack, follow only in the last 5 km with a good battery
  if (ahead.intent === 'attack' && (toGo > 5000 || share < 0.5)) return Math.max(0, Math.min(cap, u.bat.cp * 1.05, need))
  return Math.max(0, Math.min(cap, need))
}

/** The user's expected place with a bot riding for them */
export function userStats(kind: ProfileKind, difficulty: Difficulty, bot: UserBot, races: number, seed0 = 5000): UserStats {
  let place = 0
  let wins = 0
  for (let i = 0; i < races; i++) {
    const seed = seed0 + i
    const race = createRace({ size: FIELD, difficulty, user: USER }, syntheticProfile(kind, seed), seed)
    const power = bot === 'steady' ? steadyUserPower : smartUserPower
    while (!race.data.over && race.data.t < 8 * 3600) step(race, 1, power(race))
    const pos = results(race).rows.find((r) => r.id === race.data.userId)?.position ?? FIELD
    place += pos
    if (pos === 1) wins++
  }
  const meanPlace = place / races
  return { kind, difficulty, bot, races, meanPlace, meanPlaceShare: (meanPlace - 1) / (FIELD - 1), wins }
}

/** Mean step() cost, ms, for a 60-rider field at 60 fps (after the field has spread) */
export function stepCostMs(frames = 3000): number {
  const race = createRace({ size: 60, difficulty: 'pro', user: USER }, syntheticProfile('rolling', 1), 77)
  for (let i = 0; i < 120 * 60; i++) step(race, 1 / 60, 250)
  const t0 = performance.now()
  for (let i = 0; i < frames; i++) step(race, 1 / 60, 250)
  return (performance.now() - t0) / frames
}

const pct = (x: number) => `${(x * 100).toFixed(0)} %`

export function formatTerrain(rows: TerrainStats[]): string {
  const out = ['| Terrain | Races | Break wins | Bunch sprints | Selections | Riders blown | Races with a blow-up | Attacks/race | Avg km/h | Winners by personality |', '|---|---|---|---|---|---|---|---|---|---|']
  for (const s of rows) {
    const w = PERSONALITIES.filter((p) => s.winners[p] > 0).sort((a, b) => s.winners[b] - s.winners[a]).map((p) => `${p} ${pct(s.winners[p] / s.races)}`).join(', ')
    out.push(`| ${s.kind} | ${s.races} | ${pct(s.breakWins / s.races)} | ${pct(s.bunchSprints / s.races)} | ${pct(s.selections / s.races)} | ${pct(s.blownShare)} | ${pct(s.racesWithBlowUp / s.races)} | ${s.attacksPerRace.toFixed(1)} | ${s.avgKmh.toFixed(1)} | ${w} |`)
  }
  return out.join('\n')
}

export function formatUser(rows: UserStats[]): string {
  const out = [`| Terrain | Difficulty | User bot | Races | Mean place (of ${FIELD}) | Wins |`, '|---|---|---|---|---|---|']
  for (const s of rows) out.push(`| ${s.kind} | ${s.difficulty} | ${s.bot === 'steady' ? 'steady FTP' : 'smart (wheels + sprint)'} | ${s.races} | ${s.meanPlace.toFixed(1)} | ${s.wins} |`)
  return out.join('\n')
}
