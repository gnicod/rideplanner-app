import { Marker } from 'react-map-gl/maplibre'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../../store/route-store'
import { useStages } from '../../hooks/use-stages'
import { interpolatePoint } from '../../lib/stages'

/** Day-end flags on the map for a multi-day route: "D1" where day 1 ends, and so on */
export function StageMarkers() {
  const { t } = useTranslation()
  const elevationData = useRouteStore((s) => s.elevationData)
  const { splits } = useStages()
  if (splits.length === 0 || elevationData.length < 2) return null

  return (
    <>
      {splits.map((split, i) => {
        const p = interpolatePoint(elevationData, split.atM)
        const label = t('stages.marker', { n: i + 1 })
        return (
          <Marker key={i} longitude={p.lng} latitude={p.lat} anchor="bottom">
            <div
              data-testid="map-stage-marker"
              title={split.name ? `${label} · ${split.name}` : label}
              className="flex flex-col items-center pointer-events-auto"
            >
              <span className="px-1.5 h-5 flex items-center gap-1 rounded-md bg-stage-marker text-text-inverse text-[10px] font-bold shadow-md whitespace-nowrap border border-course-casing/70">
                {t('stages.tag', { n: i + 1 })}
                {split.name && <span className="font-medium max-w-24 truncate">{split.name}</span>}
              </span>
              <span className="w-0.5 h-2 bg-stage-marker" />
            </div>
          </Marker>
        )
      })}
    </>
  )
}
