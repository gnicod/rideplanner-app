// The crop under the route corridor (EUCROPMAP 2022, JRC, CC BY 4.0; EU-27 only): one ask through
// our backend (GET /crops, cached there 30 days) when the world opens. cropAt(x, z) answers in
// world metres and majorityCrop(ring) per OSM field; '' until the answer lands, outside the EU and
// on any failure (the fields keep today's look). The fields take it by month (crop-palette.ts).

import type { CropsSource } from '../../../packages/terrae-cycling'
import type { LocalProjection } from '@terrae/engine/routes'
import { corridorLine } from '@terrae/engine/landscape'
import { cropAt, cropsJob, majorityCrop, type CropGrid, decodeGrid, type GridDecoder } from '@terrae/engine/environment'

export type { CropsSource } from '../../../packages/terrae-cycling'

export const CROPS_RES_M = 30
const TIMEOUT_MS = 90000

export function createCropsSource(
  /** Our backend's API base (DataEndpoints.api) */
  api: string,
  points: ReadonlyArray<{ lng: number; lat: number; distance: number }>,
  proj: Pick<LocalProjection, 'toLngLat'>,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = (...a) => fetch(...a),
  /** Decode in the tiles worker (TileStore.decodeGrid); the main thread without it */
  decoder?: GridDecoder,
): CropsSource {
  let g: CropGrid | null = null
  const ready = (async () => {
    if (points.length < 2) return false
    const { encoded } = corridorLine(points)
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
    const stop = () => ctrl.abort()
    signal?.addEventListener('abort', stop)
    try {
      const res = await fetchImpl(`${api}/crops?${new URLSearchParams({ line: encoded, res: String(CROPS_RES_M) })}`, { signal: ctrl.signal, credentials: 'omit' })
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
    cropAt(x, z) {
      if (!g) return ''
      const [lng, lat] = proj.toLngLat(x, z)
      return cropAt(g, lng, lat)
    },
    majorityCrop(ring) {
      if (!g) return ''
      return majorityCrop(g, ring.map(([x, z]) => proj.toLngLat(x, z)))
    },
    grid: () => g,
  }
}
