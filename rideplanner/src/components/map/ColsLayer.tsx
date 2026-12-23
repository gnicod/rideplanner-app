import { useEffect, useMemo, useRef, useState } from 'react'
import { Marker, useMap } from 'react-map-gl/maplibre'
import { useTranslation } from 'react-i18next'
import { Mountain } from 'lucide-react'
import { useRouteStore } from '../../store/route-store'
import { colsInBbox, knownCol } from '../../services/cols'
import {
  AUTO_MIN_ZOOM,
  COL_LABEL_ZOOM,
  COLS_MIN_ZOOM,
  colsUnderRefills,
  pickColPins,
  placeColLabels,
  viewRelief,
  type ColPinsMode,
  type ColSummary,
  type LabelSide,
} from '../../lib/cols'
import { thinCoordinates } from '../../lib/geo'
import { PASS_LABEL_LAYER, peakLabelFilter } from '../../lib/map-styles'

/** Wait for the map to settle before asking */
const DEBOUNCE_MS = 300
/** A name's width on screen, estimated: 11 px semibold is ~6.3 px a character, plus padding */
const labelWidth = (name: string) => Math.round(name.length * 6.3 + 12)

type MapLike = NonNullable<ReturnType<typeof useMap>['current']>

/** Snap the view to a 0.05° grid, so small pans reuse the cached answer */
function snappedBbox(b: { getWest(): number; getSouth(): number; getEast(): number; getNorth(): number }): [number, number, number, number] {
  const step = 0.05
  const down = (x: number) => Math.floor(x / step) * step
  const up = (x: number) => Math.ceil(x / step) * step
  return [down(b.getWest()), down(b.getSouth()), up(b.getEast()), up(b.getNorth())]
}

/**
 * Summit and pass heights the basemap already has in view (vector maps only: raster maps
 * and the e2e stub have no `openmaptiles` source, then the cols' own heights judge alone)
 */
function basemapHeights(map: ReturnType<MapLike['getMap']>): number[] {
  if (!map.getSource('openmaptiles')) return []
  try {
    const b = map.getBounds()
    return map.querySourceFeatures('openmaptiles', { sourceLayer: 'mountain_peak' }).flatMap((f) => {
      const ele = Number(f.properties?.ele)
      const [lng, lat] = f.geometry.type === 'Point' ? f.geometry.coordinates : [NaN, NaN]
      return Number.isFinite(ele) && b.contains([lng, lat]) ? [ele] : []
    })
  } catch {
    return []
  }
}

/**
 * Layers > Col pins, three settings:
 * - Auto (default): from zoom 10, in the mountains only (the view's relief passes 600 m,
 *   judged from the cols' and the basemap's summit heights), the 12 highest cols in view,
 *   plus every col within 2 km of the route
 * - On: every col from zoom 9
 * - Off: none
 * Each pin is a 44 px target that opens the col sheet. Names from zoom 12, placed right or
 * left of the pin and dropped rather than stacked. A water/refill pin wins over a col pin
 * on the same spot, and the basemap's own pass label steps aside where a pin names it
 */
export function ColsLayer() {
  const mode = useRouteStore((s) => s.colPinsMode)
  if (mode !== 'off') return <ColPins mode={mode} />
  return <SelectedOnly />
}

/** Pins off: the col whose sheet is open still gets its pin */
function SelectedOnly() {
  const selectedId = useRouteStore((s) => s.selectedColId)
  const col = selectedId ? knownCol(selectedId) : undefined
  if (!col) return null
  return <SelectedPin col={col} />
}

function SelectedPin({ col }: { col: ColSummary }) {
  return (
    <Marker longitude={col.lon} latitude={col.lat} anchor="center">
      <span data-testid="col-pin-selected" className="w-6 h-6 rounded-full flex items-center justify-center shadow-md ring-2 ring-course-casing bg-accent text-accent-foreground" aria-hidden="true">
        <Mountain size={13} strokeWidth={2.25} />
      </span>
    </Marker>
  )
}

