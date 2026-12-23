import { useCallback, useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { POICategoryKey } from '../types'
import { useRouteStore } from '../store/route-store'
import { useRouteCheckStore } from '../store/route-check-store'
import { showRefillLayers, useRefillPrefs } from '../store/refill-prefs-store'
import { SEARCHABLE_CATEGORIES } from '../config/constants'
import {
  computeRefillGapsAtEta,
  countWaterRefills,
  isWaterRefill,
  findRefillPasses,
  REFILL_CATEGORIES,
  REFILL_MAX_DISTANCE_M,
  refillGapThreshold,
  type ClosedRefill,
  type RefillGap,
  type RefillStop,
} from '../lib/refill-gaps'
import { usePoiSearch } from './use-poi-search'
import { cafeClosingGap, fitRefillPasses, refillPlan, refillPlanFromPasses } from '../lib/refill-export'
import { useArrivalHours } from './use-arrival-hours'
import { useMapPointerHeld } from './use-map-pointer-held'
import { useRouteCheck } from './use-route-check'
import { checkCardShowing } from './use-check-file'

/** Opening hours context of the ready state */
export interface RefillHours {
  /** Shops closed at the ETA inside a flagged gap or the longest stretch */
  closed: ClosedRefill[]
  /** Refills counted as open with unknown hours */
  unknownCount: number
  /** Where the rider can refill, with name, category and hours at the ETA (closed shops left out) */
  stops: RefillStop[]
  /** Every shop closed at the ETA, route order: the peek line names the one it skipped */
  skipped: ClosedRefill[]
  departure: Date
  /** No departure picked: the next 08:00 is assumed */
  isDefaultDeparture: boolean
}

/**
 * What a stale refill check waits for. Never a number: the old figure was for another line
 * - checking: the new line is on its way, or the automatic re-check will run (or is running)
 * - recheck: nothing will re-check by itself (the last search didn't cover every refill
 *   category, or the automatic try for this line was spent): the rider taps Re-check
 * - route-failed: the new line couldn't be routed; Retry routes again
 */
export type RefillStaleNext = 'checking' | 'recheck' | 'route-failed'

export type RefillStatus =
  | { status: 'none' } // no route
  | { status: 'unchecked' } // no POI search for this route yet, or one with a too small radius
  | { status: 'partial'; missing: POICategoryKey[] } // water, café or food not searched
  | ({
    status: 'ready'; gaps: RefillGap[]; longest: RefillGap; threshold: number
    /** Distinct water places within the refill radius (the gaps count cafés and shops only with Food stops on) */
    waterCount: number
    /** Food stops off: the café or shop (metres along the route) that would close the flagged longest stretch */
    cafeCloses: { at: number; cafe: boolean } | null
  } & RefillHours)
  // Route edited since the POI search (or being re-routed): no figure until the new check
  | { status: 'stale'; next: RefillStaleNext }

/** Quiet time after the last route edit before the refill check re-runs by itself */
export const REFILL_AUTO_DELAY_MS = 3000

const NO_GAPS: RefillGap[] = []

/**
 * Refill gaps for the current route and POIs, plus a `check` action that runs the POI
 * search with water, café and food forced on.
 *
 * After an edit the figures go (status `stale`): "Checking…" while the new line comes in and
 * the automatic re-check runs, a Re-check button when nothing will run by itself, Retry when
 * routing failed. The check state lives in route-check-store so every caller agrees.
 *
 * With `auto` (one mounted caller: the ride card), a checked route that goes stale after an
 * edit is re-checked by itself REFILL_AUTO_DELAY_MS after the last edit settles: not while
 * the route is re-routing or a pointer is held on the map (a drag), once per route shape (a
 * failure shows Retry and waits for the next edit or a tap). Rapid edits restart the wait,
 * so they cost one request; use-poi-search drops late answers
 */
export function useRefillGaps({ auto = false }: { auto?: boolean } = {}) {
  const elevationData = useRouteStore((s) => s.elevationData)
  const routeCoords = useRouteStore((s) => s.routeCoords)
  const pois = useRouteStore((s) => s.pois)
  const poiSearch = useRouteStore((s) => s.poiSearch)
  const isHotDay = useRouteStore((s) => s.isHotDay)
  const toggleHotDay = useRouteStore((s) => s.toggleHotDay)
  const { search, searching, retrying } = usePoiSearch()
  const triedFor = useRouteCheckStore((s) => s.refillTriedFor)
  const failedFor = useRouteCheckStore((s) => s.refillFailedFor)
  const checkingFor = useRouteCheckStore((s) => s.refillCheckingFor)
  const { check: routeCheck, retry: retryRoute } = useRouteCheck()
  const { etaAt, hoursAt, departure, isDefaultDeparture } = useArrivalHours()

  const coversRefills = !!poiSearch && REFILL_CATEGORIES.every((c) => poiSearch.categories.includes(c))
  const checking = searching || (checkingFor !== null && checkingFor === routeCoords)

  // Projection onto the route is the expensive part: keep it out of the hours memo so
  // a departure change or the parser loading only redoes the cheap gap split
  const passes = useMemo(
    () => (elevationData.length < 2 ? [] : findRefillPasses(elevationData, pois)),
    [elevationData, pois],
  )
  // The gaps count what the FIT carries: refillPlan's clustered water course points + the
  // rider's picked refills, and with Food stops on the spaced cafés and shops the FIT keeps
  const selectedPois = useRouteStore((s) => s.selectedPois)
  const foodStops = useRefillPrefs((s) => s.foodStops)
  const fitPasses = useMemo(() => {
    const selected = selectedPois ?? []
    const total = elevationData.length > 0 ? elevationData[elevationData.length - 1].distance : 0
    const plan = refillPlanFromPasses(passes, selected, { food: foodStops, threshold: refillGapThreshold(isHotDay), total })
    return fitRefillPasses(passes, plan, selected, { food: foodStops })
  }, [passes, selectedPois, foodStops, isHotDay, elevationData])

  const refill = useMemo<RefillStatus>(() => {
    if (elevationData.length < 2) return { status: 'none' }
    if (!poiSearch) return { status: 'unchecked' }
    // A search narrower than the refill radius can miss a fountain the rider would use
    if (poiSearch.radius !== undefined && poiSearch.radius < REFILL_MAX_DISTANCE_M) return { status: 'unchecked' }
    const missing = REFILL_CATEGORIES.filter((c) => !poiSearch.categories.includes(c))
    const edited = poiSearch.routeCoords !== routeCoords
    // A figure for the line on screen while a new line is coming (or failed to come) is a
    // figure for the old course: none either
    if (routeCheck !== 'fresh' && (edited || missing.length === 0)) {
      return { status: 'stale', next: routeCheck === 'failed' ? 'route-failed' : 'checking' }
    }
    if (edited) {
      const willRun = checking || (coversRefills && triedFor !== routeCoords)
      return { status: 'stale', next: willRun ? 'checking' : 'recheck' }
    }
    if (missing.length > 0) return { status: 'partial', missing }
    const threshold = refillGapThreshold(isHotDay)
    const total = elevationData[elevationData.length - 1].distance
    // Food stops on: every café or shop passed can be named closed, the FIT's or not; the gaps
    // count only what the FIT carries (fitPasses)
    const inFit = new Set(fitPasses)
    const passedBy = foodStops ? passes.filter((p) => inFit.has(p) || !isWaterRefill(p.poi)) : fitPasses
    const { gaps, longest, closed, unknownCount, stops, skipped } = computeRefillGapsAtEta(fitPasses, total, threshold, etaAt, hoursAt, passedBy)
    if (!longest) return { status: 'none' }
    // What the search found (the no-water note), not what the FIT keeps
    const waterCount = countWaterRefills(passes)
    // Food stops off: a café open when the rider passes that would close the flagged stretch
    // is named ("turn on Food stops to carry it"), never counted
    const cafeCloses = foodStops ? null : cafeClosingGap(passes, longest, threshold, (pass) => {
      const eta = etaAt(pass.distance)
      return !eta || hoursAt(pass.poi, eta).state !== 'closed'
    })
    return { status: 'ready', gaps, longest, threshold, waterCount, cafeCloses, closed, unknownCount, stops, skipped, departure, isDefaultDeparture }
  }, [elevationData, routeCoords, poiSearch, isHotDay, passes, fitPasses, foodStops, etaAt, hoursAt, departure, isDefaultDeparture, routeCheck, checking, coversRefills, triedFor])

  const { t } = useTranslation()
  const run = useCallback(async (isAuto: boolean) => {
    const { poiSearch: current, routeCoords: coords } = useRouteStore.getState()
    const { setRefill } = useRouteCheckStore.getState()
    // Keep categories the rider already searched (on this route, or on the route before an
    // edit for the automatic re-run) so their list isn't wiped
    const previous = current && (isAuto || current.routeCoords === coords)
      ? current.categories.filter((c) => SEARCHABLE_CATEGORIES.includes(c))
      : []
    const categories = [...new Set<POICategoryKey>([...REFILL_CATEGORIES, ...previous])]
    // Water pins, plus cafés and shops with "Food stops too". The automatic re-run leaves
    // the map layers as the rider set them
    const food = useRefillPrefs.getState().foodStops
    if (!isAuto) showRefillLayers(food)
    // One try per shape, a manual check included: a failure shows Retry, never a loop
    setRefill({ refillTriedFor: coords, refillCheckingFor: coords, refillFailedFor: null })
    // Never search narrower than the refill radius, nor narrower than the rider did
    // Quiet: the search's count is every place found (food included), not the water on the map
    const ok = await search(categories, Math.max(REFILL_MAX_DISTANCE_M, current?.radius ?? 0), { quiet: true })
    const state = useRouteStore.getState()
    const sameRoute = state.routeCoords === coords
    // The Route Check card shows the result itself: no toast over it
    if (ok && sameRoute && !isAuto && !state.poiSearch?.staleFrom && !checkCardShowing(coords)) {
      // The same source as the popover, the Refills list and Export: found, and kept for the FIT
      const plan = refillPlan(state.elevationData, state.pois, state.selectedPois ?? [], { food, threshold: refillGapThreshold(state.isHotDay) })
      if (plan.waterFound > 0) state.addToast(t('refill.foundWater', { count: plan.waterFound, kept: plan.waterKept }), 'success')
      else state.addToast(t(food ? 'refill.noWaterFoodOn' : 'refill.noWater'), 'info')
    }
    const after = useRouteCheckStore.getState()
    // A failed search on this same route is a problem state (Retry); a route that changed
    // meanwhile is not
    setRefill({
      refillCheckingFor: after.refillCheckingFor === coords ? null : after.refillCheckingFor,
      refillFailedFor: !ok && sameRoute ? coords : after.refillFailedFor,
    })
  }, [search, t])

  const check = useCallback(() => run(false), [run])

  // ── Automatic re-run after an edit
  const isRouting = useRouteStore((s) => s.isRouting)
  const pointerHeld = useMapPointerHeld(auto)
  const autoDue = auto && refill.status === 'stale' && refill.next === 'checking' && routeCheck === 'fresh'
    && coversRefills && !isRouting && !pointerHeld && !checking && triedFor !== routeCoords
  useEffect(() => {
    if (!autoDue) return
    const timer = setTimeout(() => { void run(true) }, REFILL_AUTO_DELAY_MS)
    return () => clearTimeout(timer)
  }, [autoDue, routeCoords, run])

  return {
    refill,
    gaps: refill.status === 'ready' ? refill.gaps : NO_GAPS,
    stale: refill.status === 'stale',
    isHotDay,
    toggleHotDay,
    check,
    checking,
    /** Route again after a failed routing call (the `route-failed` stale state) */
    retryRoute,
    /** The place search was busy: waiting to retry once by itself */
    retrying,
    /** The live search was down: the refills shown come from places fetched on this date */
    staleFrom: poiSearch?.staleFrom,
    /** The places come from our own map data, of this date */
    dataDate: poiSearch?.dataDate,
    /** The last check of this route failed (network, server): offer a retry */
    failed: failedFor !== null && failedFor === routeCoords && refill.status !== 'ready',
  }
}
