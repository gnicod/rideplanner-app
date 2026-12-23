import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Droplet, Loader, MoreHorizontal, Mountain, Plane, Printer } from 'lucide-react'
import type { DetectedClimb } from '../../hooks/use-elevation-chart'
import { climbTitle, viaDetail } from '../../hooks/use-climb-names'
import { ClimbSideLine } from './ClimbSideLine'
import type { ClimbName, ClimbVia } from '../../lib/cols'
import type { RefillStatus } from '../../hooks/use-refill-gaps'
import { isWaterRefill, noGapsLine, notCheckedKey, type RefillGap } from '../../lib/refill-gaps'
import { useRefillPlan } from '../../hooks/use-refill-plan'
import { refillPlanLines } from '../../lib/refill-export'
import { isAllDay, offRouteText, stopPlaceName } from '../../lib/next-refill'
import type { StageLeg } from '../../lib/stages'
import { noteTitle } from '../../lib/route-notes'
import { formatClock } from '../../lib/ride-eta'
import { openRoadbook } from '../../hooks/use-roadbook'
import { gradientColor } from '../../utils/geo'
import { CategoryIcon } from '../ui/CategoryIcon'
import { FoodStopsChip, NoWaterNote } from './FoodStopsChip'
import { CafeClosesLine } from './RefillStat'
import { climbFlight } from '../../lib/flyover-controls'
import type { POI } from '../../types'

/** 'race': a race landing's "Final 20 km" panel (ElevationChart renders it) */
export type RideTab = 'race' | 'climbs' | 'refills' | 'notes' | 'days'

const ROW = 'w-full min-h-14 flex items-center gap-3 px-4 py-2 text-left border-b border-border hover:bg-bg-main active:bg-bg-sunken transition-colors'
const km = (m: number) => (m / 1000).toFixed(1)

/**
 * A climb's name in the list. A via col: it may break between the name and "1147 m · km
 * 18.3" (the col's own height and km), two lines at most, never inside the figures
 */
function ClimbRowTitle({ title, name, via }: { title: string; name: ClimbName | undefined; via: ClimbVia | undefined }) {
  const { t } = useTranslation()
  if (name || !via) return <span data-testid="ride-climb-title" className="block text-[14px] font-semibold text-text-main truncate">{title}</span>
  return (
    <span data-testid="ride-climb-title" className="block text-[14px] leading-tight font-semibold text-text-main line-clamp-2">
      {via.name}{' '}
      <span className="whitespace-nowrap font-medium tabular-nums">{viaDetail(t, via)}</span>
    </span>
  )
}

/** Tabs under the profile in the phone sheet. Picking one opens the sheet full on its list */
export function RideTabs({ tabs, active, onPick }: { tabs: RideTab[]; active: RideTab | null; onPick: (tab: RideTab) => void }) {
  const { t } = useTranslation()
  return (
    <div role="tablist" aria-label={t('rideSheet.lists')} className="shrink-0 flex border-t border-border px-2">
      {tabs.map((tab) => (
        <button
          key={tab}
          type="button"
          role="tab"
          id={`ride-tab-${tab}`}
          aria-selected={active === tab}
          aria-controls="ride-tab-panel"
          onClick={() => onPick(tab)}
          className={`flex-1 h-11 text-[13px] font-semibold border-b-2 transition-colors ${
            active === tab ? 'border-accent text-accent' : 'border-transparent text-text-muted'
          }`}
        >
          {tab === 'race' ? t('race.finale') : t(`rideSheet.tabs.${tab}`)}
        </button>
      ))}
    </div>
  )
}

type Ready = Extract<RefillStatus, { status: 'ready' }>

/**
 * Hours, only when they are known (the same rules as the peek line). Water: "open 24 h" when
 * OSM tags it 24/7, else nothing. A café or shop at the rider's ETA: "till 19:00", "open" (no
 * closing in the next 24 h) or "closed at 14:20". Unknown hours: nothing
 */
