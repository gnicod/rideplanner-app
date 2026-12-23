// The ride app's world endpoints (E8a): the one place that turns the build env into the engine's DataEndpoints. The API base
// is the app's VITE_API_URL (the same base as the API client), the terrain the planner map's Terrarium source, the vector
// tiles OpenFreeMap, the static world files on this site's root.
import { OPENFREEMAP_TILEJSON, type DataEndpoints } from '@terrae/engine/core'
import { TERRAIN_SOURCE } from './constants'

export function rideEndpoints(): DataEndpoints {
  return {
    api: import.meta.env.VITE_API_URL || 'http://localhost:3000/v1',
    terrarium: TERRAIN_SOURCE.tiles[0],
    vectorTiles: import.meta.env.VITE_TILEJSON_URL || OPENFREEMAP_TILEJSON,
    staticBase: '',
  }
}
