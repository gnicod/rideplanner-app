import { create } from 'zustand'
import { useRouteStore } from './route-store'
import { lineChangedSince, type RaceLineChange, type RaceLineSeen } from '../lib/race-landing'
import type { RaceLandingData } from '../lib/race-landing-loader'

/**
 * The race landing (council 24, RL1): "Open in RidePlanner" on a race page lands on the ride
 * view framed on the finale. It belongs to the race line it opened (`coords`, the store's
 * routeCoords at the time, by identity), like a Route Check session: any edit or other route
 * ends it. Nothing is stored but the device's "seen" record per line (the changed-since note)
 */
export interface RaceLanding {
  id: number
  /** "il-lombardia-2026" */
  lineKey: string
  /** "il-lombardia" (the counters' slug) */
  slug: string
  /** The line's title, "Il Lombardia 2026" (the FIT name) */
  title: string
  coords: [number, number][]
  /** Loaded after the line is on the map; null until then (or when it failed: nothing shown) */
  data: RaceLandingData | null
  /** "Changed since {date}: the line": the device's last visit, when the line changed after it */
  changedSince: string | null
}

interface RaceLandingStore {
  landing: RaceLanding | null
  start: (l: Pick<RaceLanding, 'lineKey' | 'slug' | 'title' | 'coords'>) => number
  setData: (id: number, data: RaceLandingData, changedSince: string | null) => void
}

let nextId = 1

export const useRaceLandingStore = create<RaceLandingStore>((set) => ({
  landing: null,
  start: (l) => {
    const id = nextId++
    set({ landing: { ...l, id, data: null, changedSince: null } })
    return id
  },
  setData: (id, data, changedSince) => set((s) => (s.landing?.id === id ? { landing: { ...s.landing, data, changedSince } } : {})),
}))

/** The landing of the line on the map, or null (another line, an edit, none) */
export function useRaceLanding(): RaceLanding | null {
  const routeCoords = useRouteStore((s) => s.routeCoords)
  const landing = useRaceLandingStore((s) => s.landing)
  return landing && landing.coords === routeCoords ? landing : null
}

const SEEN_KEY = 'rideplanner:race-seen:v1'

function readSeen(): Record<string, RaceLineSeen> {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') as unknown
    return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, RaceLineSeen> : {}
  } catch {
    return {}
  }
}

/**
 * The changed-since date for this visit (from the device's last one), then this visit recorded
 * as seen. The note stays on screen for this landing; the next visit compares with today
 */
export function visitRaceLine(lineKey: string, changes: readonly RaceLineChange[], today: string): string | null {
  const all = readSeen()
  const prev = all[lineKey]
  const seen = prev && typeof prev.sha256 === 'string' && typeof prev.date === 'string' ? prev : null
  const since = lineChangedSince(changes, seen)
  const latest = changes[changes.length - 1]
  if (latest) {
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify({ ...all, [lineKey]: { sha256: latest.sha256, date: today } }))
    } catch {
      // Private mode or full storage: no note next time, nothing else changes
    }
  }
  return since
}
