import { useCallback, useSyncExternalStore } from 'react'
import { CHANGELOG } from '../config/changelog'

/**
 * An unread "What's new" state on its own localStorage key: true until the rider has seen the
 * newest entry id. The planner (CHANGELOG, `whatsNewLastSeen`) and RidePlanner Ride
 * (ride/ride-changelog.ts, `rideWhatsNewLastSeen`) each make one, so their dots are independent
 */
export function createWhatsNew(storageKey: string, latestId: string | undefined) {
  // Fallback when storage is unavailable (private mode, quota): the dot clears for this session
  let memoryLastSeen: string | null = null
  const listeners = new Set<() => void>()

  const readLastSeen = (): string | null => {
    try {
      return localStorage.getItem(storageKey) ?? memoryLastSeen
    } catch {
      return memoryLastSeen
    }
  }

  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    const onStorage = (e: StorageEvent) => { if (e.key === storageKey) listener() }
    window.addEventListener('storage', onStorage)
    return () => {
      listeners.delete(listener)
      window.removeEventListener('storage', onStorage)
    }
  }

  const getSnapshot = () => !!latestId && readLastSeen() !== latestId

  const markSeen = () => {
    if (!latestId) return
    memoryLastSeen = latestId
    try {
      localStorage.setItem(storageKey, latestId)
    } catch {
      // Storage unavailable: memoryLastSeen keeps the dot cleared until reload
    }
    listeners.forEach((l) => l())
  }

  return function useUnread() {
    const hasUnread = useSyncExternalStore(subscribe, getSnapshot, () => false)
    return { hasUnread, markSeen: useCallback(markSeen, []) }
  }
}

// Shared unread state for every planner "What's new" indicator (sidebar button, mobile menu button)
export const useWhatsNew = createWhatsNew('whatsNewLastSeen', CHANGELOG[0]?.id)
