// The forest type under the route corridor (Copernicus LC100 2019, CC BY 4.0, worldwide): one ask
// through our backend (GET /forest-type, cached there 30 days) when the world opens. leafAt(x, z)
// answers in world metres; undefined until the answer lands and on any failure (the woods keep
// the region's mix). The answer is the same class grid as /crops (crops.ts decodes both).

import type { ForestSource } from '../../../packages/terrae-cycling'
import type { LocalProjection } from '@terrae/engine/routes'
import { corridorLine } from '@terrae/engine/landscape'
import { cropAt, cropsJob, type CropGrid, decodeGrid, type GridDecoder, leafTypeOf } from '@terrae/engine/environment'

export type { ForestSource } from '../../../packages/terrae-cycling'

export const FOREST_RES_M = 100
const TIMEOUT_MS = 90000

export function createForestSource(
  /** Our backend's API base (DataEndpoints.api) */
  api: string,
  points: ReadonlyArray<{ lng: number; lat: number; distance: number }>,
  proj: Pick<LocalProjection, 'toLngLat'>,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = (...a) => fetch(...a),
  decoder?: GridDecoder,
): ForestSource {
  let g: CropGrid | null = null
  const ready = (async () => {
    if (points.length < 2) return false
    const { encoded } = corridorLine(points)
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
    const stop = () => ctrl.abort()
    signal?.addEventListener('abort', stop)
    try {
      const res = await fetchImpl(`${api}/forest-type?${new URLSearchParams({ line: encoded, res: String(FOREST_RES_M) })}`, { signal: ctrl.signal, credentials: 'omit' })
      if (!res.ok) return false
      const j = cropsJob(await res.json())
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
    leafAt(x, z) {
      if (!g) return undefined
      const [lng, lat] = proj.toLngLat(x, z)
      return leafTypeOf(cropAt(g, lng, lat))
    },
  }
}
