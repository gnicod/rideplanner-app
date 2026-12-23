import { useEffect, useMemo, useState } from 'react'
import { Layer, Marker, Source, useMap } from 'react-map-gl/maplibre'
import { BrickWall, ChevronUp, Grip, Waves, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { selectSurface, useRouteStore } from '../../store/route-store'
import { requestStretchZoom } from '../../hooks/stretch-zoom'
import { cobbleSectors } from '../../lib/final-sectors'
import { stretchLabel, stretchText, useSurface } from '../../hooks/use-surface'
import { interpolatePoint } from '../../lib/stages'
import { MARK_MIN_M, type UnpavedKind } from '../../lib/unpaved-stretch'
import { SURFACE } from '../../config/palette'
import { pickLabelPlacement, sideBox, type LabelSide } from '../../lib/map-label-side'
import type { ElevationPoint } from '../../types'

/** The pill's glyph for what the stretch mostly is: gravel dots, dirt ruts, cobble bricks */
function KindIcon({ kind }: { kind?: UnpavedKind }) {
  if (kind === 'cobbles') return <BrickWall size={11} aria-hidden="true" />
  if (kind === 'dirt') return <Waves size={11} aria-hidden="true" />
  return <Grip size={11} aria-hidden="true" />
}

/** "1.2 km · km 28.0–29.2": one decimal, cobbled sectors are short */
const sectorText = (c: { from: number; to: number }) => ({
  km: ((c.to - c.from) / 1000).toFixed(1),
  from: (c.from / 1000).toFixed(1),
  to: (c.to / 1000).toFixed(1),
})

/** Wider than the course casing (9.5 px), so the dashes show on both sides of it */
const DASH_WIDTH = 15

/** From the pill's point on the stretch to its near edge, px */
const PILL_GAP = 12

/**
 * The Marker stays centred on its point and moves by an offset: react-map-gl sets a Marker's
 * anchor once, at creation, so a new side is an offset from the point to the box's centre
 */
function sideOffset(side: LabelSide, w: number, h: number): [number, number] {
  const box = sideBox(side, [0, 0], w, h, PILL_GAP)
  return [Math.round(box.x + w / 2), Math.round(box.y + h / 2)]
}

type LngLat = { lng: number; lat: number }

/**
 * Where the pill goes: at the stretch's middle, else a third of the way in from either end,
 * on the side that covers the least of the route line on screen. Picked again after each pan
 * or zoom (the line under it changes)
 */
function usePillPlacement(points: LngLat[] | null, route: ElevationPoint[], pill: HTMLElement | null): { at: number; side: LabelSide; offset: [number, number] } {
  const { current: mapRef } = useMap()
  const [placement, setPlacement] = useState<{ at: number; side: LabelSide; offset: [number, number] }>({ at: 0, side: 'top', offset: [0, -(PILL_GAP + 12)] })
  useEffect(() => {
    const map = mapRef?.getMap()
    if (!map || !points || points.length === 0 || !pill || route.length < 2) return
    const update = () => {
      const w = pill.offsetWidth || 160
      const h = pill.offsetHeight || 24
      const anchors = points.map((p) => map.project([p.lng, p.lat]))
      // Only the line near the points can sit under the pill: a lng/lat box around them first
      const reach = w + PILL_GAP + 16
      const xs = anchors.map((a) => a.x)
      const ys = anchors.map((a) => a.y)
      const nw = map.unproject([Math.min(...xs) - reach, Math.min(...ys) - reach])
      const se = map.unproject([Math.max(...xs) + reach, Math.max(...ys) + reach])
      const [minLng, maxLng] = [Math.min(nw.lng, se.lng), Math.max(nw.lng, se.lng)]
      const [minLat, maxLat] = [Math.min(nw.lat, se.lat), Math.max(nw.lat, se.lat)]
      const inBox = (p: ElevationPoint) => p.lng >= minLng && p.lng <= maxLng && p.lat >= minLat && p.lat <= maxLat
      // The passes of the line near the points, in screen px. A pass keeps one point on each
      // side of the box, so a segment crossing its edge still counts
      const lines: [number, number][][] = []
      let run: [number, number][] = []
      for (let i = 0; i < route.length; i++) {
        const keep = inBox(route[i]) || (i > 0 && inBox(route[i - 1])) || (i + 1 < route.length && inBox(route[i + 1]))
        if (keep) {
          const s = map.project([route[i].lng, route[i].lat])
          run.push([s.x, s.y])
        } else if (run.length > 0) {
          lines.push(run)
          run = []
        }
      }
      if (run.length > 0) lines.push(run)
      const canvas = map.getCanvas()
      // The other pins and labels on the map (descent label, col pins, waypoints): never on them
      const container = map.getContainer()
      const origin = container.getBoundingClientRect()
      const own = pill.closest('.maplibregl-marker')
      const obstacles = [...container.querySelectorAll('.maplibregl-marker')]
        .filter((el) => el !== own)
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0)
        .map((r) => ({ x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height }))
      const best = pickLabelPlacement(lines, anchors.map((a) => [a.x, a.y] as [number, number]), { w, h }, PILL_GAP, { w: canvas.clientWidth, h: canvas.clientHeight }, obstacles)
      const offset = sideOffset(best.side, w, h)
      setPlacement((prev) => (prev.at === best.anchor && prev.side === best.side && prev.offset[0] === offset[0] && prev.offset[1] === offset[1]
        ? prev
        : { at: best.anchor, side: best.side, offset }))
    }
    update()
    map.on('moveend', update)
    // A pin or label added or removed (the descent label after a tap): look again
    const observer = new MutationObserver(update)
    observer.observe(map.getCanvasContainer(), { childList: true })
    return () => {
      map.off('moveend', update)
      observer.disconnect()
    }
  }, [mapRef, points, route, pill])
  return placement
}

