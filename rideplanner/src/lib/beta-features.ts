// Beta features a rider can try (founder request 2026-10-12): the flags that default to false in
// config/flags.ts and are meant for users. Switched on per device here (Garage settings in the
// Ride app); the list is read once at boot like the ?ff= flags, so a change needs a reload.
// Registry order is the order shown. Name and description live in the ride strings (betaName_*).
import type { FlagName } from '../config/flags'

export interface BetaFeature {
  name: FlagName
  /** Key of the user-facing name and one-line description in the ride strings */
  nameKey: string
  descriptionKey: string
}

export const BETA_FEATURES: readonly BetaFeature[] = [
  { name: 'freeturns', nameKey: 'rideApp.betaFreeTurnsName', descriptionKey: 'rideApp.betaFreeTurnsDescription' },
  { name: 'worldv1', nameKey: 'rideApp.betaWorldV1Name', descriptionKey: 'rideApp.betaWorldV1Description' },
]

export function toggleBetaName(on: readonly string[], name: string): string[] {
  return on.includes(name) ? on.filter((n) => n !== name) : [...on, name]
}

export const BETA_STORAGE_KEY = 'fp-beta-features'

/** localStorage, or null where touching it throws */
function storage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

/** The enabled names; corrupt or blocked storage reads as none */
export function readBetaOn(store: Pick<Storage, 'getItem'> | null = storage()): string[] {
  try {
    const raw = store?.getItem(BETA_STORAGE_KEY)
    if (!raw) return []
    const list: unknown = JSON.parse(raw)
    return Array.isArray(list) ? list.filter((n): n is string => typeof n === 'string') : []
  } catch {
    return []
  }
}

/** Saves the list; false when storage is blocked (the choice then lasts for nothing) */
export function writeBetaOn(names: readonly string[], store: Pick<Storage, 'setItem'> | null = storage()): boolean {
  try {
    if (!store) return false
    store.setItem(BETA_STORAGE_KEY, JSON.stringify(names))
    return true
  } catch {
    return false
  }
}
