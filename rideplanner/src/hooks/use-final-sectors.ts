import { useMemo } from 'react'
import { selectSurface, useRouteStore } from '../store/route-store'
import { FINAL_SECTORS_MIN_ROUTE_M, finalClimbs, finalSectorPois, finalSectorRows, WINDOW_MAX_PREFIX, type SectorRow } from '../lib/final-sectors'
import type { ClimbName } from '../lib/cols'
import type { POI } from '../types'
import { useRouteClimbs } from './use-climb-names'

const NONE: POI[] = []
const NO_ROWS: SectorRow[] = []

/** The in-window steepest 500 m (a "Win500" point): km to go at its start, and its gradient ("12.7") */
export interface WindowMax {
  toGoKm: string
  grad: string
}

/** The climb the sectors are built on, for the toggle's "Last climb: ..., top at km 161, 8.3 km to go" */
export interface SectorClimb {
  /** 1-based, as "Climb N" on the profile */
  n: number
  name: ClimbName | undefined
  /** Km of its top from the start */
  topKm: number
  /** Km from its top to the finish, one decimal */
  toGoKm: string
}

/**
 * The final-20 km sector points of the route on the map, left out where `selected` or
 * `extra` (refills) already put a course point. `available` is false on routes too short
 * for the option (the export dialog hides the toggle then). `rows` is the screen list:
 * the same points with what their 15-byte names can't say, and cobbled stretches
 */
export function useFinalSectors(selected: POI[] | null | undefined, extra: POI[]) {
  const elevationData = useRouteStore((s) => s.elevationData)
  const surface = useRouteStore(selectSurface)
  const { climbs, names } = useRouteClimbs(elevationData)
  const total = elevationData.length > 0 ? elevationData[elevationData.length - 1].distance : 0
  const available = total >= FINAL_SECTORS_MIN_ROUTE_M
  const pois = useMemo(
    () => (available ? finalSectorPois(elevationData, climbs, [...(selected ?? []), ...extra], surface, names) : NONE),
    [available, elevationData, climbs, selected, extra, surface, names],
  )
  const final = useMemo(() => (available ? finalClimbs(elevationData, climbs) : null), [available, elevationData, climbs])
  const climb = useMemo((): SectorClimb | null => {
    const c = final ? final.major ?? final.rise : null
    if (!c) return null
    return {
      n: climbs.indexOf(c) + 1,
      name: names.get(c.peakIdx),
      topKm: Math.round(c.endDist / 1000),
      toGoKm: ((total - c.endDist) / 1000).toFixed(1),
    }
  }, [final, climbs, names, total])
  const majorName = final?.major ? names.get(final.major.peakIdx)?.name ?? null : null
  const rows = useMemo(
    () => (available ? finalSectorRows(elevationData, climbs, pois, surface, majorName) : NO_ROWS),
    [available, elevationData, climbs, pois, surface, majorName],
  )
  /** A "Win500" point is in: the toggle says it plainly, "Steepest 500 m at 9.3 km to go, 12.7%" */
  const windowMax = useMemo((): WindowMax | null => {
    const p = pois.find((q) => q.name.startsWith(WINDOW_MAX_PREFIX))
    if (!p) return null
    return { toGoKm: ((total - p.distanceAlongRoute) / 1000).toFixed(1), grad: p.name.slice(WINDOW_MAX_PREFIX.length).replace('%', '').trim() }
  }, [pois, total])
  return { available, pois, climb, windowMax, rows }
}
