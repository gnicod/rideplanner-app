import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import { useRouteStore } from '../store/route-store'
import {
  isDismissed,
  parseDismissed,
  parseSuggestKm,
  routeKeys,
  serializeSuggestKm,
  SPLIT_DISMISSED_KEY,
  SPLIT_SUGGEST_KEY,
  splitSuggestion,
  withDismissed,
  withoutDismissed,
} from '../lib/split-suggest'

interface Snapshot {
  thresholdKm: number | null
  dismissed: string[]
}

const listeners = new Set<() => void>()
let snapshot: Snapshot | null = null

function read(): Snapshot {
  try {
    return {
      thresholdKm: parseSuggestKm(localStorage.getItem(SPLIT_SUGGEST_KEY)),
      dismissed: parseDismissed(localStorage.getItem(SPLIT_DISMISSED_KEY)),
    }
  } catch {
    return { thresholdKm: parseSuggestKm(null), dismissed: [] }
  }
}

function getSnapshot(): Snapshot {
  if (!snapshot) snapshot = read()
  return snapshot
}

function write(next: Snapshot) {
  snapshot = next
  try {
    localStorage.setItem(SPLIT_SUGGEST_KEY, serializeSuggestKm(next.thresholdKm))
    localStorage.setItem(SPLIT_DISMISSED_KEY, JSON.stringify(next.dismissed))
  } catch {
    // Storage blocked: the choice holds for this page only
  }
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  // Another tab changed the setting
  const onStorage = (e: StorageEvent) => {
    if (e.key !== SPLIT_SUGGEST_KEY && e.key !== SPLIT_DISMISSED_KEY) return
    snapshot = read()
    listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

/**
 * The "Split into days?" suggestion for the route on the map: the rider's threshold (per
 * device, 100/150/200/250 km or never) and "Don't suggest for this route" (per saved route
 * or draft). `section` = the Days section shows for an unsplit route, `ask` = it asks
 */
export function useSplitSuggest(totalM: number) {
  const { thresholdKm, dismissed: list } = useSyncExternalStore(subscribe, getSnapshot)
  const savedRouteId = useRouteStore((s) => s.savedRouteId)
  const firstWaypointId = useRouteStore((s) => s.plannerWaypoints[0]?.id ?? null)
  const start = useRouteStore((s) => s.routeCoords[0] ?? null)
  const keys = useMemo(
    () => routeKeys({ savedRouteId, firstWaypointId, start, totalM }),
    [savedRouteId, firstWaypointId, start, totalM],
  )
  const dismissed = isDismissed(list, keys)
  const { section, ask } = splitSuggestion(totalM, thresholdKm, dismissed)

  // Dismissed as a draft, then saved: remember it under the route id too, so it stays
  // dismissed when the route is opened again from My routes
  useEffect(() => {
    if (!dismissed || !savedRouteId) return
    const current = getSnapshot()
    const next = withDismissed(current.dismissed, keys)
    if (next !== current.dismissed) write({ ...current, dismissed: next })
  }, [dismissed, savedRouteId, keys])

  const setThresholdKm = useCallback((km: number | null) => write({ ...getSnapshot(), thresholdKm: km }), [])
  const dismiss = useCallback(() => {
    const current = getSnapshot()
    write({ ...current, dismissed: withDismissed(current.dismissed, keys) })
  }, [keys])
  const undismiss = useCallback(() => {
    const current = getSnapshot()
    write({ ...current, dismissed: withoutDismissed(current.dismissed, keys) })
  }, [keys])

  return { thresholdKm, setThresholdKm, dismissed, dismiss, undismiss, section, ask }
}
