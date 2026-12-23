import { Car, Grip, Loader2, RefreshCw, Wind } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useRouteQuality } from '../../hooks/use-route-quality'
import { stretchText, surfaceSummaryText, tyreHintText, untaggedText, useSurface, useSurfaceState } from '../../hooks/use-surface'
import { refreshWind, useRideTimes } from '../../hooks/use-ride-times'
import { useRouteStore } from '../../store/route-store'
import { CROSSWIND_MIN_KMH } from '../../lib/wind-class'
import { crosswindMissingWords, mainRoadsMissingWords } from '../../lib/stage-facts'

const LABEL = 'flex items-center gap-1 text-label leading-none font-medium text-text-muted'
const VALUE = 'font-display font-semibold tabular-nums flex items-baseline gap-1 text-text-main'
/** Sectors listed in the crosswind tooltip before "+N more" */
const MAX_SECTORS = 8

const ACTION = 'inline-flex items-center gap-1 h-7 pointer-coarse:h-9 px-2.5 rounded-full border border-dashed border-accent/60 text-accent text-[12px] font-semibold whitespace-nowrap hover:bg-accent-soft transition-colors disabled:opacity-60'

/** A figure we don't have (yet): its label, then why or the one tap that gets it */
/** "Not measured (OSRM profile)": the sheet's lower-case words as a stat value */
const sentenceCase = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

function Missing({ testId, icon, label, children, title }: { testId: string; icon: ReactNode; label: string; children: ReactNode; title?: string }) {
  return (
    <div data-testid={testId} title={title} className="flex flex-col gap-1 min-w-[60px] shrink-0">
      <div className={LABEL}>{icon} {label}</div>
      <div className="min-h-5 flex items-center text-[12px] font-medium text-text-muted whitespace-nowrap">{children}</div>
    </div>
  )
}

/**
 * Main-road km, crosswind km (with the echelon side) and unpaved km: the ride card's Full
 * data group. Each figure has its four states: the figure (or good news), loading, not
 * available (with the tap that gets it) and a problem (why it's missing)
 */
