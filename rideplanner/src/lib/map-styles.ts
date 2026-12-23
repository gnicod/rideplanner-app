import { currentOwner, DEVICE } from './access'
// The map styles offered in Layers > Map style, and how each one is built.
//
// Vector styles (Road, Gravel, Dark) all start from the same OpenFreeMap "bright" style
// JSON and the same OpenMapTiles vector tiles: we fetch the JSON once, repaint it with a
// palette from config/palette.ts (MAP_STYLE) and add a few rider layers (drinking water,
// summits and passes, cycle routes). MapLibre receives the finished JSON, so a style never
// flashes its original colours, and switching between them re-uses the tiles already loaded.
// Raster styles (Topo, CyclOSM, Satellite) are third-party images: we only calm their
// colours so the magenta course line stays on top.

import type {
  ExpressionSpecification,
  LayerSpecification,
  StyleSpecification,
} from 'maplibre-gl'
import { MAP_STYLE, type MapPalette } from '../config/palette'
import { OPENFREEMAP_STYLE_URL, RASTER_MAPS } from '../config/constants'

import type { MapStyleKey } from '../types'

const CUSTOM_TILES_URL = import.meta.env.VITE_CUSTOM_TILES_URL

type VectorKey = 'road-cycling' | 'gravel' | 'dark'
type RasterKey = keyof typeof RASTER_MAPS

/** Layers sheet order: the two riding maps, the reference maps, then Dark */
export const MAP_STYLE_OPTIONS: { key: MapStyleKey; labelKey: string; noteKey: string }[] = [
  { key: 'road-cycling', labelKey: 'map.roadCycling', noteKey: 'layers.styleNote.road' },
  { key: 'gravel', labelKey: 'map.gravel', noteKey: 'layers.styleNote.gravel' },
  { key: 'topo', labelKey: 'map.topo', noteKey: 'layers.styleNote.topo' },
  { key: 'cycling', labelKey: 'map.cycling', noteKey: 'layers.styleNote.cycling' },
  { key: 'satellite', labelKey: 'map.satellite', noteKey: 'layers.styleNote.satellite' },
  { key: 'dark', labelKey: 'map.dark', noteKey: 'layers.styleNote.dark' },
]

export const DEFAULT_MAP_STYLE: MapStyleKey = 'road-cycling'

/**
 * Styles we retired, mapped to the closest one left. Kept so a stored choice from before
 * the rework (localStorage 'mapStyle') still opens a sensible map
 */
const RETIRED_STYLES: Record<string, MapStyleKey> = {
  outdoor: 'road-cycling',
  streets: 'road-cycling',
  hiking: 'gravel',
}

export function isMapStyleKey(value: string | null): value is MapStyleKey {
  return MAP_STYLE_OPTIONS.some((o) => o.key === value)
}

/** The stored map style, migrated from a retired id, or the default */
export function storedMapStyle(raw: string | null): MapStyleKey {
  if (isMapStyleKey(raw)) return raw
  const migrated = raw ? RETIRED_STYLES[raw] : undefined
  if (migrated) {
    try { localStorage.setItem('mapStyle', migrated) } catch { /* private mode */ }
    return migrated
  }
  return DEFAULT_MAP_STYLE
}

export function isVectorStyle(key: MapStyleKey): key is VectorKey {
  return key === 'road-cycling' || key === 'gravel' || key === 'dark'
}

/** The palette behind a vector style (also used for the Layers thumbnails) */
export function mapPalette(key: VectorKey): MapPalette {
  return key === 'dark' ? MAP_STYLE.dark : key === 'gravel' ? MAP_STYLE.gravel : MAP_STYLE.road
}

// ── Raster styles ─────────────────────────────────────────────────────────────