/**
 * The longest unpaved stretch on the map: a dark dashed casing under the course line (the
 * course stays on top, no new hue: ink, the map's own text colour) and one label pill at its
 * middle. Only when 70% of the surface is known and the stretch is worth outlining; mounted
 * inside the map after the route-outline source (its layer sits under `route-casing`)
 */
export function UnpavedStretchLayer() {
  const { t } = useTranslation()
  const surface = useSurface()
  const elevationData = useRouteStore((s) => s.elevationData)
  const darkMap = useRouteStore((s) => s.mapStyle === 'dark')
  const segments = useRouteStore(selectSurface)
  // Every cobbled sector of the route (the FIT keeps the 3 longest of the final 20 km)
  const sectors = useMemo(() => cobbleSectors(segments), [segments])
  const [listOpen, setListOpen] = useState(false)
  const [pill, setPill] = useState<HTMLButtonElement | null>(null)
  const stretch = surface?.verdict.state === 'known' && surface.verdict.stretch
    && surface.verdict.stretch.lengthM >= MARK_MIN_M ? surface.verdict.stretch : null

  const geo = useMemo(() => {
    if (!stretch || elevationData.length < 2) return null
    const inside = elevationData.filter((p) => p.distance > stretch.startM && p.distance < stretch.endM)
    const ends = [interpolatePoint(elevationData, stretch.startM), ...inside, interpolatePoint(elevationData, stretch.endM)]
    const mid = interpolatePoint(elevationData, (stretch.startM + stretch.endM) / 2)
    // Where the pill may sit: the middle first, then a third of the way in from each end
    const len = stretch.endM - stretch.startM
    const spots = [mid, interpolatePoint(elevationData, stretch.startM + len / 3), interpolatePoint(elevationData, stretch.endM - len / 3)]
    return {
      line: {
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'LineString' as const, coordinates: ends.map((p) => [p.lng, p.lat]) },
      },
      spots,
    }
  }, [stretch, elevationData])

  const { at, side, offset } = usePillPlacement(geo?.spots ?? null, elevationData, pill)

  if (!stretch || !geo) return null
  // "Gravel 9.2 km · after 20 km": the glyph and the word say what it is, the km where
  const label = stretchLabel(t, stretch)
  // Phones: "Gravel 9.2 km" only, a pill narrow enough to sit beside the line (the profile
  // caption under the chart says where it starts). The rest of the label shows from sm up
  const short = stretchLabel(t, stretch, true)
  const tail = label.startsWith(short) ? label.slice(short.length) : null
  const onPill = () => {
    // Opening (or no list): zoom to the stretch; the profile skips it when already there
    if (!listOpen) requestStretchZoom(stretch.startM, stretch.endM, elevationData)
    if (sectors.length > 0) setListOpen(!listOpen)
  }

  return (
    <>
      <Source id="unpaved-stretch" type="geojson" data={geo.line}>
        <Layer
          id="unpaved-stretch-casing"
          beforeId="route-casing"
          type="line"
          layout={{ 'line-join': 'round', 'line-cap': 'butt' }}
          paint={{
            'line-color': darkMap ? SURFACE.dark.ink : SURFACE.light.ink,
            'line-width': DASH_WIDTH,
            'line-opacity': 0.85,
            // In line widths: 15 px dashes, 11 px gaps
            'line-dasharray': [1, 0.75],
          }}
        />
      </Source>
      {/* Beside the stretch, on the side that leaves the route line visible */}
      <Marker longitude={(geo.spots[at] ?? geo.spots[0]).lng} latitude={(geo.spots[at] ?? geo.spots[0]).lat} anchor="center" offset={offset}>
        {/* 24 px pill, 44 px hit area on touch. A tap zooms map and profile to the stretch;
            with cobbles on the route it also opens their list */}
        <button
          type="button"
          data-testid="map-unpaved-label"
          data-side={side}
          ref={setPill}
          data-points={geo.line.geometry.coordinates.length}
          data-kind={stretch.mainType}
          title={stretchText(t, 'surface.mapTitle', stretch)}
          aria-label={stretchText(t, 'surface.longestZoom', stretch)}
          aria-expanded={sectors.length > 0 ? listOpen : undefined}
          onClick={onPill}
          // 24 px pill; touch target 22 px inside the border + 12 up + 12 down = 46 px
          className="relative flex items-center gap-1 h-6 px-2 rounded-full bg-ink text-paper text-[11px] font-semibold tabular-nums whitespace-nowrap shadow-md border border-paper/60 cursor-pointer hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 before:absolute before:-inset-x-1 before:-inset-y-1 pointer-coarse:before:-inset-y-3"
        >
          <KindIcon kind={stretch.mainType} />
          {tail === null ? label : <>{short}<span className="hidden sm:inline">{tail}</span></>}
          {sectors.length > 0 && <ChevronUp size={11} aria-hidden="true" className={`transition-transform ${listOpen ? '' : 'rotate-180'}`} />}
        </button>
      </Marker>
      {listOpen && (
        // Docked at the top left of the map, not on the pill: the pill moves with the zoom
        // and would carry the list off screen. Below the phone's menu button
        <div
          data-testid="map-cobbles-list"
          role="group"
          aria-label={t('surface.cobblesList', { count: sectors.length })}
          className="absolute z-20 top-16 left-3 sm:top-4 sm:left-4 w-60 max-h-[min(20rem,calc(100%-6rem))] flex flex-col rounded-xl bg-bg-card border border-border shadow-xl text-text-main"
        >
          <div className="shrink-0 flex items-center gap-1.5 pl-3 pr-1 border-b border-border">
            <BrickWall size={12} className="text-text-muted" aria-hidden="true" />
            <p className="flex-1 min-w-0 text-[12.5px] font-semibold">{t('surface.cobblesList', { count: sectors.length })}</p>
            <button
              type="button"
              onClick={() => setListOpen(false)}
              aria-label={t('surface.cobblesClose')}
              title={t('surface.cobblesClose')}
              className="w-11 h-11 pointer-fine:w-8 pointer-fine:h-8 flex items-center justify-center rounded-lg text-text-muted hover:text-text-main hover:bg-bg-main"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
          <ol className="overflow-y-auto overscroll-contain py-1">
            {sectors.map((c, i) => (
              <li key={c.from}>
                <button
                  type="button"
                  data-testid="map-cobbles-sector"
                  onClick={() => { setListOpen(false); requestStretchZoom(c.from, c.to, elevationData) }}
                  className="w-full min-h-11 pointer-fine:min-h-9 px-3 flex items-center gap-2 text-left text-[12.5px] tabular-nums hover:bg-bg-main hover:text-accent transition-colors"
                >
                  <span className="w-5 shrink-0 text-[11px] font-semibold text-text-muted">{i + 1}</span>
                  <span className="flex-1 min-w-0">{t('surface.cobblesSector', sectorText(c))}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </>
  )
}
