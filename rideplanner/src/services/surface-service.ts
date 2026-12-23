import type { ElevationPoint, SurfaceSegment, SurfaceType } from '../types'
import { apiClient } from './api-client'
import { segmentsFromSamples } from '../lib/surface'

const SAMPLE_INTERVAL_METERS = 250
/** The backend's cap per request (QuerySurfaceDto) */
const POINTS_PER_REQUEST = 500
/** Longest route we sample (2000 points = 500 km). Longer ones get no fallback band */
const MAX_SAMPLES = 2000

/**
 * Surface along a route without BRouter way tags (a file, a saved or shared route, OSRM,
 * Valhalla), read from our vector tiles: one point every 250 m, sent in batches of 500.
 * Each sample stands for the 250 m around it, so short stretches can be missed; BRouter
 * routes use the exact way tags instead
 */
export async function fetchSurfaceForRoute(elevationData: ElevationPoint[], signal?: AbortSignal): Promise<SurfaceSegment[]> {
  if (elevationData.length < 2) return []
  const totalDistance = elevationData[elevationData.length - 1].distance
  if (totalDistance / SAMPLE_INTERVAL_METERS > MAX_SAMPLES) return []

  // One pass over the profile: the samples are in order, so the segment index only moves forward
  const samplePoints: Array<{ distance: number; lng: number; lat: number }> = []
  let idx = 0
  for (let d = SAMPLE_INTERVAL_METERS / 2; d < totalDistance; d += SAMPLE_INTERVAL_METERS) {
    while (idx < elevationData.length - 2 && elevationData[idx + 1].distance < d) idx++
    const a = elevationData[idx]
    const b = elevationData[idx + 1]
    const span = b.distance - a.distance
    const t = span > 0 ? Math.min(1, Math.max(0, (d - a.distance) / span)) : 0
    samplePoints.push({ distance: d, lng: a.lng + (b.lng - a.lng) * t, lat: a.lat + (b.lat - a.lat) * t })
  }
  if (samplePoints.length === 0) {
    const mid = elevationData[Math.floor(elevationData.length / 2)]
    samplePoints.push({ distance: totalDistance / 2, lng: mid.lng, lat: mid.lat })
  }

  const samples: Array<{ distance: number; surface: SurfaceType; info?: string }> = []
  for (let i = 0; i < samplePoints.length; i += POINTS_PER_REQUEST) {
    const chunk = samplePoints.slice(i, i + POINTS_PER_REQUEST)
    const results = await apiClient.querySurface(chunk, signal)
    chunk.forEach((pt, j) => {
      samples.push({ distance: pt.distance, surface: results[j]?.surface ?? 'unknown', info: results[j]?.info })
    })
  }

  return segmentsFromSamples(samples, totalDistance)
}
