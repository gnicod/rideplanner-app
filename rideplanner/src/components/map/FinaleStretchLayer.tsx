import { useMemo } from 'react'
import { Layer, Marker, Source } from 'react-map-gl/maplibre'
import { useTranslation } from 'react-i18next'
import { Flag } from 'lucide-react'
import { useRouteStore } from '../../store/route-store'
import { useRaceLanding } from '../../store/race-landing-store'
import { requestStretchZoom } from '../../hooks/stretch-zoom'
import { interpolatePoint } from '../../lib/stages'
import { FINALE_M } from '../../lib/race-lines'
import { SURFACE } from '../../config/palette'

/** Wider than the course casing, so the dashes show on both sides of it (as the unpaved stretch) */
const DASH_WIDTH = 15

/**
 * The race landing's finale on the map (council 24): an ink dashed casing under the course for
 * the final 20 km, and a "Final 20 km" pill where it starts that frames it again (map and
 * profile). Only while the landing's line is on the map; mounted after the route outline (its
 * layer sits under `route-casing`)
 */
export function FinaleStretchLayer() {
  const { t } = useTranslation()
  const landing = useRaceLanding()
  const elevationData = useRouteStore((s) => s.elevationData)
  const darkMap = useRouteStore((s) => s.mapStyle === 'dark')
  const flying = useRouteStore((s) => s.isFlyoverActive)

  const geo = useMemo(() => {
    if (!landing || elevationData.length < 2) return null
    const total = elevationData[elevationData.length - 1].distance
    const startM = Math.max(0, total - FINALE_M)
    const start = interpolatePoint(elevationData, startM)
    const inside = elevationData.filter((p) => p.distance > startM)
    return {
      startM,
      total,
      start,
      line: {
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'LineString' as const, coordinates: [start, ...inside].map((p) => [p.lng, p.lat]) },
      },
    }
  }, [landing, elevationData])

  if (!geo || flying) return null
  return (
    <>
      <Source id="race-finale" type="geojson" data={geo.line}>
        <Layer
          id="race-finale-casing"
          beforeId="route-casing"
          type="line"
          layout={{ 'line-join': 'round', 'line-cap': 'butt' }}
          paint={{
            'line-color': darkMap ? SURFACE.dark.ink : SURFACE.light.ink,
            'line-width': DASH_WIDTH,
            'line-opacity': 0.85,
            'line-dasharray': [1, 0.75],
          }}
        />
      </Source>
      <Marker longitude={geo.start.lng} latitude={geo.start.lat} anchor="bottom" offset={[0, -10]}>
        {/* 24 px pill, 44 px hit area on touch: frames the finale on the map and the profile */}
        <button
          type="button"
          onClick={() => requestStretchZoom(geo.startM, geo.total, elevationData)}
          aria-label={t('race.finale')}
          className="relative flex items-center gap-1 h-6 px-2 rounded-full bg-ink text-paper text-[11px] font-semibold whitespace-nowrap shadow-md border border-paper/60 cursor-pointer hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 before:absolute before:-inset-x-1 before:-inset-y-1 pointer-coarse:before:-inset-y-3"
        >
          <Flag size={11} aria-hidden="true" />
          {t('race.finale')}
        </button>
      </Marker>
    </>
  )
}
