// The phone ride sheet while the rider is still drawing the plan. Pure: no React, no store.
// While the plan is short or a point just moved, the sheet stays at its peek height, so the
// route stays in view and the next tap lands on the map, not on the sheet.

/** A plan with fewer points than this is still being drawn */
export const PLAN_MIN_POINTS = 3
/** How long after a point is added or dragged the sheet keeps out of the way */
export const PLAN_HOLD_MS = 10_000

/**
 * Whether the sheet should sit at peek. `points` is the plan's point count: 0 is a route
 * with no points to edit (a file, an opened route), so nothing is being drawn.
 * `editedAt` is the time of the rider's last add or drag on the map (ms), null for none
 */
export function holdsPeek(points: number, editedAt: number | null, now: number): boolean {
  if (points > 0 && points < PLAN_MIN_POINTS) return true
  return editedAt !== null && now - editedAt >= 0 && now - editedAt < PLAN_HOLD_MS
}
