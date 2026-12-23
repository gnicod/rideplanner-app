import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { selectWindStale, useRouteStore } from '../store/route-store'
import type { ElevationPoint } from '../types'
import { riderFrom } from '../lib/ride-time'
import { stageTimingKey } from '../lib/stages'
import {
  fetchedAtOf,
  forecastAt,
  forecastWindow,
  isForecastStale,
  type ForecastSample,
  type ForecastValue,
} from '../lib/forecast'
import { fetchWindForRoute, hasForecast } from '../services/wind'

/**
 * - `none`: no start time set, so nothing to show
 * - `closed`: the start is more than 7 days away ("Forecast opens 7 days before")
 * - `loading` / `error` / `ready`: the Open-Meteo samples for this route and start
 */
export type ForecastStatus = 'none' | 'closed' | 'loading' | 'error' | 'ready'

interface FetchState {
  key: string | null
  status: 'loading' | 'error' | 'ready'
  samples: ForecastSample[]
  /** Refreshed by hand for this key: its own fetch wins over the wind layer's older samples */
  ownFor: string | null
}

// One fetch for every consumer (roadbook, team pack): the latest route + start wins
let state: FetchState = { key: null, status: 'loading', samples: [], ownFor: null }
const listeners = new Set<() => void>()
let request = 0
let timer: number | null = null

function setState(next: FetchState) {
  state = next
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

const NO_SAMPLES: ForecastSample[] = []

const profileIds = new WeakMap<ElevationPoint[], number>()
let nextProfileId = 1
function profileId(data: ElevationPoint[]): number {
  let id = profileIds.get(data)
  if (id === undefined) {
    id = nextProfileId++
    profileIds.set(data, id)
  }
  return id
}

/**
 * Fetch the samples for this key, debounced: typing a start time must not fire a request per
 * keystroke. The same wind.ts call as the wind layer (10 samples), nothing more
 */
function ensureForecast(key: string, departure: Date, force = false) {
  if (state.key === key && !force) return
  setState({ key, status: 'loading', samples: [], ownFor: force ? key : state.ownFor })
  if (timer !== null) clearTimeout(timer)
  timer = window.setTimeout(() => {
    timer = null
    const id = ++request
    const { elevationData, stages, currentUser, rideEffort, ridePosition } = useRouteStore.getState()
    const rider = riderFrom(currentUser, { effort: rideEffort, position: ridePosition })
    fetchWindForRoute(elevationData, departure, rider, stages)
      .then((points) => {
        if (id !== request || state.key !== key) return
        setState({ ...state, status: 'ready', samples: points.map((p) => ({ distance: p.distance, hourly: p.forecast })) })
      })
      .catch(() => {
        if (id !== request || state.key !== key) return
        setState({ ...state, status: 'error', samples: [] })
      })
  }, 400)
}

/** The clock, ticking once a minute: the stamp turns amber on time with the page left open */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(id)
  }, [])
  return now
}

/**
 * The forecast (temperature, rain) at the rider's ETAs for the route on the map. Reuses the
 * wind layer's forecast when it is fresh for this route; otherwise makes that same fetch
 * once, only with a start time set and within 7 days of it
 */
export function useForecast() {
  const elevationData = useRouteStore((s) => s.elevationData)
  const stages = useRouteStore((s) => s.stages)
  const departureTime = useRouteStore((s) => s.departureTime)
  const windData = useRouteStore((s) => s.windData)
  const windStale = useRouteStore(selectWindStale)
  const now = useNow()
  const fetched = useSyncExternalStore(subscribe, () => state)

  const window7 = forecastWindow(departureTime, now)
  const hasRoute = elevationData.length >= 2
  // The wind layer's samples already carry the hourly series: no call at all then
  const key = hasRoute && departureTime ? `${profileId(elevationData)}|${stageTimingKey(stages)}|${departureTime.getTime()}` : null
  const refreshed = key !== null && fetched.ownFor === key
  const fromWind = useMemo<ForecastSample[] | null>(() => {
    if (refreshed || !windData || windStale || windData.length === 0 || !windData.every(hasForecast)) return null
    return windData.map((p) => ({ distance: p.distance, hourly: p.forecast }))
  }, [windData, windStale, refreshed])
  const needFetch = window7 === 'open' && hasRoute && !fromWind && key !== null

  useEffect(() => {
    if (needFetch && key && departureTime) ensureForecast(key, departureTime)
  }, [needFetch, key, departureTime])

  const status: ForecastStatus = !hasRoute || window7 === 'none'
    ? 'none'
    : window7 === 'closed'
      ? 'closed'
      : fromWind
        ? 'ready'
        : fetched.key === key ? fetched.status : 'loading'
  // Only a ready forecast has values: every other state leaves the cells blank
  const samples = status !== 'ready' ? NO_SAMPLES : fromWind ?? fetched.samples

  const fetchedAt = fetchedAtOf(samples)
  const at = useCallback(
    (routeM: number, eta: Date | null): ForecastValue | null => forecastAt(samples, routeM, eta),
    [samples],
  )

  const refresh = useCallback(() => {
    if (key && departureTime && window7 === 'open') ensureForecast(key, departureTime, true)
  }, [key, departureTime, window7])

  return {
    status,
    /** Fetch again for this route and start (the stamp's Refresh when it turned amber) */
    refresh,
    /** When the samples were fetched (the oldest of them), for "Forecast fetched 07:40" */
    fetchedAt,
    /** Fetched more than 6 h ago: the stamp turns amber */
    stale: fetchedAt !== null && isForecastStale(fetchedAt, now),
    /** The value at route metres `routeM` and that ETA, or null (blank cell) */
    at,
  }
}
