import { useSyncExternalStore } from 'react'

// The roadbook is a URL state (`?print=roadbook`), not store state: the browser Back
// button closes it, and a share link can open straight into it
// (`?s=<token>&print=roadbook`) so a team's riders print the same sheet.

export const ROADBOOK_PARAM = 'print'
export const ROADBOOK_VALUE = 'roadbook'
/** 1-based day of a multi-day route (`?print=roadbook&stage=2`); absent = the whole route */
export const ROADBOOK_STAGE_PARAM = 'stage'
/** `?print=roadbook&only=final10`: just the final-10 km card, printed on its own */
export const ROADBOOK_ONLY_PARAM = 'only'
export const FINAL_CARD_VALUE = 'final10'
const CHANGE_EVENT = 'roadbook-change'

function isOpen(): boolean {
  return new URLSearchParams(window.location.search).get(ROADBOOK_PARAM) === ROADBOOK_VALUE
}

function subscribe(onChange: () => void) {
  window.addEventListener('popstate', onChange)
  window.addEventListener(CHANGE_EVENT, onChange)
  return () => {
    window.removeEventListener('popstate', onChange)
    window.removeEventListener(CHANGE_EVENT, onChange)
  }
}

// Whether this tab pushed the roadbook entry, so closing can go Back instead of stacking
let pushed = false
if (typeof window !== 'undefined') {
  // The rider went Back by hand: the pushed entry is gone
  window.addEventListener('popstate', () => { if (!isOpen()) pushed = false })
}

function currentStage(): number | null {
  const n = Number(new URLSearchParams(window.location.search).get(ROADBOOK_STAGE_PARAM))
  return Number.isInteger(n) && n >= 1 ? n : null
}

/** `?print=roadbook&road=1`: a race line's road features page after the sheet (Export and share's toggle) */
export const ROADBOOK_ROAD_PARAM = 'road'

/**
 * Open the roadbook, for one day of a multi-day route when `stage` (1-based) is given. `road`:
 * with the race line's road features page (only Export and share sets it; others leave it off)
 */
export function openRoadbook(stage?: number, { road = false }: { road?: boolean } = {}) {
  if (isOpen()) {
    setRoadbookStage(stage ?? null)
    return
  }
  const url = new URL(window.location.href)
  url.searchParams.set(ROADBOOK_PARAM, ROADBOOK_VALUE)
  if (stage) url.searchParams.set(ROADBOOK_STAGE_PARAM, String(stage))
  else url.searchParams.delete(ROADBOOK_STAGE_PARAM)
  if (road) url.searchParams.set(ROADBOOK_ROAD_PARAM, '1')
  else url.searchParams.delete(ROADBOOK_ROAD_PARAM)
  window.history.pushState({ roadbook: true }, '', url)
  pushed = true
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

export function closeRoadbook() {
  if (!isOpen()) return
  if (pushed) {
    pushed = false
    window.history.back()
    return
  }
  // Opened from a link: drop the params in place
  const url = new URL(window.location.href)
  url.searchParams.delete(ROADBOOK_PARAM)
  url.searchParams.delete(ROADBOOK_STAGE_PARAM)
  url.searchParams.delete(ROADBOOK_ONLY_PARAM)
  url.searchParams.delete(ROADBOOK_ROAD_PARAM)
  window.history.replaceState({}, '', url)
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

/** Open the print view on the final-10 km card alone (the whole route's finish) */
export function openFinalCard() {
  const url = new URL(window.location.href)
  url.searchParams.set(ROADBOOK_PARAM, ROADBOOK_VALUE)
  url.searchParams.delete(ROADBOOK_STAGE_PARAM)
  url.searchParams.set(ROADBOOK_ONLY_PARAM, FINAL_CARD_VALUE)
  if (isOpen()) {
    window.history.replaceState(window.history.state, '', url)
  } else {
    window.history.pushState({ roadbook: true }, '', url)
    pushed = true
  }
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

function isFinalCardOnly(): boolean {
  return new URLSearchParams(window.location.search).get(ROADBOOK_ONLY_PARAM) === FINAL_CARD_VALUE
}

/** Whether the open print view is the final-10 km card alone */
export function useFinalCardOnly(): boolean {
  return useSyncExternalStore(subscribe, isFinalCardOnly, () => false)
}

/** Switch the open roadbook to a day (1-based) or the whole route (null), in place */
export function setRoadbookStage(stage: number | null) {
  const url = new URL(window.location.href)
  if (stage) url.searchParams.set(ROADBOOK_STAGE_PARAM, String(stage))
  else url.searchParams.delete(ROADBOOK_STAGE_PARAM)
  window.history.replaceState(window.history.state, '', url)
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

/** The roadbook's day from the URL (1-based), or null for the whole route */
export function useRoadbookStage(): number | null {
  return useSyncExternalStore(subscribe, currentStage, () => null)
}

function isRoadOn(): boolean {
  return new URLSearchParams(window.location.search).get(ROADBOOK_ROAD_PARAM) === '1'
}

/** Whether the open roadbook adds the race line's road features page */
export function useRoadbookRoad(): boolean {
  return useSyncExternalStore(subscribe, isRoadOn, () => false)
}

/** Whether the roadbook print view is open */
export function useRoadbookOpen(): boolean {
  return useSyncExternalStore(subscribe, isOpen, () => false)
}
