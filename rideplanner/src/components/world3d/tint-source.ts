// Real ground colour along the ride (Sentinel-2 cloudless 2016 by EOX, CC BY 4.0): one ask for
// the route corridor when the world opens, through our backend (GET /world-tint, cached there
// 30 days; one batch of imagery tiles per route). tintAt(x, z) answers in world metres, null
// until the answer lands and on any failure. The scene shifts its open ground by it (sat-tint.ts).

import type { TintSource } from '../../../packages/terrae-cycling'
import type { LocalProjection } from '@terrae/engine/routes'
import { corridorLine } from '@terrae/engine/landscape'
import { tintAt, type TintGrid, decodeGrid, type GridDecoder } from '@terrae/engine/environment'

export type { TintSource } from '../../../packages/terrae-cycling'

/** Cell size asked, metres */
export const TINT_RES_M = 40
const TIMEOUT_MS = 60000

export function createTintSource(
  /** Our backend's API base (DataEndpoints.api) */
  api: string,
  points: ReadonlyArray<{ lng: number; lat: number; distance: number }>,
  proj: Pick<LocalProjection, 'toLngLat'>,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = (...a) => fetch(...a),
  /** Decode in the tiles worker (TileStore.decodeGrid); the main thread without it */
  decoder?: GridDecoder,
): TintSource {
  let g: TintGrid | null = null
  const ready = (async () => {
    if (points.length < 2) return false
    const { encoded } = corridorLine(points)
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
    const stop = () => ctrl.abort()
    signal?.addEventListener('abort', stop)
    try {
      const res = await fetchImpl(`${api}/world-tint?${new URLSearchParams({ line: encoded, res: String(TINT_RES_M) })}`, { signal: ctrl.signal, credentials: 'omit' })
      if (!res.ok) return false
      // Binary corridor rows (about 160 KB per 100 km, gzipped on the wire)
      const r = await decodeGrid({ kind: 'tint', buf: await res.arrayBuffer() }, decoder)
      g = r.kind === 'tint' ? r.grid : null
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
    tintAt(x, z) {
      if (!g) return null
      const [lng, lat] = proj.toLngLat(x, z)
      return tintAt(g, lng, lat)
    },
    grid: () => g,
  }
}
