// The ride app's switch gates (E8e), light: no engine imports, so a screen that only asks a gate (the Garage) does not pull the
// switch parser and the engine modules it reads into its chunk. ride-debug.ts builds the full EngineDebug on top of these.

export const DEV_FLAG = 'rideplanner:w3ddev'
/** A Vite dev build (the one build-env read of the switches) */
export const BUILD_DEV = !!import.meta.env.DEV

/** The dev hooks gate: a dev build, ?w3ddev in the URL, or the storage flag `rideplanner:w3ddev` = 1 (the review tool sets it) */
export function devHookEnabled(): boolean {
  if (typeof window === 'undefined') return false
  if (BUILD_DEV) return true
  try {
    return new URLSearchParams(window.location.search).has('w3ddev') || window.localStorage.getItem(DEV_FLAG) === '1'
  } catch {
    return false
  }
}

/** ?w3dnight=off under the dev look gate (a dev build or ?w3ddev): the page's EngineDebug.nightOff, without the parser */
export function pageNightOff(): boolean {
  if (typeof window === 'undefined') return false
  const q = new URLSearchParams(window.location.search)
  return q.get('w3dnight') === 'off' && (BUILD_DEV || q.has('w3ddev'))
}
