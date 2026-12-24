// Phone ride sheet detents, shared by the sheet and the map fits (which keep the route
// above it). Pure: no React.

/** Peek: first row (stats + Export) and the priority line, 44 px each */
export const SHEET_PEEK = 92
/** Share of the visible height at the half and full detents */
export const SHEET_HALF = 0.48
export const SHEET_FULL = 0.92

export function sheetHeights(viewH: number) {
  return {
    peek: SHEET_PEEK,
    half: Math.max(SHEET_PEEK + 120, Math.round(viewH * SHEET_HALF)),
    full: Math.round(viewH * SHEET_FULL),
  }
}

/** Phones only: below this width the ride card is the bottom sheet */
export function isPhoneLayout(): boolean {
  return typeof window !== 'undefined' && !window.matchMedia('(min-width: 640px)').matches
}

/** Two touch rows and a compact, scrubbable elevation chart. */
export function routeSheetHalf(viewH: number) {
  return Math.round(Math.min(248, Math.max(184, viewH * 0.26)))
}
