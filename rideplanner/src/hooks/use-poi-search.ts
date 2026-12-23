import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { POICategoryKey } from '../types'
import { useRouteStore } from '../store/route-store'
import { ApiError, apiClient } from '../services/api-client'
import { thinCoordinates } from '../lib/geo'
import { useAuth } from './use-auth'
import { withRiderDetail } from '../lib/error-text'

/** Keep one point every ~20 m when sending an unsaved route: bounds the payload on long rides */
const SEARCH_COORD_SPACING_M = 20

/** Pause before the one automatic retry after a "place search busy" (502) answer */
export const POI_RETRY_DELAY_MS = 20_000

const isProviderUnavailable = (err: unknown) => err instanceof ApiError && err.code === 'POI_PROVIDER_UNAVAILABLE'

// Sequence guard shared by every search (POI panel, refill check, automatic re-run): only
// the latest search may write its answer, an older one arriving late is dropped
let latestSearchId = 0

export interface PoiSearchOptions {
  /** Automatic re-run: no success toast, the refreshed figures are the feedback (errors still toast) */
  quiet?: boolean
}

/**
 * Waits `ms`, resolving true, or false as soon as the route changes: a retry for the
 * old route would be wasted
 */
function waitUnlessRouteChanges(routeCoords: [number, number][], ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => { unsubscribe(); resolve(true) }, ms)
    const unsubscribe = useRouteStore.subscribe((s) => {
      if (s.routeCoords === routeCoords) return
      clearTimeout(timer)
      unsubscribe()
      resolve(false)
    })
  })
}

/**
 * POI search along the current route. Uses the saved route when it is unchanged,
 * otherwise sends the route geometry so unsaved routes can be searched too.
 * Works logged out: anonymous riders always send the geometry (the backend limits
 * searches per client, a 429 gets its own plain message).
 *
 * When the place search is busy (502), retries once by itself after ~20 s (`retrying`),
 * then gives up so the caller can offer Retry. A result served from an older cache
 * while Overpass is down is kept, with its date (`poiSearch.staleFrom`). Places from our own
 * OSM import keep the date of that map data (`poiSearch.dataDate`)
 */
export function usePoiSearch() {
  const { isAuthenticated } = useAuth()
  const { t, i18n } = useTranslation()
  const [searching, setSearching] = useState(false)
  const [retrying, setRetrying] = useState(false)

  const search = useCallback(async (categories: POICategoryKey[], radius = 500, options: PoiSearchOptions = {}): Promise<boolean> => {
    const { routeCoords, savedRouteId, isRouteModified, addToast } = useRouteStore.getState()
    if (routeCoords.length < 2) { addToast(t('search.errorNoRoute'), 'error'); return false }
    const id = ++latestSearchId
    // The route changed meanwhile (the answer is for the old one), or a newer search started
    const superseded = () => id !== latestSearchId || useRouteStore.getState().routeCoords !== routeCoords

    const target = isAuthenticated && savedRouteId && !isRouteModified
      ? { routeId: savedRouteId }
      : { coordinates: thinCoordinates(routeCoords, SEARCH_COORD_SPACING_M) }

    setSearching(true)
    try {
      let result
      try {
        result = await apiClient.searchPois(target, categories, radius)
      } catch (err) {
        if (!isProviderUnavailable(err) || superseded()) throw err
        // Busy public servers usually recover within a minute: try once more by ourselves
        addToast(t('search.retrying'), 'info')
        setRetrying(true)
        const sameRoute = await waitUnlessRouteChanges(routeCoords, POI_RETRY_DELAY_MS)
        setRetrying(false)
        if (!sameRoute || superseded()) return false
        result = await apiClient.searchPois(target, categories, radius)
      }
      // The route changed while the request was in flight (these POIs are for the old one),
      // or a newer search started: only the latest answer is written
      if (superseded()) return false
      const staleFrom = result.stale && result.fetchedAt ? result.fetchedAt : undefined
      const dataDate = result.source === 'local' && result.dataDate ? result.dataDate : undefined
      useRouteStore.getState().setPoiSearchResult(result.pois, categories, radius, { staleFrom, dataDate })
      if (staleFrom) {
        addToast(t('search.foundStale', { count: result.pois.length, date: formatStaleDate(staleFrom, i18n.language) }), 'info')
      } else if (!options.quiet) {
        addToast(result.cached ? t('search.foundCached', { count: result.pois.length }) : t('search.found', { count: result.pois.length }), 'success')
      }
      return true
    } catch (err) {
      // A newer search or a route edit made this one moot: no toast for an answer nobody waits for
      if (superseded()) return false
      // Every Overpass mirror failed (502), twice: say so plainly, the caller offers a retry
      const message = isProviderUnavailable(err)
        ? t('search.errorUnavailable')
        : err instanceof ApiError && err.status === 429
          ? t('search.errorTooMany')
          : withRiderDetail(t('search.error'), err)
      addToast(message, 'error')
      return false
    } finally {
      setRetrying(false)
      setSearching(false)
    }
  }, [isAuthenticated, t, i18n])

  return { search, searching, retrying }
}

/** "12 Sep" style date of a stale result, in the rider's language */
export function formatStaleDate(iso: string, language?: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  try {
    return date.toLocaleDateString(language, { day: 'numeric', month: 'short' })
  } catch {
    return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
  }
}
