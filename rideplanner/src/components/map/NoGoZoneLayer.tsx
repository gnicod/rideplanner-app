import { useMemo } from 'react'
import { Source, Layer } from 'react-map-gl/maplibre'
import { useRouteStore } from '../../store/route-store'
import { NOGO } from '../../config/palette'

function makeCircleRing(center: [number, number], radiusMeters: number, steps = 64): [number, number][] {
  const R = 6371000
  const lat0 = center[1] * Math.PI / 180
  const dLat = (radiusMeters / R) * (180 / Math.PI)
  const dLng = (radiusMeters / (R * Math.cos(lat0))) * (180 / Math.PI)
  const ring: [number, number][] = Array.from({ length: steps }, (_, i) => {
    const angle = (i / steps) * 2 * Math.PI
    return [center[0] + dLng * Math.sin(angle), center[1] + dLat * Math.cos(angle)]
  })
  ring.push(ring[0])
  return ring
}

export function NoGoZoneLayer() {
  const noGoZones = useRouteStore((s) => s.noGoZones)
  const noGoZonesVisible = useRouteStore((s) => s.noGoZonesVisible)
  const hoveredZoneId = useRouteStore((s) => s.hoveredZoneId)
  const pendingVertices = useRouteStore((s) => s.pendingNoGoVertices)
  const isDrawing = useRouteStore((s) => s.isDrawingNoGo)
  const isDrawingCircle = useRouteStore((s) => s.isDrawingCircle)
  const circleDrawPhase = useRouteStore((s) => s.circleDrawPhase)
  const pendingCircleCenter = useRouteStore((s) => s.pendingCircleCenter)
  const pendingCircleRadiusMeters = useRouteStore((s) => s.pendingCircleRadiusMeters)

  const zonesGeoJSON = useMemo(() => ({
    type: 'FeatureCollection' as const,
    features: noGoZones.map((z) => ({
      type: 'Feature' as const,
      properties: {
        id: z.id,
        name: z.name || '',
        sessionOnly: z.sessionOnly ?? false,
        hovered: z.id === hoveredZoneId,
      },
      geometry: z.geometry,
    })),
  }), [noGoZones, hoveredZoneId])

  const drawingGeoJSON = useMemo(() => {
    if (pendingVertices.length < 1) return { type: 'FeatureCollection' as const, features: [] as any[] }

    const features: any[] = []

    // Lines connecting vertices (+ preview close line if ≥3 vertices)
    if (pendingVertices.length >= 2) {
      const lineCoords = [...pendingVertices]
      if (pendingVertices.length >= 3) lineCoords.push(pendingVertices[0])
      features.push({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: lineCoords },
      })
    }

    // Filled polygon preview
    if (pendingVertices.length >= 3) {
      features.push({
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Polygon',
          coordinates: [[...pendingVertices, pendingVertices[0]]],
        },
      })
    }

    // Vertex dots
    pendingVertices.forEach((v, i) => {
      features.push({
        type: 'Feature',
        properties: { first: i === 0 },
        geometry: { type: 'Point', coordinates: v },
      })
    })

    return { type: 'FeatureCollection' as const, features }
  }, [pendingVertices])

  const circlePreviewGeoJSON = useMemo(() => {
    if (!isDrawingCircle || circleDrawPhase !== 'radius' || !pendingCircleCenter || pendingCircleRadiusMeters < 10) {
      return { type: 'FeatureCollection' as const, features: [] as any[] }
    }
    const ring = makeCircleRing(pendingCircleCenter, pendingCircleRadiusMeters)
    return {
      type: 'FeatureCollection' as const,
      features: [
        {
          type: 'Feature' as const,
          properties: {},
          geometry: { type: 'Polygon' as const, coordinates: [ring] },
        },
        {
          type: 'Feature' as const,
          properties: {},
          geometry: { type: 'Point' as const, coordinates: pendingCircleCenter },
        },
      ],
    }
  }, [isDrawingCircle, circleDrawPhase, pendingCircleCenter, pendingCircleRadiusMeters])

  return (
    <>
      {/* Saved / session zones */}
      <Source id="nogo-zones" type="geojson" data={zonesGeoJSON}>
        <Layer
          id="nogo-zones-fill"
          type="fill"
          layout={{ visibility: noGoZonesVisible ? 'visible' : 'none' }}
          paint={{
            'fill-color': ['case', ['get', 'sessionOnly'], NOGO.session, NOGO.saved],
            'fill-opacity': ['case', ['get', 'hovered'], 0.35, 0.15],
          }}
        />
        <Layer
          id="nogo-zones-border"
          type="line"
          layout={{ visibility: noGoZonesVisible ? 'visible' : 'none' }}
          paint={{
            'line-color': ['case', ['get', 'sessionOnly'], NOGO.session, NOGO.saved],
            'line-width': ['case', ['get', 'hovered'], 3, 2],
            'line-dasharray': ['case', ['get', 'sessionOnly'], ['literal', [4, 3]], ['literal', [1]]],
          }}
        />
      </Source>

      {/* Circle preview while drawing */}
      <Source id="nogo-circle-preview" type="geojson" data={circlePreviewGeoJSON}>
        <Layer
          id="nogo-circles-fill"
          type="fill"
          filter={['==', '$type', 'Polygon']}
          paint={{ 'fill-color': NOGO.drawing, 'fill-opacity': 0.2 }}
        />
        <Layer
          id="nogo-circles-border"
          type="line"
          filter={['==', '$type', 'Polygon']}
          paint={{ 'line-color': NOGO.drawing, 'line-width': 2, 'line-dasharray': [4, 3] }}
        />
        <Layer
          id="nogo-circles-center"
          type="circle"
          filter={['==', '$type', 'Point']}
          paint={{ 'circle-radius': 5, 'circle-color': NOGO.drawing, 'circle-stroke-color': NOGO.vertexRim, 'circle-stroke-width': 2 }}
        />
      </Source>

      {/* In-progress drawing */}
      {isDrawing && (
        <Source id="nogo-drawing" type="geojson" data={drawingGeoJSON}>
          <Layer
            id="nogo-drawing-fill"
            type="fill"
            filter={['==', '$type', 'Polygon']}
            paint={{ 'fill-color': NOGO.drawing, 'fill-opacity': 0.2 }}
          />
          <Layer
            id="nogo-drawing-line"
            type="line"
            filter={['==', '$type', 'LineString']}
            paint={{ 'line-color': NOGO.drawing, 'line-width': 2, 'line-dasharray': [4, 3] }}
          />
          <Layer
            id="nogo-drawing-points"
            type="circle"
            filter={['==', '$type', 'Point']}
            paint={{
              'circle-radius': ['case', ['get', 'first'], 7, 5],
              'circle-color': ['case', ['get', 'first'], NOGO.firstVertex, NOGO.drawing],
              'circle-stroke-color': NOGO.vertexRim,
              'circle-stroke-width': 2,
            }}
          />
        </Source>
      )}
    </>
  )
}
