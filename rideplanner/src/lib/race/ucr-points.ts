import type { RaceDifficulty } from './difficulty'

/** UCR points for one-day race finishes (1st..15th), scaled by difficulty */
export const UCR_ONEDAY_POINTS = [100, 75, 60, 50, 40, 35, 30, 25, 20, 15, 12, 10, 8, 6, 4] as const

/** UCR points per stage finish in a stage race (1st..10th), scaled by difficulty */
export const UCR_STAGE_POINTS = [30, 20, 15, 10, 8, 6, 4, 3, 2, 1] as const

/** Difficulty multipliers so racing harder fields pays more UCR points */
export const UCR_DIFFICULTY_MULT: Record<RaceDifficulty, number> = {
  easy: 0.6,
  normal: 1.0,
  hard: 1.25,
  pro: 1.5,
}

/** Final classification jersey bonuses on completed stage races, scaled by difficulty */
export const UCR_JERSEY_POINTS = {
  green: 35,
  polka: 35,
  white: 25,
} as const

/** Final GC points multiplier based on number of stages (clamped at 2.5x) */
export function stageGcMultiplier(stages: number): number {
  return Math.min(2.5, 0.8 + Math.max(1, stages) * 0.25)
}
