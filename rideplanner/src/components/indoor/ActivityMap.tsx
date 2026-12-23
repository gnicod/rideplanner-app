import { useState } from 'react'
import Map, { Source, Layer, NavigationControl } from 'react-map-gl/maplibre'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useTranslation } from 'react-i18next'
import { useMapStyle } from '../../hooks/use-map-style'

export default function ActivityMap({ points }: { points: number[][] }) {
  const { t } = useTranslation()
  const style = useMapStyle('dark')
  const [failed, setFailed] = useState(false)
  const bounds: [number, number, number, number] = [180, 90, -180, -90]
  for (const [x, y] of points) {
    bounds[0] = Math.min(bounds[0], x)
    bounds[1] = Math.min(bounds[1], y)
    bounds[2] = Math.max(bounds[2], x)
    bounds[3] = Math.max(bounds[3], y)
  }
  if (!style) return <p role="status">{t('rideApp.loading')}</p>
  return <div className="relative h-72 overflow-hidden rounded-xl">
    <Map initialViewState={{ bounds, fitBoundsOptions: { padding: 28, maxZoom: 16 } }}
      mapStyle={style} onError={() => setFailed(true)} scrollZoom={false}>
      <NavigationControl showCompass={false} />
      <Source id="ride-geometry" type="geojson" data={{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: points } }}>
        <Layer id="ride-outline" type="line" paint={{ 'line-width': 7, 'line-color': '#111827' }} />
        <Layer id="ride-path" type="line" paint={{ 'line-width': 4, 'line-color': '#cdf852' }} />
      </Source>
    </Map>
    {failed && <p role="status" className="absolute left-2 top-2 max-w-[70%] rounded-lg bg-bg-card p-2 text-xs">{t('rideApp.hub.mapError')}</p>}
  </div>
}