function rasterStyle(key: RasterKey): StyleSpecification {
  const src = RASTER_MAPS[key]
  const tune = MAP_STYLE.raster[key]
  return {
    version: 8,
    sources: {
      raster: { type: 'raster', tiles: [...src.tiles], tileSize: 256, maxzoom: src.maxzoom, attribution: src.attribution },
    },
    layers: [{
      id: 'raster-layer',
      type: 'raster',
      source: 'raster',
      paint: { 'raster-saturation': tune.saturation, 'raster-contrast': tune.contrast, 'raster-brightness-min': tune.brightnessMin },
    }],
  }
}

// ── Vector styles ─────────────────────────────────────────────────────────────

const get = (k: string): ExpressionSpecification => ['get', k]
const is = (k: string, v: string): ExpressionSpecification => ['==', get(k), v]

/** Road class of a transportation layer id: highway-trunk-primary-casing => trunk-primary */
const ROAD_ID = /^(highway|bridge|tunnel)-(motorway-link|motorway|trunk-primary|trunk|primary|secondary-tertiary|link|minor|service-track|path)(-casing)?$/

function roadColour(kind: string, casing: boolean, p: MapPalette): string | ExpressionSpecification {
  switch (kind) {
    case 'motorway':
    case 'motorway-link':
      return casing ? p.motorwayCasing : p.motorway
    case 'trunk':
    case 'primary':
    case 'trunk-primary':
      return casing ? p.mainCasing : p.main
    case 'secondary-tertiary':
      // Tertiary roads are the quiet ones riders look for: white, where secondaries are grey
      return ['case', is('class', 'tertiary'), casing ? p.quietCasing : p.quiet, casing ? p.secondaryCasing : p.secondary]
    case 'link':
      return casing ? p.secondaryCasing : p.secondary
    case 'minor':
    case 'service-track':
      // Tracks and unpaved lanes in the surface browns
      return ['case', ['any', is('class', 'track'), is('surface', 'unpaved')], casing ? p.trackCasing : p.track, casing ? p.minorCasing : p.minor]
    case 'path':
      if (casing) return p.land
      // Town footways and steps stay neutral: only real paths and trails get the path colour.
      // Cycleways are split into their own solid layer (splitCycleways)
      return ['case',
        ['match', get('subclass'), ['footway', 'pedestrian', 'steps', 'platform', 'corridor'], true, false], p.minorCasing,
        ['any', is('class', 'track'), is('surface', 'unpaved')], p.track,
        p.path]
  }
  return p.minor
}

