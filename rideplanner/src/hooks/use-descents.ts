import { useMemo } from 'react'
import type { DetectedClimb } from '../lib/climbs'
import { descentsAfterClimbs, descentsFor, medianGap, profileDensity, type Descent, type ProfileDensity } from '../lib/descents'
import { useRouteStore } from '../store/route-store'

const NONE: Descent[] = []
const NO_CLIMBS: DetectedClimb[] = []

/**
 * The route's descents (memoised per profile), each linked to one of `climbs` (the climb it
 * follows), and whether the profile is dense enough to carry them at all. Pass the climbs the
 * caller already has (useRouteClimbs): this hook doesn't look them up again
 */
export function useDescents(climbs: DetectedClimb[] = NO_CLIMBS): {
  density: ProfileDensity
  gapM: number
  descents: Descent[]
  afterClimb: Map<number, Descent>
} {
  const elevationData = useRouteStore((s) => s.elevationData)
  const density = useMemo(() => profileDensity(elevationData), [elevationData])
  const gapM = useMemo(() => Math.round(medianGap(elevationData)), [elevationData])
  const descents = useMemo(() => (density === 'ok' ? descentsFor(elevationData) : NONE), [density, elevationData])
  const afterClimb = useMemo(() => descentsAfterClimbs(climbs, descents), [climbs, descents])
  return { density, gapM, descents, afterClimb }
}
