export interface Coordinate {
  lng: number
  lat: number
}

export interface ElevationPoint {
  distance: number
  elevation: number
  lat: number
  lng: number
}

/** End of one day of a multi-day route (see Route.stages) */
export interface StageSplit {
  /** Metres along the route */
  atM: number
  /** Overnight stop */
  name?: string
  /** 'HH:MM' start time of the next day; absent = same time as day 1 */
  departure?: string
}

/**
 * Heights of a line we didn't route (an opened GPX/FIT file): 'dem' = measured from the map
 * terrain in the browser, 'file' = the file's own heights. Null on a routed line
 */
export type ElevationSource = 'dem' | 'file'

/** A Route Check saved with its route (see routes/dto/route-heights.dto.ts) */
export interface CheckSummary {
  source: 'dem' | 'file' | 'none'
  fileGain: number | null
  demFailure: 'tiles' | 'too-long' | null
  filled: 'file' | 'partial' | null
}

export interface CoursePoint {
  lat: number
  lng: number
  name: string
  type: string
}

export interface RouteData {
  coordinates: [number, number][]
  elevationData: ElevationPoint[]
  totalDistance: number
  courseName: string
  existingCoursePoints: CoursePoint[]
}

export type POICategoryKey =
  | 'water'
  | 'bicycle'
  | 'mountain'
  | 'rest'
  | 'viewpoint'
  | 'danger'
  | 'firstaid'
  | 'sprint'
  | 'generic'
  | 'food'
  | 'feed'
  | 'meeting'
  | 'toilets'

export interface POICategoryConfig {
  name: string
  icon: string
  color: string
  queries: string[]
}

export interface POI {
  id: string
  name: string
  category: POICategoryKey
  /** OSM kind (drinking_water, toilets, cafe, shelter, bakery, ...). Absent on custom and legacy POIs */
  kind?: string
  lat: number
  lng: number
  distanceFromRoute: number
  distanceAlongRoute: number
  /** Free-text route note (max NOTE_MAX_LENGTH chars), set on custom POIs only */
  note?: string
  /** Raw OSM opening_hours tag (e.g. "Mo-Sa 07:00-19:00"). Absent when OSM has none */
  openingHours?: string
}

// Add 'gravel' to the routing profile type
export type RoutingProvider = 'brouter' | 'osrm' | 'valhalla'
export type RoutingProfile = 'cycling' | 'road' | 'gravel' | 'mtb' | 'foot'
export type MapStyleKey = 'dark' | 'outdoor' | 'streets' | 'cycling' | 'topo' | 'satellite'
export type PanelName = 'upload' | 'plan' | 'search' | 'pois'

export interface PlannerWaypoint extends Coordinate {
  id: string
}

export interface Toast {
  id: string
  message: string
  type: 'success' | 'error' | 'info'
}

// Backend-specific types
export interface User {
  id: string
  auth0Id: string
  email: string
  name: string
  createdAt: Date
  updatedAt: Date
}

export interface Route {
  id: string
  userId: string
  name: string
  description?: string
  coordinates: [number, number, number][] // [lng, lat, elevation]
  elevationData: ElevationPoint[]
  totalDistance: number
  provider: RoutingProvider
  profile: RoutingProfile
  isPublic: boolean
  originalFitData?: Uint8Array
  createdAt: Date
  updatedAt: Date
}

export interface RoutePoi {
  id: string
  routeId: string
  poiId: string
  poiName: string
  category: POICategoryKey
  location: { lat: number; lng: number }
  distanceFromRoute: number
  distanceAlongRoute: number
  coursePointType: number
  createdAt: Date
}

export interface OverpassCache {
  id: string
  cacheKey: string
  results: any[]
  bbox: { type: string; coordinates: number[][][] }
  categories: POICategoryKey[]
  hitCount: number
  expiresAt: Date
  createdAt: Date
}