/** Repaint one layer of the bright style in place */
function paintLayer(layer: LayerSpecification, key: VectorKey, p: MapPalette) {
  const id = layer.id
  const paint = ((layer as { paint?: Record<string, unknown> }).paint ??= {})
  const layout = ((layer as { layout?: Record<string, unknown> }).layout ??= {})
  const trail = key === 'gravel'

  if (layer.type === 'background') { paint['background-color'] = p.land; return }

  if (layer.type === 'fill') {
    const fill = id === 'water' || id === 'water-intermittent' ? p.water
      : id === 'landcover-wood' ? p.wood
      : id === 'landcover-grass' || id === 'landcover-grass-park' || id === 'park' || id === 'landuse-cemetery' ? p.grass
      : id === 'landcover-sand' ? p.sand
      : id === 'landcover-glacier' || id === 'landcover-ice-shelf' ? p.glacier
      : id === 'landuse-residential' || id === 'landuse-suburb' ? p.landuse
      : id.startsWith('landuse-') || id.startsWith('aeroway') || id === 'highway-area' ? p.industrial
      : id.startsWith('building') ? p.building
      : id === 'road_area_pier' ? p.land
      : null
    if (fill) paint['fill-color'] = fill
    if (id.startsWith('building')) paint['fill-outline-color'] = p.buildingLine
    if (id === 'park') paint['fill-opacity'] = 0.6
    // Bright draws woods at 10%: a solid, muted green reads better for finding your way
    if (id === 'landcover-wood' || id === 'landcover-grass') { paint['fill-opacity'] = 1; delete paint['fill-outline-color'] }
    return
  }

  if (layer.type === 'line') {
    if (id.startsWith('waterway') || id === 'ferry') { paint['line-color'] = p.waterLine; return }
    if (id.startsWith('boundary')) { paint['line-color'] = p.boundary; return }
    if (id.includes('railway') || id.startsWith('cablecar')) { paint['line-color'] = p.rail; return }
    if (id.startsWith('aeroway') || id === 'road_pier') { paint['line-color'] = p.industrial; return }
    if (id.endsWith('-path-cycleway')) {
      // Solid blue (see splitCycleways): a lane you ride, a touch wider than a path
      paint['line-color'] = p.cycleway
      paint['line-width'] = ['interpolate', ['exponential', 1.2], ['zoom'], 12, 1, 15, 1.8, 20, 5]
      if (id.startsWith('tunnel')) paint['line-opacity'] = 0.5
      return
    }
    const m = ROAD_ID.exec(id)
    if (!m) return
    const [, level, kind, casingSuffix] = m
    const casing = !!casingSuffix
    paint['line-color'] = roadColour(kind, casing, p)
    if (level === 'tunnel') paint['line-opacity'] = 0.5

    // Minor roads from z12 (bright hides them until z13.5): quiet lanes are what you plan on
    if (kind === 'minor') {
      paint['line-width'] = casing
        ? ['interpolate', ['exponential', 1.2], ['zoom'], 12, 1.4, 13, 2.4, 14, 4, 20, 15]
        : ['interpolate', ['exponential', 1.2], ['zoom'], 12, 0.6, 13, 1.3, 14, 2.5, 20, 11.5]
    }
    if (kind === 'service-track' && trail) {
      paint['line-width'] = ['interpolate', ['exponential', 1.2], ['zoom'], 12, 1, 14, 2.2, 20, 8]
    }
    // Paths: thin and dashed; on the gravel map they carry the day, so bolder
    if (kind === 'path' && !casing) {
      paint['line-width'] = trail
        ? ['interpolate', ['exponential', 1.2], ['zoom'], 11, 0.9, 14, 1.8, 20, 5]
        : ['interpolate', ['exponential', 1.2], ['zoom'], 12, 0.8, 15, 1.3, 20, 4]
      paint['line-dasharray'] = trail ? [2.5, 1] : [1.5, 0.75]
    }
    return
  }

  if (layer.type === 'symbol') {
    const text = id.startsWith('label_') ? p.labelPlace
      : id.startsWith('highway-name') || id.startsWith('road_oneway') ? p.labelRoad
      : id.startsWith('water') ? p.labelWater
      : id.startsWith('poi') || id === 'airport' ? p.labelPoi
      : null
    if (!text) return
    paint['text-color'] = text
    paint['text-halo-color'] = p.labelHalo
    paint['text-halo-width'] = id.startsWith('label_') ? 1.4 : 1.2
    // Bus stops fill a town with blue icons that read as water: keep stations and airports
    if (id === 'poi_transit') (layer as { filter?: unknown }).filter = ['match', get('class'), ['airport', 'rail'], true, false]
    // The dark map keeps only the landmark POIs: grey sprite icons vanish on it anyway
    if (key === 'dark' && (id === 'poi_r20' || id === 'poi_r7')) layout.visibility = 'none'
  }
}

