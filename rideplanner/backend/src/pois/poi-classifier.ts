import { POICategoryKey } from '../shared/types'

export interface PoiClassification {
  category: POICategoryKey
  /** OSM kind, e.g. drinking_water, toilets, cafe, shelter, bakery, supermarket */
  kind: string
}

const WATER_AMENITIES = ['drinking_water', 'water_point']
const BICYCLE_AMENITIES = ['bicycle_repair_station', 'bicycle_parking', 'bicycle_rental']
const REST_AMENITIES = ['cafe', 'shelter']
const FOOD_SHOPS = ['bakery', 'supermarket', 'convenience']

/**
 * Map raw OSM tags to a POI category and a fine-grained kind.
 * The kind lets the frontend tell a cafe from a shelter (both "rest") when computing refill
 * gaps. Toilets are their own category (they used to be "water"): never a water point.
 */
export function classifyElement(
  tags: Record<string, string>,
  enabledCategories: POICategoryKey[],
): PoiClassification | null {
  if (enabledCategories.includes('water')) {
    if (WATER_AMENITIES.includes(tags.amenity)) return { category: 'water', kind: tags.amenity }
    if (tags.amenity === 'fountain' && tags.drinking_water === 'yes') return { category: 'water', kind: 'fountain' }
  }
  if (enabledCategories.includes('toilets') && tags.amenity === 'toilets') {
    return { category: 'toilets', kind: 'toilets' }
  }
  if (enabledCategories.includes('food') && FOOD_SHOPS.includes(tags.shop)) {
    return { category: 'food', kind: tags.shop }
  }
  if (enabledCategories.includes('bicycle')) {
    if (tags.shop === 'bicycle') return { category: 'bicycle', kind: 'bicycle_shop' }
    if (BICYCLE_AMENITIES.includes(tags.amenity)) return { category: 'bicycle', kind: tags.amenity }
  }
  if (enabledCategories.includes('mountain') && tags.mountain_pass === 'yes') {
    return { category: 'mountain', kind: 'mountain_pass' }
  }
  if (enabledCategories.includes('rest') && REST_AMENITIES.includes(tags.amenity)) {
    return { category: 'rest', kind: tags.amenity }
  }
  if (enabledCategories.includes('viewpoint') && tags.tourism === 'viewpoint') {
    return { category: 'viewpoint', kind: 'viewpoint' }
  }
  return null
}

/** OSM caps tag values at 255 characters */
export const OPENING_HOURS_MAX_LENGTH = 255

/**
 * Raw OSM opening_hours tag, trimmed. Parsing happens in the browser (it needs the
 * rider's ETA), so the backend only passes the string through.
 */
export function extractOpeningHours(tags: Record<string, string>): string | undefined {
  const value = tags.opening_hours?.trim()
  if (!value) return undefined
  return value.slice(0, OPENING_HOURS_MAX_LENGTH)
}

const DEFAULT_NAMES: Record<string, string> = {
  drinking_water: 'Water Point',
  water_point: 'Water Point',
  fountain: 'Water Point',
  toilets: 'Public Toilet',
  bicycle_shop: 'Bike Shop',
  mountain_pass: 'Mountain Pass',
  cafe: 'Cafe',
  shelter: 'Shelter',
  bakery: 'Bakery',
  supermarket: 'Supermarket',
  convenience: 'Convenience Store',
  viewpoint: 'Viewpoint',
}

/** Fallback display name when the OSM element has no name tag */
export function defaultPoiName(classification: PoiClassification): string {
  if (DEFAULT_NAMES[classification.kind]) return DEFAULT_NAMES[classification.kind]
  if (classification.category === 'bicycle') return 'Bike Service'
  return 'Point of Interest'
}
