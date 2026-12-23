import { useEffect, useMemo, useRef, useState } from 'react'
import Map, { Source, Layer, Marker, type MapRef } from 'react-map-gl/maplibre'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useMapStyle } from '../hooks/use-map-style'
import { Trace, type MapProps } from './LiveMap'

export default function RoadMap(props: MapProps) {
  const { route, frame, follow } = props
  const map = useRef<MapRef>(null)
  const base = useMapStyle('dark')
  // Companion draws the PC route. Skip the planner's optional cycling network,
  // whose tile service can fail independently of the underlying street map.
  const style = useMemo(() => {
    if (!base || typeof base === 'string') return base
    const sources = { ...base.sources }
    delete sources['custom-tiles']
    return { ...base, sources, layers: base.layers.filter(layer => !('source' in layer) || layer.source !== 'custom-tiles') }
  }, [base])
  const [failed, setFailed] = useState(false)
  const coordinates = useMemo(() => route.points.map(([x,y]) => [x,y]), [route])
  const ridden = coordinates.slice(0, route.points.filter(p => p[2] <= frame.localM).length)
  ridden.push(frame.rider)
  useEffect(() => {
    if (!map.current || !style) return
    if (follow) {
      map.current.jumpTo({ center: frame.rider, zoom: 14 })
    }
  }, [frame.rider, follow, style])
  useEffect(() => {
    if (follow || !style) return
    const x = coordinates.map(p => p[0])
    const y = coordinates.map(p => p[1])
    map.current?.fitBounds([Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)], { padding: 28, duration: 0, maxZoom: 16 })
  }, [coordinates, follow, style])
  if (!style || failed) return <Trace {...props} />
  return <Map ref={map} mapStyle={style} onError={() => setFailed(true)}
    initialViewState={{ longitude: frame.rider[0], latitude: frame.rider[1], zoom: 14 }}>
    {[coordinates, ridden].map((line,i) => line.length > 1 && <Source key={i} type="geojson"
      data={{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line } }}>
      <Layer type="line" paint={{ 'line-width': 5, 'line-color': i ? '#d9ff67' : '#fdb749' }} />
    </Source>)}
    <Marker longitude={frame.rider[0]} latitude={frame.rider[1]}>
      <div className="size-5 rounded-full border-[3px] border-white bg-[#ce244a] shadow-lg" />
    </Marker>
  </Map>
}
