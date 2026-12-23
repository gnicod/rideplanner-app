import { useCallback, useEffect, useSyncExternalStore } from 'react'
import type { POI } from '../types'
import { useRouteStore } from '../store/route-store'
import { useRideTimes } from './use-ride-times'
import {
  evaluateHours,
  getOpeningHoursCtor,
  loadOpeningHours,
  needsOpeningHours,
  subscribeOpeningHours,
} from '../lib/opening-hours'
import { isAlwaysOpen, isRefillPoi, type HoursVerdict } from '../lib/refill-gaps'

export interface ArrivalHours extends HoursVerdict {
  eta: Date
}

/**
 * The rider's ETA along the route and whether cafés and shops are open then.
 * ETAs come from useRideTimes (wind included when the layer is on); departure is the
 * store's departureTime, or the next 08:00 when none is set.
 * The opening_hours parser is lazy-loaded the first time a POI carries hours
 */
export function useArrivalHours() {
  const { departure, isDefaultDeparture, etaAt } = useRideTimes()
  const pois = useRouteStore((s) => s.pois)
  const selectedPois = useRouteStore((s) => s.selectedPois)
  const Ctor = useSyncExternalStore(subscribeOpeningHours, getOpeningHoursCtor)

  const needsParser = needsOpeningHours(pois) || needsOpeningHours(selectedPois ?? [])
  useEffect(() => {
    if (needsParser) loadOpeningHours()
  }, [needsParser])

  const hoursAt = useCallback(
    (poi: POI, at: Date): HoursVerdict => (isAlwaysOpen(poi) ? { state: 'open' } : evaluateHours(Ctor, poi.openingHours, at)),
    [Ctor],
  )

  /** Hours at the ETA for a refill POI, null for other POIs or without a route */
  const arrivalFor = useCallback((poi: POI): ArrivalHours | null => {
    if (!isRefillPoi(poi)) return null
    const eta = etaAt(poi.distanceAlongRoute)
    if (!eta) return null
    return { eta, ...hoursAt(poi, eta) }
  }, [etaAt, hoursAt])

  return {
    departure,
    isDefaultDeparture,
    etaAt,
    hoursAt,
    arrivalFor,
  }
}
