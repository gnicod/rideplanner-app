// The road tiles moved into the world engine (E8d): lib/world-engine/roads-source.ts. The free ride keeps this path and the
// build's API base as the default (the engine always passes its DataEndpoints.api)

import { fetchTile as fetchTileAt, roadsFetcher as roadsFetcherAt, type RoadsFetcher, type RoadsTile, type Sleep } from '@terrae/engine/core'
import { regionalFetch } from '../world-v2/regional-fetch'

export { ROADS_BACKOFF_MS, ROADS_RETRY_BUDGET_MS, ROADS_TRIES } from '@terrae/engine/core'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/v1'

/** One tile, with retries (lib/world-engine/roads-source.ts fetchTile), at the build's API base unless told */
export function fetchTile(x: number, y: number, signal?: AbortSignal, fetchImpl?: typeof fetch, sleep?: Sleep, api = API_URL): Promise<RoadsTile | null> {
  return fetchTileAt(api, x, y, signal, fetchImpl ?? regionalFetch, sleep)
}

/** The fetcher the free ride walks with, at the build's API base unless told */
export function roadsFetcher(fetchImpl?: typeof fetch, api = API_URL): RoadsFetcher {
  return roadsFetcherAt(api, fetchImpl ?? regionalFetch)
}
