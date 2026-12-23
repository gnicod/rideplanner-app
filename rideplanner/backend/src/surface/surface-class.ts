/**
 * Road surface classes shown to riders, from OSM `surface`, `tracktype` and `highway`.
 * Shared by the BRouter way tags (routing/road-stats.ts) and the Martin tile lookup
 * (surface.service.ts), so both sources agree. Keep in sync with src/lib/surface.ts
 */

export const SURFACE_TYPES = [
  'paved',
  'compacted-gravel',
  'loose-gravel',
  'unpaved-dirt',
  'cobbles',
  'unknown',
] as const

export type SurfaceType = (typeof SURFACE_TYPES)[number]

/** A stretch of one surface along the route, in metres from the start */
export interface SurfaceSegment {
  startDistance: number
  endDistance: number
  surface: SurfaceType
  /** The OSM tag it was read from (e.g. `surface=fine_gravel`), for tooltips */
  surfaceInfo?: string
}

export interface SurfaceTags {
  surface?: string
  tracktype?: string
  highway?: string
}

const SURFACE_MAP: Record<string, SurfaceType> = {}
function add(type: SurfaceType, values: string[]) {
  for (const v of values) SURFACE_MAP[v] = type
}
add('paved', [
  'asphalt',
  'paved',
  'concrete',
  'concrete:plates',
  'concrete:lanes',
  'tarmac',
  'chipseal',
  'paving_stones',
  'paving_stones:lanes',
  'bricks',
  'metal',
  'metal_grid',
  'wood',
  'rubber',
])
add('cobbles', ['sett', 'cobblestone', 'unhewn_cobblestone', 'cobblestone:flattened', 'grass_paver'])
add('compacted-gravel', ['compacted', 'fine_gravel'])
add('loose-gravel', ['gravel', 'pebblestone', 'rock', 'stone', 'shells', 'crushed_limestone'])
add('unpaved-dirt', ['dirt', 'earth', 'ground', 'grass', 'mud', 'sand', 'soil', 'woodchips', 'clay', 'snow', 'ice'])

/** OSM tracktype: grade1 is solid (usually paved), grade5 is soft */
const TRACKTYPE_MAP: Record<string, SurfaceType> = {
  grade1: 'paved',
  grade2: 'compacted-gravel',
  grade3: 'loose-gravel',
  grade4: 'unpaved-dirt',
  grade5: 'unpaved-dirt',
}

/** Highways that are paved when nothing says otherwise. Tracks and paths stay unknown */
const PAVED_HIGHWAYS = new Set([
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'unclassified',
  'residential',
  'living_street',
  'service',
  'cycleway',
  'road',
  'busway',
])

/**
 * One surface class for a way. `surface` wins, then `tracktype` (also when surface is the
 * vague `unpaved`), then the road class. Untagged tracks and paths are `unknown`: a rider
 * planning a gravel ride is better told "we don't know" than a guess
 */
export function classifySurface(tags: SurfaceTags): { surface: SurfaceType; info: string } {
  const surface = tags.surface?.toLowerCase().trim()
  const tracktype = tags.tracktype?.toLowerCase().trim()
  const highway = tags.highway
    ?.toLowerCase()
    .trim()
    .replace(/_link$/, '')

  if (surface && surface !== 'unpaved' && SURFACE_MAP[surface]) {
    return { surface: SURFACE_MAP[surface], info: `surface=${surface}` }
  }
  if (tracktype && TRACKTYPE_MAP[tracktype]) {
    // grade1 under a `surface=unpaved` tag is hard-packed, not paved
    const byGrade = TRACKTYPE_MAP[tracktype]
    const type = surface === 'unpaved' && byGrade === 'paved' ? 'compacted-gravel' : byGrade
    return { surface: type, info: `tracktype=${tracktype}` }
  }
  if (surface === 'unpaved') return { surface: 'unpaved-dirt', info: 'surface=unpaved' }
  if (surface) return { surface: 'unknown', info: `surface=${surface}` }
  if (highway && PAVED_HIGHWAYS.has(highway)) return { surface: 'paved', info: `highway=${highway}` }
  return { surface: 'unknown', info: highway ? `highway=${highway}` : 'unknown' }
}
