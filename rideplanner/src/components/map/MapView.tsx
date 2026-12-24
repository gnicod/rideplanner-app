import { useTranslation } from 'react-i18next'
import { currentOwner, DEVICE } from '../../lib/access'
import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { Flag, Play } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import Map, { Source, Layer, Marker, type MapRef, type MapLayerMouseEvent, type MapLayerTouchEvent } from 'react-map-gl/maplibre'
import maplibregl from 'maplibre-gl'
import { useRouteStore } from '../../store/route-store'
import { requestLocationWatch, useGeolocation } from '../../hooks/use-geolocation'
import { deviceRegionView } from '../../lib/device-region'
import { planLock } from '../../lib/race-mine'
import { courseMarker } from '../../lib/course-markers'

import { TERRAIN_SOURCE, TERRAIN_ATTRIBUTION, POI_CATEGORIES } from '../../config/constants'
import { useMapStyle } from '../../hooks/use-map-style'
import { hillshadeBeforeId } from '../../lib/map-styles'
import { findNearestElevationPoint, findNearestElevationPointIndex, routeHeadingAt, gradientColor } from '../../utils/geo'
import { NoGoZoneLayer } from './NoGoZoneLayer'
import { WindLayer } from './WindLayer'
import { ColsLayer } from './ColsLayer'
import { UnpavedStretchLayer } from './UnpavedStretchLayer'
import { DescentStretchLayer } from './DescentStretchLayer'
import { FinaleStretchLayer } from './FinaleStretchLayer'
import { ColDetourLayer } from './ColDetourLayer'
import { SayLoopsLayer } from './SayLoopsLayer'
import { StageMarkers } from './StageMarkers'
import { RouteNotePopup } from './RouteNotePopup'
import { poiMarkerAt } from '../../lib/route-notes'
import { isOverlayTarget, movedPastSlop } from '../../lib/map-tap'
import { FLYOVER_INSET_VARS } from '../../lib/flyover-controls'
import { hasGainData } from '../../lib/target-check'
import { POI_ICONS } from '../../config/poi-icons'
import { COURSE, DATA, GRADE, MAP_STYLE } from '../../config/palette'
import { isPhoneLayout, SHEET_PEEK, routeSheetHalf } from '../../lib/sheet-detents'
import { markPlanEdit, planHoldsPeekNow } from '../../hooks/use-plan-peek'
import { SHEET_INSET_EVENT, shouldRefit } from '../../lib/sheet-fit'
import { canCloseLoop, tapNearStart } from '../../lib/close-loop'
import { CloseLoopPrompt } from './CloseLoopPrompt'
import { useReliefStore } from '../../store/relief-store'
import { LinkCursorMarker } from './LinkCursorMarker'
import { captureCamera, PITCH_3D, restoreCamera, terrainExaggeration, type CameraState } from '../../lib/map-camera-state'
import { cameraAt, FLYOVER_CLEARANCE_M, metersPerSecond, prepareFlyoverRoute, tilesAhead } from '../../lib/flyover-camera'
import { centerFrom, followGround, followZoom, GROUND_SMOOTH_S, smoothDamp, smoothedCameraAt, springAt, zoomLookAheadM, zoomNeededAhead } from '../../lib/flyover-smooth'
import { createTilePrefetcher, prefetchableSources, sourceZoom, tileUrl, type SourceLike } from '../../lib/tile-prefetch'
import type { POICategoryKey, RouteColourMode } from '../../types'

/** SVG markup of a lucide glyph, rendered once per category for the map pin images */
function iconMarkup(Icon: LucideIcon, size: number, color: string): string {
  const host = document.createElement('div')
  const root = createRoot(host)
  flushSync(() => root.render(createElement(Icon, { size, color, strokeWidth: 2.25 })))
  const markup = host.innerHTML
  root.unmount()
  return markup
}

/** Before any route: the device's country (time zone, then locale), not a fixed city */
const INITIAL_VIEW = deviceRegionView()

/** The map centre for the place search's bias (GeoSearch) */
type CenterBridge = Window & { __mapGetCenter?: () => { lng: number; lat: number } | null }
type CameraBridge = Window & {
  __mapCamera?: () => { lng: number; lat: number; zoom: number; pitch: number; bearing: number; exaggeration: number | null } | null
}


/**
 * Map pin: a teardrop in the category colour with a white rim and a white lucide glyph.
 * A place added to the route gets a course-magenta rim (it is part of your course)
 */
