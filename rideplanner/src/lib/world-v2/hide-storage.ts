// The hide list's page side (BB1, E8e): the stored list `fp-w3d-hide`, its change event, and the start list (?w3dhide pins it
// for the render tool). The ride app's settings write it; the engine only sees a HideSource (ride-debug.ts rideHideSource).
import { HIDE_EVENT, HIDE_STORAGE_KEY, formatHide, parseHide, type HideChip } from '@terrae/engine/network'

function storage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function readHide(store: Pick<Storage, 'getItem'> | null = storage()): HideChip[] {
  try {
    return parseHide(store?.getItem(HIDE_STORAGE_KEY))
  } catch {
    return []
  }
}

export function writeHide(list: readonly string[], store: Pick<Storage, 'setItem' | 'removeItem'> | null = storage()): boolean {
  try {
    if (!store) return false
    const v = formatHide(list)
    if (v) store.setItem(HIDE_STORAGE_KEY, v)
    else store.removeItem(HIDE_STORAGE_KEY)
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(HIDE_EVENT))
    return true
  } catch {
    return false
  }
}

/** The list a world starts with: the URL param when present (the render tool), else the saved one */
export function startHide(search: string, store: Pick<Storage, 'getItem'> | null = storage()): HideChip[] {
  const q = new URLSearchParams(search).get('w3dhide')
  return q !== null ? parseHide(q) : readHide(store)
}
