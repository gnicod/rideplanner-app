import { useMemo } from 'react'
import { useRouteStore } from '../store/route-store'
import { useRefillPrefs } from '../store/refill-prefs-store'
import { refillPlan, type RefillPlan } from '../lib/refill-export'
import { refillGapThreshold } from '../lib/refill-gaps'

const NO_PLAN: RefillPlan = { points: [], waterFound: 0, waterKept: 0, foodFound: 0, foodKept: 0 }

/**
 * The refill course points and their counts for the line on screen, once the refill check
 * is ready for it (`ready`): the one source for the refill popover, the phone Refills list,
 * the Export row and the FIT summary. Food follows the "Food stops too" chip (spaced, the
 * café that closes a flagged water gap first: the hot day setting picks the threshold)
 */
export function useRefillPlan(ready: boolean): RefillPlan & { food: boolean } {
  const elevationData = useRouteStore((s) => s.elevationData)
  const pois = useRouteStore((s) => s.pois)
  const selectedPois = useRouteStore((s) => s.selectedPois)
  const food = useRefillPrefs((s) => s.foodStops)
  const isHotDay = useRouteStore((s) => s.isHotDay)
  return useMemo(
    () => ({ ...(ready ? refillPlan(elevationData, pois, selectedPois ?? [], { food, threshold: refillGapThreshold(isHotDay) }) : NO_PLAN), food }),
    [ready, elevationData, pois, selectedPois, food, isHotDay],
  )
}