/** Rider layers on top of the basemap: under the labels, under our course line */
function riderLayers(key: VectorKey, p: MapPalette, hasCustomTiles: boolean): LayerSpecification[] {
  const layers: LayerSpecification[] = []
  if (hasCustomTiles) {
    // Our Martin tiles: signed cycle routes (national, regional, local), everywhere they cover
    layers.push({
      id: 'custom-cycling-route',
      type: 'line',
      source: 'custom-tiles',
      'source-layer': 'cycling_route',
      minzoom: 11,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': p.cycleRoute,
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.2, 15, 3],
        'line-opacity': ['match', get('network'), ['ncn', 'rcn'], 0.7, 0.45],
        'line-dasharray': [2, 1.5],
      },
    })
    if (key === 'gravel') {
      // Loose surfaces the base tiles only know as "unpaved": gravel, dirt, cobbles
      layers.push({
        id: 'custom-road-surface',
        type: 'line',
        source: 'custom-tiles',
        'source-layer': 'road',
        minzoom: 11,
        filter: ['match', get('surface_class'), ['gravel', 'unpaved', 'cobblestone'], true, false],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['match', get('surface_class'), 'gravel', p.gravel, 'cobblestone', p.cobbles, p.dirt],
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1, 15, 3],
          'line-opacity': 0.85,
        },
      })
    }
  }
  // Drinking water: the refill pin colour, from z13 (before the base style's POI icons)
  layers.push({
    id: 'rider-drinking-water',
    type: 'circle',
    source: 'openmaptiles',
    'source-layer': 'poi',
    minzoom: 13,
    filter: ['any', is('subclass', 'drinking_water'), is('class', 'drinking_water')],
    paint: {
      'circle-color': p.drinkingWater,
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 13, 2.5, 16, 5],
      'circle-stroke-color': p.pointRim,
      'circle-stroke-width': 1.2,
    },
  })
  // Summits and passes: a brown dot now, the name and height once there is room
  layers.push({
    id: 'rider-summit-dot',
    type: 'circle',
    source: 'openmaptiles',
    'source-layer': 'mountain_peak',
    minzoom: 10,
    filter: ['match', get('class'), ['peak', 'volcano', 'saddle'], true, false],
    paint: {
      'circle-color': p.summit,
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 2, 14, 3.5],
      'circle-stroke-color': p.pointRim,
      'circle-stroke-width': 1,
    },
  })
  return layers
}

export const PASS_LABEL_LAYER = 'rider-pass-label'

/**
 * Filter for a summit/pass label layer. `hideNames`: passes a col pin already names on the
 * map (ColsLayer), so the same name never shows twice
 */
export function peakLabelFilter(classes: string[], hideNames: readonly string[] = []): ExpressionSpecification {
  const base: ExpressionSpecification = ['all', ['match', get('class'), classes, true, false], ['has', 'name']]
  return hideNames.length === 0 ? base : [...base, ['!', ['in', get('name'), ['literal', [...hideNames]]]]] as ExpressionSpecification
}

/** Labels for passes (bold, from z10: they are the climbs) and summits (from z12) */
function summitLabels(p: MapPalette): LayerSpecification[] {
  const label = (id: string, classes: string[], minzoom: number, font: string): LayerSpecification => ({
    id,
    type: 'symbol',
    source: 'openmaptiles',
    'source-layer': 'mountain_peak',
    minzoom,
    filter: peakLabelFilter(classes),
    layout: {
      'text-field': ['case', ['has', 'ele'], ['concat', get('name'), '\n', ['to-string', get('ele')], ' m'], get('name')],
      'text-font': [font],
      'text-size': ['interpolate', ['linear'], ['zoom'], 10, 10.5, 14, 12],
      'text-anchor': 'top',
      'text-offset': [0, 0.5],
      'text-max-width': 8,
      'text-optional': true,
    },
    paint: { 'text-color': p.summitLabel, 'text-halo-color': p.labelHalo, 'text-halo-width': 1.4 },
  })
  return [
    label(PASS_LABEL_LAYER, ['saddle'], 10, 'Noto Sans Bold'),
    label('rider-summit-label', ['peak', 'volcano'], 12, 'Noto Sans Italic'),
  ]
}

const IS_CYCLEWAY: ExpressionSpecification = ['any', is('subclass', 'cycleway'), is('bicycle', 'designated')]

/**
 * Cycleways as their own solid blue line, right above each dashed path layer: the dash
 * can't be data-driven, and a dashed cycleway reads as a footpath. The path layers keep
 * everything else (footways, trails, tracks), still dashed
 */
