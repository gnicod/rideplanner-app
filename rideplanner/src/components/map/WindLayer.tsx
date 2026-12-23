import { useEffect, useState } from 'react'
import { Marker, useMap } from 'react-map-gl/maplibre'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../../store/route-store'
import type { WindPoint } from '../../types'
import { windRelation, type WindRelation } from '../../lib/ride-time'
import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Sun, Thermometer } from 'lucide-react'
import { COURSE, DATA } from '../../config/palette'
import { formatClock } from '../../lib/ride-eta'
import { useRideTimes } from '../../hooks/use-ride-times'

/**
 * Arrow colour by what the rider feels (head / tail / cross), the same hues as the profile
 * timeline. The map basemap is light in both themes, so the light values are used
 */
const WIND_ARROW: Record<WindRelation, string> = {
  head: DATA.light.head,
  tail: DATA.light.tail,
  cross: DATA.light.cross,
}

/** Swatch beside the wind label: colour plus a hatch for crosswind, so it is not colour alone */
const WIND_SWATCH: Record<WindRelation, string> = {
  head: 'bg-wind-head',
  tail: 'bg-wind-tail',
  cross: 'bg-[repeating-linear-gradient(135deg,var(--color-wind-cross)_0_2px,transparent_2px_4px)] ring-1 ring-wind-cross',
}

// WMO weather interpretation codes → lucide weather glyph
function WeatherGlyph({ code }: { code: number }) {
  const props = { size: 16, strokeWidth: 1.75, className: 'text-text-main', 'aria-hidden': true }
  if (code === 0) return <Sun {...props} />
  if (code === 1 || code === 2) return <CloudSun {...props} />
  if (code === 3) return <Cloud {...props} />
  if (code === 45 || code === 48) return <CloudFog {...props} />
  if (code >= 51 && code <= 57) return <CloudDrizzle {...props} />
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return <CloudRain {...props} />
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return <CloudSnow {...props} />
  if (code >= 95) return <CloudLightning {...props} />
  return <Thermometer {...props} />
}

// Arrow SVG pointing upward (north). Caller applies CSS rotation.
function WindArrowSVG({ color }: { color: string }) {
  return (
    <svg width="22" height="28" viewBox="0 0 22 28" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M11 1 L19 14 L11 11 L3 14 Z" fill={color} stroke={COURSE.casing} strokeWidth="1" strokeLinejoin="round" />
      <rect x="9.5" y="10" width="3" height="14" rx="1.5" fill={color} />
    </svg>
  )
}

/** Current map bearing, updated while the rider rotates the map */
function useMapBearing(): number {
  const { current: map } = useMap()
  const [bearing, setBearing] = useState(() => map?.getBearing() ?? 0)
  useEffect(() => {
    if (!map) return
    const onRotate = () => setBearing(map.getBearing())
    map.on('rotate', onRotate)
    return () => { map.off('rotate', onRotate) }
  }, [map])
  return bearing
}

function WindMarker({ point, bearing, eta }: { point: WindPoint; bearing: number; eta: Date | null }) {
  const { t } = useTranslation()
  const relation = windRelation(point.headwindFactor)
  const color = WIND_ARROW[relation]
  // Compass direction the wind blows to, made relative to the screen: the arrow must
  // turn with the map when it is rotated
  const windToDeg = (point.direction + 180) % 360 - bearing
  const tempStr = `${Math.round(point.temperature)}°`
  // The profile readout and shop hours use the same ETA (lib/ride-time, wind included)
  const timeStr = formatClock(eta ?? point.arrivalTime)

  return (
    <Marker latitude={point.lat} longitude={point.lng} anchor="center">
      <div className="flex flex-col items-center gap-1 select-none pointer-events-none">
        {/* Weather card */}
        <div className="flex flex-col items-center gap-1 bg-bg-card/90 backdrop-blur-sm border border-border rounded-xl shadow-lg px-2.5 py-1.5">
          {/* Time */}
          <span className="text-[10px] font-semibold text-text-muted tabular-nums leading-none">{timeStr}</span>

          {/* Divider */}
          <div className="w-full h-px bg-border/60" />

          {/* Weather icon + temperature */}
          <div className="flex items-center gap-1.5">
            <WeatherGlyph code={point.weatherCode} />
            <span className="text-[13px] font-bold text-text-main tabular-nums leading-none">{tempStr}</span>
          </div>

          {/* Divider */}
          <div className="w-full h-px bg-border/60" />

          {/* Wind arrow + speed */}
          <div className="flex flex-col items-center gap-0.5">
            <div style={{ transform: `rotate(${windToDeg}deg)`, lineHeight: 0 }}>
              <WindArrowSVG color={color} />
            </div>
            <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-bg-sunken text-text-main text-[10px] font-bold leading-none">
              <span aria-hidden="true" className={`w-2 h-2 rounded-full ${WIND_SWATCH[relation]}`} />
              <span>{t(`wind.${relation}`)}</span>
              <span>{Math.round(point.speed)}</span>
              <span className="font-normal opacity-80 ml-0.5">km/h</span>
            </div>
          </div>
        </div>
      </div>
    </Marker>
  )
}

export function WindLayer() {
  const windData = useRouteStore((s) => s.windData)
  const isWindLayerEnabled = useRouteStore((s) => s.isWindLayerEnabled)
  const bearing = useMapBearing()
  const { etaAt, windStale } = useRideTimes()

  // After a route edit the arrows belong to the old route: hidden until the rider refreshes
  if (!isWindLayerEnabled || !windData || windData.length === 0 || windStale) return null

  return (
    <>
      {windData.map((pt, i) => (
        <WindMarker key={i} point={pt} bearing={bearing} eta={etaAt(pt.distance)} />
      ))}
    </>
  )
}
