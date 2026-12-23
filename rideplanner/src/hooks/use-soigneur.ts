import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { selectWindStale, useRouteStore } from '../store/route-store'
import { riderFrom, rideTimes, secondsAtDistance } from '../lib/ride-time'
import {
  DEFAULT_MARGIN_MIN,
  dayStartAt,
  parseMargin,
  parseShift,
  soigneurWindow,
  todayAt,
  type SoigneurParams,
  type SoigneurWindow,
} from '../lib/soigneur'
import type { SecondsAt } from '../lib/stages'
import { useStages } from './use-stages'

// The soigneur margin is one number for every feed point, kept on this device. A shared
// link can carry the owner's margin (`&m=`): the viewer then sees it read only, for this
// visit, without touching their own saved margin. The race shift (running late or early) is
// this device's alone: never in a link, and a read-only viewer (the soigneur in the car) may
// set it, since it's the one input that changes on race day

const MARGIN_KEY = 'rideplanner:soigneurMargin'
const SHIFT_KEY = 'rideplanner:soigneurShift'

function readShift(): number {
  try {
    return parseShift(localStorage.getItem(SHIFT_KEY)) ?? 0
  } catch {
    return 0
  }
}

function readMargin(): number {
  try {
    return parseMargin(localStorage.getItem(MARGIN_KEY)) ?? DEFAULT_MARGIN_MIN
  } catch {
    return DEFAULT_MARGIN_MIN
  }
}

interface MarginState {
  margin: number
  /** Opened from someone else's link with the owner's times: the window's inputs are text */
  readOnly: boolean
  /** Race late (+) or early (−), minutes: moves every window on this device */
  shift: number
}

let state: MarginState = { margin: readMargin(), readOnly: false, shift: readShift() }
const listeners = new Set<() => void>()

function emit(next: MarginState) {
  state = next
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function setSoigneurMargin(value: number) {
  const margin = parseMargin(value)
  if (margin === null || state.readOnly) return
  try { localStorage.setItem(MARGIN_KEY, String(margin)) } catch { /* private mode: this visit only */ }
  emit({ ...state, margin })
}

export function setSoigneurShift(value: number) {
  const shift = parseShift(value)
  if (shift === null) return
  try {
    if (shift === 0) localStorage.removeItem(SHIFT_KEY)
    else localStorage.setItem(SHIFT_KEY, String(shift))
  } catch { /* private mode: this visit only */ }
  emit({ ...state, shift })
}

export function useSoigneurMargin(): MarginState {
  return useSyncExternalStore(subscribe, () => state)
}

/**
 * A share link opened with the owner's `t`, `e` and `m`: start today at that clock time,
 * the owner's effort for this visit (not saved as the viewer's preset) and their margin.
 * Read only unless the viewer owns the route
 */
export function applySharedSoigneur(params: Partial<SoigneurParams>, isOwner: boolean) {
  if (!params.clock && !params.effort && params.margin === undefined) return
  const store = useRouteStore.getState()
  if (params.clock) store.setDepartureTime(todayAt(params.clock))
  if (params.effort) useRouteStore.setState({ rideEffort: params.effort })
  emit({ ...state, margin: params.margin ?? state.margin, readOnly: !isOwner && !!params.clock })
}

/**
 * The soigneur window at a route distance: Race (still air, and with the forecast wind
 * while the layer is on) for the early edge, Endurance for the late one, from the note's
 * day departure. Null until a start time is set: an assumed 08:00 is no basis for a car
 */
export function useSoigneurWindows() {
  const elevationData = useRouteStore((s) => s.elevationData)
  const currentUser = useRouteStore((s) => s.currentUser)
  const departureTime = useRouteStore((s) => s.departureTime)
  const position = useRouteStore((s) => s.ridePosition)
  const windData = useRouteStore((s) => s.windData)
  const isWindLayerEnabled = useRouteStore((s) => s.isWindLayerEnabled)
  const isWindStale = useRouteStore(selectWindStale)
  const { splits } = useStages()
  const { margin, readOnly, shift } = useSoigneurMargin()

  // Same wind rule as useRideTimes: only a fresh forecast, only while the layer is on
  const wind = isWindLayerEnabled && !isWindStale && windData && windData.length > 0 ? windData : null
  const ftpWkg = currentUser?.ftpWkg
  const weightKg = currentUser?.weightKg

  // Not through the ride-eta cache: it holds one rider, and swapping it here would make
  // every other ETA surface recompute. Two to four passes of the model, only while open
  const paces = useMemo(() => {
    if (elevationData.length < 2) return null
    const user = { ftpWkg, weightKg }
    const at = (times: number[]): SecondsAt => (m) => secondsAtDistance(elevationData, times, m)
    const race = riderFrom(user, { effort: 'race', position })
    const endurance = riderFrom(user, { effort: 'endurance', position })
    const early = [at(rideTimes(elevationData, race))]
    const late = [at(rideTimes(elevationData, endurance))]
    if (wind) {
      early.push(at(rideTimes(elevationData, race, wind)))
      late.push(at(rideTimes(elevationData, endurance, wind)))
    }
    return { early, late }
  }, [elevationData, ftpWkg, weightKg, position, wind])

  const windowAt = useCallback((routeM: number): SoigneurWindow | null => {
    if (!paces || !departureTime) return null
    const day = dayStartAt(splits, departureTime, routeM)
    return soigneurWindow({ ...paces, ...day, routeM, marginMin: margin, shiftMin: shift })
  }, [paces, departureTime, splits, margin, shift])

  /** The start of the day containing `routeM` (the trip's departure on day 1) */
  const startAt = useCallback(
    (routeM: number): Date | null => (departureTime ? dayStartAt(splits, departureTime, routeM).departure : null),
    [departureTime, splits],
  )

  return { windowAt, startAt, hasStart: !!departureTime, margin, readOnly, shift, withWind: !!wind }
}
