import { useEffect, useMemo, useState } from 'react'
import { colAtPoint, pointColsBbox, routeElevationNear, type ColSummary } from '../lib/cols'
import { colsInBbox } from '../services/cols'
import { useRouteStore } from '../store/route-store'

/**
 * The col a waypoint sits on (same tolerances as a climb's top), so the course list names
 * it "Col de la Forclaz" rather than the street Photon finds there. One /cols request per
 * grid cell, shared and cached for the session (services/cols); null while it loads, on a
 * failure, or when no col is that close
 */
export function useColAtPoint(lat: number, lng: number): ColSummary | null {
  const valid = Number.isFinite(lat) && Number.isFinite(lng)
  const key = valid ? pointColsBbox(lat, lng).join(',') : ''
  const [loaded, setLoaded] = useState<{ key: string; cols: readonly ColSummary[] } | null>(null)
  useEffect(() => {
    if (!key) return
    let cancelled = false
    const bbox = key.split(',').map(Number) as [number, number, number, number]
    colsInBbox(bbox)
      .then((cols) => { if (!cancelled) setLoaded({ key, cols }) })
      // No cols (offline, API down): the place name stays, nothing to tell the rider
      .catch(() => {})
    return () => { cancelled = true }
  }, [key])
  const elevationData = useRouteStore((s) => s.elevationData)
  return useMemo(() => {
    if (!valid || !loaded || loaded.key !== key || loaded.cols.length === 0) return null
    return colAtPoint(lat, lng, routeElevationNear(elevationData, lat, lng), loaded.cols)
  }, [valid, loaded, key, lat, lng, elevationData])
}
