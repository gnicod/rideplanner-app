import { create } from 'zustand'
import type {
  RouteData,
  POI,
  POICategoryKey,
  PanelName,
  MapStyleKey,
  RouteColourMode,
  DataDensity,
  ExportShareTarget,
  RoutingProvider,
  RoutingProfile,
  PlannerWaypoint,
  Toast,
  ElevationPoint,
  NoGoZone,
  SharedPoi,
  WindPoint,
  RoadStats,
  StageSplit,
  SurfaceSegment,
  MainRoadsReason,
} from '../types'
import { ALL_CATEGORIES, POI_CATEGORIES } from '../config/constants'
import { noteTitle, snapToRoute } from '../lib/route-notes'
import { computeRouteStats, type RouteStats } from '../lib/route-stats'
import { DEFAULT_EFFORT, DEFAULT_POSITION, EFFORTS, POSITIONS, type Effort, type Position } from '../lib/ride-time'
import { clampStages, stageTimingKey } from '../lib/stages'
import { clampInsertIndex, keepLockedLast } from '../lib/race-mine'
import { storedMapStyle } from '../lib/map-styles'
import { COL_PINS_MODES, type ColPinsMode } from '../lib/cols'
import { clampDistance, prefersReducedMotion } from '../lib/flyover-controls'
import { flightSpan } from '../lib/flyover-camera'
import { flyStartM, pointAt, type FlyLink } from '../lib/fly-link'
import type { ReliefFactor } from '../lib/map-camera-state'

export interface RouteHistoryEntry {
  routeCoords: [number, number][]
  elevationData: ElevationPoint[]
  /** Null for a line that didn't come from the planner (an opened or imported route) */
  waypoints: PlannerWaypoint[] | null
}

/** Same points in the same order: a line routed for `a` is the right line for `b` */
export function sameWaypoints(a: readonly PlannerWaypoint[] | null, b: readonly PlannerWaypoint[]): boolean {
  if (!a || a.length !== b.length) return false
  return a.every((wp, i) => wp.id === b[i].id && wp.lat === b[i].lat && wp.lng === b[i].lng)
}

interface SavedRoute {
  id: string
  name: string
  description?: string
  totalDistance: number
  provider: RoutingProvider
  profile: RoutingProfile
  isPublic: boolean
  /** Live (not revoked, not expired) share links; > 0 means "Link" visibility. Owner's list only */
  activeLinks?: number
  /** Live share links nobody opened yet (aggregate count, no viewer data). Owner's list only */
  unopenedLinks?: number
  createdAt: string
  updatedAt: string
  startLat?: number | null
  startLng?: number | null
  elevationSummary?: Array<{ distance: number; elevation: number }>
  elevationGain?: number
  /** The stored D+ when it was higher than today's (saved before the 5 m dead band) */
  previousElevationGain?: number | null
}

/** GET /v1/auth/me: the account and its rider profile (set in the Ride app's Garage; null = the default rider) */
export interface User {
  id: string
  email: string
  name: string
  createdAt: string
  ftpW?: number | null
  ftpWkg?: number | null
  weightKg?: number | null
}

/** Route note form target: a map position for a new note, or an existing POI to edit */
export interface NoteEditorState {
  poiId?: string
  lat: number
  lng: number
}

export interface PoiSearchCoverage {
  categories: POICategoryKey[]
  routeCoords: [number, number][]
  /** Search radius in metres; unknown for POIs loaded from storage */
  radius?: number
  /**
   * The live place search was down: these POIs are the last known ones, fetched on this
   * date (ISO). Still good enough for gap bands, but worth saying
   */
  staleFrom?: string
  /** The places come from RidePlanner's own OSM import, made from map data of this date (ISO) */
  dataDate?: string
}

const HOT_DAY_KEY = 'refillHotDay'

function readHotDay(): boolean {
  try {
    return localStorage.getItem(HOT_DAY_KEY) === '1'
  } catch {
    return false
  }
}

function writeHotDay(hotDay: boolean) {
  try {
    localStorage.setItem(HOT_DAY_KEY, hotDay ? '1' : '0')
  } catch {
    // Private mode or storage full: the setting just won't survive a reload
  }
}

const EFFORT_KEY = 'rideEffort'
const POSITION_KEY = 'ridePosition'

/** A stored preset, or the default when missing, unknown or storage is blocked */
function readPreset<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const value = localStorage.getItem(key)
    return allowed.includes(value as T) ? value as T : fallback
  } catch {
    return fallback
  }
}

function writePreset(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Private mode or storage full: the preset just won't survive a reload
  }
}

const COL_PINS_KEY = 'colPinsMode'
const storedColPinsMode = () => readPreset<ColPinsMode>(COL_PINS_KEY, COL_PINS_MODES, 'auto')

/** Indices of a waypoint and the other half of its col pair (same col), in list order */
export function colGroup(wps: readonly PlannerWaypoint[], index: number): number[] {
  const col = wps[index]?.col
  if (!col) return [index]
  return wps.flatMap((w, i) => (w.col && w.col.colId === col.colId ? [i] : []))
}

/** Categories present in a POI list, used when POIs come from storage rather than a search */
function inferCoverage(pois: POI[], routeCoords: [number, number][]): PoiSearchCoverage | null {
  if (pois.length === 0) return null
  return { categories: [...new Set(pois.map((p) => p.category))], routeCoords }
}

interface RouteStore {
  // Route
  routeData: RouteData | null
  routeCoords: [number, number][]
  elevationData: ElevationPoint[]
  originalFitData: Uint8Array | null
  savedRouteId: string | null
  isRouteModified: boolean

  // User & Saved Routes
  currentUser: User | null
  userRoutes: SavedRoute[]

  // POIs
  pois: POI[]
  selectedPois: POI[]
  visibleCategories: POICategoryKey[]
  sharedPois: SharedPoi[]
  /**
   * What the current POIs cover: the categories searched and the route geometry they
   * were searched on. Refill gaps compare `routeCoords` by reference to spot a route
   * edited since the search.
   */
  poiSearch: PoiSearchCoverage | null
  /** Rider's hot day setting: lowers the refill gap threshold */
  isHotDay: boolean
  /** Open route note form, or null when closed */
  noteEditor: NoteEditorState | null

