import type { RoadFeatureSet } from '../../src/lib/road-features'
import ilLombardia2026 from './il-lombardia-2026.json'
import sampleClassic from './sample-classic-2026.json'

/**
 * Road features per race line key (council 22, RF1), built offline by
 * `scripts/build-race-line.mjs <facts> --road-features` (one cached Overpass query per line,
 * never on a visit). The race page renders a line's section only when its key is here; RF2's
 * Check card, roadbook and FIT read the same files
 */
export const RACE_ROAD_FEATURES: Record<string, RoadFeatureSet> = {
  'il-lombardia-2026': ilLombardia2026 as unknown as RoadFeatureSet,
}

/** The synthetic fixture's set (dev server, tests and RACE_PAGES_FIXTURES=1 builds only) */
export const FIXTURE_ROAD_FEATURES: Record<string, RoadFeatureSet> = {
  'sample-classic-2026': sampleClassic as unknown as RoadFeatureSet,
}
