// Marked pedestrian crossings along a route (OpenMapTiles has no crossing nodes): one ask for
// the whole route corridor when the world opens, through our backend (GET /pois/crossings, which
// asks Overpass and keeps the answer 24 h; the rider's route never goes to a third party from
// their browser), kept for two weeks in localStorage so the same ride asks nothing next time.
// A failure or a slow answer leaves the world without crossings (never invented ones).

import { corridorLine, parseCrossings, type CrossingNode } from '@terrae/engine/landscape'

const KEY = 'rideplanner:w3d-crossings:'
const KEEP_MS = 14 * 24 * 3600 * 1000
/** Routes kept at most (the oldest go first) */
const MAX_ROUTES = 30
/** The ask may take this long (the backend tries two Overpass mirrors within 55 s) */
const TIMEOUT_MS = 58000

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/** A short stable key for a line */
function lineKey(line: ReadonlyArray<readonly [number, number]>): string {
  let h = 2166136261
  for (const [a, b] of line) {
    for (const v of [Math.round(a * 1e4), Math.round(b * 1e4)]) {
      h ^= v
      h = Math.imul(h, 16777619) >>> 0
    }
  }
  return `${line.length}:${h.toString(36)}`
}

/** Marked crossings within 450 m of the route (cached); [] on any failure */
export async function crossingsAlong(api: string, points: ReadonlyArray<{ lng: number; lat: number; distance: number }>, signal?: AbortSignal): Promise<CrossingNode[]> {
  if (points.length < 2) return []
  const { line, encoded } = corridorLine(points)
  const key = KEY + lineKey(line)
  const st = storage()
  try {
    const hit = st?.getItem(key)
    if (hit) {
      const { at, nodes } = JSON.parse(hit) as { at: number; nodes: CrossingNode[] }
      if (Date.now() - at < KEEP_MS) return nodes
    }
  } catch {
    // A broken entry: ask again
  }
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  const stop = () => ctrl.abort()
  signal?.addEventListener('abort', stop)
  try {
    const res = await fetch(`${api}/pois/crossings?${new URLSearchParams({ line: encoded })}`, { signal: ctrl.signal, credentials: 'omit' })
    if (!res.ok) return []
    const json = (await res.json()) as { elements?: unknown[]; stale?: boolean }
    const nodes = parseCrossings(json)
    // Overpass was down and this is an old answer: use it, but ask again next time
    if (json.stale) return nodes
    try {
      st?.setItem(key, JSON.stringify({ at: Date.now(), nodes }))
      trim(st)
    } catch {
      // Full or blocked storage: kept for this ride only
    }
    return nodes
  } catch {
    return []
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', stop)
  }
}

function trim(st: Storage | null): void {
  if (!st) return
  const mine: Array<{ k: string; at: number }> = []
  for (let i = 0; i < st.length; i++) {
    const k = st.key(i)
    if (!k?.startsWith(KEY)) continue
    try {
      mine.push({ k, at: (JSON.parse(st.getItem(k) ?? '{}') as { at?: number }).at ?? 0 })
    } catch {
      mine.push({ k, at: 0 })
    }
  }
  mine.sort((a, b) => a.at - b.at)
  for (const x of mine.slice(0, Math.max(0, mine.length - MAX_ROUTES))) st.removeItem(x.k)
}