  // Planner
  plannerWaypoints: PlannerWaypoint[]
  routingProvider: RoutingProvider
  routingProfile: RoutingProfile
  /** The planner waypoints the line on screen was routed for; null for an opened or imported route */
  routeFor: PlannerWaypoint[] | null
  /** Earlier planner routes (undo), newest last, each with the waypoints it was routed for */
  routeHistory: RouteHistoryEntry[]

  // Multi-day stages
  /** Where each day ends (lib/stages). Empty = a one-day route */
  stages: StageSplit[]
  /** Clicks on the profile add a split, markers can be dragged */
  isEditingStages: boolean

  // UI
  activePanel: PanelName
  isSidebarCollapsed: boolean
  /** Present mode (team meetings on a projector): no sidebar or rail, dark, big figures */
  isPresenting: boolean
  is3DEnabled: boolean
  isHillshadeEnabled: boolean
  isTrainLayerEnabled: boolean
  mapStyle: MapStyleKey
  /** Route line on the map: magenta course line (default) or gradient bands. Kept in localStorage */
  routeColourMode: RouteColourMode
  /** Ride card depth: Summary (default for new riders) or Full data. Kept in localStorage */
  dataDensity: DataDensity
  /** Export and share dialog: open on a section, for the route on the map or a saved one */
  exportShare: ExportShareTarget | null
  isLoading: boolean
  loadingText: string
  /** A routing request is in flight (shown inline, never as a full-screen overlay) */
  isRouting: boolean
  toasts: Toast[]

  // Hover state for elevation chart
  hoveredPosition: { lng: number; lat: number } | null
  streetViewPosition: { lng: number; lat: number; heading?: number } | null
  isStreetViewEnabled: boolean
  isStreetViewExpanded: boolean
  selectedSegmentCoords: [number, number][] | null

  // Flyover. Everything is driven by one number, metres along the route: the controls and
  // the profile write it (seek, step), the camera loop reads it and advances it while playing
  isFlyoverActive: boolean
  /** Metres along the route the flight is at */
  flyoverDistanceM: number
  /**
   * Where the flight starts, metres (0 unless a part is flown, e.g. "Fly this climb"): the
   * pace is timed on [start, end], seeks, Replay and Play at the end stay inside it
   */
  flyoverStartM: number
  /** Where the flight ends, metres (the route's end unless a part is flown) */
  flyoverEndM: number
  flyoverPlaying: boolean
  /** Playback multiplier (lib/flyover-controls FLYOVER_RATES), uniform in distance */
  flyoverRate: number
  /** The rider dot on the map and the profile cursor, written by the camera loop */
  flyoverPosition: { lng: number; lat: number; distance: number } | null
  /**
   * The flight was opened by a share link (`?s=..&fly=..`): the sender's relief, for this view
   * only (never the rider's stored factor, relief-store), and X reads "Open in planner"
   */
  flyoverLink: { relief: ReliefFactor } | null
  /**
   * Where a share link pointed, once its flight is left (or on a device without 3D): the
   * profile cursor and the map dot. Shown only while `coords` is the line on the map
   */
  linkCursor: { distance: number; lng: number; lat: number; coords: [number, number][]; no3D: boolean } | null

  /** Surface read from our tiles for `for` (routes without BRouter way tags, hooks/use-surface.ts) */
  tileSurface: { for: ElevationPoint[]; segments: SurfaceSegment[] } | null
  setTileSurface: (value: { for: ElevationPoint[]; segments: SurfaceSegment[] } | null) => void

  // Wind layer
  windData: WindPoint[] | null
  /** The profile the forecast was fetched for. Another profile (edit, undo, new route) = stale */
  windFor: ElevationPoint[] | null
  /** The days' timing (stageTimingKey) the forecast was fetched for: day 2+ samples are timed on their own day */
  windStagesKey: string
  isWindLayerEnabled: boolean
  isLoadingWind: boolean
  showWindDepartureDialog: boolean
  /** Departure picked in the wind dialog. Also drives shop hours at the ETA. Null = next 08:00 */
  departureTime: Date | null
  /** Effort preset (share of FTP) and riding position (CdA) for every ETA. Kept in localStorage */
  rideEffort: Effort
  ridePosition: Position

  // No-go zones
  noGoZones: NoGoZone[]
  noGoZonesVisible: boolean
  hoveredZoneId: string | null
  isDrawingNoGo: boolean
  pendingNoGoVertices: [number, number][]
  showSaveNoGoDialog: boolean

  // Circle no-go zone drawing
  isDrawingCircle: boolean
  circleDrawPhase: 'center' | 'radius'
  pendingCircleCenter: [number, number] | null
  pendingCircleRadiusMeters: number

  // Cols
  /** The col sheet shows this col; null = closed */
  selectedColId: string | null
  /** Col pins on the map (Layers > Col pins): Auto (default), On or Off. Kept in localStorage */
  colPinsMode: ColPinsMode

