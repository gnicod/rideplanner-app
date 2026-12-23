// Phone map fits against the ride sheet. Pure: no React, no map.
//
// A fit asked for from the sheet (a climb picked on the profile or in the Climbs list, a
// stretch, a gap) runs while the sheet is still changing height: the climb strip opens and
// grows the half detent, a list pick drops the sheet from full to half. A fit framed for the
// old height leaves the col under the sheet (or squeezed into a thin band). So the map fit
// that just ran is framed again for the sheet's new height, once it settles.

/** The event MapArea fires when the sheet's height (--map-sheet-inset) changes */
export const SHEET_INSET_EVENT = 'rideplanner:sheet-inset'
/** A sheet height change this soon after a fit belongs to it: frame it again */
export const REFIT_WINDOW_MS = 1500
/** Below this change in bottom padding (px) the fit already holds */
export const REFIT_MIN_PX = 4

/**
 * Whether the fit that ran at `fitAt` with `usedBottom` px of bottom padding should run
 * again now that the sheet asks for `newBottom` px
 */
export function shouldRefit(fitAt: number | null, usedBottom: number, newBottom: number, now: number): boolean {
  if (fitAt === null || now < fitAt || now - fitAt > REFIT_WINDOW_MS) return false
  return Math.abs(newBottom - usedBottom) >= REFIT_MIN_PX
}