export function RouteQualityStats({ size = 'stat-sm', onZoomStretch }: {
  size?: 'stat' | 'stat-sm'
  /** Zoom the profile and the map to a stretch (the longest unpaved one), in metres */
  onZoomStretch?: (startM: number, endM: number) => void
}) {
  const { t } = useTranslation()
  const { mainRoads, mainRoadsMissing, crosswindKm, routeCheck, retryRoute } = useRouteQuality()
  // Only BRouter reports road classes: another provider has no figure to wait for
  const showRoadCheck = useRouteStore((s) => s.routingProvider === 'brouter')
  const profile = useRouteStore((s) => s.routingProfile)
  const { crosswindSectors, windStale } = useRideTimes()
  const surface = useSurface()
  const value = `${VALUE} ${size === 'stat' ? 'text-stat' : 'text-stat-sm'}`

  // The tooltip lists each sector with its echelon side, after the definition
  const sectorLines = crosswindSectors.slice(0, MAX_SECTORS).map((s) => t('routeStats.sector', {
    from: s.fromKm.toFixed(1),
    to: s.toKm.toFixed(1),
    side: t(`routeStats.echelon.${s.side}`),
  }))
  if (crosswindSectors.length > MAX_SECTORS) sectorLines.push(t('routeStats.moreSectors', { count: crosswindSectors.length - MAX_SECTORS }))
  const sides = [...new Set(crosswindSectors.map((s) => s.side))].map((side) => t(`routeStats.echelonHint.${side}`))
  // One side for every sector: say it (L / R), the rider forms the echelon there
  const sideSet = [...new Set(crosswindSectors.map((s) => s.side))]
  const echelon = sideSet.length === 1 ? t(`routeStats.echelonShort.${sideSet[0]}`) : null
  const crosswindTitle = [t('routeStats.crosswindTitle'), ...sectorLines, ...sides].join('\n')
  const isLoadingWind = useRouteStore((s) => s.isLoadingWind)
  const toggleWindLayer = useRouteStore((s) => s.toggleWindLayer)
  const addToast = useRouteStore((s) => s.addToast)
  const surfaceState = useSurfaceState()
  const verdict = surface?.verdict ?? null
  const stretch = verdict?.state === 'known' ? verdict.stretch : null
  const untagged = surface ? untaggedText(t, surface.segments) : null

  return (
    <>
      {mainRoads && (
        <div data-testid="stat-main-roads" title={t('routeStats.mainRoadsTitle')} className="flex flex-col gap-1 min-w-[60px] shrink-0">
          <div className={LABEL}><Car size={10} /> {t('routeStats.mainRoads')}</div>
          <div className={value}>
            {mainRoads.km}
            <span className="text-[11px] font-medium text-text-muted">km · {mainRoads.pct}%</span>
          </div>
        </div>
      )}
      {/* "Not measured (OSRM profile)": the sheet's words. Routing / failed have their own rows */}
      {!mainRoads && mainRoadsMissing && mainRoadsMissing !== 'routing' && mainRoadsMissing !== 'failed' && (
        <Missing testId="main-roads-missing" icon={<Car size={10} />} label={t('routeStats.mainRoads')} title={t(`routeStats.mainRoadsHint.${mainRoadsMissing}`)}>
          {sentenceCase(mainRoadsMissingWords(t, mainRoadsMissing, profile).join(' '))}
        </Missing>
      )}
      {/* The new line is coming (an edit, a detour Apply that needs routing) or failed: never
          the old line's km */}
      {showRoadCheck && routeCheck === 'checking' && (
        <Missing testId="main-roads-checking" icon={<Car size={10} />} label={t('routeStats.mainRoads')}>
          <span role="status" className="inline-flex items-center gap-1"><Loader2 size={12} className="animate-spin text-accent" /> {t('routeStats.checking')}</span>
        </Missing>
      )}
      {showRoadCheck && routeCheck === 'failed' && (
        <Missing testId="main-roads-failed" icon={<Car size={10} />} label={t('routeStats.mainRoads')} title={t('routeStats.routeFailedTitle')}>
          <button type="button" className={ACTION} onClick={retryRoute}>
            <RefreshCw size={11} /> {t('routeStats.retry')}
          </button>
        </Missing>
      )}
      {crosswindKm === null && (
        // The button is the next step; the tooltip has the sheet's words ("not loaded · turn on the wind layer")
        <Missing
          testId="crosswind-missing"
          icon={<Wind size={12} strokeWidth={1.75} className="text-wind-cross" />}
          label={t('routeStats.crosswind')}
          title={`${crosswindMissingWords(t, windStale ? 'stale' : 'off').join(' ')}\n${t('routeStats.crosswindTitle')}`}
        >
          {isLoadingWind ? (
            <span role="status" className="inline-flex items-center gap-1"><Loader2 size={12} className="animate-spin text-accent" /> {t('routeStats.windLoading')}</span>
          ) : windStale ? (
            <button type="button" className={ACTION} onClick={() => refreshWind(() => addToast(t('wind.error'), 'error'))}>
              <RefreshCw size={11} /> {t('wind.refresh')}
            </button>
          ) : (
            <button type="button" className={ACTION} onClick={toggleWindLayer}>
              <Wind size={11} /> {t('routeStats.addWind')}
            </button>
          )}
        </Missing>
      )}
      {crosswindKm !== null && (
        <div data-testid="stat-crosswind" title={crosswindTitle} data-sectors={crosswindSectors.length} data-km={crosswindKm} className="flex flex-col gap-1 min-w-[60px] shrink-0">
          {/* The threshold is in the label: the strip under the profile also shows lighter side winds */}
          <div className={LABEL}>
            <Wind size={12} strokeWidth={1.75} className="text-wind-cross" /> {t('routeStats.crosswind')}
            <span data-testid="stat-crosswind-min" className="font-normal">{t('routeStats.crosswindMin', { kmh: CROSSWIND_MIN_KMH })}</span>
          </div>
          <div className={value}>
            {crosswindKm}
            <span className="text-[11px] font-medium text-text-muted">km{echelon ? `, ${echelon}` : ''}</span>
          </div>
        </div>
      )}
      {!surface && surfaceState === 'loading' && (
        <Missing testId="surface-missing" icon={<Grip size={10} />} label={t('surface.unpaved')}>
          <span role="status" className="inline-flex items-center gap-1"><Loader2 size={12} className="animate-spin text-accent" /> {t('surface.loading')}</span>
        </Missing>
      )}
      {/* Read, but under 20% tagged: no figure, and it says so instead of vanishing */}
      {!surface && surfaceState === 'untagged' && (
        <Missing testId="surface-missing" icon={<Grip size={10} />} label={t('surface.unpaved')} title={t('surface.hint')}>
          <span data-testid="surface-mostly-untagged">{t('surface.mostlyUntagged')}</span>
        </Missing>
      )}
      {!surface && surfaceState === 'unknown' && (
        <Missing testId="surface-missing" icon={<Grip size={10} />} label={t('surface.unpaved')} title={t('surface.hint')}>
          {t('surface.unknownShort')}
        </Missing>
      )}
      {surface && verdict && (
        // Km of gravel, dirt and cobbles (the tooltip has the breakdown), then the longest
        // stretch (taps to it) and one muted tyre hint, or why we can't say (under 70% known)
        <div
          data-testid="stat-surface"
          title={`${surfaceSummaryText(t, surface.segments)}\n${t('surface.hint')}`}
          className="flex flex-col gap-1 min-w-[60px] shrink-0"
        >
          {/* The untagged share sits in the label row (like the crosswind threshold): always
              said, and the row stays one figure tall */}
          <div className={LABEL}>
            <Grip size={10} /> {t('surface.unpaved')}
            {untagged && <span data-testid="surface-untagged" className="font-normal">· {untagged}</span>}
          </div>
          {/* The stretch and the hint sit beside the figure, not under it: the row stays one
              figure tall and the profile keeps its height */}
          <div className="flex items-center gap-2.5">
            <div className={value}>
              {surface.unpaved.km}
              <span className="text-[11px] font-medium text-text-muted">km · {surface.unpaved.pct}%</span>
            </div>
            <div className="flex flex-col items-start text-[11px] leading-3.5 font-medium whitespace-nowrap">
              {stretch && (
                <button
                  type="button"
                  data-testid="surface-longest"
                  aria-label={stretchText(t, 'surface.longestZoom', stretch)}
                  title={stretchText(t, 'surface.longestZoom', stretch)}
                  onClick={() => onZoomStretch?.(stretch.startM, stretch.endM)}
                  // 14 px of text in a 44 px hit area on touch (the padding overlaps the lines around it)
                  className="relative text-left text-text-main tabular-nums underline decoration-dotted decoration-text-muted underline-offset-2 hover:text-accent before:absolute before:-inset-x-1 before:-inset-y-1 pointer-coarse:before:-inset-y-3.5"
                >
                  {stretchText(t, 'surface.longestShort', stretch)}
                </button>
              )}
              {verdict.state === 'known' && (
                <span data-testid="surface-tyre" title={t('surface.tyreTitle')} className="text-text-muted">
                  {tyreHintText(t, verdict)}
                </span>
              )}
              {verdict.state === 'unknown' && (
                <span data-testid="surface-longest-unknown" title={t('surface.longestUnknownTitle')} className="text-text-muted">
                  {t('surface.longestUnknown', { pct: Math.round(verdict.knownShare * 100) })}
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
