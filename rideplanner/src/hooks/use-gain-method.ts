import { useTranslation } from 'react-i18next'
import { useRouteStore, selectRouteStats } from '../store/route-store'
import { GAIN_DEAD_BAND_M } from '../lib/elevation-gain'
import { filledElevationText } from '../lib/check-import'

/**
 * How the Gain figure is counted ("file elevation" for an imported GPX/FIT, "elevation data"
 * otherwise), and whether the loaded saved route's D+ just dropped with the new method.
 * `previous` is the old stored figure, only while the route on screen is the one that was
 * opened (any edit replaces routeData) and it was higher
 */
export function useGainMethod(): { note: string; previous: number | null } {
  const { t } = useTranslation()
  const routeData = useRouteStore((s) => s.routeData)
  const elevationData = useRouteStore((s) => s.elevationData)
  const gain = useRouteStore((s) => selectRouteStats(s).gain)
  const source = routeData?.elevationSource
  // A rider's version of a race (RL2) mixes the lead-in's heights with the race line's
  const key = routeData?.raceFinale ? 'elevation.gainInfoRaceMine' : source === 'file' ? 'elevation.gainInfoFile' : source === 'dem' ? 'elevation.gainInfoDem' : 'elevation.gainInfo'
  const note = t(key, { band: GAIN_DEAD_BAND_M })
  // A file without (all its) heights, filled from the map terrain: say so first
  const filled = filledElevationText(routeData?.elevationFilled)
  const fullNote = filled ? `${t(filled.title)}. ${t(filled.hint)} ${note}` : note
  const old = routeData?.previousGain
  const previous = typeof old === 'number' && routeData?.elevationData === elevationData && old > gain ? old : null
  return { note: fullNote, previous }
}
