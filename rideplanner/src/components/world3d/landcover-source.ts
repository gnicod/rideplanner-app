// ESA WorldCover classes along the ride (CC BY 4.0): one ask for the whole route corridor when
// the world opens, through our backend (GET /landcover, cached there 30 days; the route never
// goes to a third party from the rider's browser). landcoverAt(x, z) answers in world metres
// for the chunk builder: 0 until the answer lands, and on any failure (never invented ground).
// Not wired into the scene yet.

import type { LandcoverSource } from '../../../packages/terrae-cycling'
import type { LocalProjection } from '@terrae/engine/routes'
import { corridorLine } from '@terrae/engine/landscape'
import { landcoverClassAt, landcoverJob, type LandcoverGrid, decodeGrid, type GridDecoder } from '@terrae/engine/environment'

export type { LandcoverSource } from '../../../packages/terrae-cycling'

/** Cell size asked, metres */
export const LANDCOVER_RES_M = 40
/** The backend reads a few COG tiles from AWS: it may take a while on a cold cache */
const TIMEOUT_MS = 60000

/** Asks the backend once for the ride's corridor */
export function createLandcoverSource(
  /** Our backend's API base (DataEndpoints.api) */
  api: string,
  points: ReadonlyArray<{ lng: number; lat: number; distance: number }>,
  proj: Pick<LocalProjection, 'toLngLat'>,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = (...a) => fetch(...a),
  /** Decode in the tiles worker (TileStore.decodeGrid); the main thread without it */
  decoder?: GridDecoder,
): LandcoverSource {
  let g: LandcoverGrid | null = null
  const ready = (async () => {
    if (points.length < 2) return false
    const { encoded } = corridorLine(points)
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
    const stop = () => ctrl.abort()
    signal?.addEventListener('abort', stop)
    try {
      const res = await fetchImpl(`${api}/landcover?${new URLSearchParams({ line: encoded, res: String(LANDCOVER_RES_M) })}`, { signal: ctrl.signal, credentials: 'omit' })
      if (!res.ok) return false
      const j = landcoverJob(await res.json())
      if (!j) return false
      const r = await decodeGrid(j.job, decoder)
      g = r.kind === 'class' ? { ...j.meta, rows: r.rows } : null
      return !!g
    } catch {
      return false
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', stop)
    }
  })()
  return {
    ready,
    landcoverAt(x, z) {
      if (!g) return 0
      const [lng, lat] = proj.toLngLat(x, z)
      return landcoverClassAt(g, lng, lat)
    },
    grid: () => g,
  }
}