  // Actions
  setRouteFromFit: (data: RouteData, raw: Uint8Array) => void
  setRouteFromGpx: (data: RouteData) => void
  /** A routed line, for `forWaypoints` (the waypoints the request was sent with; default: the current ones) */
  setRouteFromPlanner: (data: RouteData, forWaypoints?: PlannerWaypoint[]) => void
  setPois: (pois: POI[]) => void
  setPoiSearchResult: (pois: POI[], categories: POICategoryKey[], radius?: number, dates?: { staleFrom?: string; dataDate?: string }) => void
  toggleHotDay: () => void
  togglePoiSelection: (poi: POI) => void
  addAllPois: () => void
  clearSelectedPois: () => void
  removePoiFromSelection: (id: string) => void
  toggleCategory: (cat: POICategoryKey) => void
  addWaypoint: (wp: PlannerWaypoint) => void
  setPlannerWaypoints: (wps: PlannerWaypoint[]) => void
  insertWaypoint: (index: number, wp: PlannerWaypoint) => void
  reorderWaypoints: (fromIndex: number, toIndex: number) => void
  updateWaypoint: (index: number, pos: { lat: number; lng: number }) => void
  /** Removes the waypoint, and the other half of its col pair if it has one */
  removeWaypoint: (index: number) => void
  /** Undo: put back an earlier list, with its line when history still has it */
  restoreWaypoints: (wps: PlannerWaypoint[]) => void
  setSelectedColId: (id: string | null) => void
  setColPinsMode: (mode: ColPinsMode) => void
  clearRoute: () => void
  setRoutingProvider: (p: RoutingProvider) => void
  setRoutingProfile: (p: RoutingProfile) => void
  setActivePanel: (panel: PanelName) => void
  setSidebarCollapsed: (collapsed: boolean) => void
  setPresenting: (presenting: boolean) => void
  toggleSidebarCollapsed: () => void
  setMapStyle: (style: MapStyleKey) => void
  setRouteColourMode: (mode: RouteColourMode) => void
  setDataDensity: (density: DataDensity) => void
  openExportShare: (target?: ExportShareTarget) => void
  closeExportShare: () => void
  toggle3D: () => void
  toggleHillshade: () => void
  toggleTrainLayer: () => void
  setLoading: (loading: boolean, text?: string) => void
  setRouting: (routing: boolean) => void
  addToast: (message: string, type: Toast['type'], action?: Toast['action'], secondaryAction?: Toast['secondaryAction'], placement?: Toast['placement']) => void
  removeToast: (id: string) => void
  setHoveredPosition: (pos: { lng: number; lat: number } | null) => void
  setStreetViewPosition: (pos: { lng: number; lat: number; heading?: number } | null) => void
  setSelectedSegment: (coords: [number, number][] | null) => void
  toggleStreetView: () => void
  toggleStreetViewExpanded: () => void
  /**
   * Flies `fromM`..`toM` (lib/flyover-camera flightSpan; default the whole route), playing
   * unless `paused` or the rider prefers reduced motion. Seeks, steps and Replay stay inside
   * that part. A climb, a stretch or the final 10 km open paused: nothing autoplays but the
   * whole route the rider asked to fly. `link`: opened by a share link, with the sender's
   * relief for this view only
   */
  startFlyover: (opts?: { fromM?: number; toM?: number; paused?: boolean; link?: { relief: ReliefFactor } }) => void
  /**
   * A share link's `fly`: the whole-route flight paused at the km (never playing, on any
   * device), or with no 3D on this device the 2D map with the cursor at the km
   */
  openFlyLink: (link: FlyLink, has3D: boolean) => void
  stopFlyover: () => void
  setFlyoverPlaying: (playing: boolean) => void
  /** Moves the flight to `distanceM` (clamped to the flown part); pauses there at the end */
  seekFlyover: (distanceM: number) => void
  /** The camera loop: moves on by `deltaM` while playing and pauses at the end */
  advanceFlyover: (deltaM: number) => void
  setFlyoverRate: (rate: number) => void
  setFlyoverPosition: (pos: { lng: number; lat: number; distance: number } | null) => void

  // No-go zone actions
  startDrawingNoGo: () => void
  addNoGoVertex: (coord: [number, number]) => void
  finishDrawingNoGo: () => void
  cancelDrawingNoGo: () => void
  setNoGoZones: (zones: NoGoZone[]) => void
  addNoGoZone: (zone: NoGoZone) => void
  removeNoGoZone: (id: string) => void
  updateNoGoZone: (id: string, updates: Partial<NoGoZone>) => void
  setShowSaveNoGoDialog: (show: boolean) => void
  toggleNoGoZonesVisible: () => void
  setHoveredZoneId: (id: string | null) => void

  // Wind layer actions
  toggleWindLayer: () => void
  /** `forProfile` / `forStages`: what the forecast was fetched for (default: the current ones) */
  setWindData: (data: WindPoint[] | null, forProfile?: ElevationPoint[], forStages?: StageSplit[]) => void
  setIsLoadingWind: (loading: boolean) => void
  setShowWindDepartureDialog: (show: boolean) => void
  setDepartureTime: (time: Date | null) => void
  setRideEffort: (effort: Effort) => void
  setRidePosition: (position: Position) => void

  // Circle zone drawing actions
  startDrawingCircle: () => void
  setCircleCenter: (center: [number, number]) => void
  setPendingCircleRadiusMeters: (r: number) => void
  confirmCircle: () => void
  cancelDrawingCircle: () => void

  addCustomPoi: (poi: { lat: number; lng: number; name: string; category: POICategoryKey }) => void
  openNoteEditor: (state: NoteEditorState) => void
  closeNoteEditor: () => void
  /** Add a note snapped to the route. Returns the new POI id */
  addRouteNote: (input: { lat: number; lng: number; category: POICategoryKey; note: string }) => string
  updateRouteNote: (id: string, patch: { category: POICategoryKey; note: string }) => void
  /** Remove a POI from both the POI list and the export selection */
  removePoi: (id: string) => void
  loadPoisForRoute: (routeId: string, shareToken?: string) => Promise<void>
  setSharedPois: (pois: SharedPoi[]) => void
  addSharedPoiToStore: (poi: SharedPoi) => void
  removeSharedPoiFromStore: (id: string) => void

  // New backend-related actions
  setCurrentUser: (user: User | null) => void
  setUserRoutes: (routes: SavedRoute[]) => void
  setSavedRouteId: (id: string | null) => void
  /** `routeId` is null for someone else's route: it opens read-only and Save makes a copy */
  loadSavedRoute: (data: RouteData, routeId: string | null) => void
  removeUserRoute: (id: string) => void
  setIsRouteModified: (modified: boolean) => void

  /** Replace the day splits (clamped to the route); a saved route becomes modified */
  setStages: (stages: StageSplit[]) => void
  setEditingStages: (editing: boolean) => void
}

