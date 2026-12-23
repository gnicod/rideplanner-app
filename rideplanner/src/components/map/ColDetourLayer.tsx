import { useEffect, useMemo } from 'react'
import { Layer, Source, useMap } from 'react-map-gl/maplibre'
import { useColDetourPreview } from '../../store/col-detour-store'
import { COURSE } from '../../config/palette'

type LayerBridge = Window & { __mapLayers?: () => Array<{ id: string; dash: unknown }> }

/**
 * A col detour's routed legs, before Apply: a dashed magenta line (the course colour, dashed
 * = not ridden yet). Mounted after the route line and drawn under it, so it sits above the
 * route casing and below the course, pins and labels; a MapLibre layer, not a DOM overlay
 */
export function ColDetourLayer() {
  const preview = useColDetourPreview((s) => s.preview)
  const { current: map } = useMap()

  // Tests read the layer order through this (the canvas can't be inspected)
  useEffect(() => {
    if (!map) return
    const w = window as LayerBridge
    w.__mapLayers = () => (map.getMap().getStyle()?.layers ?? []).map((l) => ({
      id: l.id,
      dash: l.type === 'line' ? map.getMap().getPaintProperty(l.id, 'line-dasharray') ?? null : null,
    }))
    return () => { delete w.__mapLayers }
  }, [map])

  const data = useMemo(() => (preview && preview.length >= 2
    ? { type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: preview } }
    : null), [preview])

  if (!data) return null
  return (
    <Source id="col-detour" type="geojson" data={data}>
      <Layer
        id="col-detour-line"
        beforeId="route-line"
        type="line"
        layout={{ 'line-join': 'round', 'line-cap': 'butt' }}
        paint={{
          'line-color': COURSE.line,
          'line-width': 5,
          // In line widths: 10 px dashes, 7.5 px gaps
          'line-dasharray': [2, 1.5],
        }}
      />
    </Source>
  )
}
