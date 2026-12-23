import { useMemo, useState, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../../store/route-store'
import { useRouteClimbs } from '../../hooks/use-climb-names'
import type { ColDetail, Versant } from '../../lib/cols'
import { formatDuration } from '../../lib/ride-time'
import { COMPARE_EFFORTS, compareSides, defaultCompareEffort, routeSideId, sideHints, type CompareEffort, type SideColumn } from '../../lib/side-compare'

const CHIP = 'min-h-11 px-4 rounded-full border text-[13px] font-semibold transition-colors'
const CHIP_ON = 'bg-accent-soft text-accent border-accent'
const CHIP_OFF = 'border-border text-text-muted hover:text-text-main hover:border-accent/40'

/** Row labels: a sticky first column, so the figures keep their names when the table scrolls */
const LABEL_W = 72
const CELL_W = 84
const LABEL = 'sticky left-0 z-10 bg-bg-card w-[72px] pr-1 whitespace-nowrap py-2 text-left align-middle text-[12px] font-medium text-text-muted'
/** One side per column: three fit in the 328 px the sheet leaves (72 + 3 x 84), a fourth scrolls sideways */
const CELL = 'w-[84px] px-1.5 py-2 text-right tabular-nums text-[13px] font-semibold text-text-main'

/**
 * The col's curated sides as one table: length, D+, average, steepest 500 m (from the
 * elevation data, the DEM caveat in the row's tooltip) and the ride time at Endurance or
 * Race (still air, the one estimator).
 * The side the rider's route climbs has a magenta top rule. A muted word under the names
 * says which side is the gentlest and the steepest (average + Max500 only). Hovering a
 * column (tapping its name on phones) brings its line forward on the profiles above; each
 * column ends with "Ride this side" (the tab's Ride it)
 */
export function SideCompare({ col, footVersantId, onRide }: { col: ColDetail; footVersantId: string | null; onRide: (versantId: string) => void }) {
  const { t } = useTranslation()
  const currentUser = useRouteStore((s) => s.currentUser)
  const effort = useRouteStore((s) => s.rideEffort)
  const position = useRouteStore((s) => s.ridePosition)
  const elevationData = useRouteStore((s) => s.elevationData)
  const { names } = useRouteClimbs(elevationData)
  const [chip, setChip] = useState<CompareEffort>(() => defaultCompareEffort(effort))

  const sides = useMemo(() => compareSides(col.versants, currentUser, position), [col, currentUser, position])
  const routeSide = routeSideId(col.id, footVersantId, names.values())
  const hints = useMemo(() => sideHints(sides), [sides])
  // The side on the profile: the hovered column, else the one whose name was tapped
  const [picked, setPicked] = useState<string | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  const focus = hovered ?? picked
  const hover = (id: string) => (e: PointerEvent) => { if (e.pointerType === 'mouse') setHovered(id) }
  const tint = (id: string) => (focus === id ? 'bg-bg-sunken' : '')

  const rows: { key: string; label: string; title?: string; value: (s: SideColumn) => string }[] = [
    { key: 'length', label: t('cols.compareLength'), value: (s) => t('cols.compareKm', { km: s.lengthKm.toFixed(1) }) },
    { key: 'gain', label: t('cols.compareGain'), value: (s) => t('cols.compareGainValue', { gain: Math.round(s.gainM) }) },
    { key: 'avg', label: t('cols.compareAvg'), value: (s) => t('cols.comparePct', { pct: s.avgPct.toFixed(1) }) },
    { key: 'max500', label: t('cols.compareMax500'), title: t('elevation.gradeCaveat'), value: (s) => (s.steepest500Pct === null ? '–' : t('cols.comparePct', { pct: s.steepest500Pct.toFixed(1) })) },
    { key: 'time', label: t('cols.compareTime'), value: (s) => { const d = formatDuration(s.seconds[chip]); return d ? `~${d}` : '–' } },
  ]

  return (
    <div data-testid="col-compare" id="col-versant-panel" role="tabpanel" aria-labelledby="col-tab-compare" className="flex flex-col gap-2.5">
      <div role="group" aria-label={t('cols.compareEffort')} className="flex flex-wrap items-center gap-1.5">
        {COMPARE_EFFORTS.map((e) => (
          <button
            key={e}
            type="button"
            data-testid={`col-compare-chip-${e}`}
            aria-pressed={chip === e}
            onClick={() => setChip(e)}
            className={`${CHIP} ${chip === e ? CHIP_ON : CHIP_OFF}`}
          >
            {t(`timeline.efforts.${e}`)}
          </button>
        ))}
      </div>
      <CompareProfile versants={col.versants} focus={focus} />
      <div data-testid="col-compare-scroll" className="-mx-1 px-1 overflow-x-auto overscroll-x-contain" onPointerLeave={() => setHovered(null)}>
        {/* Fixed layout at an exact width: a long town name wraps instead of widening its column */}
        <table className="border-separate border-spacing-0 table-fixed" style={{ width: LABEL_W + sides.length * CELL_W }}>
          <caption className="sr-only">{t('cols.compareCaption', { name: col.name })}</caption>
          <thead>
            <tr>
              <td className={`${LABEL} border-b border-border`} />
              {sides.map((s) => {
                const onRoute = s.id === routeSide
                return (
                  <th
                    key={s.id}
                    scope="col"
                    data-testid="col-compare-side"
                    data-on-route={onRoute ? 'true' : undefined}
                    onPointerEnter={hover(s.id)}
                    className={`${CELL} p-0! border-b border-border ${onRoute ? 'border-t-[3px] border-t-course' : 'border-t-[3px] border-t-transparent'} ${tint(s.id)}`}
                  >
                    <button
                      type="button"
                      aria-pressed={picked === s.id}
                      onClick={() => setPicked(picked === s.id ? null : s.id)}
                      title={t('cols.compareShowSide', { place: s.startName })}
                      className="w-full min-h-11 px-1 py-1 flex flex-col items-end justify-center text-right hover:text-accent"
                    >
                      <span data-testid="col-compare-side-name" className={`block w-full text-[12.5px] font-semibold leading-tight line-clamp-2 hyphens-auto break-words ${picked === s.id ? 'underline decoration-2 underline-offset-2' : ''}`}>{s.startName}</span>
                      {onRoute && <span data-testid="col-compare-on-route" className="text-[11px] font-medium text-accent leading-tight">{t('cols.compareYourRoute')}</span>}
                      {hints[s.id] && <span data-testid="col-compare-hint" className="text-[11px] font-medium text-text-muted leading-tight">{t(`cols.compareHint.${hints[s.id]}`)}</span>}
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} data-testid={`col-compare-row-${r.key}`}>
                <th scope="row" title={r.title} className={`${LABEL} border-b border-border/60`}>{r.label}</th>
                {sides.map((s) => (
                  <td key={s.id} data-testid="col-compare-cell" onPointerEnter={hover(s.id)} className={`${CELL} border-b border-border/60 ${tint(s.id)}`}>{r.value(s)}</td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className={LABEL} />
              {sides.map((s) => (
                <td key={s.id} onPointerEnter={hover(s.id)} className={`${CELL} p-0! text-right ${tint(s.id)}`}>
                  {s.id === routeSide ? (
                    <span data-testid="col-compare-ride-on-route" className="min-h-11 px-1.5 inline-flex items-center text-[12px] font-medium text-text-muted">{t('cols.onRoute')}</span>
                  ) : (
                    <button
                      type="button"
                      data-testid="col-compare-ride"
                      onClick={() => onRide(s.id)}
                      aria-label={t('cols.rideThisSideFrom', { place: s.startName })}
                      className="w-full min-h-11 px-1.5 py-1 inline-flex items-center justify-end text-right text-[12px] leading-tight font-semibold text-accent underline-offset-2 hover:underline"
                    >
                      {t('cols.rideThisSide')}
                    </button>
                  )}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      <p data-testid="col-compare-note" className="text-[11.5px] text-text-muted">{t('cols.compareNote')}</p>
    </div>
  )
}

/**
 * Every side's profile on one pair of axes (km from its foot, height): muted lines, the
 * focused side in ink on top, named under the plot. No hue: which side is which is the
 * caption's job, the grade colours stay in the side tabs
 */
function CompareProfile({ versants, focus }: { versants: readonly Versant[]; focus: string | null }) {
  const { t } = useTranslation()
  const W = 320
  const H = 64
  const shapes = useMemo(() => {
    const all = versants.flatMap((v) => v.profile)
    if (all.length < 2) return []
    const maxKm = Math.max(...all.map(([km]) => km)) || 1
    const eles = all.map(([, e]) => e)
    const minE = Math.min(...eles)
    const range = Math.max(1, Math.max(...eles) - minE)
    return versants.filter((v) => v.profile.length >= 2).map((v) => ({
      id: v.id,
      points: v.profile.map(([km, e]) => `${((km / maxKm) * W).toFixed(1)},${(H - 3 - ((e - minE) / range) * (H - 6)).toFixed(1)}`).join(' '),
    }))
  }, [versants])
  if (shapes.length < 2) return null
  const focused = versants.find((v) => v.id === focus)
  // The focused line is drawn last, so it sits on top
  const ordered = [...shapes.filter((s) => s.id !== focus), ...shapes.filter((s) => s.id === focus)]
  return (
    <div className="flex flex-col gap-1">
      <svg data-testid="col-compare-profile" data-focus={focus ?? undefined} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block w-full h-16" role="img" aria-label={t('cols.compareProfileLabel')}>
        {ordered.map((s) => (
          <polyline
            key={s.id}
            data-side={s.id}
            points={s.points}
            fill="none"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
            className={s.id === focus ? 'stroke-text-main' : focus ? 'stroke-text-muted opacity-35' : 'stroke-text-muted opacity-70'}
            strokeWidth={s.id === focus ? 2.5 : 1.25}
          />
        ))}
      </svg>
      <p data-testid="col-compare-profile-caption" className="text-[11.5px] text-text-muted leading-tight">
        {focused ? t('cols.compareProfileFocus', { place: focused.startName }) : t('cols.compareProfileHint')}
      </p>
    </div>
  )
}
