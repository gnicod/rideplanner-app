// Warms the browser cache with map tiles the flyover camera is about to need, so the next
// stretch is drawn when the camera gets there instead of popping in.
//
// Gentle by design: each URL is asked for once per flight, at most two requests are in the
// air, and they go out at low priority. The terrain (DEM) source is the public AWS
// Terrarium bucket with no SLA, so the caller asks for it at one zoom only.

import type { TileId } from './flyover-camera'

export interface TileTemplate {
  /** URL with {z}, {x} and {y} */
  url: string
  minzoom: number
  maxzoom: number
}

/** Fill a tile URL template, or null for templates we don't understand ({quadkey}, {bbox-…}) */
export function tileUrl(template: string, t: TileId): string | null {
  const url = template
    .replace('{z}', String(t.z))
    .replace('{x}', String(t.x))
    .replace('{y}', String(t.y))
  return /\{[^}]*\}/.test(url) ? null : url
}

export interface TilePrefetcher {
  /** Queue tiles (already-asked URLs are skipped) */
  add: (urls: string[]) => void
  /** Drop what is still queued and stop */
  stop: () => void
  /** URLs asked for so far (tests) */
  asked: () => number
}

type FetchLike = (url: string, init?: RequestInit) => Promise<unknown>

export function createTilePrefetcher(fetcher: FetchLike = (u, i) => fetch(u, i), maxInFlight = 2, maxQueue = 48): TilePrefetcher {
  const seen = new Set<string>()
  let queue: string[] = []
  let inFlight = 0
  let stopped = false

  const pump = () => {
    while (!stopped && inFlight < maxInFlight && queue.length > 0) {
      const url = queue.shift() as string
      inFlight++
      // priority is a hint (Chromium); other browsers ignore it
      const init = { priority: 'low', mode: 'cors', credentials: 'same-origin' } as RequestInit
      Promise.resolve()
        .then(() => fetcher(url, init))
        .catch(() => { /* a miss here only means the map fetches it itself */ })
        .finally(() => {
          inFlight--
          pump()
        })
    }
  }

  return {
    add(urls) {
      if (stopped) return
      for (const u of urls) {
        if (seen.has(u)) continue
        seen.add(u)
        queue.push(u)
      }
      // The camera moved on faster than the network: drop the oldest (likely passed) ones
      if (queue.length > maxQueue) {
        for (const u of queue.slice(0, queue.length - maxQueue)) seen.delete(u)
        queue = queue.slice(-maxQueue)
      }
      pump()
    },
    stop() {
      stopped = true
      for (const u of queue) seen.delete(u)
      queue = []
    },
    asked: () => seen.size,
  }
}

/** The parts of a map source the prefetcher reads (MapLibre's source objects fit) */
export interface SourceLike {
  type?: string
  tiles?: string[]
  tileSize?: number
  minzoom?: number
  maxzoom?: number
}

/**
 * Tile zoom a source is drawn at near the camera's centre. 512 px vector tiles match the
 * map zoom; 256 px raster and terrain tiles are one level deeper (measured at zoom 14.5:
 * MapLibre asks the 256 px DEM for z15 around the centre and z14 further out). We ask for
 * that one zoom only
 */
export function sourceZoom(src: SourceLike, mapZoom: number): number | null {
  const size = src.tileSize ?? (src.type === 'vector' ? 512 : 256)
  let z = Math.floor(mapZoom + Math.log2(512 / size))
  if (src.maxzoom !== undefined) z = Math.min(z, src.maxzoom)
  if (src.minzoom !== undefined && z < src.minzoom) return null
  return Math.max(0, z)
}

/** Sources worth warming: vector, raster and (only with 3D on) terrain tiles with a z/x/y URL */
export function prefetchableSources(sources: (SourceLike | undefined)[], terrainOn: boolean): SourceLike[] {
  return sources.filter((s): s is SourceLike => {
    if (!s || !Array.isArray(s.tiles) || s.tiles.length === 0) return false
    if (s.type === 'raster-dem') return terrainOn
    return s.type === 'vector' || s.type === 'raster'
  })
}
