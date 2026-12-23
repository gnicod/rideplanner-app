// Race difficulty (founder, 2026-10-11: "maybe adding difficulty to race"): Easy, Normal, Hard, Pro.
// A difficulty sets who is in the field and how the field races, never how it rides: every AI
// rider keeps the same physics (W′ battery, drafting, power caps) and nothing speeds up or slows
// down to stay near the user. What changes:
//   field     the AI riders' W/kg as a share of the user's (and their batteries): Easy puts the
//             user among the strongest; Pro makes the user a domestique-level rider in the lower
//             half of a WorldTour-like field (for a 4 W/kg rider: 3.5 to 5.7 W/kg, climbers on top)
//   aggression  attack and bridge odds (× the personality's own taste)
//   chase     the rope the bunch gives a break (× the day's): the harder the chase, the less rope
//   leadout   how long and how hard the sprint trains are
//   mark      the rival jumping on the user's attacks, and the bunch chasing a user up the road
//   ttSigma   a time trial's pacing error (sd, share of power): sloppy pacing spreads the times
// Normal is exactly the behaviour before difficulties existed, as is a race with no difficulty
// (older races): every multiplier 1, the 'amateur' band.

import type { DifficultySpec } from './riders'

export type RaceDifficulty = 'easy' | 'normal' | 'hard' | 'pro'

export const DIFFICULTIES: RaceDifficulty[] = ['easy', 'normal', 'hard', 'pro']

export const DEFAULT_DIFFICULTY: RaceDifficulty = 'normal'

export interface DifficultyPreset {
  /** The AI field's strength relative to the user's, and its battery size */
  field: DifficultySpec
  /** × attack and bridge odds */
  aggression: number
  /** × the rope the bunch gives a break (below 1: a harder chase) */
  chase: number
  /** × the lead-out train's length and its power above threshold */
  leadout: number
  /** × the rival's odds of marking the user, and ÷ the bunch's patience with a user up the road */
  mark: number
  /** Time trial: sd of an AI rider's pacing error, share of target power (0: everyone paces perfectly) */
  ttSigma: number
}

export const PRESETS: Record<RaceDifficulty, DifficultyPreset> = {
  easy: { field: { minShare: 0.76, maxShare: 1.01, wPrimeScale: 0.85 }, aggression: 0.65, chase: 1.3, leadout: 0.6, mark: 0.6, ttSigma: 0.025 },
  normal: { field: { minShare: 0.9, maxShare: 1.05, wPrimeScale: 1 }, aggression: 1, chase: 1, leadout: 1, mark: 1, ttSigma: 0 },
  hard: { field: { minShare: 0.92, maxShare: 1.15, wPrimeScale: 1.1 }, aggression: 1.35, chase: 0.8, leadout: 1.1, mark: 1.4, ttSigma: 0 },
  pro: { field: { minShare: 0.94, maxShare: 1.3, wPrimeScale: 1.2 }, aggression: 1.7, chase: 0.65, leadout: 1.2, mark: 1.8, ttSigma: 0 },
}

/** The stored value as a difficulty: anything unknown (an older race, a bad value) is Normal */
export function difficultyOf(value: unknown): RaceDifficulty {
  return typeof value === 'string' && (DIFFICULTIES as string[]).includes(value) ? (value as RaceDifficulty) : DEFAULT_DIFFICULTY
}

/** The preset a race config runs on (the config's `tier`; none: Normal) */
export function presetOf(tier: RaceDifficulty | undefined): DifficultyPreset {
  return PRESETS[difficultyOf(tier)]
}

/** A stored race's difficulty: the config's (what the account keeps), else the field's own (state.config.tier); none: Normal */
export function raceDifficulty(race: { config?: Record<string, unknown>; state?: { config?: { tier?: unknown } } }): RaceDifficulty {
  return difficultyOf(race.config?.difficulty ?? race.state?.config?.tier)
}
