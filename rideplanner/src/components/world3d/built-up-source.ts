// How built up the land is out to 15 km either side of the route, and how tall (World Settlement
// Footprint 3D, DLR, CC BY 4.0, worldwide): one ask through our backend (GET /built-up, cached
// there 30 days) when the world opens, for the distant cities (city-far-scene.ts). grid() is null
// until the answer lands and on any failure (no distant cities, the world as before).

import type { BuiltUpSource } from '../../../packages/terrae-cycling'
import { corridorLine, builtGridOf, type BuiltGrid } from '@terrae/engine/landscape'

export type { BuiltUpSource } from '../../../packages/terrae-cycling'

export const BUILT_RES_M = 150
const TIMEOUT_MS = 90000

export function createBuiltUpSource(
  /** Our backend's API base (DataEndpoints.api) */
  api: string,
  points: ReadonlyArray<{ lng: number; lat: number; distance: number }>,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = (...a) => fetch(...a),
): BuiltUpSource {
  let g: BuiltGrid | null = null
  const ready = (async () => {
    if (points.length < 2) return false
    const { encoded } = corridorLine(points)
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
    const stop = () => ctrl.abort()
    signal?.addEventListener('abort', stop)
    try {
      const res = await fetchImpl(`${api}/built-up?${new URLSearchParams({ line: encoded, res: String(BUILT_RES_M) })}`, { signal: ctrl.signal, credentials: 'omit' })
      if (!res.ok) return false
      g = builtGridOf(await res.json())
      return !!g
    } catch {
      return false
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', stop)
    }
  })()
  return { ready, grid: () => g }
}
