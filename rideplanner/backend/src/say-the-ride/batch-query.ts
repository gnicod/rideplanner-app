import type { Coordinate } from '../shared/types'

/**
 * The query string of one loop candidate on brouter-batch (BatchRouterService and the spike
 * runner share it).
 *
 * Ferries off (`profile:allow_ferries=0`, a variable of the stock fastbike,
 * fastbike-lowtraffic and trekking profiles; mtb has none and ignores it): a loop via that
 * lands in the sea off a port snaps to a ferry line, and BRouter then searches until its 40 s
 * timeout or returns a 1,775 km route (Barcelona, measured 2026-10-02). With ferries off the
 * via snaps to the coast and the call takes about 2 s. No rider loop takes a ferry anyway
 */
export function batchRouteQuery(waypoints: readonly Coordinate[], profile: string): string {
  const lonlats = waypoints.map((wp) => `${wp.lng},${wp.lat}`).join('|')
  return `lonlats=${lonlats}&profile=${profile}&alternativeidx=0&format=geojson&profile:allow_ferries=0`
}
