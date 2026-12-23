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

export interface CoursePoint {
  lat: number
  lng: number
  name: string
  type: string
}

/** Km by road class, from BRouter's way tags. Main = trunk + primary */
export interface RoadStats {
  mainKm: number
  totalKm: number
  byClass: { trunk: number; primary: number; secondary: number; other: number }
}

/** Road class of a stretch, from its highway tag. Main = trunk + primary */
export type RoadClass = 'trunk' | 'primary' | 'secondary' | 'other'

/** A stretch of one road class along the route, in metres from the start (BRouter only) */
export interface RoadClassSegment {
  startDistance: number
  endDistance: number
  roadClass: RoadClass
}

/** Road surface class (lib/surface.ts), from OSM surface + tracktype */
export type SurfaceType = 'paved' | 'compacted-gravel' | 'loose-gravel' | 'unpaved-dirt' | 'cobbles' | 'unknown'

/** A stretch of one surface along the route, in metres from the start */
export interface SurfaceSegment {
  startDistance: number
  endDistance: number
  surface: SurfaceType
  /** The OSM tag it was read from (e.g. `surface=fine_gravel`) */
  surfaceInfo?: string
}

/** End of one day of a multi-day route (lib/stages.ts). N splits = N + 1 days */
export interface StageSplit {
  /** Metres along the route where the day ends */
  atM: number
  /** Overnight stop */
  name?: string
  /** 'HH:MM' start of the next day; absent = the same clock time as day 1 */
  departure?: string
}

/**
 * Why the route has no main-roads figure, printed as "not measured (<reason>)":
 * - osrm / valhalla: routed with a provider that doesn't report road classes
 * - file: an imported GPX/FIT file; saved: a saved or shared route (road classes aren't stored)
 * - edited: an undo or an edit brought back a line other than the one routed
 * - routing: the new line isn't routed yet; failed: routing it failed (Retry)
 * - none: routed with BRouter, but it sent no road classes
 */
export type MainRoadsReason = 'osrm' | 'valhalla' | 'file' | 'saved' | 'edited' | 'routing' | 'failed' | 'none'

/**
 * Why a line has no elevation we can use:
 * - file: the imported file carries none (no <ele>, no FIT altitude, or only 0 m everywhere)
 * - partial: the file has heights for part of the line only, with a stretch longer than
 *   MAX_BRIDGE_M (lib/import-elevation) without one. Part of a line can't be measured, so none
 *   of it is (one elevation source per route)
 * - lookup: the server's elevation lookup failed for a routed line (OSRM/Valhalla)
 * A line that gets its elevation from another source (the browser DEM) drops it
 */
export type ElevationMissing = 'file' | 'partial' | 'lookup'

/**
 * A Route Check saved with its route (backend routes/dto/route-heights.dto.ts), so the share
 * link's Check card reads the same as the sender's. Only what the profile can't tell: D+,
 * cols and water are measured again from the stored profile
 */
export interface CheckSummary {
  /** 'dem': our measurement from the map terrain; 'file': the file's own heights; 'none': no heights */
  source: 'dem' | 'file' | 'none'
  /** The file's own D+ ("The file says N m"), null when the file had no heights */
  fileGain: number | null
  /** Why our measurement failed, when it did */
  demFailure: 'tiles' | 'too-long' | null
  /** The file had no (or partial) heights and the terrain filled all of them */
  filled: 'file' | 'partial' | null
}

export interface RouteData {
  coordinates: [number, number][]
  elevationData: ElevationPoint[]
  totalDistance: number
  courseName: string
  existingCoursePoints: CoursePoint[]
  /** Only on a freshly routed BRouter route; not stored with saved routes or files */
  roadStats?: RoadStats | null
  /** Surface from BRouter's way tags, same lifetime as roadStats. Otherwise read from our tiles */
  surface?: SurfaceSegment[] | null
  /** Road-class stretches, same lifetime as roadStats: a col detour's Apply splices them */
  roadClasses?: RoadClassSegment[] | null
  /** Day splits of a saved route, as loaded from the API */
  stages?: StageSplit[] | null
  /**
   * Heights of a line we didn't route (an opened GPX/FIT file), one source for the whole route:
   * 'dem' = measured by us from the elevation tiles (lib/dem-elevation), 'file' = the file's
   * own heights (the Gain note says "file elevation"). Absent on a routed or saved route
   */
  elevationSource?: 'file' | 'dem'
  /**
   * Why the profile has no elevation (lib/import-elevation): its points then hold a flat
   * placeholder, never heights, and every figure reads "—" with this reason and a next step
   */
  elevationMissing?: ElevationMissing
  /**
   * The file had no usable heights ('file': none, 'partial': part of the line only) and every
   * height of this line was filled from the map terrain (elevationSource 'dem'). The rider
   * is told so ("Heights come from the map terrain: check the climbs")
   */
  elevationFilled?: Exclude<ElevationMissing, 'lookup'>
  /**
   * A saved route's D+ as stored before the 5 m dead band, when it was higher than today's
   * (API previousElevationGain). Shown struck through once per device
   */
  previousGain?: number | null
  /**
   * A planned route not named by the rider: the name on screen is built from the start and
   * finish place names and the km ("Annecy loop 71 km", useRouteName); courseName holds the
   * same name as it was when the line was routed
   */
  autoName?: boolean
  /**
   * A rider's version of a race (RL2): the routed lead-in, then the race line from `startM` to
   * the finish as published. Its D+ is the planner's figure over both (the Gain note says so)
   */
  raceFinale?: { lineKey: string; title: string; startM: number }
}

