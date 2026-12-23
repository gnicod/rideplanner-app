import { useMemo } from 'react'
import { Layer, Marker, Source } from 'react-map-gl/maplibre'
import { useRouteStore } from '../../store/route-store'
import { useDescentHighlight } from '../../store/descent-highlight-store'
import { interpolatePoint } from '../../lib/stages'
import { DESCENT } from '../../config/palette'

/**
 * The descent block picked on the climb card: a slate line with a white casing over the
 * course (slate, never blue: blue is water) and one pill at its middle. Same pattern as the
 * unpaved stretch layer; mounted in the map after the route line
 */
export function DescentStretchLayer() {
  const highlight = useDescentHighlight((s) => s.highlight)
  const elevationData = useRouteStore((s) => s.elevationData)

  const geo = useMemo(() => {
    if (!highlight || elevationData.length < 2) return null
    const inside = elevationData.filter((p) => p.distance > highlight.startM && p.distance < highlight.endM)
    const ends = [interpolatePoint(elevationData, highlight.startM), ...inside, interpolatePoint(elevationData, highlight.endM)]
    return {
      line: {
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'LineString' as const, coordinates: ends.map((p) => [p.lng, p.lat]) },
      },
      mid: interpolatePoint(elevationData, (highlight.startM + highlight.endM) / 2),
    }
  }, [highlight, elevationData])

  if (!highlight || !geo) return null
  return (
    <>
      <Source id="descent-stretch" type="geojson" data={geo.line}>
        <Layer
          id="descent-stretch-casing"
          type="line"
          layout={{ 'line-join': 'round', 'line-cap': 'round' }}
          paint={{ 'line-color': DESCENT.casing, 'line-width': 11 }}
        />
        <Layer
          id="descent-stretch-line"
          type="line"
          layout={{ 'line-join': 'round', 'line-cap': 'round' }}
          paint={{ 'line-color': DESCENT.line, 'line-width': 6 }}
        />
      </Source>
      <Marker longitude={geo.mid.lng} latitude={geo.mid.lat} anchor="bottom" offset={[0, -12]}>
        <div
          data-testid="map-descent-label"
          data-points={geo.line.geometry.coordinates.length}
          className="pointer-events-none flex items-center h-6 px-2 rounded-full bg-ink text-paper text-[11px] font-semibold tabular-nums whitespace-nowrap shadow-md border border-paper/60"
        >
          {highlight.label}
        </div>
      </Marker>
    </>
  )
}
