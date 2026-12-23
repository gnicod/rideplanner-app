import { apiClient } from './api-client'
import type { ColDetail, ColSummary } from '../lib/cols'

// Cols change a few times a year: one answer per bbox and per col is kept for the session.
// Promises are cached, so two components asking at once share one request; a failure is
// dropped from the cache so the next ask retries.

const MAX_BBOX_ENTRIES = 60
const bboxCache = new Map<string, Promise<ColSummary[]>>()
const detailCache = new Map<string, Promise<ColDetail>>()
const searchCache = new Map<string, Promise<ColSummary[]>>()

function remember<T>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>, max = MAX_BBOX_ENTRIES): Promise<T> {
  const hit = cache.get(key)
  if (hit) return hit
  const p = load().catch((err) => {
    cache.delete(key)
    throw err
  })
  cache.set(key, p)
  if (cache.size > max) cache.delete(cache.keys().next().value as string)
  return p
}

/** Cols inside [minLon, minLat, maxLon, maxLat] (3-decimal rounding makes the key stable) */
export function colsInBbox(bbox: [number, number, number, number]): Promise<ColSummary[]> {
  return remember(bboxCache, bbox.map((x) => x.toFixed(3)).join(','), async () => {
    const cols = await apiClient.getColsInBbox(bbox)
    rememberCols(cols)
    return cols
  })
}

/** One col with its curated sides */
export function colDetail(id: string): Promise<ColDetail> {
  return remember(detailCache, id, () => apiClient.getCol(id), 200)
}

/** A col we already have in memory (search result, map pin), for an instant sheet header */
const known = new Map<string, ColSummary>()
export function rememberCols(cols: readonly ColSummary[]) {
  for (const c of cols) known.set(c.id, c)
}
export function knownCol(id: string): ColSummary | undefined {
  return known.get(id)
}

/** Up to 10 cols by name */
export function searchCols(q: string): Promise<ColSummary[]> {
  const key = q.trim().toLowerCase()
  return remember(searchCache, key, async () => {
    const cols = await apiClient.searchCols(key)
    rememberCols(cols)
    return cols
  })
}