/**
 * The state for a new, shorter or restored waypoint list. The line is only swapped for a
 * history entry routed for exactly these points (see removeWaypoint); no points = no route
 */
function waypointsWithLine(s: RouteStore, newWaypoints: PlannerWaypoint[]): Partial<RouteStore> {
  if (newWaypoints.length === 0) {
    return {
      plannerWaypoints: [],
      routeCoords: [],
      elevationData: [],
      routeFor: null,
      routeHistory: [],
      selectedSegmentCoords: null,
      stages: [],
      isEditingStages: false,
    }
  }
  if (sameWaypoints(s.routeFor, newWaypoints)) return { plannerWaypoints: newWaypoints }
  const top = s.routeHistory[s.routeHistory.length - 1]
  if (top && sameWaypoints(top.waypoints, newWaypoints)) {
    return {
      plannerWaypoints: newWaypoints,
      routeCoords: top.routeCoords,
      elevationData: top.elevationData,
      routeFor: top.waypoints,
      routeHistory: s.routeHistory.slice(0, -1),
    }
  }
  return { plannerWaypoints: newWaypoints }
}

export const useRouteStore = create<RouteStore>((set, get) => ({
  routeData: null,
  routeCoords: [],
  elevationData: [],
  originalFitData: null,
  savedRouteId: null,
  isRouteModified: false,
  currentUser: null,
  userRoutes: [],
  pois: [],
  selectedPois: [],
  visibleCategories: [...ALL_CATEGORIES],
  sharedPois: [],
  poiSearch: null,
  isHotDay: readHotDay(),
  noteEditor: null,
  plannerWaypoints: [],
  routingProvider: (localStorage.getItem('routingProvider') as RoutingProvider) || 'brouter',
  routingProfile: (localStorage.getItem('routingProfile') as RoutingProfile) || 'road',
  routeFor: null,
  routeHistory: [],
  stages: [],
  isEditingStages: false,
  activePanel: 'plan',
  isSidebarCollapsed: false,
  isPresenting: false,
  is3DEnabled: false,
  isHillshadeEnabled: false,
  isTrainLayerEnabled: false,
  mapStyle: storedMapStyle(localStorage.getItem('mapStyle')),
  routeColourMode: localStorage.getItem('routeColourMode') === 'gradient' ? 'gradient' : 'course',
  dataDensity: localStorage.getItem('dataDensity') === 'full' ? 'full' : 'summary',
  exportShare: null,
  isLoading: false,
  loadingText: '',
  isRouting: false,
  toasts: [],
  hoveredPosition: null,
  streetViewPosition: null,
  isStreetViewEnabled: false,
  isStreetViewExpanded: false,
  selectedSegmentCoords: null,
  isFlyoverActive: false,
  flyoverDistanceM: 0,
  flyoverStartM: 0,
  flyoverEndM: 0,
  flyoverPlaying: false,
  flyoverRate: 1,
  flyoverPosition: null,
  flyoverLink: null,
  linkCursor: null,

  tileSurface: null,
  setTileSurface: (value) => set({ tileSurface: value }),

  windData: null,
  windFor: null,
  windStagesKey: '',
  isWindLayerEnabled: false,
  isLoadingWind: false,
  showWindDepartureDialog: false,
  departureTime: null,
  rideEffort: readPreset(EFFORT_KEY, EFFORTS, DEFAULT_EFFORT),
  ridePosition: readPreset(POSITION_KEY, POSITIONS, DEFAULT_POSITION),

  noGoZones: [],
  noGoZonesVisible: true,
  hoveredZoneId: null,
  isDrawingNoGo: false,
  pendingNoGoVertices: [],
  showSaveNoGoDialog: false,

  selectedColId: null,
  colPinsMode: storedColPinsMode(),

  isDrawingCircle: false,
  circleDrawPhase: 'center',
  pendingCircleCenter: null,
  pendingCircleRadiusMeters: 0,

  setRouteFromFit: (data, raw) =>
    set({
      // The Gain note says where the heights came from (the file's, or our tile measurement);
      // a file without heights keeps elevationMissing (its "—" says why) and no source
      routeData: data.elevationMissing ? data : { ...data, elevationSource: data.elevationSource ?? 'file' },
      routeCoords: data.coordinates,
      elevationData: data.elevationData,
      originalFitData: raw,
      // A file is a new route: never an update of the saved route shown before it
      savedRouteId: null,
      isRouteModified: false,
      plannerWaypoints: [],
      activePanel: 'plan',
      selectedSegmentCoords: null,
      // A different route, not an edit: the previous POI search doesn't cover it
      poiSearch: null,
      stages: [],
      isEditingStages: false,
      routeFor: null,
      routeHistory: [],
    }),

  setRouteFromGpx: (data) =>
    set({
      // The Gain note says where the heights came from (the file's, or our tile measurement);
      // a file without heights keeps elevationMissing (its "—" says why) and no source
      routeData: data.elevationMissing ? data : { ...data, elevationSource: data.elevationSource ?? 'file' },
      routeCoords: data.coordinates,
      elevationData: data.elevationData,
      originalFitData: null,
      savedRouteId: null,
      isRouteModified: false,
      plannerWaypoints: [],
      activePanel: 'plan',
      selectedSegmentCoords: null,
      poiSearch: null,
      stages: [],
      isEditingStages: false,
      routeFor: null,
      routeHistory: [],
    }),

  setRouteFromPlanner: (data, forWaypoints) =>
    set((s) => ({
      routeData: data,
      routeCoords: data.coordinates,
      elevationData: data.elevationData,
      originalFitData: null,
      isRouteModified: s.savedRouteId !== null ? true : s.isRouteModified,
      selectedSegmentCoords: null,
      // An edit keeps the days, minus any split now past the end of the route
      stages: clampStages(s.stages, computeRouteStats(data.elevationData).distance),
      routeFor: forWaypoints ?? s.plannerWaypoints,
      // Push previous route to history (capped at 20 entries)
      routeHistory: s.routeCoords.length > 0
        ? [...s.routeHistory, { routeCoords: s.routeCoords, elevationData: s.elevationData, waypoints: s.routeFor }].slice(-20)
        : s.routeHistory,
    })),

  setPois: (pois) => set((s) => ({ pois, poiSearch: inferCoverage(pois, s.routeCoords) })),

  setPoiSearchResult: (pois, categories, radius, dates) =>
    set((s) => ({
      pois,
      poiSearch: {
        categories,
        routeCoords: s.routeCoords,
        radius,
        ...(dates?.staleFrom ? { staleFrom: dates.staleFrom } : {}),
        ...(dates?.dataDate ? { dataDate: dates.dataDate } : {}),
      },
    })),

  toggleHotDay: () => set((s) => {
    writeHotDay(!s.isHotDay)
    return { isHotDay: !s.isHotDay }
  }),

  togglePoiSelection: (poi) => {
    const { selectedPois } = get()
    const idx = selectedPois.findIndex((p) => p.id === poi.id)
    if (idx === -1) {
      set({ selectedPois: [...selectedPois, poi] })
    } else {
      set({ selectedPois: selectedPois.filter((p) => p.id !== poi.id) })
    }
  },

  addAllPois: () => {
    const { pois, selectedPois } = get()
    const existing = new Set(selectedPois.map((p) => p.id))
    const newPois = pois.filter((p) => !existing.has(p.id))
    set({ selectedPois: [...selectedPois, ...newPois] })
  },

  clearSelectedPois: () => set({ selectedPois: [] }),

  removePoiFromSelection: (id) =>
    set((s) => ({ selectedPois: s.selectedPois.filter((p) => p.id !== id) })),

  addCustomPoi: ({ lat, lng, name, category }) => {
    const { elevationData, pois, selectedPois } = get()
    // Find distance along route using elevation data as proxy for route coords
    let distanceAlongRoute = 0
    if (elevationData.length > 0) {
      let minDist = Infinity
      let nearestIdx = 0
      for (let i = 0; i < elevationData.length; i++) {
        const d = Math.hypot(elevationData[i].lat - lat, elevationData[i].lng - lng)
        if (d < minDist) { minDist = d; nearestIdx = i }
      }
      distanceAlongRoute = elevationData[nearestIdx].distance
    }
    const poi: POI = {
      id: `custom-${Date.now()}`,
      name: name || 'POI',
      category,
      lat,
      lng,
      distanceFromRoute: 0,
      distanceAlongRoute,
    }
    set({ pois: [...pois, poi], selectedPois: [...selectedPois, poi] })
  },

  openNoteEditor: (state) => set({ noteEditor: state }),
  closeNoteEditor: () => set({ noteEditor: null }),

  addRouteNote: ({ lat, lng, category, note }) => {
    const { elevationData, visibleCategories } = get()
    const text = note.trim()
    const snapped = snapToRoute(elevationData, lat, lng) ?? { lat, lng, distanceAlongRoute: 0 }
    const poi: POI = {
      id: `custom-${Date.now()}`,
      name: noteTitle(category, text),
      category,
      ...snapped,
      distanceFromRoute: 0,
      ...(text ? { note: text } : {}),
    }
    set((s) => ({
      pois: [...s.pois, poi],
      selectedPois: [...s.selectedPois, poi],
      visibleCategories: visibleCategories.includes(category) ? visibleCategories : [...visibleCategories, category],
    }))
    return poi.id
  },

  updateRouteNote: (id, { category, note }) => {
    const text = note.trim()
    const patch = (p: POI): POI => {
      if (p.id !== id) return p
      const name = text ? noteTitle(category, text) : p.note ? POI_CATEGORIES[category].name : p.name
      const next: POI = { ...p, category, name }
      if (text) next.note = text
      else delete next.note
      return next
    }
    set((s) => ({ pois: s.pois.map(patch), selectedPois: s.selectedPois.map(patch) }))
  },

  removePoi: (id) =>
    set((s) => ({ pois: s.pois.filter((p) => p.id !== id), selectedPois: s.selectedPois.filter((p) => p.id !== id) })),

  loadPoisForRoute: async (routeId, shareToken) => {
    try {
      const { apiClient } = await import('../services/api-client')
      // Public share links are opened logged out: fall back to the read-only endpoint.
      // Unlisted links (`?s=`) read through the token, since the route may be private
      const loadedPois = shareToken
        ? await apiClient.loadSharedPois(shareToken)
        : await apiClient.loadPois(routeId).catch(() => apiClient.loadPublicPois(routeId))
      if (loadedPois.length > 0) {
        set((s) => ({ pois: loadedPois, selectedPois: loadedPois, poiSearch: inferCoverage(loadedPois, s.routeCoords) }))
      }
    } catch {
      // Silently ignore — POIs are optional
    }
  },

  setSharedPois: (pois) => set({ sharedPois: pois }),
  addSharedPoiToStore: (poi) => set((s) => ({ sharedPois: [...s.sharedPois, poi] })),
  removeSharedPoiFromStore: (id) => set((s) => ({ sharedPois: s.sharedPois.filter((p) => p.id !== id) })),

  toggleCategory: (cat) => {
    const { visibleCategories } = get()
    if (visibleCategories.includes(cat)) {
      set({ visibleCategories: visibleCategories.filter((c) => c !== cat) })
    } else {
      set({ visibleCategories: [...visibleCategories, cat] })
    }
  },

  // A rider's version of a race (RL2) keeps its locked point last: a new point goes before it
  addWaypoint: (wp) => set((s) => ({ plannerWaypoints: keepLockedLast([...s.plannerWaypoints, wp]) })),
  setPlannerWaypoints: (wps) => set({ plannerWaypoints: keepLockedLast(wps), activePanel: 'plan' }),

  insertWaypoint: (index, wp) =>
    set((s) => {
      const wps = [...s.plannerWaypoints]
      wps.splice(clampInsertIndex(s.plannerWaypoints, index), 0, wp)
      return { plannerWaypoints: keepLockedLast(wps) }
    }),

  // A col pair moves as one block: dropped on a row, it takes that row's place
  reorderWaypoints: (fromIndex, toIndex) =>
    set((s) => {
      const group = colGroup(s.plannerWaypoints, fromIndex)
      if (group.includes(toIndex) && group.length > 1) return {}
      const moved = group.map((i) => s.plannerWaypoints[i])
      const rest = s.plannerWaypoints.filter((_, i) => !group.includes(i))
      const target = s.plannerWaypoints[toIndex]
      const at = rest.indexOf(target)
      // Dragged down: land after the target row; up: before it
      rest.splice(toIndex > fromIndex ? at + 1 : at, 0, ...moved)
      return { plannerWaypoints: keepLockedLast(rest) }
    }),

  updateWaypoint: (index, pos) =>
    set((s) => {
      // The join of a race slice stays where the race passes (its marker can't be dragged)
      if (s.plannerWaypoints[index]?.locked) return {}
      const wps = [...s.plannerWaypoints]
      wps[index] = { ...wps[index], lat: pos.lat, lng: pos.lng }
      return { plannerWaypoints: wps }
    }),

  // Undo is keyed by waypoints, not by timing: the line is only swapped for a history entry
  // routed for exactly the points that remain. So a removal while a request is in flight
  // (the line on screen is still the one for the remaining points) keeps it, and an entry
  // from another plan is never brought back. PlanPanel re-routes when nothing matches
  removeWaypoint: (index) =>
    set((s) => {
      const group = colGroup(s.plannerWaypoints, index)
      return waypointsWithLine(s, s.plannerWaypoints.filter((_, i) => !group.includes(i)))
    }),

  restoreWaypoints: (wps) => set((s) => waypointsWithLine(s, keepLockedLast(wps))),
  setSelectedColId: (id) => set({ selectedColId: id }),
  setColPinsMode: (mode) => { writePreset(COL_PINS_KEY, mode); set({ colPinsMode: mode }) },

  clearRoute: () =>
    set({
      routeData: null,
      routeCoords: [],
      elevationData: [],
      originalFitData: null,
      plannerWaypoints: [],
      pois: [],
      selectedPois: [],
      poiSearch: null,
      savedRouteId: null,
      isRouteModified: false,
      windData: null,
      windFor: null,
      tileSurface: null,
      isWindLayerEnabled: false,
      showWindDepartureDialog: false,
      stages: [],
      isEditingStages: false,
      routeFor: null,
      routeHistory: [],
    }),

  setRoutingProvider: (p) => { localStorage.setItem('routingProvider', p); set({ routingProvider: p }) },
  setRoutingProfile: (p) => { localStorage.setItem('routingProfile', p); set({ routingProfile: p }) },
  setActivePanel: (panel) => set({ activePanel: panel }),
  setSidebarCollapsed: (collapsed) => set({ isSidebarCollapsed: collapsed }),
  setPresenting: (presenting) => set({ isPresenting: presenting }),
  toggleSidebarCollapsed: () => set((s) => ({ isSidebarCollapsed: !s.isSidebarCollapsed })),
  setMapStyle: (style) => { localStorage.setItem('mapStyle', style); set({ mapStyle: style }) },
  setRouteColourMode: (mode) => { localStorage.setItem('routeColourMode', mode); set({ routeColourMode: mode }) },
  setDataDensity: (density) => { localStorage.setItem('dataDensity', density); set({ dataDensity: density }) },
  openExportShare: (target = { section: 'export' }) => set({ exportShare: target }),
  closeExportShare: () => set({ exportShare: null }),
  toggle3D: () => set((s) => ({ is3DEnabled: !s.is3DEnabled })),
  toggleHillshade: () => set((s) => ({ isHillshadeEnabled: !s.isHillshadeEnabled })),
  toggleTrainLayer: () => set((s) => ({ isTrainLayerEnabled: !s.isTrainLayerEnabled })),
  setLoading: (loading, text) => set({ isLoading: loading, loadingText: text || '' }),
  setRouting: (routing) => set({ isRouting: routing }),

  addToast: (message, type, action, secondaryAction, placement) => {
    // Action toasts (e.g. "Log in") are not stacked: one visible copy is enough
    if (action && get().toasts.some((t) => t.message === message)) return
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    set((s) => ({ toasts: [...s.toasts, { id, message, type, action, ...(secondaryAction ? { secondaryAction } : {}), ...(placement ? { placement } : {}) }] }))
    setTimeout(() => get().removeToast(id), action ? 8000 : 4000)
  },

  removeToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  setHoveredPosition: (pos) => set({ hoveredPosition: pos }),
  setStreetViewPosition: (pos) => set({ streetViewPosition: pos }),
  setSelectedSegment: (coords) => set({ selectedSegmentCoords: coords }),
  toggleStreetView: () => set((s) => ({
    isStreetViewEnabled: !s.isStreetViewEnabled,
    streetViewPosition: s.isStreetViewEnabled ? null : s.streetViewPosition,
    isStreetViewExpanded: s.isStreetViewEnabled ? false : s.isStreetViewExpanded,
  })),
  toggleStreetViewExpanded: () => set((s) => ({ isStreetViewExpanded: !s.isStreetViewExpanded })),
  startFlyover: (opts = {}) => {
    const data = get().elevationData
    const total = data.length > 0 ? data[data.length - 1].distance : 0
    const part = opts.fromM !== undefined || opts.toM !== undefined
    const { startM, endM } = flightSpan({ total }, part ? [opts.fromM ?? 0, opts.toM ?? total] : null)
    set({
      isFlyoverActive: true,
      flyoverDistanceM: startM,
      flyoverStartM: startM,
      flyoverEndM: endM,
      flyoverPlaying: !opts.paused && !prefersReducedMotion(),
      flyoverPosition: null,
      flyoverLink: opts.link ?? null,
      linkCursor: null,
    })
  },
  openFlyLink: (link, has3D) => {
    const s = get()
    const total = s.elevationData.length > 0 ? s.elevationData[s.elevationData.length - 1].distance : 0
    const startM = flyStartM(link.km, total)
    if (has3D && s.elevationData.length >= 2) {
      // The whole route, paused at the km: the scrub, Replay and the end card cover all of it
      s.startFlyover({ paused: true, link: { relief: link.relief } })
      set({ flyoverDistanceM: startM })
      return
    }
    const at = pointAt(s.elevationData, startM)
    set({ linkCursor: at ? { distance: startM, ...at, coords: s.routeCoords, no3D: true } : null })
  },
  // Leaving a link's flight (X "Open in planner", Esc, Done) keeps its km as the profile cursor
  stopFlyover: () => set((s) => {
    const at = s.flyoverLink ? pointAt(s.elevationData, s.flyoverDistanceM) : null
    return {
      isFlyoverActive: false,
      flyoverPlaying: false,
      flyoverPosition: null,
      flyoverLink: null,
      ...(at ? { linkCursor: { distance: s.flyoverDistanceM, ...at, coords: s.routeCoords, no3D: false } } : {}),
    }
  }),
  setFlyoverPlaying: (playing) => set((s) => {
    if (!s.isFlyoverActive) return {}
    // Play at the end starts the flown part again
    if (playing && s.flyoverDistanceM >= s.flyoverEndM) return { flyoverPlaying: true, flyoverDistanceM: s.flyoverStartM }
    return { flyoverPlaying: playing }
  }),
  seekFlyover: (distanceM) => set((s) => {
    const d = Math.max(s.flyoverStartM, clampDistance(distanceM, s.flyoverEndM))
    return { flyoverDistanceM: d, flyoverPlaying: s.flyoverPlaying && d < s.flyoverEndM }
  }),
  advanceFlyover: (deltaM) => set((s) => {
    if (!s.isFlyoverActive || !s.flyoverPlaying) return {}
    const d = clampDistance(s.flyoverDistanceM + deltaM, s.flyoverEndM)
    return { flyoverDistanceM: d, flyoverPlaying: d < s.flyoverEndM }
  }),
  setFlyoverRate: (rate) => set({ flyoverRate: rate }),
  setFlyoverPosition: (pos) => set({ flyoverPosition: pos }),

  // Wind layer actions
  toggleWindLayer: () => {
    const { routeCoords, windData, isWindLayerEnabled, addToast } = get()
    if (routeCoords.length < 2) {
      addToast('Load a route first', 'info')
      return
    }
    if (!windData) {
      set({ showWindDepartureDialog: true })
    } else {
      set({ isWindLayerEnabled: !isWindLayerEnabled })
    }
  },
  setWindData: (data, forProfile, forStages) => set({
    windData: data,
    windFor: data ? forProfile ?? get().elevationData : null,
    windStagesKey: stageTimingKey(forStages ?? get().stages),
    isWindLayerEnabled: data !== null,
  }),
  setIsLoadingWind: (loading) => set({ isLoadingWind: loading }),
  setShowWindDepartureDialog: (show) => set({ showWindDepartureDialog: show }),
  setDepartureTime: (time) => set({ departureTime: time }),
  setRideEffort: (effort) => { writePreset(EFFORT_KEY, effort); set({ rideEffort: effort }) },
  setRidePosition: (position) => { writePreset(POSITION_KEY, position); set({ ridePosition: position }) },

  // No-go zone actions
  startDrawingNoGo: () => set({ isDrawingNoGo: true, pendingNoGoVertices: [] }),
  addNoGoVertex: (coord) => set((s) => ({ pendingNoGoVertices: [...s.pendingNoGoVertices, coord] })),
  finishDrawingNoGo: () => set({ isDrawingNoGo: false, showSaveNoGoDialog: true }),
  cancelDrawingNoGo: () => set({ isDrawingNoGo: false, pendingNoGoVertices: [], showSaveNoGoDialog: false }),
  setNoGoZones: (zones) => set({ noGoZones: zones }),
  addNoGoZone: (zone) => set((s) => ({ noGoZones: [...s.noGoZones, zone] })),
  removeNoGoZone: (id) => set((s) => ({ noGoZones: s.noGoZones.filter((z) => z.id !== id) })),
  updateNoGoZone: (id, updates) =>
    set((s) => ({ noGoZones: s.noGoZones.map((z) => (z.id === id ? { ...z, ...updates } : z)) })),
  setShowSaveNoGoDialog: (show) => set({ showSaveNoGoDialog: show }),
  toggleNoGoZonesVisible: () => set((s) => ({ noGoZonesVisible: !s.noGoZonesVisible })),
  setHoveredZoneId: (id) => set({ hoveredZoneId: id }),

  startDrawingCircle: () => set({
    isDrawingCircle: true,
    circleDrawPhase: 'center',
    pendingCircleCenter: null,
    pendingCircleRadiusMeters: 0,
    // Exit polygon drawing if active
    isDrawingNoGo: false,
    pendingNoGoVertices: [],
    showSaveNoGoDialog: false,
  }),

  setCircleCenter: (center) => set({
    pendingCircleCenter: center,
    circleDrawPhase: 'radius',
  }),

  setPendingCircleRadiusMeters: (r) => set({ pendingCircleRadiusMeters: r }),

  confirmCircle: () => {
    const { pendingCircleCenter, pendingCircleRadiusMeters, routingProfile } = get()
    if (!pendingCircleCenter || pendingCircleRadiusMeters < 10) return

    // Build circle polygon approximation (64 points)
    const steps = 64
    const R = 6371000
    const lat0 = pendingCircleCenter[1] * Math.PI / 180
    const dLat = (pendingCircleRadiusMeters / R) * (180 / Math.PI)
    const dLng = (pendingCircleRadiusMeters / (R * Math.cos(lat0))) * (180 / Math.PI)
    const ring: [number, number][] = Array.from({ length: steps }, (_, i) => {
      const angle = (i / steps) * 2 * Math.PI
      return [
        pendingCircleCenter[0] + dLng * Math.sin(angle),
        pendingCircleCenter[1] + dLat * Math.cos(angle),
      ]
    })
    ring.push(ring[0]) // close

    const zone: NoGoZone = {
      id: `circle-${Date.now()}`,
      profile: routingProfile,
      geometry: { type: 'Polygon', coordinates: [ring] },
      centerLng: pendingCircleCenter[0],
      centerLat: pendingCircleCenter[1],
      radiusMeters: pendingCircleRadiusMeters,
      createdAt: new Date().toISOString(),
      sessionOnly: true,
      isCircle: true,
    }

    set((s) => ({
      noGoZones: [...s.noGoZones, zone],
      isDrawingCircle: false,
      circleDrawPhase: 'center',
      pendingCircleCenter: null,
      pendingCircleRadiusMeters: 0,
    }))
  },

  cancelDrawingCircle: () => set({
    isDrawingCircle: false,
    circleDrawPhase: 'center',
    pendingCircleCenter: null,
    pendingCircleRadiusMeters: 0,
  }),

  // New backend-related actions
  setCurrentUser: (user) => set({ currentUser: user }),
  setUserRoutes: (routes) => set({ userRoutes: routes }),
  setSavedRouteId: (id) => set({ savedRouteId: id }),

  loadSavedRoute: (data, routeId) =>
    set((s) => ({
      routeData: data,
      routeCoords: data.coordinates,
      elevationData: data.elevationData,
      originalFitData: null,
      savedRouteId: routeId,
      isRouteModified: false,
      plannerWaypoints: [],
      routeFor: null,
      routeHistory: [],
      poiSearch: null,
      stages: clampStages(data.stages, computeRouteStats(data.elevationData).distance || data.totalDistance),
      isEditingStages: false,
      activePanel: s.activePanel === 'plan' ? 'routes' : s.activePanel,
    })),

  removeUserRoute: (id) =>
    set((s) => ({
      userRoutes: s.userRoutes.filter((r) => r.id !== id),
      savedRouteId: s.savedRouteId === id ? null : s.savedRouteId,
      isRouteModified: s.savedRouteId === id ? false : s.isRouteModified,
    })),

  setIsRouteModified: (modified) => set({ isRouteModified: modified }),

  setStages: (stages) => set((s) => ({
    stages: clampStages(stages, computeRouteStats(s.elevationData).distance),
    isRouteModified: s.savedRouteId !== null ? true : s.isRouteModified,
  })),
  setEditingStages: (editing) => set({ isEditingStages: editing }),
}))