function stopHoursText(t: (k: string, o?: Record<string, unknown>) => string, refill: Ready, stop: POI, water: boolean): string | null {
  if (water) return isAllDay(stop.openingHours) ? t('rideSheet.stopStatus.allDay') : null
  const near = (at: number) => Math.abs(at - stop.distanceAlongRoute) < 1
  const closed = refill.skipped.find((c) => c.poi.id === stop.id && near(c.distance))
  if (closed) return t('refill.listClosedAt', { time: formatClock(closed.eta) })
  const open = refill.stops.find((r) => near(r.at) && r.name === stop.name)
  if (!open || open.openUntil === null || open.openUntil === 'always') return null
  return open.openUntil === 'open' ? t('rideSheet.stopStatus.open') : t('rideSheet.stopStatus.until', { time: formatClock(open.openUntil) })
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-4 py-6 text-[13px] text-text-muted text-center">{children}</p>
}

interface ListsProps {
  tab: RideTab
  climbs: DetectedClimb[]
  /** Col names by peakIdx: "Col du Galibier (2642 m)" instead of "Climb 2", the side on its own line */
  names: ReadonlyMap<number, ClimbName>
  /** "Col X 1147 m · km N" for the climbs no col names by their top */
  via: ReadonlyMap<number, ClimbVia>
  onClimb: (climb: DetectedClimb) => void
  /** "Fly this climb", behind the row's ⋯ (climbs of 500 m or more) */
  onFlyClimb?: (climb: DetectedClimb) => void
  refill: RefillStatus
  checking: boolean
  onCheck: () => void
  /** Route again after a failed routing call */
  onRetryRoute: () => void
  onGap: (gap: RefillGap) => void
  /** A water or food stop of the Refills list: select it on the map */
  onStop: (stop: POI) => void
  notes: POI[]
  onNote: (note: POI) => void
  legs: StageLeg[]
  onDay: (leg: StageLeg) => void
}

