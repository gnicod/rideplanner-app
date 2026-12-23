import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { create } from 'zustand'
import { useRouteStore } from '../store/route-store'
import type { TeamPackRow } from '../store/team-pack-store'
import { riderFrom } from '../lib/ride-time'
import { isForecastStale } from '../lib/forecast'
import { settleLimited, stagePoints, stageWindow, type StageValue, type StageWindow } from '../lib/pack-forecast'
import { fetchStageForecast } from '../services/wind'
import { effectiveStart } from '../lib/team-pack'
import { useNow } from './use-forecast'

/** Stages fetched at the same time: 28 stages never fire 28 requests at once */
const CONCURRENCY = 4

/** The last forecast a stage got, for the start time it was fetched for */
interface StageEntry {
  start: number
  /** null: never fetched for this start (the first refresh failed) */
  values: StageValue[] | null
  fetchedAt: number | null
  /** The latest refresh failed: the values (if any) are the older ones, the stamp says so */
  failed: boolean
}

interface PackForecastStore {
  entries: Record<string, StageEntry>
  /** Rows being fetched right now */
  loading: string[]
  setEntry: (id: string, entry: StageEntry) => void
  setLoading: (ids: string[]) => void
}

// Kept for the session (a module store), not on the device: a forecast is only worth the
// minutes it's fresh, and Refresh is one tap
const usePackForecastStore = create<PackForecastStore>((set) => ({
  entries: {},
  loading: [],
  setEntry: (id, entry) => set((s) => ({ entries: { ...s.entries, [id]: entry } })),
  setLoading: (loading) => set({ loading }),
}))

export type StageForecastStatus = StageWindow | 'loading' | 'error' | 'ready' | 'idle'

export interface StageForecast {
  /**
   * none: no start time or over (nothing shown); closed: more than 7 days out; idle: not
   * fetched yet; loading; error: the refresh failed with nothing older to show; ready
   */
  status: StageForecastStatus
  values: StageValue[]
  fetchedAt: number | null
  /** Fetched more than 6 h ago, or the latest refresh failed: amber, never shown as fresh */
  stale: boolean
  failed: boolean
}

/**
 * Forecasts for every stage of the open pack at its start (typed on /team, else the file's): "Refresh forecasts"
 * makes one multi-point Open-Meteo call per stage within 7 days, and each stage keeps its
 * own fetch time. A failed stage keeps its older values and turns amber, with a toast
 */
export function usePackForecast(rows: readonly TeamPackRow[]) {
  const { t } = useTranslation()
  const entries = usePackForecastStore((s) => s.entries)
  const loading = usePackForecastStore((s) => s.loading)
  const now = useNow()

  const stageOf = useCallback((row: TeamPackRow): StageForecast => {
    const window = stageWindow(effectiveStart(row), now)
    const entry = entries[row.id]
    const own = entry && entry.start === effectiveStart(row) ? entry : null
    const base = { values: [] as StageValue[], fetchedAt: null, stale: false, failed: false }
    if (window !== 'open') return { ...base, status: window }
    if (loading.includes(row.id) && !own?.values) return { ...base, status: 'loading' }
    if (!own) return { ...base, status: 'idle' }
    if (!own.values) return { ...base, status: 'error', failed: true }
    const stale = own.failed || (own.fetchedAt !== null && isForecastStale(own.fetchedAt, now))
    return { status: 'ready', values: own.values, fetchedAt: own.fetchedAt, stale, failed: own.failed }
  }, [entries, loading, now])

  const refreshable = rows.filter((r) => stageWindow(effectiveStart(r), now) === 'open')
  const stages = rows.map(stageOf)
  const fetched = stages.filter((s) => s.status === 'ready')
  // The header's "Updated": the oldest stage fetch, so it never claims fresher data than a row has
  const updatedAt = fetched.length > 0 ? Math.min(...fetched.map((s) => s.fetchedAt ?? Infinity)) : null

  const refresh = useCallback(async () => {
    const store = usePackForecastStore.getState()
    if (store.loading.length > 0) return
    const at = Date.now()
    const open = rows.filter((r) => stageWindow(effectiveStart(r), at) === 'open')
    if (open.length === 0) return
    const { currentUser, rideEffort, ridePosition, addToast } = useRouteStore.getState()
    const rider = riderFrom(currentUser, { effort: rideEffort, position: ridePosition })
    store.setLoading(open.map((r) => r.id))
    const results = await settleLimited(open.map((row) => async () => {
      const start = effectiveStart(row) as number
      try {
        const values = await fetchStageForecast(stagePoints(row.data.elevationData, start, rider))
        usePackForecastStore.getState().setEntry(row.id, { start, values, fetchedAt: Date.now(), failed: false })
      } catch (err) {
        // Keep what the stage had for this start, flagged: the stamp stays on the older time
        const prev = usePackForecastStore.getState().entries[row.id]
        const kept = prev && prev.start === start ? prev : { start, values: null, fetchedAt: null }
        usePackForecastStore.getState().setEntry(row.id, { ...kept, failed: true })
        throw err
      }
    }), CONCURRENCY)
    usePackForecastStore.getState().setLoading([])
    const failed = results.filter((r) => r.status === 'rejected').length
    if (failed > 0) addToast(t('teamPack.forecastFailed', { count: failed }), 'error')
  }, [rows, t])

  return {
    stageOf,
    stages,
    refresh,
    refreshing: loading.length > 0,
    /** Stages within 7 days, with a start time: Refresh has something to fetch */
    canRefresh: refreshable.length > 0,
    updatedAt,
    /** Any stage stale or failed: "Updated" turns amber too */
    stale: stages.some((s) => s.stale || s.status === 'error'),
  }
}
