import type { ElevationPoint } from '../types'
import { fitMapBounds } from './use-elevation-chart'

/**
 * "Zoom profile and map to this stretch" from outside the profile (the map's unpaved pill).
 * The profile listens (ElevationChart) and does both; with no profile mounted the map
 * frames the stretch alone
 */
export const STRETCH_ZOOM_EVENT = 'rideplanner:zoom-stretch'

export interface StretchZoom {
  startM: number
  endM: number
}

export function requestStretchZoom(startM: number, endM: number, elevationData: ElevationPoint[]) {
  const handled = !window.dispatchEvent(new CustomEvent<StretchZoom>(STRETCH_ZOOM_EVENT, { detail: { startM, endM }, cancelable: true }))
  if (handled) return
  const coords = elevationData
    .filter((p) => p.distance >= startM && p.distance <= endM)
    .map((p) => [p.lng, p.lat] as [number, number])
  if (coords.length > 1) fitMapBounds(coords, 80)
}