/** The scrolling list of the picked tab (full detent) */
export function RideTabPanel(p: ListsProps) {
  const { t } = useTranslation()
  // The same plan as the popover and Export: the stops listed are the ones for the FIT
  const plan = useRefillPlan(p.tab === 'refills' && p.refill.status === 'ready')
  const foodStops = plan.food
  // The climb whose ⋯ is open (its actions line shows under the row)
  const [actionsFor, setActionsFor] = useState<number | null>(null)

  let body: React.ReactNode
  if (p.tab === 'climbs') {
    body = p.climbs.length === 0 ? <Empty>{t('rideSheet.noClimbs')}</Empty> : p.climbs.map((c, i) => {
      const canFly = !!p.onFlyClimb && climbFlight(c) !== null
      const open = actionsFor === c.peakIdx
      const row = (
      <button key={c.peakIdx} type="button" className={canFly ? `${ROW} flex-1 border-b-0` : ROW} onClick={() => p.onClimb(c)}>
        <span className="w-9 h-9 shrink-0 rounded-control flex items-center justify-center text-ink" style={{ background: gradientColor(c.avgGrad) }}>
          <Mountain size={16} aria-hidden="true" />
        </span>
        <span className="flex-1 min-w-0">
          <ClimbRowTitle title={climbTitle(t, p.names.get(c.peakIdx), i + 1, false)} name={p.names.get(c.peakIdx)} via={p.via.get(c.peakIdx)} />
          <ClimbSideLine name={p.names.get(c.peakIdx)} className="text-[12px] text-text-muted" />
          <span className="block text-[12px] text-text-muted tabular-nums">{t('refill.range', { from: km(c.startDist), to: km(c.endDist) })}</span>
        </span>
        <span className="text-right tabular-nums">
          <span className="block font-display text-stat-sm font-semibold text-text-main">{c.avgGrad.toFixed(1)}<span className="font-sans text-[11px] text-text-muted"> %</span></span>
          <span className="block text-[12px] text-text-muted"><span className="whitespace-nowrap">{km(c.climbDist)} km</span>, <span className="whitespace-nowrap">+{c.gain} m</span></span>
        </span>
      </button>
      )
      if (!canFly) return row
      // A climb of 500 m or more: ⋯ beside the row opens its actions (Fly this climb)
      return (
        <div key={c.peakIdx} data-testid="climb-row" className="border-b border-border">
          <div className="flex items-stretch">
            {row}
            <button
              type="button"
              onClick={() => setActionsFor(open ? null : c.peakIdx)}
              aria-expanded={open}
              aria-label={t('flyover.climbActions')}
              title={t('flyover.climbActions')}
              className="w-11 shrink-0 flex items-center justify-center text-text-muted hover:text-text-main"
            >
              <MoreHorizontal size={18} aria-hidden="true" />
            </button>
          </div>
          {open && (
            <div className="px-4 pb-2">
              <button
                type="button"
                onClick={() => { setActionsFor(null); p.onFlyClimb?.(c) }}
                title={t('flyover.flyClimbTitle')}
                className="min-h-11 px-3 rounded-control border border-border flex items-center gap-2 text-[13.5px] font-semibold text-text-main hover:border-accent/50"
              >
                <Plane size={16} aria-hidden="true" /> {t('flyover.flyClimb')}
              </button>
            </div>
          )}
        </div>
      )
    })
  } else if (p.tab === 'refills') {
    if (p.refill.status === 'stale') {
      // Route changed since the check: the old gaps were for another line, so none are listed
      const next = p.checking ? 'checking' : p.refill.next
      body = next === 'checking' ? (
        <div role="status" data-testid="refills-checking" className="px-4 py-5 flex items-center justify-center gap-2 text-[13px] text-text-muted">
          <Loader size={14} className="animate-spin text-accent" /> {t('refill.checkingRefills')}
        </div>
      ) : (
        <div className="flex items-center gap-2 mx-4 my-2 rounded-lg border border-warning/50 px-3 py-2">
          <span className="flex-1 text-[12.5px] text-text-main">{t(next === 'route-failed' ? 'routeStats.routeFailed' : 'refill.stale')}</span>
          <button
            type="button"
            onClick={next === 'route-failed' ? p.onRetryRoute : p.onCheck}
            className="min-h-11 px-3 rounded-control border border-warning text-[12.5px] font-semibold text-text-main"
          >
            {next === 'route-failed' ? t('routeStats.retry') : t('refill.recheck')}
          </button>
        </div>
      )
    } else if (p.refill.status === 'ready') {
      const { gaps, threshold, waterCount } = p.refill
      // The line follows the chip: never "water, cafés or shops" past what the map shows
      const noGaps = noGapsLine(waterCount, foodStops)
      const ready = p.refill
      const lines = refillPlanLines(t, plan, foodStops, false)
      body = (
        <>
          <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-border">
            {waterCount === 0 && <NoWaterNote className="flex-1 min-w-40" />}
            <FoodStopsChip className="ml-auto" />
          </div>
          {/* The gap line heads the list: the stretches first, then where to refill */}
          {gaps.length === 0
            ? noGaps && <p data-testid="refills-gap-header" className="px-4 py-2.5 text-[12.5px] text-text-muted border-b border-border">{t(noGaps === 'all' ? 'rideSheet.noGaps' : 'rideSheet.noGapsWater', { km: Math.round(threshold / 1000) })}</p>
            : gaps.map((g) => (
              <button key={g.startDist} type="button" data-testid="refills-gap-header" className={ROW} onClick={() => p.onGap(g)}>
                <span className="w-9 h-9 shrink-0 rounded-control flex items-center justify-center bg-danger/10 text-danger"><Droplet size={16} aria-hidden="true" /></span>
                <span className="flex-1 min-w-0 text-[14px] font-semibold text-text-main">{t('rideSheet.gap', { km: Math.round(g.length / 1000) })}</span>
                <span className="text-[12px] text-text-muted tabular-nums">{t('refill.range', { from: Math.round(g.startDist / 1000), to: Math.round(g.endDist / 1000) })}</span>
              </button>
            ))}
          <CafeClosesLine refill={ready} className="px-4 py-2 text-[12.5px] text-text-muted border-b border-border" />
          {lines.length > 0 && (
            <div data-testid="refill-plan" className="px-4 pt-3 pb-1 flex flex-col gap-0.5">
              {lines.map((line) => <span key={line} className="text-[12.5px] font-semibold text-text-main">{line}</span>)}
              {plan.waterKept > 0 && <span className="text-[11.5px] text-text-muted">{t('refill.clusterHint')}</span>}
            </div>
          )}
          <ul data-testid="refills-list">
            {plan.points.map((stop) => {
              const water = isWaterRefill(stop)
              const off = offRouteText(t, stop.distanceFromRoute)
              const hours = stopHoursText(t, ready, stop, water)
              const second = [off, hours].filter(Boolean).join(' · ')
              return (
                <li key={stop.id}>
                  <button type="button" data-testid="refills-row" className={ROW} onClick={() => p.onStop(stop)}>
                    <CategoryIcon category={stop.category} size="lg" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[14px] font-semibold text-text-main truncate">{stopPlaceName(t, { name: stop.name, openUntil: water ? 'always' : null })}</span>
                      {second && <span className="block text-[12px] text-text-muted truncate">{second}</span>}
                    </span>
                    <span className="text-[12px] text-text-muted tabular-nums whitespace-nowrap">km {km(stop.distanceAlongRoute)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )
    } else {
      // Not searched for this route: say so, never "no refill data" (it reads as "none here")
      const notChecked = notCheckedKey(p.refill)
      body = (
        <div className="px-4 py-5 flex flex-col items-center gap-3 text-center">
          {notChecked && <p data-testid="refills-not-checked" className="text-[14px] font-semibold text-text-main">{t(notChecked)}</p>}
          <p className="text-[13px] text-text-muted">{t('rideSheet.checkHint')}</p>
          <button type="button" onClick={p.onCheck} disabled={p.checking} className="min-h-11 px-4 inline-flex items-center gap-2 rounded-control bg-bg-inverse text-text-inverse text-[13px] font-semibold disabled:opacity-60">
            {p.checking ? <Loader size={14} className="animate-spin" /> : <Droplet size={14} />}
            {p.checking ? t('refill.checking') : t('refill.check')}
          </button>
          <FoodStopsChip />
        </div>
      )
    }
  } else if (p.tab === 'notes') {
    body = p.notes.length === 0 ? <Empty>{t('rideSheet.noNotes')}</Empty> : p.notes.map((n) => (
      <button key={n.id} type="button" className={ROW} onClick={() => p.onNote(n)}>
        <CategoryIcon category={n.category} size="lg" />
        <span className="flex-1 min-w-0 text-[14px] text-text-main line-clamp-2">{noteTitle(n.category, n.note ?? n.name)}</span>
        <span className="text-[12px] text-text-muted tabular-nums">km {km(n.distanceAlongRoute)}</span>
      </button>
    ))
  } else {
    body = p.legs.map((leg) => (
      <div key={leg.index} className="flex items-center border-b border-border">
        <button type="button" className="flex-1 min-w-0 min-h-14 flex items-center gap-3 px-4 py-2 text-left hover:bg-bg-main" onClick={() => p.onDay(leg)}>
          <span className="w-9 h-9 shrink-0 rounded-control bg-bg-inverse text-text-inverse flex items-center justify-center font-display text-[16px] font-semibold">{leg.index + 1}</span>
          <span className="flex-1 min-w-0">
            <span className="block text-[14px] font-semibold text-text-main tabular-nums">{t('stages.dayFigures', { km: (leg.distance / 1000).toFixed(0), gain: leg.gain })}</span>
            <span className="block text-[12px] text-text-muted tabular-nums truncate">
              {leg.arrival ? t('rideSheet.dayTimes', { from: formatClock(leg.departure), to: formatClock(leg.arrival) }) : leg.toName ?? ''}
            </span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => openRoadbook(leg.index + 1)}
          aria-label={t('stages.roadbook', { n: leg.index + 1 })}
          title={t('stages.roadbook', { n: leg.index + 1 })}
          className="w-11 h-11 mr-2 shrink-0 flex items-center justify-center rounded-control text-text-muted hover:text-text-main hover:bg-bg-main"
        >
          <Printer size={17} />
        </button>
      </div>
    ))
  }

  return (
    <div id="ride-tab-panel" role="tabpanel" aria-labelledby={`ride-tab-${p.tab}`} className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
      {body}
    </div>
  )
}

