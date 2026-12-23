import { useEffect, useState, useSyncExternalStore } from 'react'
import { currentOwner, subscribeOwner } from '../../lib/access'
import { historyWatts, readRating, syncRating } from '../../lib/race/rating'

export function useRaceHistory(enabled: boolean) {
  const owner = useSyncExternalStore(subscribeOwner, currentOwner)
  const [history, setHistory] = useState<{ owner: string; watts: number | null }>()
  useEffect(() => {
    if (!enabled) return
    const sync = () => { void syncRating(owner) }
    sync()
    window.addEventListener('online', sync)
    return () => window.removeEventListener('online', sync)
  }, [enabled, owner])
  useEffect(() => {
    if (!enabled || readRating()) return
    let cancelled = false
    void historyWatts(owner).then(watts => {
      if (!cancelled) setHistory({ owner, watts })
    }).catch(() => { /* An empty history uses opening calibration. */ })
    return () => { cancelled = true }
  }, [enabled, owner])
  return history?.owner === owner ? history.watts : null
}
