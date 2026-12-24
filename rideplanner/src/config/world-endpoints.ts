import { hiresTemplate, OPENFREEMAP_TILEJSON, type DataEndpoints } from '@terrae/engine/core'
import { browserTileFetcher } from '@terrae/engine/dem'
import { browserHiresFetcher } from '@terrae/engine/sources'
import { regionalFetch } from '../lib/world-v2/regional-fetch'
import { terrain512 } from '../lib/world-v2/terrain'
import { TERRAIN_SOURCE } from './constants'

const api = import.meta.env.VITE_API_URL || 'http://localhost:3000/v1'
const terrarium = TERRAIN_SOURCE.tiles[0]
const base = browserTileFetcher(terrarium)
const fine = browserHiresFetcher(hiresTemplate(api))
const template = import.meta.env.VITE_MAPTERHORN_URL ||
  (import.meta.env.VITE_TERRAIN_URL ? 'off' : 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp')
const elevation = template === 'off' ? { dem: base, hires: fine } : terrain512(template, base, fine)
export const rideDem = elevation.dem

export function rideEndpoints(): DataEndpoints {
  return {
    api, terrarium, ...elevation,
    worldFetch: regionalFetch,
    vectorTiles: import.meta.env.VITE_TILEJSON_URL || OPENFREEMAP_TILEJSON,
    staticBase: '',
  }
}
