import { useMemo } from 'react'
import { selectSurface, useRouteStore } from '../store/route-store'
import type { CrosswindSector } from '../lib/crosswind'
import { descentsFor, profileDensity } from '../lib/descents'
import { finalCardData } from '../lib/final-card'
import { useRouteClimbs } from './use-climb-names'

/**
 * The final-10 km card of the whole route: climbs from the shared climbsFor cache (named by
 * useRouteClimbs), descents only on a dense enough profile, the surface, and the crosswind
 * sectors the caller passes: null without a fresh forecast (useRideTimes' `withWind`), so the
 * card says "not loaded" rather than guess
 */
export function useFinalCard(crosswind: readonly CrosswindSector[] | null) {
  const elevationData = useRouteStore((s) => s.elevationData)
  const surface = useRouteStore(selectSurface)
  const { climbs, names } = useRouteClimbs(elevationData)
  const card = useMemo(
    () => finalCardData({
      data: elevationData,
      climbs,
      descents: profileDensity(elevationData) === 'ok' ? descentsFor(elevationData) : [],
      crosswind,
      surface,
      names,
    }),
    [elevationData, climbs, crosswind, surface, names],
  )
  return { card, names }
}