function createMarkerSVG(color: string, glyph: string, selected = false) {
  const stroke = selected ? COURSE.line : COURSE.casing
  const sw = selected ? 3 : 2
  const sz = selected ? 44 : 40
  const r = sz / 2 - 4
  const icon = 18
  const placed = glyph.replace('<svg', `<svg x="${sz / 2 - icon / 2}" y="${sz / 2 - 4 - icon / 2}"`)
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${sz}" height="${sz + 8}" viewBox="0 0 ${sz} ${sz + 8}"><path d="M${sz / 2} ${sz + 6} L${sz / 2 - 8} ${sz - 8} A${r} ${r} 0 1 1 ${sz / 2 + 8} ${sz - 8} Z" fill="${color}" stroke="${stroke}" stroke-width="${sw}"/>${placed}</svg>`,
  )}`
}

/** The map's right-hand control column on desktop (layers, locate, undo): a fit keeps the route clear of it */
const DESKTOP_CONTROLS_PX = 72
/** Phones: the map buttons' column on the right (16 px margin + 44 px buttons) plus half a col pin */
const PHONE_CONTROLS_PX = 76

/** The flat 2D view of the whole route, as a camera to land on after a share link's flight */
function routeFitCamera(map: maplibregl.Map, coords: [number, number][]): CameraState | null {
  if (coords.length < 2) return null
  const bounds = coords.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(coords[0], coords[0]))
  const cam = map.cameraForBounds(bounds, { padding: fitPadding(map.getContainer(), 50), maxZoom: 14 })
  if (!cam?.center || cam.zoom === undefined) return null
  const c = maplibregl.LngLat.convert(cam.center)
  return { center: [c.lng, c.lat], zoom: cam.zoom, pitch: 0, bearing: 0, is3D: false, exaggeration: null, elevation: 0 }
}

/**
 * Padding for every route fit. Desktop: `pad` all round. The sidebar and the docked ride
 * card sit beside and under the map, not over it (see syncMapSize for the card); the col
 * card does sit over it, so the left side clears it while it is open.
 * Phones: the ride sheet floats over the bottom, so keep the route above it: its current
 * height, and at least the detent it opens at (a fit can run before the sheet has mounted):
 * half, or peek while the plan is still being drawn (lib/plan-peek), so the route fills the
 * map above the peek sheet. A band of 120 px always stays for the route
 */
function fitPadding(container: HTMLElement, pad: number) {
  if (!isPhoneLayout()) {
    // The col card (top left, over the map) while it is open: keep the route right of it,
    // as long as that leaves the route a usable width
    const card = parseFloat(document.documentElement.style.getPropertyValue('--map-col-card-inset')) || 0
    const right = Math.max(pad, DESKTOP_CONTROLS_PX)
    const cardLeft = card + Math.min(pad, 40)
    const left = card > 0 && container.clientWidth - cardLeft - right >= 320 ? Math.max(pad, cardLeft) : pad
    return { top: pad, right, bottom: pad, left }
  }
  const inset = parseFloat(document.documentElement.style.getPropertyValue('--map-sheet-inset')) || 0
  const viewH = window.visualViewport?.height ?? window.innerHeight
  const sheet = Math.max(inset, planHoldsPeekNow() ? SHEET_PEEK : routeSheetHalf(viewH))
  const side = Math.min(pad, 40)
  const wind = document.getElementById('wind-readout')?.offsetHeight ?? 0
  const bottom = Math.min(sheet + side + wind, Math.max(side, container.clientHeight - side - 120))
  // Right: clear of the map buttons' column, so a col pin at the climb's top is not under it
  return { top: side + 44, right: Math.max(side, PHONE_CONTROLS_PX), bottom, left: side }
}

/**
 * The docked ride card (desktop) mounts in the same render as the first route, and shrinks
 * the map's box. MapLibre only notices on its next resize observer tick, so a fit run now
 * would frame the route in the old, taller map and part of it would end under the card.
 * Take the new size first
 */
function syncMapSize(map: maplibregl.Map) {
  const box = map.getContainer()
  const canvas = map.getCanvas()
  if (canvas.clientWidth !== box.clientWidth || canvas.clientHeight !== box.clientHeight) map.resize()
}

/**
 * MapLibre 5.17: an easeTo with terrain on freezes the centre's elevation and only an ease with
 * `freezeElevation` (or a drag) unfreezes it. Until then the camera keeps the height the ease
 * ended at, and as terrain tiles load the view drifts off its centre (after a flight: the
 * flight's height, ~300 px off). Once the ease ends, a zero-length `freezeElevation` ease
 * unfreezes it and puts the centre back on the ground. Register before the easeTo
 */
function settleElevationAfterEase(map: maplibregl.Map) {
  map.once('moveend', () => {
    if (map.getTerrain()) map.easeTo({ duration: 0, freezeElevation: true })
  })
}

/** e2e and debug: the route's box on screen (viewport CSS px), to check fits */
type RouteBoxBridge = Window & { __mapRouteBox?: () => { top: number; bottom: number; left: number; right: number } | null }

function routePaint(mode: RouteColourMode) {
  return mode === 'course'
    ? { halo: COURSE.halo, casing: COURSE.casing, casingWidth: 9.5, line: COURSE.line as string | unknown[] }
    : { halo: null, casing: GRADE.light.casing, casingWidth: 7.5, line: ['get', 'color'] as string | unknown[] }
}

export function MapView() {
  const mapRef = useRef<MapRef>(null)
  /** The last fit asked for through __mapFitBounds, for the phone sheet refit */
  const lastFitRef = useRef<{ bounds: maplibregl.LngLatBounds; padding: number; bottom: number; at: number } | null>(null)
  const { t } = useTranslation()
  const [mapLoaded, setMapLoaded] = useState(false)
  const [showMapLoader, setShowMapLoader] = useState(true)
  // Slow or unavailable tiles must never leave the map covered indefinitely.
  useEffect(() => {
    if (mapLoaded) return
    const timeout = window.setTimeout(() => setShowMapLoader(false), 3500)
    return () => window.clearTimeout(timeout)
  }, [mapLoaded])
  const [imagesLoaded, setImagesLoaded] = useState(false)

  const routeCoords = useRouteStore((s) => s.routeCoords)
  const pois = useRouteStore((s) => s.pois)
  const selectedPois = useRouteStore((s) => s.selectedPois)
  const visibleCategories = useRouteStore((s) => s.visibleCategories)
  const plannerWaypoints = useRouteStore((s) => s.plannerWaypoints)
  const lockedPlan = planLock(plannerWaypoints) !== null
  const activePanel = useRouteStore((s) => s.activePanel)
  const storedMapStyle = useRouteStore((s) => s.mapStyle)
  const isPresenting = useRouteStore((s) => s.isPresenting)
  // Present mode is dark: the Dark map while presenting, the rider's own map back on exit
  // (never stored). Satellite stays: it is a choice of content, and dark enough already
  const mapStyle = isPresenting && storedMapStyle !== 'satellite' ? 'dark' : storedMapStyle
  const resolvedStyle = useMapStyle(mapStyle)
  const hillshadeBefore = hillshadeBeforeId(resolvedStyle)
  const shade = mapStyle === 'dark' ? MAP_STYLE.hillshade.dark : MAP_STYLE.hillshade.light
  const hillshadePaint = {
    'hillshade-exaggeration': 0.5,
    'hillshade-shadow-color': shade.shadow,
    'hillshade-highlight-color': shade.highlight,
    'hillshade-accent-color': shade.accent,
  }
  const routeColourMode = useRouteStore((s) => s.routeColourMode)
  const is3DEnabled = useRouteStore((s) => s.is3DEnabled)
  const isHillshadeEnabled = useRouteStore((s) => s.isHillshadeEnabled)
  const isTrainLayerEnabled = useRouteStore((s) => s.isTrainLayerEnabled)
  const hoveredPosition = useRouteStore((s) => s.hoveredPosition)
  const streetViewPosition = useRouteStore((s) => s.streetViewPosition)
  const addWaypoint = useRouteStore((s) => s.addWaypoint)
  const updateWaypoint = useRouteStore((s) => s.updateWaypoint)
  const insertWaypoint = useRouteStore((s) => s.insertWaypoint)
  const isFlyoverActive = useRouteStore((s) => s.isFlyoverActive)
  const stopFlyover = useRouteStore((s) => s.stopFlyover)
  const setFlyoverPosition = useRouteStore((s) => s.setFlyoverPosition)
  const elevationData = useRouteStore((s) => s.elevationData)
  const setStreetViewPosition = useRouteStore((s) => s.setStreetViewPosition)
  const isStreetViewEnabled = useRouteStore((s) => s.isStreetViewEnabled)
  const selectedSegmentCoords = useRouteStore((s) => s.selectedSegmentCoords)
  const isDrawingNoGo = useRouteStore((s) => s.isDrawingNoGo)
  const pendingNoGoVertices = useRouteStore((s) => s.pendingNoGoVertices)
  const addNoGoVertex = useRouteStore((s) => s.addNoGoVertex)
  const finishDrawingNoGo = useRouteStore((s) => s.finishDrawingNoGo)
  const cancelDrawingNoGo = useRouteStore((s) => s.cancelDrawingNoGo)
  const isDrawingCircle = useRouteStore((s) => s.isDrawingCircle)
  const circleDrawPhase = useRouteStore((s) => s.circleDrawPhase)
  const pendingCircleCenter = useRouteStore((s) => s.pendingCircleCenter)
  const setCircleCenter = useRouteStore((s) => s.setCircleCenter)
  const setPendingCircleRadiusMeters = useRouteStore((s) => s.setPendingCircleRadiusMeters)
  const confirmCircle = useRouteStore((s) => s.confirmCircle)
  const cancelDrawingCircle = useRouteStore((s) => s.cancelDrawingCircle)
  const userPos = useGeolocation()
  const userPosRef = useRef(userPos)
  // Locate was tapped before the first fix: fly there as soon as it arrives
  const flyToFirstFixRef = useRef(false)
  useEffect(() => {
    userPosRef.current = userPos
    if (!userPos || !flyToFirstFixRef.current) return
    flyToFirstFixRef.current = false
    mapRef.current?.flyTo({ center: [userPos.lng, userPos.lat], zoom: 15, duration: 1000 })
  }, [userPos])
  const [hasCentered, setHasCentered] = useState(false)
  // "Close the loop?" after a tap on or next to the start
  const [askCloseLoop, setAskCloseLoop] = useState(false)
  // A drag of the start marker ends with a click on it: that one is not a tap
  const markerDraggedAt = useRef(0)
  const flyoverRef = useRef<number | null>(null)
  // The rider's camera before the flight, put back when it ends (lib/map-camera-state)
  const flyoverSavedRef = useRef<CameraState | null>(null)
  // Terrain exaggeration (Layers > 3D terrain): true relief unless the rider picked more
  const relief = useReliefStore((s) => s.relief)
  // 3D as the map last applied it: a factor change or a style switch never re-tilts the camera
  const last3DRef = useRef(false)

  // Route drag state
  const isDraggingRoute = useRef(false)
  const routeDragStartPixel = useRef<{ x: number; y: number } | null>(null)
  const routeDragCurrentPos = useRef<{ lng: number; lat: number } | null>(null)
  // Last finger position of a touch route drag, in px: a tap (no real move) never inserts
  const routeDragLastPixel = useRef<{ x: number; y: number } | null>(null)
  const [routeDragPreview, setRouteDragPreview] = useState<{ lng: number; lat: number } | null>(null)

  // Accuracy circle around user position (same haversine approach as no-go zone circles)
  const accuracyCircleGeoJSON = useMemo(() => {
    if (!userPos?.accuracy || userPos.accuracy <= 0) {
      return { type: 'FeatureCollection' as const, features: [] }
    }
    const { lng, lat, accuracy } = userPos
    const R = 6371000
    const pts = 64
    const coords: [number, number][] = Array.from({ length: pts }, (_, i) => {
      const angle = (i / pts) * 2 * Math.PI
      const d = accuracy / R
      const lat2 = Math.asin(Math.sin(lat * Math.PI / 180) * Math.cos(d) + Math.cos(lat * Math.PI / 180) * Math.sin(d) * Math.cos(angle))
      const lng2 = lng * Math.PI / 180 + Math.atan2(Math.sin(angle) * Math.sin(d) * Math.cos(lat * Math.PI / 180), Math.cos(d) - Math.sin(lat * Math.PI / 180) * Math.sin(lat2))
      return [lng2 * 180 / Math.PI, lat2 * 180 / Math.PI]
    })
    coords.push(coords[0])
    return {
      type: 'Feature' as const,
      properties: {},
      geometry: { type: 'Polygon' as const, coordinates: [coords] },
    }
  }, [userPos])

  const routeGeoJSON = useMemo(() => {
    if (elevationData.length >= 2) {
      // Smooth gradients — window capped at min(200m, totalD/4) for short routes
      const totalD = elevationData[elevationData.length - 1].distance
      const halfWin = Math.min(100, totalD / 4)
      const smoothed = elevationData.map((_, i) => {
        const dCenter = elevationData[i].distance
        let lo = i, hi = i
        while (lo > 0 && dCenter - elevationData[lo - 1].distance < halfWin) lo--
        while (hi < elevationData.length - 1 && elevationData[hi + 1].distance - dCenter < halfWin) hi++
        const rise = elevationData[hi].elevation - elevationData[lo].elevation
        const run = elevationData[hi].distance - elevationData[lo].distance
        return run > 1 ? (rise / run) * 100 : 0
      })
      return {
        type: 'FeatureCollection' as const,
        features: elevationData.slice(0, -1).map((pt, i) => {
          const gradPct = (smoothed[i] + smoothed[i + 1]) / 2
          return {
            type: 'Feature' as const,
            properties: { color: gradientColor(gradPct) },
            geometry: {
              type: 'LineString' as const,
              coordinates: [[pt.lng, pt.lat], [elevationData[i + 1].lng, elevationData[i + 1].lat]],
            },
          }
        }),
      }
    }
    if (routeCoords.length > 0) {
      return {
        type: 'Feature' as const,
        properties: { color: COURSE.line },
        geometry: { type: 'LineString' as const, coordinates: routeCoords },
      }
    }
    return { type: 'FeatureCollection' as const, features: [] }
  }, [elevationData, routeCoords])

  // One unbroken line for the casing and halo: per-segment features would stack their
  // translucent round caps into dark beads at every joint
  const routeOutlineGeoJSON = useMemo(() => {
    const coords = elevationData.length >= 2
      ? elevationData.map((p) => [p.lng, p.lat] as [number, number])
      : routeCoords
    if (coords.length < 2) return { type: 'FeatureCollection' as const, features: [] }
    return {
      type: 'Feature' as const,
      properties: {},
      geometry: { type: 'LineString' as const, coordinates: coords },
    }
  }, [elevationData, routeCoords])
  // No elevation in the file (a flat 0 m line): no gradient to colour, so the course colour
  const hasGrades = useMemo(() => hasGainData(elevationData), [elevationData])
  const paint = routePaint(hasGrades ? routeColourMode : 'course')

  const visiblePois = pois.filter((p) => visibleCategories.includes(p.category))
  const poiGeoJSON = {
    type: 'FeatureCollection' as const,
    features: visiblePois.map((p) => ({
      type: 'Feature' as const,
      properties: { id: p.id, category: p.category },
      geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] },
    })),
  }

  const selectedPoiGeoJSON = {
    type: 'FeatureCollection' as const,
    features: selectedPois.map((p) => ({
      type: 'Feature' as const,
      properties: { id: p.id, category: p.category },
      geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] },
    })),
  }

  const handleMapLoad = useCallback(() => {
    const map = mapRef.current?.getMap()
    if (!map) return
    // Readiness flag for e2e tests: map clicks only work once the style has loaded
    map.getContainer().dataset.loaded = 'true'

    // Phones: MapLibre opens the compact attribution on load. Start collapsed to its "i" button
    // (the class is added when the first attribution text arrives, so wait for it once)
    const collapseAttribution = () => {
      const el = map.getContainer().querySelector('.maplibregl-ctrl-attrib.maplibregl-compact-show')
      if (!el) return
      el.classList.remove('maplibregl-compact-show')
      map.off('styledata', collapseAttribution)
      map.off('sourcedata', collapseAttribution)
    }
    map.on('styledata', collapseAttribution)
    map.on('sourcedata', collapseAttribution)
    collapseAttribution()

    // Add terrain source
    if (!map.getSource('terrain')) {
      map.addSource('terrain', TERRAIN_SOURCE)
    }

    // Load marker images
    const categories = Object.entries(POI_CATEGORIES)
    const promises = categories.flatMap(([key, cat]) => {
      const glyph = iconMarkup(POI_ICONS[key as POICategoryKey], 18, COURSE.casing)
      return [
        { name: key, svg: createMarkerSVG(cat.color, glyph), size: 40 },
        { name: `${key}-selected`, svg: createMarkerSVG(cat.color, glyph, true), size: 44 },
      ]
    }).map(({ name, svg, size }) =>
      new Promise<void>((resolve) => {
        // Rasterised at 2x so the glyphs stay crisp on phone screens
        const img = new Image(size * 2, (size + 8) * 2)
        img.onload = () => {
          if (!map.hasImage(name)) map.addImage(name, img, { pixelRatio: 2 })
          resolve()
        }
        img.onerror = () => resolve()
        img.src = svg
      }),
    )

    Promise.all(promises).then(() => setImagesLoaded(true))
    setMapLoaded(true)
  }, [])

  // Expose flyTo for context menu and elevation chart
  useEffect(() => {
    ;(window as any).__mapFlyTo = (center: [number, number], zoom = 16) => {
      mapRef.current?.flyTo({ center, zoom, duration: 1000 })
    }
    ;(window as any).__mapFitBounds = (coords: [number, number][], padding = 80) => {
      if (!mapRef.current || coords.length === 0) return
      const bounds = coords.reduce(
        (b, c) => b.extend(c as [number, number]),
        new maplibregl.LngLatBounds(coords[0], coords[0]),
      )
      syncMapSize(mapRef.current.getMap())
      const pad = fitPadding(mapRef.current.getContainer(), padding)
      mapRef.current.fitBounds(bounds, { padding: pad, maxZoom: 16, duration: 1000 })
      lastFitRef.current = { bounds, padding, bottom: pad.bottom, at: Date.now() }
    }
    ;(window as RouteBoxBridge).__mapRouteBox = () => {
      const map = mapRef.current?.getMap()
      const coords = useRouteStore.getState().routeCoords
      if (!map || coords.length === 0) return null
      const rect = map.getContainer().getBoundingClientRect()
      const box = { top: Infinity, bottom: -Infinity, left: Infinity, right: -Infinity }
      for (const c of coords) {
        const p = map.project(c as [number, number])
        box.top = Math.min(box.top, rect.top + p.y)
        box.bottom = Math.max(box.bottom, rect.top + p.y)
        box.left = Math.min(box.left, rect.left + p.x)
        box.right = Math.max(box.right, rect.left + p.x)
      }
      return box
    }
    ;(window as CenterBridge).__mapGetCenter = () => {
      const c = mapRef.current?.getCenter()
      return c ? { lng: c.lng, lat: c.lat } : null
    }
    // e2e and debug: the camera and terrain as the map has them (a flight's end restores them)
    ;(window as CameraBridge).__mapCamera = () => {
      const map = mapRef.current?.getMap()
      if (!map) return null
      const c = map.getCenter()
      const terrain = map.getTerrain()
      return { lng: c.lng, lat: c.lat, zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing(), exaggeration: terrain ? (terrain.exaggeration ?? 1) : null }
    }
    ;(window as any).__mapLocateUser = () => {
      const pos = userPosRef.current
      if (!pos) {
        // First tap: start following the position (the browser may ask), fly on the first fix
        flyToFirstFixRef.current = true
        requestLocationWatch()
        return false
      }
      mapRef.current?.flyTo({ center: [pos.lng, pos.lat], zoom: 15, duration: 1000 })
      return true
    }
    return () => {
      delete (window as any).__mapFlyTo
      delete (window as any).__mapFitBounds
      delete (window as any).__mapLocateUser
      delete (window as CenterBridge).__mapGetCenter
      delete (window as CameraBridge).__mapCamera
      delete (window as RouteBoxBridge).__mapRouteBox
    }
  }, [])

  // Phones: a fit asked for from the sheet (a climb, a stretch) runs while the sheet still
  // changes height (the climb strip opens, a list pick drops it to half). Frame it again for
  // the height the sheet settles at, so the climb and its col stay above it (lib/sheet-fit)
  useEffect(() => {
    const onInset = () => {
      const last = lastFitRef.current
      const ref = mapRef.current
      if (!last || !ref || !isPhoneLayout()) return
      const pad = fitPadding(ref.getContainer(), last.padding)
      if (!shouldRefit(last.at, last.bottom, pad.bottom, Date.now())) return
      last.bottom = pad.bottom
      ref.fitBounds(last.bounds, { padding: pad, maxZoom: 16, duration: 600 })
    }
    window.addEventListener(SHEET_INSET_EVENT, onInset)
    return () => window.removeEventListener(SHEET_INSET_EVENT, onInset)
  }, [])

  // Suppress browser context menu on map container
  useEffect(() => {
    const container = mapRef.current?.getMap()?.getContainer()
    if (!container) return
    const prevent = (e: Event) => e.preventDefault()
    container.addEventListener('contextmenu', prevent)
    return () => container.removeEventListener('contextmenu', prevent)
  }, [mapLoaded])

  // Fly to user location if no route (and no start yet: Start near me already flew there)
  useEffect(() => {
    if (hasCentered || routeCoords.length > 0 || plannerWaypoints.length > 0) return
    if (!userPos) return

    const tryCenter = () => {
      const map = mapRef.current?.getMap()
      if (map && map.isStyleLoaded()) {
        map.flyTo({ center: [userPos.lng, userPos.lat], zoom: 13, duration: 1000 })
        setHasCentered(true)
        return true
      }
      return false
    }

    if (tryCenter()) return

    const interval = setInterval(() => {
      if (tryCenter()) clearInterval(interval)
    }, 200)

    return () => clearInterval(interval)
  }, [userPos, routeCoords.length, plannerWaypoints.length, hasCentered])

  // Fit each imported line once, after MapLibre and the new map area are ready.
  // A GPX has no originalFitData. Location centring must not suppress its fit.
  const framedLine = useRef<typeof routeCoords | null>(null)
  useEffect(() => {
    if (!routeCoords.length) { framedLine.current = null; return }
    if (!mapLoaded || !mapRef.current || framedLine.current === routeCoords) return
    if (hasCentered && plannerWaypoints.length) return
    framedLine.current = routeCoords
    const bounds = routeCoords.reduce(
      (b, c) => b.extend(c as [number, number]),
      new maplibregl.LngLatBounds(routeCoords[0], routeCoords[0]),
    )
    syncMapSize(mapRef.current.getMap())
    mapRef.current.fitBounds(bounds, { padding: fitPadding(mapRef.current.getContainer(), 50), maxZoom: 14, duration: 0 })
    setHasCentered(true)
  }, [routeCoords, hasCentered, mapLoaded, plannerWaypoints.length])

  // Preserve a whole-course view when analysis or a forecast changes the usable map.
  // Leave the camera alone once the rider has moved it or focused a particular climb.
  useEffect(() => {
    const map = mapRef.current?.getMap()
    if (!map || !mapLoaded || !routeCoords.length || plannerWaypoints.length || framedLine.current !== routeCoords) return
    const bounds = routeCoords.reduce((b, c) => b.extend(c as [number, number]), new maplibregl.LngLatBounds())
    let center = map.getCenter()
    let zoom = map.getZoom()
    const observer = new ResizeObserver(() => {
      if (map.isMoving() || center.distanceTo(map.getCenter()) > 1 || Math.abs(map.getZoom() - zoom) > 0.001) {
        observer.disconnect()
        return
      }
      syncMapSize(map)
      map.fitBounds(bounds, { padding: fitPadding(map.getContainer(), 50), maxZoom: 14, duration: 0 })
      center = map.getCenter()
      zoom = map.getZoom()
    })
    observer.observe(map.getContainer())
    const wind = document.getElementById('wind-readout')
    if (wind && isPhoneLayout()) observer.observe(wind)
    return () => observer.disconnect()
  }, [routeCoords, mapLoaded, plannerWaypoints.length])

  // 3D terrain — re-applies on style change since setStyle resets terrain
  useEffect(() => {
    const map = mapRef.current?.getMap()
    if (!map || !mapLoaded) return

    const applyTerrain = () => {
      if (!map.getSource('terrain')) map.addSource('terrain', TERRAIN_SOURCE)
      // The rider's factor (true relief by default). A flight keeps the terrain on and owns the camera
      const { isFlyoverActive: flying, flyoverLink } = useRouteStore.getState()
      // A share link's flight: the sender's factor for that view only (the rider's stays stored)
      const exaggeration = terrainExaggeration(is3DEnabled, flying, flying && flyoverLink ? flyoverLink.relief : relief)
      map.setTerrain(exaggeration === null ? null : { source: 'terrain', exaggeration })
      // Tilt only when 3D itself switched
      if (!flying && last3DRef.current !== is3DEnabled) {
        settleElevationAfterEase(map)
        map.easeTo({ pitch: is3DEnabled ? PITCH_3D : 0, duration: 1000 })
      }
      last3DRef.current = is3DEnabled
    }

    if (map.isStyleLoaded()) {
      applyTerrain()
    } else {
      map.once('style.load', applyTerrain)
      return () => { map.off('style.load', applyTerrain) }
    }
  }, [is3DEnabled, relief, mapLoaded, mapStyle])

  // Hillshade and the OpenRailwayMap train overlay are rendered declaratively
  // (see the <Source>/<Layer> blocks in JSX). react-map-gl re-adds declarative
  // layers automatically after a style switch, so — unlike the old imperative
  // effects — they reliably survive switching map styles.

  // Selected segment highlight
  useEffect(() => {
    const map = mapRef.current?.getMap()
    if (!map || !mapLoaded) return

    const ensureSource = () => {
      if (!map.getSource('selected-segment')) {
        map.addSource('selected-segment', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      }
    }

    const ensureLayer = () => {
      if (!map.getLayer('selected-segment-line')) {
        map.addLayer({
          id: 'selected-segment-line',
          type: 'line',
          source: 'selected-segment',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': COURSE.line, 'line-width': 8, 'line-opacity': 1 },
        })
      }
    }

    ensureSource()
    ensureLayer()

    const data = selectedSegmentCoords && selectedSegmentCoords.length > 1
      ? { type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: selectedSegmentCoords } }
      : { type: 'FeatureCollection' as const, features: [] as any[] }

    ;(map.getSource('selected-segment') as maplibregl.GeoJSONSource).setData(data)
  }, [selectedSegmentCoords, mapLoaded])

  // 3D Flyover animation
  useEffect(() => {
    const map = mapRef.current?.getMap()
    if (!map || !mapLoaded) return

    if (!isFlyoverActive) {
      if (flyoverRef.current) {
        cancelAnimationFrame(flyoverRef.current)
        flyoverRef.current = null
      }
      // The controls' padding only frames the rider dot during the flight
      map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 })
      // Ended or stopped: the rider's own map comes back (lib/map-camera-state)
      const saved = flyoverSavedRef.current
      flyoverSavedRef.current = null
      if (saved) {
        const back = restoreCamera(saved, useRouteStore.getState().is3DEnabled, useReliefStore.getState().relief)
        map.setTerrain(back.exaggeration === null ? null : { source: 'terrain', exaggeration: back.exaggeration })
        const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        const view = { center: back.center, zoom: back.zoom, pitch: back.pitch, bearing: back.bearing }
        // Land exactly: the ease from the flight's height can end with the camera "inside" the
        // terrain, and MapLibre then lowers the pitch. A jump with the centre's saved height puts
        // the rider's view back, then the elevation is unfrozen (settleElevationAfterEase).
        // Registered first: a zero-length ease ends inside easeTo
        map.once('moveend', () => {
          map.jumpTo(back.elevation === undefined ? view : { ...view, elevation: back.elevation })
          if (map.getTerrain()) map.easeTo({ duration: 0, freezeElevation: true })
        })
        map.easeTo({ ...view, duration: still ? 0 : 1000 })
      }
      return
    }

    if (elevationData.length < 2 || routeCoords.length < 2) { stopFlyover(); return }

    // The view to come back to: once per flight (a route update mid-flight re-runs this effect).
    // A share link's flight opens before the map ever fitted the route: "Open in planner"
    // lands on the whole route, flat, instead of the map's first view
    const flyoverLink = useRouteStore.getState().flyoverLink
    if (!flyoverSavedRef.current) {
      const is3D = useRouteStore.getState().is3DEnabled
      const fit = flyoverLink && !is3D ? routeFitCamera(map, routeCoords) : null
      flyoverSavedRef.current = fit ?? captureCamera(map, is3D)
    }

    // The rider's factor, never a forced one: true relief unless the rider picked 1.5x or 2x.
    // A share link's flight uses the sender's factor, for that view only
    if (!map.getSource('terrain')) map.addSource('terrain', TERRAIN_SOURCE)
    map.setTerrain({ source: 'terrain', exaggeration: flyoverLink?.relief ?? useReliefStore.getState().relief })

    // Camera maths in lib/flyover-camera (pure, distance-based): zoom 14.5, aim 1.5 km
    // ahead, 150 m over the ground, bearing averaged over 1.5 km, fixed pitch
    const flight = prepareFlyoverRoute(elevationData)
    if (!flight) { stopFlyover(); return }

    // Warm the tiles of the next 4 km so the stretch ahead is drawn when the camera gets there
    const prefetcher = createTilePrefetcher()
    let lastPrefetchStep = -1
    const prefetchAhead = (dist: number, zoom: number) => {
      const step = Math.floor(dist / 250)
      if (step === lastPrefetchStep) return
      lastPrefetchStep = step
      const style = map.getStyle()
      const sources = prefetchableSources(
        Object.keys(style?.sources ?? {}).map((id) => map.getSource(id) as SourceLike | undefined),
        !!map.getTerrain(),
      )
      const urls: string[] = []
      for (const src of sources) {
        const z = sourceZoom(src, zoom)
        if (z === null) continue
        for (const t of tilesAhead(flight, dist, 4000, z)) {
          const url = tileUrl((src.tiles as string[])[0], t)
          if (url) urls.push(url)
        }
      }
      prefetcher.add(urls)
    }

    // Progress is the store's flyoverDistanceM (metres): the controls and the profile seek
    // and step it, this loop advances it while playing and draws the camera there. Paused,
    // the camera only moves when the distance does (a seek, a step), so the rider can drag
    // the map around a paused frame
    let lastTime = 0
    let lastCursorTime = -Infinity
    let drawnDist = -1

    // The controls publish the room they take (lib/flyover-controls FLYOVER_INSET_VARS):
    // the rider dot stays in the free part of the map, above the bar and the phone sheet
    const insetPx = (name: string) => Number.parseFloat(document.documentElement.style.getPropertyValue(name)) || 0
    const padding = () => ({ top: insetPx(FLYOVER_INSET_VARS.top), bottom: insetPx(FLYOVER_INSET_VARS.bottom), left: 0, right: 0 })
    const cameraOpts = (pad: { top: number; bottom: number }, zoom?: number) => {
      const heightPx = map.getCanvas().clientHeight || 800
      // The centre is drawn in the middle of the free part: keep the rider halfway between
      // it and the free part's bottom edge
      const free = Math.max(0.2, (heightPx - pad.top - pad.bottom) / heightPx)
      return {
        viewportHeightPx: heightPx,
        fovDeg: map.getVerticalFieldOfView(),
        exaggeration: map.getTerrain()?.exaggeration ?? 0,
        groundAt: (lng: number, lat: number) => map.queryTerrainElevation([lng, lat]),
        riderScreenY: 0.5 * free,
        zoom,
      }
    }

    // The rider dot is moved here, every frame, with the camera: a React marker fed from the
    // store lagged the map by frames and hopped. Sub-pixel, so it glides instead of stepping
    // a pixel at a time; always fully drawn (no fading behind the relief it rides on)
    const dotEl = document.createElement('div')
    dotEl.className = 'flyover-marker'
    dotEl.innerHTML = '<div class="flyover-marker-pulse"></div><div class="flyover-marker-dot"></div>'
    const dot = new maplibregl.Marker({ element: dotEl, anchor: 'center', subpixelPositioning: true, opacityWhenCovered: '1' })

    const startPad = padding()
    const first = cameraAt(flight, useRouteStore.getState().flyoverDistanceM, cameraOpts(startPad))
    // Zoom, centre height and the centre's distance ahead ease from frame to frame
    // (lib/flyover-smooth): a cut (start, seek, step) puts them straight on the camera
    let smooth = smoothedCameraAt(first.zoom, first.centerElevation, first.aheadM)
    map.jumpTo({ center: first.center, zoom: first.zoom, pitch: first.pitch, bearing: first.bearing, elevation: first.centerElevation, padding: startPad })
    dot.setLngLat([first.rider.lng, first.rider.lat]).addTo(map)
    prefetchAhead(first.distanceM, first.zoom)

    // Dragging (or rotating) the map pauses the flight
    const pauseOnUser = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) useRouteStore.getState().setFlyoverPlaying(false)
    }
    map.on('dragstart', pauseOnUser)
    map.on('rotatestart', pauseOnUser)
    map.on('pitchstart', pauseOnUser)

    const animate = (time: number) => {
      if (lastTime === 0) lastTime = time
      const delta = Math.min(time - lastTime, 50)
      lastTime = time

      const store = useRouteStore.getState()
      if (!store.isFlyoverActive) return

      // Someone else moved the distance since the last frame (a seek, a step): a cut
      const jumped = store.flyoverDistanceM !== drawnDist
      // Uniform in distance: the flown part [start, end] lasts ~20 s per 10 km at 1×
      const metersPerSec = metersPerSecond({ startM: store.flyoverStartM, endM: store.flyoverEndM })
      const dt = delta / 1000
      if (store.flyoverPlaying) store.advanceFlyover(dt * metersPerSec * store.flyoverRate)
      const after = useRouteStore.getState()
      const currentDist = after.flyoverDistanceM
      if (currentDist === drawnDist) {
        flyoverRef.current = requestAnimationFrame(animate)
        return
      }
      drawnDist = currentDist

      // The zoom the clearance needs here, and the lowest it will need over the next 1.5 s
      // of flight: the drop is eased in before the ridge instead of cut at it
      const pad = padding()
      const opts = cameraOpts(pad)
      const need = cameraAt(flight, currentDist, opts)
      const aheadM = after.flyoverPlaying ? zoomLookAheadM(metersPerSec, store.flyoverRate) : 0
      const target = zoomNeededAhead((d) => (d === currentDist ? need.zoom : cameraAt(flight, d, opts).zoom), currentDist, aheadM, store.flyoverEndM)
      const zoom = jumped ? springAt(target) : followZoom(smooth.zoom, target, need.zoom, dt)
      // The camera laid out for the zoom shown: the rider stays where the layout puts it
      const cam = zoom.value === need.zoom ? need : cameraAt(flight, currentDist, cameraOpts(pad, zoom.value))
      if (jumped) {
        smooth = smoothedCameraAt(zoom.value, cam.centerElevation, cam.aheadM)
      } else {
        const slack = cam.altitude - cam.groundUnderCamera - FLYOVER_CLEARANCE_M
        smooth = {
          zoom,
          ground: followGround(smooth.ground, cam.centerElevation, slack, dt),
          ahead: smoothDamp(smooth.ahead, cam.aheadM, GROUND_SMOOTH_S, dt),
        }
      }
      const center = centerFrom(cam.anchor, cam.bearing, smooth.ahead.value)

      // jumpTo = pixel-perfect, updates every single frame. The centre's height is given
      // explicitly: MapLibre stops tracking it after an animated move with terrain
      map.jumpTo({ center, bearing: cam.bearing, pitch: cam.pitch, zoom: cam.zoom, elevation: smooth.ground.value, padding: pad })
      // The dot on the road at this very distance (interpolated between route points), in
      // the same frame as the camera
      dot.setLngLat([cam.rider.lng, cam.rider.lat])
      prefetchAhead(currentDist, cam.zoom)

      // The profile cursor: ~15 times a second while playing (it redraws the whole chart),
      // at once after a seek or a pause
      if (time - lastCursorTime >= 66 || !after.flyoverPlaying || jumped) {
        lastCursorTime = time
        setFlyoverPosition({ lng: cam.rider.lng, lat: cam.rider.lat, distance: currentDist })
      }

      flyoverRef.current = requestAnimationFrame(animate)
    }

    flyoverRef.current = requestAnimationFrame(animate)

    return () => {
      prefetcher.stop()
      dot.remove()
      map.off('dragstart', pauseOnUser)
      map.off('rotatestart', pauseOnUser)
      map.off('pitchstart', pauseOnUser)
      if (flyoverRef.current) {
        cancelAnimationFrame(flyoverRef.current)
        flyoverRef.current = null
      }
    }
  }, [isFlyoverActive, mapLoaded, routeCoords, elevationData, stopFlyover, setFlyoverPosition])

  // Re-add terrain source on style change
  const handleStyleData = useCallback(() => {
    const map = mapRef.current?.getMap()
    if (!map || !map.isStyleLoaded()) return

    // Cartography lives in the style JSON itself (lib/map-styles.ts): nothing to repaint here

    if (!map.getSource('terrain')) {
      map.addSource('terrain', TERRAIN_SOURCE)
    }
    // Re-add selected segment source/layer after style change (style wipes custom layers)
    if (!map.getSource('selected-segment')) {
      map.addSource('selected-segment', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
    }
    if (!map.getLayer('selected-segment-line')) {
      map.addLayer({
        id: 'selected-segment-line',
        type: 'line',
        source: 'selected-segment',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': COURSE.line, 'line-width': 8, 'line-opacity': 1 },
      })
      // Re-apply current selection if any
      const coords = useRouteStore.getState().selectedSegmentCoords
      if (coords && coords.length > 1) {
        ;(map.getSource('selected-segment') as maplibregl.GeoJSONSource).setData({
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: coords },
        })
      }
    }
  }, [])

  // Haversine distance helper (metres)
  const haversineDist = useCallback((a: [number, number], b: [number, number]) => {
    const R = 6371000
    const lat1 = a[1] * Math.PI / 180, lat2 = b[1] * Math.PI / 180
    const dLat = lat2 - lat1, dLng = (b[0] - a[0]) * Math.PI / 180
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
    return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
  }, [])

  // Find which gap between waypoints is closest to a point (for route drag insertion)
  const findInsertionIndex = useCallback((lng: number, lat: number, waypoints: typeof plannerWaypoints) => {
    if (waypoints.length <= 1) return waypoints.length
    let minDist = Infinity
    let insertIdx = 1
    for (let i = 0; i < waypoints.length - 1; i++) {
      const ax = waypoints[i].lng, ay = waypoints[i].lat
      const bx = waypoints[i + 1].lng, by = waypoints[i + 1].lat
      const dx = bx - ax, dy = by - ay
      const len2 = dx * dx + dy * dy
      let t = len2 > 0 ? Math.max(0, Math.min(1, ((lng - ax) * dx + (lat - ay) * dy) / len2)) : 0
      const nx = ax + t * dx, ny = ay + t * dy
      const d = Math.hypot(lng - nx, lat - ny)
      if (d < minDist) { minDist = d; insertIdx = i + 1 }
    }
    return insertIdx
  }, [plannerWaypoints])

  const handleMouseMove = useCallback(
    (e: MapLayerMouseEvent) => {
      // Route drag preview
      if (isDraggingRoute.current) {
        routeDragCurrentPos.current = { lng: e.lngLat.lng, lat: e.lngLat.lat }
        setRouteDragPreview({ lng: e.lngLat.lng, lat: e.lngLat.lat })
        return
      }
      if (!isDrawingCircle || circleDrawPhase !== 'radius' || !pendingCircleCenter) return
      const r = haversineDist(pendingCircleCenter, [e.lngLat.lng, e.lngLat.lat])
      if (r > 10) setPendingCircleRadiusMeters(r)
    },
    [isDrawingCircle, circleDrawPhase, pendingCircleCenter, haversineDist, setPendingCircleRadiusMeters],
  )

  const finishRouteDrag = useCallback((lng: number, lat: number, startPixel: { x: number; y: number }, endPixel: { x: number; y: number }) => {
    const map = mapRef.current?.getMap()
    map?.dragPan.enable()
    isDraggingRoute.current = false
    routeDragStartPixel.current = null
    routeDragCurrentPos.current = null
    setRouteDragPreview(null)

    if (!movedPastSlop(startPixel, endPixel)) return  // Not a real drag

    const idx = findInsertionIndex(lng, lat, useRouteStore.getState().plannerWaypoints)
    markPlanEdit()
    insertWaypoint(idx, { id: Date.now().toString(), lat, lng })
  }, [findInsertionIndex, insertWaypoint])

  const handleMouseDown = useCallback((e: MapLayerMouseEvent) => {
    if (isDrawingNoGo || isDrawingCircle) return
    if (activePanel !== 'plan' || plannerWaypoints.length < 2 || routeCoords.length === 0) return
    // A press on a pin, marker or popup over the line is for that pin, not a route drag
    if (isOverlayTarget(e.originalEvent?.target)) return

    const map = mapRef.current?.getMap()
    if (!map) return
    const features = map.queryRenderedFeatures([e.point.x, e.point.y], { layers: ['route-line'] })
    if (features.length === 0 || poiMarkerAt(map, e.point)) return

    map.dragPan.disable()
    isDraggingRoute.current = true
    routeDragStartPixel.current = { x: e.point.x, y: e.point.y }
    routeDragCurrentPos.current = { lng: e.lngLat.lng, lat: e.lngLat.lat }

    // Safety net: if the pointer is released outside the map canvas, the map's
    // onMouseUp never fires, leaving dragPan disabled and the map stuck. Finish
    // the drag from a one-shot window listener instead.
    const onWindowUp = (ev: MouseEvent) => {
      window.removeEventListener('mouseup', onWindowUp)
      if (!isDraggingRoute.current || !routeDragStartPixel.current) return
      const m = mapRef.current?.getMap()
      if (!m) {
        isDraggingRoute.current = false
        return
      }
      const rect = m.getContainer().getBoundingClientRect()
      const px = { x: ev.clientX - rect.left, y: ev.clientY - rect.top }
      const ll = m.unproject([px.x, px.y])
      finishRouteDrag(ll.lng, ll.lat, routeDragStartPixel.current, px)
    }
    window.addEventListener('mouseup', onWindowUp)
  }, [isDrawingNoGo, isDrawingCircle, activePanel, plannerWaypoints.length, routeCoords.length, finishRouteDrag])

  const handleMouseUp = useCallback((e: MapLayerMouseEvent) => {
    if (!isDraggingRoute.current || !routeDragStartPixel.current) return
    finishRouteDrag(e.lngLat.lng, e.lngLat.lat, routeDragStartPixel.current, { x: e.point.x, y: e.point.y })
  }, [finishRouteDrag])

  const handleClick = useCallback(
    (e: MapLayerMouseEvent) => {
      // If we just finished a route drag, don't add a waypoint
      if (isDraggingRoute.current) return
      // A tap on the map during a flight pauses it: it never edits the course
      if (useRouteStore.getState().isFlyoverActive) {
        useRouteStore.getState().setFlyoverPlaying(false)
        return
      }

      // Close context menu on click
      ;(window as any).__setContextMenu?.(null)
      ;(window as any).__setZoneContextMenu?.(null)

      // A tap on a col pin, a waypoint or label marker or a popup opens its own card
      // (ColsLayer, RouteNotePopup...): it never edits the course
      if (isOverlayTarget(e.originalEvent?.target)) return

      // Circle drawing
      if (isDrawingCircle) {
        const coord: [number, number] = [e.lngLat.lng, e.lngLat.lat]
        if (circleDrawPhase === 'center') {
          setCircleCenter(coord)
        } else {
          confirmCircle()
        }
        return
      }

      // Drawing mode: add vertex; click near first vertex to close polygon
      if (isDrawingNoGo) {
        const coord: [number, number] = [e.lngLat.lng, e.lngLat.lat]
        if (pendingNoGoVertices.length >= 3) {
          // Check if clicking near the first vertex to close
          const first = pendingNoGoVertices[0]
          const map = mapRef.current?.getMap()
          if (map) {
            const p1 = map.project(first)
            const p2 = map.project(coord)
            const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y)
            if (dist < 20) { finishDrawingNoGo(); return }
          }
        }
        addNoGoVertex(coord)
        return
      }

      // Route line click → open street view at nearest elevation point (if streetview mode on)
      if (isStreetViewEnabled) {
        const map = mapRef.current?.getMap()
        if (map) {
          const features = map.queryRenderedFeatures(e.point, { layers: ['route-line'] })
          if (features.length > 0) {
            const nearest = findNearestElevationPoint(elevationData, e.lngLat.lng, e.lngLat.lat)
            if (nearest) {
              const idx = findNearestElevationPointIndex(elevationData, e.lngLat.lng, e.lngLat.lat)
              const heading = routeHeadingAt(elevationData, idx)
              setStreetViewPosition({ lng: nearest.lng, lat: nearest.lat, heading })
            }
            return
          }
        }
      }

      // A click on a POI marker opens its popup (RouteNotePopup), it doesn't add a waypoint
      const clickedMap = mapRef.current?.getMap()
      if (clickedMap && poiMarkerAt(clickedMap, e.point)) return

      // On or next to the start, with a course to come back from: ask to close the loop rather
      // than drop a second point on top of A
      if (activePanel === 'plan' && clickedMap && canCloseLoop(plannerWaypoints)) {
        const start = clickedMap.project([plannerWaypoints[0].lng, plannerWaypoints[0].lat])
        if (tapNearStart(e.point, start)) {
          setAskCloseLoop(true)
          return
        }
      }

      // An imported or opened route has no points to edit: a tap must not start replacing it
      if (activePanel === 'plan' && !(plannerWaypoints.length === 0 && routeCoords.length > 0)) {
        markPlanEdit()
        addWaypoint({ id: Date.now().toString(), lng: e.lngLat.lng, lat: e.lngLat.lat })
      }
    },
    [activePanel, plannerWaypoints, routeCoords.length, addWaypoint, elevationData, setStreetViewPosition, isStreetViewEnabled,
     isDrawingNoGo, pendingNoGoVertices, addNoGoVertex, finishDrawingNoGo,
     isDrawingCircle, circleDrawPhase, setCircleCenter, confirmCircle],
  )

  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const triggerContextAt = useCallback((point: { x: number; y: number }, lngLat: { lng: number; lat: number }) => {
    const map = mapRef.current?.getMap()
    if (map) {
      const features = map.queryRenderedFeatures([point.x, point.y], { layers: ['nogo-zones-fill', 'nogo-circles-fill'] })
      if (features.length > 0) {
        const zoneId = features[0].properties?.id as string
        const sessionOnly = features[0].properties?.sessionOnly as boolean
        ;(window as any).__setZoneContextMenu?.({ x: point.x, y: point.y, zoneId, sessionOnly })
        return
      }
    }
    ;(window as any).__setContextMenu?.({ x: point.x, y: point.y, lng: lngLat.lng, lat: lngLat.lat })
  }, [])

  const handleTouchStart = useCallback((e: MapLayerTouchEvent) => {
    if (e.points.length !== 1) return  // ignore multi-touch (pinch/zoom)
    const point = e.points[0]
    const lngLat = e.lngLat

    // A finger on a pin, marker or popup: the tap is for it (its click opens its card).
    // No route drag and no long press, so the course never changes under it
    if (isOverlayTarget(e.originalEvent?.target)) return

    // Check if touching route line — if so, start drag (skip long press)
    if (activePanel === 'plan' && plannerWaypoints.length >= 2 && routeCoords.length > 0 && !isDrawingNoGo && !isDrawingCircle) {
      const map = mapRef.current?.getMap()
      if (map) {
        const features = map.queryRenderedFeatures([point.x, point.y], { layers: ['route-line'] })
        // A POI symbol over the line opens its popup on the click, like on desktop
        if (features.length > 0 && !poiMarkerAt(map, [point.x, point.y])) {
          map.dragPan.disable()
          isDraggingRoute.current = true
          routeDragStartPixel.current = { x: point.x, y: point.y }
          routeDragLastPixel.current = { x: point.x, y: point.y }
          routeDragCurrentPos.current = { lng: lngLat.lng, lat: lngLat.lat }
          return
        }
      }
    }

    longPressTimer.current = setTimeout(() => {
      // Vibrate on supported devices for haptic feedback
      if (navigator.vibrate) navigator.vibrate(30)
      triggerContextAt(point, lngLat)
    }, 500)
  }, [activePanel, plannerWaypoints.length, routeCoords.length, isDrawingNoGo, isDrawingCircle, triggerContextAt])

  const cancelLongPress = useCallback(() => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
  }, [])

  const handleTouchMove = useCallback((e: MapLayerTouchEvent) => {
    cancelLongPress()
    if (isDraggingRoute.current && e.points.length === 1) {
      routeDragCurrentPos.current = { lng: e.lngLat.lng, lat: e.lngLat.lat }
      routeDragLastPixel.current = { x: e.point.x, y: e.point.y }
      setRouteDragPreview({ lng: e.lngLat.lng, lat: e.lngLat.lat })
    }
  }, [cancelLongPress])

  const handleTouchEnd = useCallback(() => {
    cancelLongPress()
    if (!isDraggingRoute.current) return

    const map = mapRef.current?.getMap()
    map?.dragPan.enable()
    isDraggingRoute.current = false

    const pos = routeDragCurrentPos.current
    const start = routeDragStartPixel.current
    const last = routeDragLastPixel.current
    routeDragStartPixel.current = null
    routeDragLastPixel.current = null
    routeDragCurrentPos.current = null
    setRouteDragPreview(null)

    // Only insert if the finger really moved: a tap on the line is a tap, as on desktop
    if (pos && start && last && movedPastSlop(start, last)) {
      const idx = findInsertionIndex(pos.lng, pos.lat, useRouteStore.getState().plannerWaypoints)
      markPlanEdit()
      insertWaypoint(idx, { id: Date.now().toString(), lat: pos.lat, lng: pos.lng })
    }
  }, [cancelLongPress, findInsertionIndex, insertWaypoint])

  const handleContextMenu = useCallback((e: MapLayerMouseEvent) => {
    e.preventDefault()
    triggerContextAt(e.point, e.lngLat)
  }, [triggerContextAt])


  // First paint: the style JSON is still on its way (one small fetch, then cached)
  if (!resolvedStyle) return <div className="w-full h-full bg-bg-sunken" data-testid="map-style-loading" />

  return (
    <Map
      ref={mapRef}
      mapStyle={resolvedStyle}
      initialViewState={{
        ...INITIAL_VIEW,
        pitch: 0,
        bearing: 0,
      }}
      maxPitch={85}
      style={{ width: '100%', height: '100%' }}
      onLoad={handleMapLoad}
      onClick={(e) => { cancelLongPress(); handleClick(e) }}
      onMouseDown={handleMouseDown}
      onMouseUp={handleMouseUp}
      onMouseMove={handleMouseMove}
      onContextMenu={handleContextMenu}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchMove={handleTouchMove}
      onStyleData={handleStyleData}
      interactiveLayerIds={imagesLoaded ? ['route-line', 'poi-markers', 'nogo-zones-fill', 'nogo-circles-fill'] : ['route-line', 'nogo-zones-fill', 'nogo-circles-fill']}
      cursor={isDraggingRoute.current ? 'grabbing' : (isDrawingNoGo || isDrawingCircle) ? 'crosshair' : undefined}
      onDblClick={(e) => {
        if (isDrawingNoGo && pendingNoGoVertices.length >= 3) {
          e.preventDefault()
          finishDrawingNoGo()
        }
      }}
      onMouseEnter={() => {
        if (isDrawingNoGo || isDrawingCircle) return
        const canvas = mapRef.current?.getMap()?.getCanvas()
        if (canvas) canvas.style.cursor = 'pointer'
      }}
      onMouseLeave={() => {
        if (isDrawingNoGo || isDrawingCircle) return
        const canvas = mapRef.current?.getMap()?.getCanvas()
        if (canvas) canvas.style.cursor = ''
      }}
    >
      {/* Hillshade: declarative so it survives style switches; under the roads and labels
          of our vector maps, on top of the raster ones */}
      {currentOwner() !== DEVICE && isHillshadeEnabled && (
        <Source id="hillshade-dem" type="raster-dem" tiles={TERRAIN_SOURCE.tiles} tileSize={256} maxzoom={15} encoding="terrarium" attribution={TERRAIN_ATTRIBUTION}>
          <Layer id="hillshade" type="hillshade" beforeId={hillshadeBefore} paint={hillshadePaint} />
        </Source>
      )}

      {/* OpenRailwayMap train overlay — declarative so it survives style switches */}
      {isTrainLayerEnabled && (
        <Source
          id="openrailwaymap"
          type="raster"
          tiles={['https://tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png']}
          tileSize={256}
          maxzoom={19}
          attribution='© <a href="https://www.openrailwaymap.org/">OpenRailwayMap</a> contributors'
        >
          <Layer id="train-overlay" type="raster" paint={{ 'raster-opacity': 0.8 }} />
        </Source>
      )}

      {/* Route: halo and casing under one unbroken line, so the course reads the same over
          parks, main roads, water and satellite (4.6:1 line to casing) */}
      <Source id="route-outline" type="geojson" data={routeOutlineGeoJSON}>
        <Layer
          id="route-casing"
          type="line"
          layout={{ 'line-join': 'round', 'line-cap': 'round' }}
          paint={{ 'line-color': paint.casing, 'line-width': paint.casingWidth }}
        />
        {/* Declared after the casing (beforeId needs it to exist), drawn beneath it */}
        {paint.halo && (
          <Layer
            id="route-halo"
            beforeId="route-casing"
            type="line"
            layout={{ 'line-join': 'round', 'line-cap': 'round' }}
            paint={{ 'line-color': paint.halo, 'line-width': 12.5, 'line-blur': 0.75 }}
          />
        )}
      </Source>
      <Source id="route" type="geojson" data={routeGeoJSON}>
        <Layer
          id="route-line"
          type="line"
          layout={{ 'line-join': 'round', 'line-cap': 'round' }}
          paint={{ 'line-color': paint.line as string, 'line-width': 5 }}
        />
      </Source>
      {/* A col detour before Apply: dashed magenta, under the course line, over its casing */}
      <ColDetourLayer />
      {/* Longest unpaved stretch: dashed casing under the course, one label */}
      <UnpavedStretchLayer />
      {/* A race page's landing: the final 20 km, dashed casing and its pill */}
      {mapLoaded && <FinaleStretchLayer />}
      {/* A descent block picked on the climb card: slate line over the course, one label */}
      <DescentStretchLayer />
      {/* "Say the ride" loops before one is picked: their own lines, the picked card's in magenta */}
      <SayLoopsLayer />

      {/* POI markers */}
      {imagesLoaded && (
        <>
          <Source id="pois" type="geojson" data={poiGeoJSON}>
            <Layer
              id="poi-markers"
              type="symbol"
              layout={{
                'icon-image': ['get', 'category'],
                'icon-size': 0.8,
                'icon-allow-overlap': true,
                'icon-anchor': 'bottom',
              }}
            />
          </Source>
          <Source id="selected-pois" type="geojson" data={selectedPoiGeoJSON}>
            <Layer
              id="selected-poi-markers"
              type="symbol"
              layout={{
                'icon-image': ['concat', ['get', 'category'], '-selected'],
                'icon-size': 1,
                'icon-allow-overlap': true,
                'icon-anchor': 'bottom',
              }}
            />
          </Source>
        </>
      )}

      <RouteNotePopup />

      {plannerWaypoints.length === 0 && routeCoords.length > 1 && !isFlyoverActive && [0, routeCoords.length - 1].map((index) => (
        <Marker key={index} longitude={routeCoords[index][0]} latitude={routeCoords[index][1]} anchor="center">
          <span className="grid size-7 place-items-center rounded-full border-2 border-white shadow-lg bg-bg-card text-text-main">
            {index === 0 ? <Play size={13} className="fill-accent text-accent" /> : <Flag size={14} />}
          </span>
        </Marker>
      ))}
      {/* Day ends of a multi-day route */}
      <StageMarkers />

      {/* Planner waypoints */}
      {activePanel === 'plan' &&
        plannerWaypoints.map((wp, i) => (
          <Marker
            key={wp.id}
            longitude={wp.lng}
            latitude={wp.lat}
            anchor="center"
            // A closed loop's finish sits on the start: A stays on top, readable
            style={i === 0 ? { zIndex: 1 } : undefined}
            // A race slice's join stays where the race passes (RL2)
            draggable={!wp.locked}
            onDragStart={() => { markerDraggedAt.current = Date.now() }}
            onDragEnd={(e) => { markerDraggedAt.current = Date.now(); markPlanEdit(); updateWaypoint(i, { lat: e.lngLat.lat, lng: e.lngLat.lng }) }}
            onClick={i === 0 ? (e) => {
              // A tap on A itself, once there is a course to come back from: offer to close
              // the loop (the marker's own click; the map ignores presses on markers)
              e.originalEvent.stopPropagation()
              if (Date.now() - markerDraggedAt.current < 400) return
              if (canCloseLoop(useRouteStore.getState().plannerWaypoints)) setAskCloseLoop(true)
            } : undefined}
          >
            <div className={`planner-marker ${wp.locked ? '' : 'cursor-grab active:cursor-grabbing'}`}>
              <span>{courseMarker(i, plannerWaypoints.length + (lockedPlan ? 1 : 0))}</span>
            </div>
          </Marker>
        ))}
      {/* A rider's version of a race finishes on the race's finish line: B there, not draggable */}
      {activePanel === 'plan' && lockedPlan && routeCoords.length > 1 && (
        <Marker longitude={routeCoords[routeCoords.length - 1][0]} latitude={routeCoords[routeCoords.length - 1][1]} anchor="center">
          <div data-testid="race-mine-finish" className="planner-marker"><span>B</span></div>
        </Marker>
      )}

      {askCloseLoop && <CloseLoopPrompt onClose={() => setAskCloseLoop(false)} />}

      {/* Hovered position marker from elevation chart */}
      {hoveredPosition && (
        <Marker longitude={hoveredPosition.lng} latitude={hoveredPosition.lat} anchor="center">
          <div className="position-marker" />
        </Marker>
      )}

      {/* Route drag preview marker */}
      {routeDragPreview && (
        <Marker longitude={routeDragPreview.lng} latitude={routeDragPreview.lat} anchor="center">
          <div className="route-drag-handle" />
        </Marker>
      )}

      {/* Where a share link pointed, after its flight or without 3D */}
      <LinkCursorMarker />

      {/* GPS accuracy circle */}
      {userPos?.accuracy && (
        <Source id="accuracy-circle" type="geojson" data={accuracyCircleGeoJSON}>
          <Layer id="accuracy-circle-fill" type="fill" paint={{ 'fill-color': DATA.light.info, 'fill-opacity': 0.12 }} />
          <Layer id="accuracy-circle-border" type="line" paint={{ 'line-color': DATA.light.info, 'line-width': 1.5, 'line-opacity': 0.5 }} />
        </Source>
      )}

      {/* User location marker */}
      {userPos && (
        <Marker longitude={userPos.lng} latitude={userPos.lat} anchor="center">
          <div className="user-location-marker">
            <div className="user-location-pulse" />
            <div className="user-location-dot" />
          </div>
        </Marker>
      )}

      {/* No-go zones layer */}
      <NoGoZoneLayer />

      {/* Wind layer */}
      <WindLayer />

      {/* Layers > Cols pins, and the pin of the col whose sheet is open */}
      <ColsLayer />

      {/* Circle drawing HUD */}
      {isDrawingCircle && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 bg-bg-card border border-border rounded-xl shadow-lg px-4 py-2.5 text-sm">
          <span className="text-text-muted">
            {circleDrawPhase === 'center'
              ? 'Click on the map to set the circle center'
              : 'Move mouse to set radius, then click to confirm'}
          </span>
          <button
            onClick={cancelDrawingCircle}
            className="min-h-9 px-3 py-1 rounded-control border border-border text-text-muted text-xs hover:bg-bg-sunken"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Drawing mode HUD */}
      {isDrawingNoGo && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 bg-bg-card border border-border rounded-xl shadow-lg px-4 py-2.5 text-sm">
          <span className="text-text-muted">
            {pendingNoGoVertices.length < 3
              ? `Click to add points (${pendingNoGoVertices.length}/3 min)`
              : `${pendingNoGoVertices.length} points — double-click or click ● to finish`}
          </span>
          {pendingNoGoVertices.length >= 3 && (
            <button
              onClick={finishDrawingNoGo}
              className="min-h-9 px-3 py-1 rounded-control bg-accent text-accent-foreground text-xs font-medium hover:bg-accent-hover"
            >
              Finish
            </button>
          )}
          <button
            onClick={cancelDrawingNoGo}
            className="min-h-9 px-3 py-1 rounded-control border border-border text-text-muted text-xs hover:bg-bg-sunken"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Street View marker */}
      {streetViewPosition && (
        <Marker longitude={streetViewPosition.lng} latitude={streetViewPosition.lat} anchor="bottom">
          <div className="flex flex-col items-center">
            <div className="w-8 h-8 bg-bg-inverse rounded-full border-2 border-course-casing shadow-lg flex items-center justify-center text-text-inverse">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </div>
            <div className="w-1 h-2 bg-bg-inverse" />
          </div>
        </Marker>
      )}
      {!mapLoaded && showMapLoader && (
        <div role="status" aria-label={t('roadbook.mapLoading')}
          className="loading-ring pointer-events-none absolute inset-0 grid place-items-center bg-bg-main text-accent" />
      )}
    </Map>
  )
}

// Export ref accessor for other components
export function useFitBounds() {
  return () => {
    const routeCoords = useRouteStore.getState().routeCoords
    const map = document.querySelector('.maplibregl-map') as any
    if (!map || routeCoords.length === 0) return
    // This is handled by the effect in MapView
  }
}
