type T = (key: string, options?: Record<string, unknown>) => string

/**
 * The one line above the FIT button: "2 climbs named · 70.8 km · D+ 1876 m · 9 course points
 * (4 water, 2 food)". Every figure is the one the file gets: the km and D+ the screen shows
 * (the FIT's total ascent is the same computeRouteStats gain, routeFitTotals), the cols written
 * as summit points, every course point sent (the rider's POIs, the toggles' extras and the
 * summit points), and the refills among them counted like the Refills row (refillCounts).
 * No cols, no course points: the clause is left out. No elevation: "no D+ (no elevation)", never "D+ 0 m"
 */
export function fitSummaryText(t: T, opts: {
  cols: number
  distanceM: number
  /** undefined: the route has no elevation, the file has no total ascent */
  ascent: number | undefined
  coursePoints: number
  /** The refills going in (refillCounts); food null when food stops are off. Null: none go in */
  refills?: { water: number; food: number | null } | null
}): string {
  const points = t('exportShare.fitSummary.points', { count: opts.coursePoints })
  const refills = opts.refills
    ? [
        t('exportShare.refillsWater', { count: opts.refills.water }),
        opts.refills.food !== null ? t('exportShare.refillsFood', { count: opts.refills.food }) : null,
      ].filter(Boolean).join(', ')
    : null
  return [
    opts.cols > 0 ? t('exportShare.fitSummary.cols', { count: opts.cols }) : null,
    t('exportShare.fitSummary.km', { km: (opts.distanceM / 1000).toFixed(1) }),
    opts.ascent !== undefined
      ? t('exportShare.fitSummary.gain', { gain: Math.round(opts.ascent) })
      : t('exportShare.fitSummary.noGain'),
    // None: the clause is left out ("0 course points" says nothing)
    opts.coursePoints === 0 ? null : refills ? t('exportShare.fitSummary.pointsWith', { points, refills }) : points,
  ].filter(Boolean).join(' · ')
}
