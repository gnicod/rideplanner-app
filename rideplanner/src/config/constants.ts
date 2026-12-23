import type { POICategoryKey, POICategoryConfig } from '../types'
import { CATEGORY } from './palette'

export const POI_CATEGORIES: Record<POICategoryKey, POICategoryConfig> = {
  water: {
    name: 'Water',
    color: CATEGORY.light.water,
    queries: [
      'nwr["amenity"~"^(drinking_water|water_point)$"]',
      'nwr["amenity"="fountain"]["drinking_water"="yes"]',
    ],
  },
  // Its own category: a toilet is not a water point, on the map or in the FIT file
  toilets: {
    name: 'Toilets',
    color: CATEGORY.light.toilets,
    queries: ['nwr["amenity"="toilets"]'],
  },
  bicycle: {
    name: 'Bicycle Services',
    color: CATEGORY.light.bicycle,
    queries: [
      'nwr["shop"="bicycle"]',
      'nwr["amenity"~"^(bicycle_repair_station|bicycle_parking|bicycle_rental)$"]',
    ],
  },
  mountain: {
    name: 'Mountain Passes',
    color: CATEGORY.light.mountain,
    queries: ['nwr["mountain_pass"="yes"]'],
  },
  rest: {
    name: 'Rest Stops & Cafes',
    color: CATEGORY.light.rest,
    queries: ['nwr["amenity"="cafe"]', 'nwr["amenity"="shelter"]'],
  },
  food: {
    name: 'Food Shops',
    color: CATEGORY.light.food,
    queries: ['nwr["shop"~"^(bakery|supermarket|convenience)$"]'],
  },
  viewpoint: {
    name: 'Viewpoints',
    color: CATEGORY.light.viewpoint,
    queries: ['nwr["tourism"="viewpoint"]'],
  },
  danger: {
    name: 'Danger / Hazard',
    color: CATEGORY.light.danger,
    queries: ['nwr["hazard"]', 'nwr["natural"="cliff"]'],
  },
  firstaid: {
    name: 'First Aid',
    color: CATEGORY.light.firstaid,
    queries: ['nwr["amenity"~"^(pharmacy|hospital|clinic|first_aid)$"]'],
  },
  sprint: {
    name: 'Sprint',
    color: CATEGORY.light.sprint,
    queries: [],
  },
  feed: {
    name: 'Feed Zone',
    color: CATEGORY.light.feed,
    queries: [],
  },
  meeting: {
    name: 'Meeting Point',
    color: CATEGORY.light.meeting,
    queries: [],
  },
  generic: {
    name: 'Generic',
    color: CATEGORY.light.generic,
    queries: [],
  },
}

export const ALL_CATEGORIES: POICategoryKey[] = ['water', 'bicycle', 'mountain', 'rest', 'viewpoint', 'danger', 'firstaid', 'sprint', 'generic', 'food', 'feed', 'meeting', 'toilets']

/** Categories that have Overpass queries and appear in the POI search panel */
export const SEARCHABLE_CATEGORIES: POICategoryKey[] = ['water', 'toilets', 'food', 'bicycle', 'mountain', 'rest', 'viewpoint']

// Garmin FIT SDK course_point type enum (message 32, field 5)
export const COURSE_POINT_TYPES: Record<POICategoryKey, number> = {
  water: 3,       // water
  bicycle: 0,     // generic (no bicycle-specific type in FIT spec)
  mountain: 1,    // summit
  rest: 4,        // food
  food: 4,        // food
  viewpoint: 0,   // generic
  danger: 5,      // danger
  firstaid: 9,    // first_aid
  sprint: 15,     // sprint
  generic: 0,     // generic
  feed: 4,        // food (feed zone)
  meeting: 0,     // generic (meeting_spot=37 is not supported on older Edge units)
  toilets: 0,     // generic (toilet=39 is not supported on older Edge units either); never water
}

/** Custom POI types offered by the route note form */
export const NOTE_CATEGORIES: POICategoryKey[] = ['danger', 'feed', 'sprint', 'meeting']

/** Max length of a route note, enforced in the form and the save DTO */
export const NOTE_MAX_LENGTH = 200

/**
 * The OpenFreeMap style every vector map (Road, Gravel, Dark) is built from, see
 * lib/map-styles.ts. The roadbook snapshot uses it as is: it prints well in black and white
 */
export const OPENFREEMAP_STYLE_URL = import.meta.env.VITE_STYLE_URL || 'https://tiles.openfreemap.org/styles/bright'

const OSM = '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>'

/** Third-party raster maps: tiles and the credit each provider asks for */
export const RASTER_MAPS = {
  cycling: {
    tiles: ['a', 'b', 'c'].map((s) => `https://${s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png`),
    attribution: `<a href="https://www.cyclosm.org">CyclOSM</a> hosted by <a href="https://openstreetmap.fr">OpenStreetMap France</a>, ${OSM}`,
    maxzoom: 19,
  },
  topo: {
    tiles: ['a', 'b', 'c'].map((s) => `https://${s}.tile.opentopomap.org/{z}/{x}/{y}.png`),
    attribution: `Map style © <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA), SRTM, ${OSM}`,
    maxzoom: 17,
  },
  satellite: {
    tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
    attribution: 'Imagery © Esri, Maxar, Earthstar Geographics and the GIS User Community',
    maxzoom: 18,
  },
}

/** Elevation tiles behind hillshade, 3D and the flyover */
export const TERRAIN_ATTRIBUTION = 'Terrain <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">© Mapzen and others</a>'

export const TERRAIN_SOURCE = {
  type: 'raster-dem' as const,
  tiles: [import.meta.env.VITE_TERRAIN_URL || 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
  tileSize: 256,
  maxzoom: 15,
  encoding: 'terrarium' as const,
  attribution: TERRAIN_ATTRIBUTION,
}
