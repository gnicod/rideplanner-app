import { Flag, Mountain, Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../../store/route-store'
import { climbTitle, useRouteClimbs } from '../../hooks/use-climb-names'
import { requestStretchZoom } from '../../hooks/stretch-zoom'
import { hasGainData } from '../../lib/target-check'
import { gradientColor } from '../../utils/geo'

/** Imported tracks don't have editable vias. Use the actual profile to navigate the line. */
export function CourseLine({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const profile = useRouteStore(s => s.elevationData)
  const { climbs, names, via } = useRouteClimbs(profile)
  if (profile.length < 2) return null
  const endpoint = (start: boolean) => {
    const point = profile[start ? 0 : profile.length - 1]
    return (
      <button onClick={() => {
        onClose()
        ;(window as Window & { __mapFlyTo?: (c: [number, number], z: number) => void }).__mapFlyTo?.([point.lng, point.lat], 14)
      }} className="flex items-center gap-3 min-h-11 w-full text-sm font-medium hover:text-accent">
        <span className="size-7 grid place-items-center bg-bg-main">
          {start ? <Play size={14} className="fill-accent text-accent" /> : <Flag size={15} />}
        </span>
        {t(start ? 'roadbook.start' : 'roadbook.finish')}
        {hasGainData(profile) && <span className="ml-auto text-[13px] text-text-muted tabular-nums">{Math.round(point.elevation)} m</span>}
      </button>
    )
  }
  return (
    <div className="relative my-2 px-1 before:absolute before:left-[17px] before:inset-y-6 before:w-0.5 before:bg-border-strong">
      <div className="relative">
        {endpoint(true)}
        {climbs.map((c, i) => (
          <button key={c.peakIdx} type="button" onClick={() => { onClose(); requestStretchZoom(c.startDist, c.endDist, profile) }}
            className="flex items-center gap-3 w-full min-h-16 text-left hover:text-accent group">
            <span className="size-7 shrink-0 rounded-full bg-bg-card ring-4 ring-bg-main grid place-items-center" style={{ color: gradientColor(c.avgGrad) }}><Mountain size={16} /></span>
            <span className="flex-1 min-w-0">
              <strong className="block truncate text-[14px] font-semibold">{climbTitle(t, names.get(c.peakIdx), i + 1, false, via.get(c.peakIdx))}</strong>
              <span className="block text-xs text-text-muted tabular-nums mt-0.5">{(c.climbDist / 1000).toFixed(1)} km · +{Math.round(c.gain)} m</span>
            </span>
            <span className="font-display font-semibold text-base tabular-nums">{c.avgGrad.toFixed(1)}<span className="text-xs text-text-muted"> %</span></span>
          </button>
        ))}
        {endpoint(false)}
      </div>
    </div>
  )
}
