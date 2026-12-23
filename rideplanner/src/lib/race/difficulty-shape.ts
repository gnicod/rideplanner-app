// Difficulty harness: the same races at Easy, Normal, Hard and Pro, read two ways. AI-only
// races show how the field races (attacks, break, chase rope, lead-outs); races with a scripted
// rider (balance.ts' smart bot: sits on wheels, takes its turns, sprints; or a steady FTP) show
// where the rider finishes. Run by difficulty-shape.test.ts, which asserts that the rider's
// expected place moves as intended. Pure: no timers, no I/O.

import { DIFFICULTIES, type RaceDifficulty } from './difficulty'
import { smartUserPower, steadyUserPower, type UserBot } from './balance'
import { syntheticProfile, type ProfileKind } from './profiles'
import { createRace, results, step } from './race'
import { shapeStats, type Scenario, type ShapeStats } from './race-shape'

export const DIFFICULTY_FIELD = 30
/** A typical club rider: 4 W/kg (the balance harness' rider) */
export const DIFFICULTY_USER = { ftpW: 280, weightKg: 70 }
/**
 * Finishing this far behind the winner (share of his time) is outside the time limit. The UCI
 * cut grows as the stage's average speed falls: about 10 % on a flat stage, 15 % on a hilly one,
 * 25 % in the mountains
 */
export const TIME_LIMIT: Record<ProfileKind, number> = { flat: 0.1, rolling: 0.15, mountain: 0.25, hillclimb: 0.25 }

export interface TierUserStats {
  kind: ProfileKind
  tier: RaceDifficulty
  bot: UserBot
  races: number
  meanPlace: number
  /** Share of races with the rider on the podium, in the top 10, in the top 20 */
  podium: number
  top10: number
  top20: number
  wins: number
  /** Share finishing inside the terrain's time limit (TIME_LIMIT) */
  survived: number
  /** Share finishing in the winner's group, or within a minute */
  withBunch: number
  /** Mean gap to the winner, share of his time */
  meanGap: number
  /** The rider's attacks (3 s over 125 % of CP in the front of a group) and how many of them the rival marked */
  userAttacks: number
  userMarked: number
}

/** The rider's place in `races` seeded races of one terrain at one difficulty */
export function tierUserStats(kind: ProfileKind, tier: RaceDifficulty, bot: UserBot, races: number, seed0 = 5000): TierUserStats {
  const power = bot === 'steady' ? steadyUserPower : smartUserPower
  let place = 0
  let podium = 0
  let top10 = 0
  let top20 = 0
  let wins = 0
  let survived = 0
  let withBunch = 0
  let gap = 0
  let userAttacks = 0
  let userMarked = 0
  for (let i = 0; i < races; i++) {
    const seed = seed0 + i
    const race = createRace({ size: DIFFICULTY_FIELD, difficulty: 'amateur', tier, user: DIFFICULTY_USER }, syntheticProfile(kind, seed), seed)
    while (!race.data.over && race.data.t < 8 * 3600) {
      for (const e of step(race, 1, power(race)).events) {
        if (e.type === 'attack' && e.rider === race.data.userId) userAttacks++
        if (e.type === 'mark' && e.target === race.data.userId) userMarked++
      }
    }
    const res = results(race)
    const row = res.rows.find((r) => r.id === race.data.userId)
    const win = res.rows[0]
    const pos = row?.position ?? DIFFICULTY_FIELD
    place += pos
    if (pos <= 3) podium++
    if (pos <= 10) top10++
    if (pos <= 20) top20++
    if (pos === 1) wins++
    const behind = row && row.finished && win.time > 0 ? (row.time - win.time) / win.time : 1
    gap += behind
    if (behind <= TIME_LIMIT[kind]) survived++
    if (row && row.finished && row.time - win.time <= 60) withBunch++
  }
  return { kind, tier, bot, races, meanPlace: place / races, podium: podium / races, top10: top10 / races, top20: top20 / races, wins: wins / races, survived: survived / races, withBunch: withBunch / races, meanGap: gap / races, userAttacks, userMarked }
}

/** How the field races at each difficulty: the AI-only race shape of one scenario */
export function tierShapes(scenario: Scenario, races: number, seed0 = 1): Record<RaceDifficulty, ShapeStats> {
  const out = {} as Record<RaceDifficulty, ShapeStats>
  for (const tier of DIFFICULTIES) out[tier] = shapeStats(scenario, races, seed0, undefined, undefined, tier).stats
  return out
}

const pct = (x: number) => `${(x * 100).toFixed(0)} %`

export function formatTierUsers(rows: TierUserStats[]): string {
  const out = [`| Terrain | Difficulty | Rider | Races | Mean place (of ${DIFFICULTY_FIELD}) | Win | Podium | Top 10 | Top 20 | With the bunch | In the time limit | Mean gap |`, '|---|---|---|---|---|---|---|---|---|---|---|---|']
  for (const s of rows) out.push(`| ${s.kind} | ${s.tier} | ${s.bot === 'steady' ? 'steady FTP' : 'smart (wheels + sprint)'} | ${s.races} | ${s.meanPlace.toFixed(1)} | ${pct(s.wins)} | ${pct(s.podium)} | ${pct(s.top10)} | ${pct(s.top20)} | ${pct(s.withBunch)} | ${pct(s.survived)} | ${(s.meanGap * 100).toFixed(1)} % |`)
  return out.join('\n')
}

export function formatTierShapes(rows: Array<{ scenario: Scenario; tier: RaceDifficulty; stats: ShapeStats }>): string {
  const out = ['| Scenario | Difficulty | Attacks/race | Break went | Break won | Max gap | Winner group | Sprints off a lead-out | Sprint launch | Winner km/h |', '|---|---|---|---|---|---|---|---|---|---|']
  for (const { scenario, tier, stats: s } of rows) out.push(`| ${scenario} | ${tier} | ${s.attacksPerRace.toFixed(1)} | ${pct(s.breakRate)} | ${pct(s.breakSuccess)} | ${s.meanMaxGapS.toFixed(0)} s | ${s.meanWinnerGroup.toFixed(1)} | ${pct(s.ledOut)} | ${s.sprintLaunchM.toFixed(0)} m | ${s.kmh.toFixed(1)} |`)
  return out.join('\n')
}
