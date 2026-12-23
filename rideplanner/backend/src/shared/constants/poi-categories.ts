import type { POI, POICategoryKey, POICategoryConfig } from '../types'

export const POI_CATEGORIES: Record<POICategoryKey, POICategoryConfig> = {
  water: {
    name: 'Water',
    icon: '💧',
    color: '#06b6d4',
    queries: ['nwr["amenity"~"^(drinking_water|water_point)$"]', 'nwr["amenity"="fountain"]["drinking_water"="yes"]'],
  },
  // Its own category: a toilet is not a water point, on the map or in the FIT file
  toilets: {
    name: 'Toilets',
    icon: '🚻',
    color: '#64748b',
    queries: ['nwr["amenity"="toilets"]'],
  },
  bicycle: {
    name: 'Bicycle Services',
    icon: '🚲',
    color: '#f59e0b',
    queries: ['nwr["shop"="bicycle"]', 'nwr["amenity"~"^(bicycle_repair_station|bicycle_parking|bicycle_rental)$"]'],
  },
  mountain: {
    name: 'Mountain Passes',
    icon: '⛰️',
    color: '#8b5cf6',
    queries: ['nwr["mountain_pass"="yes"]'],
  },
  rest: {
    name: 'Rest Stops & Cafes',
    icon: '☕',
    color: '#ec4899',
    queries: ['nwr["amenity"="cafe"]', 'nwr["amenity"="shelter"]'],
  },
  food: {
    name: 'Food Shops',
    icon: '🥖',
    color: '#ca8a04',
    queries: ['nwr["shop"~"^(bakery|supermarket|convenience)$"]'],
  },
  viewpoint: {
    name: 'Viewpoints',
    icon: '🌄',
    color: '#22c55e',
    queries: ['nwr["tourism"="viewpoint"]'],
  },
  danger: {
    name: 'Danger / Hazard',
    icon: '⚠️',
    color: '#ef4444',
    queries: ['nwr["hazard"]', 'nwr["natural"="cliff"]'],
  },
  firstaid: {
    name: 'First Aid',
    icon: '🏥',
    color: '#10b981',
    queries: ['nwr["amenity"~"^(pharmacy|hospital|clinic|first_aid)$"]'],
  },
  sprint: {
    name: 'Sprint',
    icon: '🏁',
    color: '#f97316',
    queries: [],
  },
  feed: {
    name: 'Feed Zone',
    icon: '🥤',
    color: '#84cc16',
    queries: [],
  },
  meeting: {
    name: 'Meeting Point',
    icon: '🤝',
    color: '#6366f1',
    queries: [],
  },
  generic: {
    name: 'Generic',
    icon: '📍',
    color: '#94a3b8',
    queries: [],
  },
}

export const ALL_CATEGORIES: POICategoryKey[] = [
  'water',
  'bicycle',
  'mountain',
  'rest',
  'viewpoint',
  'danger',
  'firstaid',
  'sprint',
  'generic',
  'food',
  'feed',
  'meeting',
  'toilets',
]

// Garmin FIT SDK course_point type enum (message 32, field 5)
export const COURSE_POINT_TYPES: Record<POICategoryKey, number> = {
  water: 3, // water
  bicycle: 0, // generic (no bicycle-specific type in FIT spec)
  mountain: 1, // summit
  rest: 4, // food
  food: 4, // food
  viewpoint: 0, // generic
  danger: 5, // danger
  firstaid: 9, // first_aid
  sprint: 15, // sprint
  generic: 0, // generic
  feed: 4, // food (feed zone)
  meeting: 0, // generic (meeting_spot=37 is not supported on older Edge units)
  toilets: 0, // generic (toilet=39 is not supported on older Edge units either); never water
}

/** Name the search gave unnamed toilets while they sat in the water category */
export const LEGACY_TOILET_NAME = 'Public Toilet'

/**
 * The category a POI is shown and exported under. Toilets used to be in the water category,
 * and routes saved then still carry `water` (with kind `toilets`, or only the default name
 * on the oldest ones): they read as toilets, so a toilet never becomes a FIT water point
 */
export function poiCategoryOf(poi: Pick<POI, 'category' | 'kind' | 'name'>): POICategoryKey {
  if (poi.kind === 'toilets') return 'toilets'
  if (poi.category === 'water' && !poi.kind && poi.name === LEGACY_TOILET_NAME) return 'toilets'
  return poi.category
}

/** FIT course_point type of a POI (legacy toilets included: generic, never water) */
export function coursePointTypeOf(poi: Pick<POI, 'category' | 'kind' | 'name'>): number {
  return COURSE_POINT_TYPES[poiCategoryOf(poi)] ?? 0
}

/** Custom POI types offered by the route note form */
export const NOTE_CATEGORIES: POICategoryKey[] = ['danger', 'feed', 'sprint', 'meeting']

/** Max length of a route note, enforced in the form and the save DTO */
export const NOTE_MAX_LENGTH = 200