function ColPins({ mode }: { mode: Exclude<ColPinsMode, 'off'> }) {
  const { t } = useTranslation()
  const { current: mapRef } = useMap()
  const select = useRouteStore((s) => s.setSelectedColId)
  const selectedId = useRouteStore((s) => s.selectedColId)
  const addToast = useRouteStore((s) => s.addToast)
  const routeCoords = useRouteStore((s) => s.routeCoords)
  const pois = useRouteStore((s) => s.pois)
  const selectedPois = useRouteStore((s) => s.selectedPois)
  const waterShown = useRouteStore((s) => s.visibleCategories.includes('water'))
  // Re-read on every settled move: zoom, the basemap's heights and a tick for label placement
  const [view, setView] = useState(() => ({ zoom: mapRef?.getZoom() ?? 0, heights: [] as number[], tick: 0 }))
  const [cols, setCols] = useState<ColSummary[]>([])
  const toasted = useRef(false)
  const minZoom = mode === 'on' ? COLS_MIN_ZOOM : AUTO_MIN_ZOOM

  useEffect(() => {
    const map = mapRef?.getMap()
    if (!map) return
    let timer: ReturnType<typeof setTimeout> | null = null
    let latest = 0
    const refresh = () => {
      const z = map.getZoom()
      setView((v) => ({ zoom: z, heights: basemapHeights(map), tick: v.tick + 1 }))
      if (timer) clearTimeout(timer)
      if (z < minZoom) return
      timer = setTimeout(() => {
        const id = ++latest
        colsInBbox(snappedBbox(map.getBounds()))
          .then((found) => {
            if (id !== latest) return
            setCols(found)
            toasted.current = false
          })
          .catch(() => {
            // Auto is on for everyone: a failure stays quiet. On was asked for: say it once
            if (id !== latest || mode !== 'on' || toasted.current) return
            toasted.current = true
            addToast(t('cols.layerError'), 'error')
          })
      }, DEBOUNCE_MS)
    }
    refresh()
    map.on('moveend', refresh)
    return () => {
      map.off('moveend', refresh)
      if (timer) clearTimeout(timer)
    }
  }, [mapRef, minZoom, mode, addToast, t])

  const route = useMemo(() => thinCoordinates(routeCoords, 100), [routeCoords])
  const relief = useMemo(() => viewRelief([...cols.map((c) => c.ele), ...view.heights]), [cols, view.heights])
  const refills = useMemo(
    () => [...(waterShown ? pois : []), ...selectedPois].filter((p) => p.category === 'water'),
    [pois, selectedPois, waterShown],
  )
  const shown = useMemo(() => {
    const picked = pickColPins(cols, { mode, zoom: view.zoom, relief, route })
    const underRefill = colsUnderRefills(picked, refills, view.zoom)
    return picked.filter((c) => !underRefill.has(c.id))
  }, [cols, mode, view.zoom, relief, route, refills])

  // Names from zoom 12: right of the pin, else left, else dropped (highest cols first)
  const sides = useMemo(() => {
    const map = mapRef?.getMap()
    if (!map || view.zoom < COL_LABEL_ZOOM) return new Map<string, LabelSide>()
    const pins = shown.map((c) => {
      const p = map.project([c.lon, c.lat])
      return { id: c.id, x: p.x, y: p.y, w: labelWidth(c.name) }
    })
    return placeColLabels(pins)
    // view.tick: the map moved, the pins' screen positions changed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapRef, shown, view.zoom, view.tick])

  // The basemap names passes too: hide its label where one of our pins stands on the pass
  // (the pin's own name, from zoom 12, or its tooltip says it)
  const namedKey = shown.map((c) => c.name).sort().join('\n')
  useEffect(() => {
    const map = mapRef?.getMap()
    if (!map) return
    const names = namedKey ? namedKey.split('\n') : []
    const apply = () => {
      if (map.getLayer(PASS_LABEL_LAYER)) map.setFilter(PASS_LABEL_LAYER, peakLabelFilter(['saddle'], names))
    }
    apply()
    // A style switch brings the layer back with its own filter
    map.on('styledata', apply)
    return () => {
      map.off('styledata', apply)
      if (map.getLayer(PASS_LABEL_LAYER)) map.setFilter(PASS_LABEL_LAYER, peakLabelFilter(['saddle']))
    }
  }, [mapRef, namedKey])

  const selectedCol = selectedId && !shown.some((c) => c.id === selectedId) ? knownCol(selectedId) : undefined

  return (
    <>
      {selectedCol && <SelectedPin col={selectedCol} />}
      {shown.map((c) => {
        const label = c.ele !== null ? t('cols.nameEle', { name: c.name, ele: Math.round(c.ele) }) : c.name
        const side = sides.get(c.id)
        return (
          <Marker key={c.id} longitude={c.lon} latitude={c.lat} anchor="center">
            <button
              type="button"
              data-col-pin={c.id}
              data-testid="col-pin"
              aria-label={label}
              title={label}
              onClick={() => select(c.id)}
              className="relative w-11 h-11 flex items-center justify-center pointer-events-auto group"
            >
              <span
                className={`w-6 h-6 rounded-full flex items-center justify-center shadow-md ring-2 ring-course-casing transition-transform group-hover:scale-110 ${
                  c.id === selectedId ? 'bg-accent text-accent-foreground' : 'bg-bg-inverse text-text-inverse'
                }`}
                aria-hidden="true"
              >
                <Mountain size={13} strokeWidth={2.25} />
              </span>
              {side && (
                <span
                  data-testid="col-pin-label"
                  className={`absolute top-1/2 -translate-y-1/2 ${side === 'right' ? 'left-[38px]' : 'right-[38px]'} h-5 px-1.5 flex items-center rounded-md bg-bg-card/90 text-[11px] font-semibold text-text-main whitespace-nowrap shadow-sm pointer-events-none`}
                  aria-hidden="true"
                >
                  {c.name}
                </span>
              )}
            </button>
          </Marker>
        )
      })}
    </>
  )
}
