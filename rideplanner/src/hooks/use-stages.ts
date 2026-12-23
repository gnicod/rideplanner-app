import { useCallback, useMemo } from 'react'
import { selectRouteStats, useRouteStore } from '../store/route-store'
import { buildLegs, clampStages, legEtaAt, type StageLeg } from '../lib/stages'
import { useRideTimes } from './use-ride-times'

/**
 * The route's days: valid splits for the profile on screen (an undo or an edit can leave a
 * stored split past the end) and one leg per day with km, D+ and times. Times come from
 * useRideTimes, offset so each day starts at its own departure: day 1 at the rider's
 * departure, later days on the following dates at the same clock time unless overridden
 */
export function useStages() {
  const stored = useRouteStore((s) => s.stages)
  const elevationData = useRouteStore((s) => s.elevationData)
  const { distance: totalM } = useRouteStore(selectRouteStats)
  const { departure, secondsAt, withWind } = useRideTimes()

  const splits = useMemo(() => clampStages(stored, totalM), [stored, totalM])
  const legs = useMemo(
    () => buildLegs(elevationData, splits, departure, secondsAt),
    [elevationData, splits, departure, secondsAt],
  )

  /** Clock time at a route distance, on the day that contains it */
  const etaOnLeg = useCallback(
    (leg: StageLeg, routeM: number) => legEtaAt(leg, secondsAt, routeM),
    [secondsAt],
  )

  return { splits, legs, totalM, secondsAt, etaOnLeg, withWind }
}
