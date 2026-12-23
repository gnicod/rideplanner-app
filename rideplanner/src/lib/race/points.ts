// Points, KOM points and time bonuses: the scales of a grand tour (the green jersey's
// flat-stage scale, the polka-dot scale by category).

import type { ClimbCategory } from './course'

/** Intermediate sprint points, 1st to 15th */
export const SPRINT_POINTS = [20, 17, 15, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]
/** Finish points, 1st to 15th */
export const FINISH_POINTS = [50, 30, 20, 18, 16, 14, 12, 10, 8, 7, 6, 5, 4, 3, 2]
/** KOM points by climb category */
export const KOM_POINTS: Record<ClimbCategory, number[]> = {
  HC: [20, 15, 12, 10, 8, 6, 4, 2],
  '1': [10, 8, 6, 4, 2, 1],
  '2': [5, 3, 2, 1],
  '3': [2, 1],
  '4': [1],
}
/** Time bonuses, seconds: first three at the finish and at intermediate sprints */
export const FINISH_BONUS_S = [10, 6, 4]
export const SPRINT_BONUS_S = [3, 2, 1]

/** Riders a line pays: points or bonus places, whichever goes deeper */
export function placesPaid(kind: 'sprint' | 'kom' | 'checkpoint' | 'finish', category?: ClimbCategory): number {
  if (kind === 'checkpoint') return 3
  if (kind === 'kom') return KOM_POINTS[category ?? '4'].length
  return kind === 'sprint' ? SPRINT_POINTS.length : FINISH_POINTS.length
}