/**
 * Road-class km of the route on screen, or null when unknown: files, saved routes, OSRM and
 * Valhalla, or after an undo brought back an older profile than the one routed
 */
export function selectRoadStats(s: Pick<RouteStore, 'elevationData' | 'routeData'>): RoadStats | null {
  const stats = s.routeData?.roadStats
  if (!stats || s.routeData?.elevationData !== s.elevationData || stats.totalKm <= 0) return null
  return stats
}

/**
 * Why the main-roads figure is missing, so the UI can say so instead of just hiding it
 * (types MainRoadsReason): the provider (OSRM / Valhalla), an imported file, a saved or
 * shared route, an edit that brought back another line, or BRouter sent no road classes.
 * Null when the figure is shown, or there is no route. 'routing' / 'failed' are the caller's
 * (useRouteQuality, from the route check)
 */
export type RoadStatsMissing = Exclude<MainRoadsReason, 'routing' | 'failed'>

export function selectRoadStatsMissing(
  s: Pick<RouteStore, 'elevationData' | 'routeData' | 'routingProvider'>,
): RoadStatsMissing | null {
  if (!s.routeData || s.elevationData.length < 2 || selectRoadStats(s)) return null
  const stats = s.routeData.roadStats
  if (stats === undefined) return s.routeData.elevationSource ? 'file' : 'saved'
  if (stats === null) return s.routingProvider === 'brouter' ? 'none' : s.routingProvider
  return stats.totalKm > 0 ? 'edited' : 'none'
}

