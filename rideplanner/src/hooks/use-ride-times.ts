import { useCallback, useMemo } from 'react'
import { selectWindStale, useRouteStore } from '../store/route-store'
import { cumulativeTimesFor, defaultDeparture } from '../lib/ride-eta'
import { riderFrom, secondsAtDistance, windFeelAt, type WindFeel } from '../lib/ride-time'
import { crosswindExposure, sectorAt, type CrosswindSector } from '../lib/crosswind'
import { fetchWindForRoute } from '../services/wind'

/**
 * The rider's timeline along the route: seconds and clock time at any distance, from the
 * single ride-time model. Wind counts only while the wind layer is on with a forecast;
 * otherwise the estimate is in still air (`withWind` false, shown as "without wind").
 * A forecast fetched before the route was edited is stale and not used either.
 * Departure is the store's departureTime, or the next 08:00 when none is set. The effort
 * and position presets set the rider's power and drag, so every ETA surface moves together
 */
export function useRideTimes() {
  const elevationData = useRouteStore((s) => s.elevationData)
  const currentUser = useRouteStore((s) => s.currentUser)
  const departureTime = useRouteStore((s) => s.departureTime)
  const windData = useRouteStore((s) => s.windData)
  const isWindLayerEnabled = useRouteStore((s) => s.isWindLayerEnabled)
  const isWindStale = useRouteStore(selectWindStale)
  const effort = useRouteStore((s) => s.rideEffort)
  const position = useRouteStore((s) => s.ridePosition)

  // A forecast fetched for another profile (the route was edited) is not used: its samples
  // would be stretched over the new route. The rider refreshes it (`refreshWind`)
  const windOn = isWindLayerEnabled && !!windData && windData.length > 0
  const wind = windOn && !isWindStale ? windData : null
  const ftpWkg = currentUser?.ftpWkg
  const weightKg = currentUser?.weightKg
  const times = useMemo(
    () => (elevationData.length < 2 ? [] : cumulativeTimesFor(elevationData, riderFrom({ ftpWkg, weightKg }, { effort, position }), wind)),
    [elevationData, ftpWkg, weightKg, effort, position, wind],
  )

  // The default departure is fixed once, not recomputed on every render
  const departure = useMemo(() => departureTime ?? defaultDeparture(), [departureTime])

  const secondsAt = useCallback(
    (distance: number): number | null => secondsAtDistance(elevationData, times, distance),
    [elevationData, times],
  )

  const etaAt = useCallback((distance: number): Date | null => {
    const seconds = secondsAt(distance)
    return seconds === null ? null : new Date(departure.getTime() + seconds * 1000)
  }, [secondsAt, departure])

  const windFeel = useCallback(
    (distance: number): WindFeel | null => (wind ? windFeelAt(elevationData, wind, distance) : null),
    [elevationData, wind],
  )

  const crosswind = useMemo(
    () => (wind ? crosswindExposure(elevationData, wind) : null),
    [elevationData, wind],
  )

  /** The strong-crosswind sector at `distance`, with its echelon side, or null */
  const crosswindAt = useCallback(
    (distance: number): CrosswindSector | null => (crosswind ? sectorAt(crosswind.sectors, distance) : null),
    [crosswind],
  )

  return {
    departure,
    isDefaultDeparture: !departureTime,
    withWind: wind !== null,
    /** The layer is on with a forecast for an older version of the route */
    windStale: windOn && isWindStale,
    /** Km with a strong side wind, null without a (fresh) forecast */
    crosswindKm: crosswind ? crosswind.metres / 1000 : null,
    /** Crosswind stretches with the echelon side, empty without a (fresh) forecast */
    crosswindSectors: crosswind?.sectors ?? [],
    crosswindAt,
    effort,
    position,
    totalSeconds: times.length > 0 ? times[times.length - 1] : 0,
    secondsAt,
    etaAt,
    windFeel,
  }
}

// Latest wind refresh wins: quick chip taps must not let an older forecast land last
let windRequest = 0
let windTimer: number | null = null

/**
 * Set the departure, then keep the wind forecast in step with it: refetched (debounced)
 * while the layer is on, dropped while it's off so a stale forecast can't come back
 */
export function changeDeparture(departure: Date, onWindError: () => void) {
  const store = useRouteStore.getState()
  store.setDepartureTime(departure)
  if (!store.windData) return
  if (!store.isWindLayerEnabled) {
    store.setWindData(null)
    return
  }
  if (windTimer !== null) clearTimeout(windTimer)
  windTimer = window.setTimeout(() => {
    windTimer = null
    void fetchWind(departure, onWindError)
  }, 400)
}

/**
 * Refetch the forecast for the route as it is now, at the current departure. Used when
 * the route changed since the last fetch (the forecast is stale)
 */
export function refreshWind(onWindError: () => void) {
  if (windTimer !== null) {
    clearTimeout(windTimer)
    windTimer = null
  }
  const { departureTime } = useRouteStore.getState()
  return fetchWind(departureTime ?? defaultDeparture(), onWindError)
}

async function fetchWind(departure: Date, onWindError: () => void) {
  const request = ++windRequest
  const { elevationData, stages, currentUser, rideEffort, ridePosition, setWindData, setIsLoadingWind } = useRouteStore.getState()
  if (elevationData.length < 2) return
  setIsLoadingWind(true)
  try {
    const rider = riderFrom(currentUser, { effort: rideEffort, position: ridePosition })
    const data = await fetchWindForRoute(elevationData, departure, rider, stages)
    // Tagged with the profile and days it was fetched for: an edit meanwhile leaves it stale
    if (request === windRequest) setWindData(data, elevationData, stages)
  } catch {
    if (request === windRequest) onWindError()
  } finally {
    if (request === windRequest) setIsLoadingWind(false)
  }
}
