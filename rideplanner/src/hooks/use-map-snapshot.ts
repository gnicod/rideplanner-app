import { useEffect, useMemo, useState } from 'react'
import maplibregl from 'maplibre-gl'
import type { ElevationPoint } from '../types'
import { OPENFREEMAP_STYLE_URL } from '../config/constants'
import { fitFrame, type MapFrame } from '../lib/roadbook'
import { COURSE, PRINT } from '../config/palette'

/** CSS px of the snapshot frame. The print frame has the same 7:5 aspect */
export const SNAPSHOT_WIDTH = 560
export const SNAPSHOT_HEIGHT = 400
/** Rendered at 2x so roads and labels stay sharp on paper */
const SNAPSHOT_PIXEL_RATIO = 2
/** Give up waiting for tiles after this: the route trace is drawn on top anyway */
const SNAPSHOT_TIMEOUT_MS = 12_000
/** Light vector style: reads best in black and white */
const SNAPSHOT_STYLE = OPENFREEMAP_STYLE_URL

export type SnapshotState =
  | { status: 'loading' }
  | { status: 'ready'; dataUrl: string }
  // No base map (offline, style or WebGL failure): the sheet still draws the route trace
  | { status: 'failed' }

/**
 * A one-off static image of the route for the printed roadbook. MapLibre canvases
 * print blank, and turning on preserveDrawingBuffer for the main map would slow it
 * down for everyone. Instead this renders a hidden, non-interactive map with its own
 * WebGL context (preserveDrawingBuffer on), captures one PNG, and removes it.
 * The frame (centre, zoom) is computed here, so the SVG overlay projects its markers
 * with the same maths whether the image loaded or not.
 */
export function useMapSnapshot(elevationData: ElevationPoint[]): { frame: MapFrame; snapshot: SnapshotState } {
  const frame = useMemo(() => fitFrame(elevationData, SNAPSHOT_WIDTH, SNAPSHOT_HEIGHT), [elevationData])
  const [result, setResult] = useState<{ data: ElevationPoint[]; state: SnapshotState } | null>(null)

  useEffect(() => {
    if (elevationData.length < 2) return
    let done = false
    let disposed = false
    let map: maplibregl.Map | null = null
    // The picture is taken (or given up): drop the hidden map and its WebGL context now, not
    // when the roadbook closes. It kept rendering behind the sheet, and was a second
    // MapLibre canvas on the page for as long as the roadbook stayed open
    const dispose = () => {
      if (disposed) return
      disposed = true
      window.clearTimeout(timer)
      map?.remove()
      container.remove()
    }
    const finish = (state: SnapshotState) => {
      if (done) return
      done = true
      setResult({ data: elevationData, state })
      // Not inside the map's own event handler
      window.setTimeout(dispose, 0)
    }

    const container = document.createElement('div')
    // Laid out (so it gets a size) but off-screen and hidden from assistive tech
    container.setAttribute('aria-hidden', 'true')
    Object.assign(container.style, {
      position: 'fixed',
      left: '-10000px',
      top: '0',
      width: `${SNAPSHOT_WIDTH}px`,
      height: `${SNAPSHOT_HEIGHT}px`,
      pointerEvents: 'none',
    })
    document.body.appendChild(container)

    const capture = () => {
      if (!map || done) return
      try {
        const dataUrl = map.getCanvas().toDataURL('image/png')
        finish(dataUrl.length > 'data:image/png;base64,'.length ? { status: 'ready', dataUrl } : { status: 'failed' })
      } catch {
        finish({ status: 'failed' })
      }
    }

    try {
      map = new maplibregl.Map({
        container,
        style: SNAPSHOT_STYLE,
        center: frame.center,
        zoom: frame.zoom,
        interactive: false,
        attributionControl: false,
        pixelRatio: SNAPSHOT_PIXEL_RATIO,
        fadeDuration: 0,
        canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
      })
    } catch {
      // No WebGL (old device, blocked context): fall back to the SVG trace
      // Nothing to dispose (and no timer yet)
      disposed = true
      container.remove()
      queueMicrotask(() => finish({ status: 'failed' }))
      return
    }

    const m = map
    m.on('load', () => {
      m.addSource('roadbook-route', {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: elevationData.map((p) => [p.lng, p.lat]) },
        },
      })
      // The course line on a white casing inside a thin ink edge: the one place magenta
      // prints. It photocopies as a mid grey, and the ink-white-grey sandwich is unlike any
      // road on the base map, so the course still reads on a black-and-white copy
      m.addLayer({
        id: 'roadbook-route-edge',
        type: 'line',
        source: 'roadbook-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': PRINT.ink, 'line-width': 10 },
      })
      m.addLayer({
        id: 'roadbook-route-casing',
        type: 'line',
        source: 'roadbook-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': COURSE.casing, 'line-width': 7.5 },
      })
      m.addLayer({
        id: 'roadbook-route-line',
        type: 'line',
        source: 'roadbook-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': COURSE.line, 'line-width': 4 },
      })
      m.once('idle', capture)
    })
    // Missing tiles or sprites are fine (idle still fires). A style that never loads
    // (offline) ends on the timeout below
    m.on('error', () => {})
    const timer = window.setTimeout(() => {
      // Tiles still loading: take what is drawn if the style made it, else no image
      if (m.isStyleLoaded()) capture()
      else finish({ status: 'failed' })
    }, SNAPSHOT_TIMEOUT_MS)

    return () => {
      done = true
      dispose()
    }
  }, [elevationData, frame])

  const snapshot: SnapshotState = result && result.data === elevationData ? result.state : { status: 'loading' }
  return { frame, snapshot }
}