function splitCycleways(layers: LayerSpecification[]): LayerSpecification[] {
  const out: LayerSpecification[] = []
  for (const layer of layers) {
    const m = ROAD_ID.exec(layer.id)
    const filter = (layer as { filter?: ExpressionSpecification }).filter
    if (layer.type !== 'line' || !m || m[2] !== 'path' || m[3] || !filter) { out.push(layer); continue }
    out.push({ ...layer, filter: ['all', filter, ['!', IS_CYCLEWAY]] } as LayerSpecification)
    const paint = { ...(layer as { paint?: Record<string, unknown> }).paint }
    delete paint['line-dasharray']
    out.push({
      ...layer,
      id: `${layer.id}-cycleway`,
      filter: ['all', filter, IS_CYCLEWAY],
      layout: { ...(layer as { layout?: Record<string, unknown> }).layout, 'line-cap': 'round', 'line-join': 'round' },
      paint,
    } as LayerSpecification)
  }
  return out
}

/**
 * Where the hillshade goes in a style we built: above the land and woods, under water,
 * roads and every label, so it shades the relief without greying the names or the white
 * quiet roads. Undefined for raster maps (their labels are baked into the image: on top)
 */
export function hillshadeBeforeId(style: StyleSpecification | string | undefined): string | undefined {
  if (!style || typeof style === 'string') return undefined
  const first = style.layers.find((l) => l.type === 'line' || l.type === 'symbol' || l.id.startsWith('water'))
  return first?.id
}

/** A new style from the bright JSON: repainted, with the rider layers slotted in */
export function buildVectorStyle(base: StyleSpecification, key: VectorKey): StyleSpecification {
  const p = mapPalette(key)
  const style = structuredClone(base)
  const layers = splitCycleways(style.layers ?? [])
  for (const layer of layers) paintLayer(layer, key, p)

  // The e2e stub (and any future base) may not carry the OpenMapTiles source: then only repaint
  if (!style.sources?.openmaptiles) return style

  const custom = currentOwner() !== DEVICE && !!CUSTOM_TILES_URL
  if (custom) style.sources['custom-tiles'] = {
    type: 'vector',
    tiles: [`${CUSTOM_TILES_URL}/cycling-custom/{z}/{x}/{y}`],
    minzoom: 6,
    maxzoom: 14,
    attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>',
  }
  const firstLabel = layers.findIndex((l) => l.type === 'symbol')
  const at = firstLabel === -1 ? layers.length : firstLabel
  layers.splice(at, 0, ...riderLayers(key, p, custom))
  if (style.glyphs) layers.push(...summitLabels(p))
  style.layers = layers
  return style
}

// ── Loading ───────────────────────────────────────────────────────────────────

let basePromise: Promise<StyleSpecification> | null = null
const connectedStyles = new Map<MapStyleKey, StyleSpecification | string>()
const deviceStyles = new Map<MapStyleKey, StyleSpecification | string>()
const styles = () => currentOwner() === DEVICE ? deviceStyles : connectedStyles

function loadBase(): Promise<StyleSpecification> {
  basePromise ??= fetch(OPENFREEMAP_STYLE_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`style ${r.status}`)
      return r.json() as Promise<StyleSpecification>
    })
    .catch((err) => {
      basePromise = null // try again on the next switch
      throw err
    })
  return basePromise
}

/** The style for a key, built once and then the same object (react-map-gl compares by reference) */
export function cachedMapStyle(key: MapStyleKey): StyleSpecification | string | undefined {
  const built = styles()
  if (currentOwner() === DEVICE && !isVectorStyle(key)) return OPENFREEMAP_STYLE_URL
  if (!isVectorStyle(key) && !built.has(key)) built.set(key, rasterStyle(key as RasterKey))
  return built.get(key)
}

export async function loadMapStyle(key: MapStyleKey): Promise<StyleSpecification | string> {
  const cached = cachedMapStyle(key)
  if (cached) return cached
  let style: StyleSpecification | string
  try {
    style = buildVectorStyle(await loadBase(), key as VectorKey)
  } catch {
    // Offline or the style host is down: MapLibre can still try the plain URL itself
    return OPENFREEMAP_STYLE_URL
  }
  styles().set(key, style)
  return style
}
