import { useRouteStore } from '../store/route-store'
import { riderFrom } from '../lib/ride-time'
import { useArrivalHours } from './use-arrival-hours'
import { useRideTimes } from './use-ride-times'

/**
 * The roadbook's only access to ride timing: ETA along the route, the departure, and
 * shop hours at a given time. ETAs come from the single ride-time model (useRideTimes),
 * so the roadbook, the profile readout and the shop hours show the same times: short
 * stops included, wind only while the wind layer is on with a forecast, and the rider's
 * effort and position preset
 */
export function useRoadbookEta() {
  const { etaAt, departure, isDefaultDeparture, withWind, windStale, effort, position, crosswindSectors } = useRideTimes()
  const { hoursAt } = useArrivalHours()
  const currentUser = useRouteStore((s) => s.currentUser)
  // Same rider as the model, so the footer states what the times were computed for
  const rider = riderFrom(currentUser, { effort, position })
  return {
    etaAt,
    hoursAt,
    departure,
    isDefaultDeparture,
    withWind,
    /** The wind layer is on with a forecast for an older version of the route */
    windStale,
    ftpWkg: rider.ftpWkg,
    weightKg: rider.weightKg,
    effort,
    position,
    /** Strong-crosswind stretches with the echelon side (route km), empty without a fresh forecast */
    crosswindSectors,
  }
}