/**
 * Surface stretches of the profile on screen: BRouter's way tags when this profile is the
 * routed one, else what the tiles gave for this exact profile. Null while unknown
 */
export function selectSurface(s: Pick<RouteStore, 'elevationData' | 'routeData' | 'tileSurface'>): SurfaceSegment[] | null {
  const routed = s.routeData?.surface
  if (routed && routed.length > 0 && s.routeData?.elevationData === s.elevationData) return routed
  if (s.tileSurface && s.tileSurface.for === s.elevationData) return s.tileSurface.segments
  return null
}

/** A forecast is loaded but for another profile than the one on screen (route edited, undone or replaced) */
export function selectWindStale(s: Pick<RouteStore, 'windData' | 'windFor' | 'elevationData'>): boolean {
  return s.windData !== null && s.windFor !== s.elevationData
}

/**
 * The days were split or moved since the forecast was fetched: later days read the wind
 * at the old day timing. Still used (it's the same weather, hours apart), but labelled
 */
export function selectWindDaysStale(s: Pick<RouteStore, 'windData' | 'windStagesKey' | 'stages'>): boolean {
  return s.windData !== null && s.windStagesKey !== stageTimingKey(s.stages)
}

const statsFallback = new WeakMap<RouteData, RouteStats>()

/**
 * Headline distance + D+ for the loaded route. Every surface (top bar, plan panel,
 * profile) must read these numbers from here so they always agree.
 */
export function selectRouteStats(s: Pick<RouteStore, 'elevationData' | 'routeData'>): RouteStats {
  if (s.elevationData.length > 1 || !s.routeData) return computeRouteStats(s.elevationData)
  // No profile (e.g. a file without elevation): fall back to the stored distance
  let stats = statsFallback.get(s.routeData)
  if (!stats) {
    stats = { distance: s.routeData.totalDistance, gain: 0 }
    statsFallback.set(s.routeData, stats)
  }
  return stats
}