export type POICategoryKey = 'water' | 'bicycle' | 'mountain' | 'rest' | 'viewpoint' | 'danger' | 'firstaid' | 'sprint' | 'generic' | 'food' | 'feed' | 'meeting' | 'toilets'

export interface POICategoryConfig {
  name: string
  /** Pin and note-marker colour (light value, white glyph). The glyph is config/poi-icons */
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
  /** Raw OSM opening_hours tag (e.g. "Mo-Sa 07:00-19:00"), parsed in the browser */
  openingHours?: string
}

export interface SharedPoi {
  id: string
  poiName: string
  category: POICategoryKey
  lat: number
  lng: number
  createdAt: string
}

export type RoutingProvider = 'brouter' | 'osrm' | 'valhalla'
export type RoutingProfile = 'cycling' | 'road' | 'gravel' | 'mtb' | 'foot'
/** How the route line is coloured on the map: the magenta course line, or by gradient */
export type RouteColourMode = 'course' | 'gradient'
/** Ride card depth: the essentials, or every figure we compute */
export type DataDensity = 'summary' | 'full'
/**
 * What the Export and share dialog opens on. `routeId` names a saved route that may not be
 * on the map (My routes); without it the dialog is about the route on the map
 */
export interface ExportShareTarget {
  section: 'export' | 'links'
  routeId?: string
  routeName?: string
  /** Opened from the flight's Share: the km (one decimal) and relief the links can start 3D at */
  fly?: { km: number; relief: 1 | 1.5 | 2 }
}

/** Map styles (lib/map-styles.ts). 'outdoor', 'streets' and 'hiking' were retired: stored choices migrate */
export type MapStyleKey = 'road-cycling' | 'gravel' | 'topo' | 'cycling' | 'satellite' | 'dark'
export type PanelName = 'upload' | 'plan' | 'pois' | 'routes' | 'explore' | 'zones'

export interface NoGoZone {
  id: string
  name?: string
  profile: RoutingProfile
  geometry: { type: 'Polygon'; coordinates: [number, number][][] }
  centerLng: number
  centerLat: number
  radiusMeters: number
  createdAt: string
  /** true = not saved to DB, only used for current session */
  sessionOnly?: boolean
  /** true = drawn as a circle (vs polygon) */
  isCircle?: boolean
}

/**
 * A via added from a col sheet. The foot and summit of one side carry the same col, so they
 * move and delete together; "Route over the summit" is a lone summit (versantId null)
 */
export interface ColTag {
  colId: string
  versantId: string | null
  role: 'foot' | 'summit'
  /** The col's name, for the course list */
  name: string
  /** Summit height from the col data, for the FIT course point (absent: none known) */
  ele?: number | null
  /** Where the listed side starts ("Valloire"), set by "Ride it": the route's "Col X from Y" name */
  place?: string
}

/**
 * A race's slice kept as published (RL2 "Make my version"): from `fromM` on the race line to its
 * finish. The waypoint holding it is always the plan's last one and sits on the join point; the
 * slice is spliced after the routed lead-in, never routed (lib/race-mine)
 */
export interface RaceLock {
  kind: 'race'
  /** "il-lombardia-2026": the bundled line the slice is cut from */
  lineKey: string
  /** "il-lombardia" (the counters' slug) */
  slug: string
  /** "Il Lombardia 2026" */
  title: string
  /** Where the slice starts on the race line (metres from the race's start) */
  fromM: number
  /** The race line's length: the slice ends at its finish */
  toM: number
}

export interface PlannerWaypoint extends Coordinate {
  id: string
  col?: ColTag
  /** The race slice that follows this point (RL2): only ever on the last waypoint */
  locked?: RaceLock
}

export interface ToastAction {
  label: string
  onClick: () => void
}

export interface Toast {
  id: string
  message: string
  type: 'success' | 'error' | 'info'
  action?: ToastAction
  /** A second, neutral choice shown before the primary action ("Start new" beside "Continue") */
  secondaryAction?: ToastAction
  /**
   * 'top': a small chip at the top of the map on phones, away from the route and the sheet
   * (the plan restore prompt). Desktop shows it with the others
   */
  placement?: 'top'
}

export interface WindPoint {
  lat: number
  lng: number
  distance: number       // metres along route
  speed: number          // km/h
  direction: number      // degrees FROM which wind blows (meteorological 0–360)
  routeBearing: number   // direction of travel at this point (degrees)
  headwindFactor: number // +1 = pure headwind, -1 = pure tailwind
  temperature: number    // °C at 2 m
  weatherCode: number    // WMO weather interpretation code
  arrivalTime: Date
}
