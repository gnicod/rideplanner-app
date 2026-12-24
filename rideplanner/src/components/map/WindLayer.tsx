import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { visibleWindPoints } from '../../lib/wind-markers'
import { hasForecast } from '../../services/wind'
import { ChevronLeft, ChevronRight, X, ArrowUp } from 'lucide-react'
import { Marker, useMap } from 'react-map-gl/maplibre'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../../store/route-store'
import type { WindPoint } from '../../types'
import { windRelation, type WindRelation } from '../../lib/ride-time'
import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Sun, Thermometer } from 'lucide-react'
import { formatClock, formatDayClock } from '../../lib/ride-eta'
import { useRideTimes } from '../../hooks/use-ride-times'

const ARROW: Record<WindRelation, string> = {
  head: 'text-wind-head',
  tail: 'text-wind-tail',
  cross: 'text-wind-cross',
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

// Keep arrows apart around hairpins. Retain the selected sample when points coincide.
// Every location, including the ones hidden at this zoom, is reachable from the readout.
function ForecastArrows({ points }: { points: WindPoint[] }) {
  const { current: map } = useMap()
  const bearing = useMapBearing()
  const { t } = useTranslation()
  const { etaAt, departure } = useRideTimes()
  const [selected, select] = useState(0)
  const index = Math.min(points.length - 1, selected)
  const point = points[index]
  const relation = windRelation(point.headwindFactor)
  const [, redraw] = useState(0)
  useEffect(() => {
    if (!map) return
    const update = () => redraw(n => n + 1)
    map.on('moveend', update)
    map.on('resize', update)
    return () => { map.off('moveend', update); map.off('resize', update) }
  }, [map])
  if (!map) return null
  const visible = visibleWindPoints(points.map(p => map.project([p.lng, p.lat])), index)
  const readout = document.getElementById('wind-readout')
  const control = 'size-11 shrink-0 rounded-control grid place-items-center text-text-muted hover:bg-bg-sunken hover:text-text-main'
  return (
    <>
      {visible.map(i => {
        const sample = points[i]
        const feel = windRelation(sample.headwindFactor)
        return (
          <Marker key={i} latitude={sample.lat} longitude={sample.lng} anchor="center">
            <button type="button" aria-pressed={i === index}
              aria-label={`${(sample.distance / 1000).toFixed(1)} km · ${t(`wind.${feel}`)} ${Math.round(sample.speed)} km/h`}
              onClick={e => { e.stopPropagation(); select(i) }}
              className="size-11 grid place-items-center">
              <span className={`grid place-items-center rounded-full shadow-float bg-bg-card ${ARROW[feel]} ${i === index ? 'size-9 ring-[3px] ring-accent' : 'size-6 ring-1 ring-border'}`}>
                <ArrowUp strokeWidth={3} size={i === index ? 23 : 16} style={{ transform: `rotate(${sample.direction + 180 - bearing}deg)` }} />
              </span>
            </button>
          </Marker>
        )
      })}
      {readout && createPortal(
        <section aria-label={t('wind.dialogTitle')} data-testid="wind-reading" className="rounded-card bg-bg-card border border-border shadow-float text-text-main p-1.5">
          <div className="flex items-center gap-1">
            <button type="button" aria-label={t('wind.prev')} className={control} onClick={() => select((index + points.length - 1) % points.length)}><ChevronLeft size={18} /></button>
            <div className="min-w-0 flex-1 text-center tabular-nums" aria-live="polite">
              <div className="text-xs text-text-muted">{(point.distance / 1000).toFixed(1)} km · {formatClock(etaAt(point.distance) ?? point.arrivalTime)}</div>
              <div className="flex flex-wrap justify-center items-center gap-1.5 mt-1 text-sm font-semibold">
                <span className={`size-2 rounded-full ${WIND_SWATCH[relation]}`} />{t(`wind.${relation}`)} {Math.round(point.speed)} km/h
                <WeatherGlyph code={point.weatherCode} />{Math.round(point.temperature)}°
              </div>
            </div>
            <button type="button" aria-label={t('wind.next')} className={control} onClick={() => select((index + 1) % points.length)}><ChevronRight size={18} /></button>
          </div>
          <div className="flex items-center justify-between border-t border-border mt-1 pl-2.5 text-xs text-text-muted">
            <button type="button" className="min-h-11 font-semibold hover:text-accent" title={t('wind.departureLabel')}
              onClick={() => useRouteStore.getState().setShowWindDepartureDialog(true)}>{formatDayClock(departure)}</button>
            <span>Open-Meteo{hasForecast(point) && ` · ${formatClock(new Date(point.forecast.fetchedAt))}`}</span>
            <button type="button" aria-label={t('wind.hide')} className={control} onClick={() => useRouteStore.getState().toggleWindLayer()}><X size={16} /></button>
          </div>
        </section>, readout)}
    </>
  )
}

export function WindLayer() {
  const points = useRouteStore(s => s.windData)
  const flying = useRouteStore(s => s.isFlyoverActive)
  const { withWind } = useRideTimes()
  if (!withWind || !points?.length || flying) return null
  return <ForecastArrows points={points} />
}
