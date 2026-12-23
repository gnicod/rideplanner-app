import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { CHART_PADDING } from '../../hooks/use-elevation-chart'
import { useRideTimes } from '../../hooks/use-ride-times'
import { useRouteStore } from '../../store/route-store'
import { sectorAt } from '../../lib/crosswind'
import { CROSSWIND_MIN_KMH, type WindRelation } from '../../lib/wind-class'

/** Samples across the visible window: enough for sector changes, cheap to redraw */
const SAMPLES = 160

/** `cross` = the strong crosswind the Crosswind figure counts; `crossLight` = side-on but under its speed */
type StripClass = WindRelation | 'crossLight'

const FILL: Record<StripClass, string> = {
  head: 'bg-wind-head',
  tail: 'bg-wind-tail',
  // Crosswind is always hatched: a second channel besides the hue
  cross: 'bg-[repeating-linear-gradient(135deg,var(--color-wind-cross)_0_3px,transparent_3px_5px)] ring-1 ring-inset ring-wind-cross',
  crossLight: 'bg-[repeating-linear-gradient(135deg,var(--color-wind-cross)_0_3px,transparent_3px_5px)] opacity-40',
}

interface Run { relation: StripClass; from: number; to: number }

/**
 * Wind along the route under the profile, on the plot's x axis: violet head, teal tail,
 * hatched slate cross. Full data only, with a fresh forecast. HTML in the chart's bottom
 * padding (like the surface band), so the chart hook doesn't change.
 * The strong cross runs are the Crosswind figure's own sectors (lib/crosswind), drawn at
 * their exact bounds, so the strip and the figure always show the same km. A side wind
 * under that speed is a faded hatch ("light cross")
 */
export function ProfileWindStrip({ view, inset, bottom }: { view: { start: number; end: number }; inset: number; bottom: number }) {
  const { t } = useTranslation()
  const { windFeel, withWind, windStale, crosswindSectors } = useRideTimes()
  const isLoadingWind = useRouteStore((s) => s.isLoadingWind)
  const span = view.end - view.start

  const runs = useMemo(() => {
    if (!withWind || span <= 0) return []
    const out: Run[] = []
    const step = span / SAMPLES
    for (let i = 0; i < SAMPLES; i++) {
      const from = view.start + i * step
      const mid = from + step / 2
      const feel = windFeel(mid)
      // Inside a counted sector: drawn from the sector itself, below
      if (!feel || sectorAt(crosswindSectors, mid)) continue
      const relation: StripClass = feel.relation === 'cross' ? 'crossLight' : feel.relation
      const last = out[out.length - 1]
      if (last && last.relation === relation && Math.abs(last.to - from) < 1) last.to = from + step
      else out.push({ relation, from, to: from + step })
    }
    for (const sector of crosswindSectors) {
      const from = Math.max(view.start, sector.fromKm * 1000)
      const to = Math.min(view.end, sector.toKm * 1000)
      if (to > from) out.push({ relation: 'cross', from, to })
    }
    return out
  }, [withWind, span, view.start, view.end, windFeel, crosswindSectors])

  const position = {
    bottom,
    left: inset + CHART_PADDING.left,
    width: `calc(100% - ${inset * 2 + CHART_PADDING.left + CHART_PADDING.right}px)`,
  }
  const gutter = <span className="absolute right-full mr-2 top-1/2 -translate-y-1/2 text-[10.5px] font-medium text-text-muted">{t('elevation.windShort')}</span>

  // No forecast (or an old one, or on its way): say so in the strip's row. The one tap to
  // get it is the Crosswind figure next to it (Full data) or the Layers wind switch
  if (runs.length === 0) {
    return (
      <div data-testid="profile-wind-strip-empty" className="absolute z-10 h-3 pointer-events-none" style={position}>
        {gutter}
        <span className="absolute inset-y-0 left-0 flex items-center gap-1.5 text-[10.5px] leading-none font-medium text-text-muted">
          <span className="w-6 h-px border-t border-dashed border-border-strong" aria-hidden="true" />
          {t(isLoadingWind ? 'routeStats.windLoading' : windStale ? 'rideSheet.windStale' : 'elevation.windNone')}
        </span>
      </div>
    )
  }

  const km = (m: number) => (m / 1000).toFixed(0)
  const metres = (r: StripClass) => runs.filter((x) => x.relation === r).reduce((s, x) => s + x.to - x.from, 0)
  const totals = (['head', 'tail', 'cross', 'crossLight'] as const)
    .map((r) => ({ r, m: metres(r) }))
    .filter((x) => x.m > 0)
    .map((x) => `${t(`wind.${x.r}`)} ${km(x.m)} km`)
    .join(', ')
  const runTitle = (run: Run) => (run.relation === 'crossLight'
    ? t('wind.crossLightTitle', { kmh: CROSSWIND_MIN_KMH })
    : run.relation === 'cross' ? t('wind.crossStrongTitle', { kmh: CROSSWIND_MIN_KMH }) : t(`wind.${run.relation}`))

  return (
    <div
      data-testid="profile-wind-strip"
      role="img"
      aria-label={`${t('elevation.windStrip')}: ${totals}`}
      data-cross-km={Math.round(metres('cross') / 1000)}
      className="absolute z-10 h-3 pointer-events-none"
      style={position}
    >
      {gutter}
      {runs.map((run) => (
        <div
          key={`${run.relation}-${run.from}`}
          data-wind={run.relation}
          title={`${runTitle(run)}: km ${km(run.from)}–${km(run.to)}`}
          className={`absolute top-0.5 h-2 ${FILL[run.relation]}`}
          style={{ left: `${((run.from - view.start) / span) * 100}%`, width: `${((run.to - run.from) / span) * 100}%` }}
        />
      ))}
    </div>
  )
}
