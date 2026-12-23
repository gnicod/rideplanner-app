// Feature flags (process.md §6). Since 2026-10-06 (founder) every feature is on by default; a
// flag set to false here stays dark and is on for a tab opened with `?ff=<name>` (comma list),
// read once at boot. A rider can also switch a flag on per device in Settings > Beta features
// (lib/beta-features.ts, only the flags listed there). Remove a flag within 2 pushes of it going live.

import { readBetaOn } from '../lib/beta-features'

export const FLAGS = {
  /** RL2 "Make my version" on the race landing (council 24): the button waits for RL2 */
  racemine: true,
  /** Indoor step 1 (council indoor, 2026-10-03): fly the route in the generated 3D world, preview */
  world3d: true,
  /** Race mode (race-mode-plan.md R1): race AI riders on the route in the 3D world; needs world3d too */
  race: true,
  /** Show the upload action only when the server confirms the integration is enabled. */
  stravaupload: true,
  /** RidePlanner Ride, the standalone indoor and racing app at /ride/ (ride-app-plan.md A1): coming soon page without it */
  rideapp: true,
  /** Leave a planned route at a junction. Free rides always offer turns. */
  freeturns: false,
  /** Real roads use V2 by default. Keep a per-device fallback for planned rides. */
  worldv2: true,
  worldv1: false,
} as const

export type FlagName = keyof typeof FLAGS

const URL_FLAGS: ReadonlySet<string> = new Set(
  typeof window === 'undefined' ? [] : (new URLSearchParams(window.location.search).get('ff') ?? '').split(',').map((s) => s.trim()).filter(Boolean),
)

/** Switched on by the rider in Settings, read once at boot like the URL flags */
const BETA_ON: ReadonlySet<string> = new Set(readBetaOn())

export function flagOn(name: FlagName): boolean {
  return FLAGS[name] || flagRequested(name)
}

/** A rollout must not opt more riders into beta diagnostics. */
export function flagRequested(name: FlagName): boolean {
  return URL_FLAGS.has(name) || BETA_ON.has(name)
}

export function realRoadV2Enabled(scenic: boolean, freeRide: boolean): boolean {
  return !scenic && (freeRide || (flagOn('worldv2') && !flagOn('worldv1')))
}
