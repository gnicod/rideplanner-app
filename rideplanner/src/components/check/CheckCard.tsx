import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'

import { useTranslation } from 'react-i18next'
import { Loader2, Mountain, Plane, RefreshCw, Route as RouteIcon } from 'lucide-react'
import { selectRouteStats, useRouteStore } from '../../store/route-store'
import { useCheckStore, type CheckSession } from '../../store/check-store'
import { useRefillPrefs } from '../../store/refill-prefs-store'
import { useRefillGaps } from '../../hooks/use-refill-gaps'

import { loadRouteClimbs, type RouteClimbs } from '../../hooks/use-climb-names'
import { openParsedRoute } from '../../hooks/use-route-file-import'
import { filledElevationText } from '../../lib/check-import'
import { climbsFor } from '../../lib/climbs'
import {
  checkColLines,

  checkReceipt,
  checkWater,
  finalClimbFlight,
  lineInSideArea,
  type CheckColLine,
  type CheckItem,
} from '../../lib/check-card'
import { countCheck } from '../../services/check-events'

import { raceKeyOfFile, splitLineKey } from '../../lib/race-lines'
import { raceCardHeader, raceOfficialCardHeader, raceTitleParts } from '../../lib/race-copy'
import { raceLineSource } from '../../lib/race-line-loader'
import { RoadFeaturesRow } from './RoadFeaturesRow'

import { useAuth } from '../../hooks/use-auth'
import type { ElevationPoint } from '../../types'

/** Col lines shown before "+N more" */
const MAX_COL_LINES = 6

type ColsState = { status: 'loading' } | { status: 'failed' } | ({ status: 'done' } & RouteClimbs)

/**
 * The cols of the checked line and their side lines, from the same loader (and the same
 * session cache) as the climb cards, so the card and the profile never disagree
 */
function useCheckCols(elevationData: ElevationPoint[], attempt: number): ColsState {
  const [state, setState] = useState<{ for: ElevationPoint[]; attempt: number; value: ColsState } | null>(null)
  useEffect(() => {
    let cancelled = false
    loadRouteClimbs(elevationData, climbsFor(elevationData), undefined, { via: true })
      .then((r) => { if (!cancelled) setState({ for: elevationData, attempt, value: { status: 'done', ...r } }) })
      .catch(() => { if (!cancelled) setState({ for: elevationData, attempt, value: { status: 'failed' } }) })
    return () => { cancelled = true }
  }, [elevationData, attempt])
  return state && state.for === elevationData && state.attempt === attempt ? state.value : { status: 'loading' }
}

/** The Route Check card for the line on the map, when one was checked and is still there */
export function CheckCard({ onCloseMenu }: { onCloseMenu: () => void }) {
  const session = useCheckStore((s) => s.session)
  const open = useCheckStore((s) => s.open)
  const routeCoords = useRouteStore((s) => s.routeCoords)
  const flying = useRouteStore((s) => s.isFlyoverActive)
  const colOpen = useRouteStore((s) => s.selectedColId !== null)
  const presenting = useRouteStore((s) => s.isPresenting)
  if (!session || !open || session.coords !== routeCoords || flying || colOpen || presenting) return null
  return <CheckCardFor key={session.id} session={session} onCloseMenu={onCloseMenu} />
}

function Section({ title, children, testId }: { title: string; children: ReactNode; testId: string }) {
  return (
    <section data-testid={testId} className="flex flex-col gap-1">
      <h3 className="text-label font-medium text-text-muted">{title}</h3>
      {children}
    </section>
  )
}

function ColLine({ line }: { line: CheckColLine }) {
  const { t } = useTranslation()
  if (line.kind === 'via') {
    return <li data-testid="check-col" data-kind="via" className="text-[13px] text-text-main truncate">{t('check.colVia', { name: line.name })}</li>
  }
  const detail = line.kind === 'side'
    ? t('check.colSide', { place: line.place })
    : line.kind === 'unlisted'
      ? t('cols.notListedSide')
      : line.kind === 'pending'
        ? t('check.colSideUnknown')
        : null
  return (
    <li data-testid="check-col" data-kind={line.kind} className="flex flex-col min-w-0">
      <span className="text-[13.5px] font-semibold text-text-main truncate">{line.name}</span>
      {detail && <span data-testid="check-col-side" className="text-[12.5px] text-text-main truncate">{detail}</span>}
      {line.kind === 'side' && (
        <span data-testid="check-col-figures" title={t('elevation.gradeCaveat')} className="text-[12.5px] text-text-muted tabular-nums truncate">
          {t('check.colFigures', { km: line.km.toFixed(1), avg: line.avg.toFixed(1), max: line.max.toFixed(1) })}
        </span>
      )}
    </li>
  )
}

const ITEM_KEYS: Record<CheckItem, string> = {
  gain: 'check.itemGain',
  cols: 'check.itemCols',
  water: 'check.itemWater',
  surface: 'check.itemSurface',
  wind: 'check.itemWind',
}

function CheckCardFor({ session, onCloseMenu }: { session: CheckSession; onCloseMenu: () => void }) {
  const { t, i18n } = useTranslation()
  const { isAuthenticated } = useAuth()
  const setOpen = useCheckStore((s) => s.setOpen)
  const markWaterAsked = useCheckStore((s) => s.markWaterAsked)
  const elevationData = useRouteStore((s) => s.elevationData)
  const routeCoords = useRouteStore((s) => s.routeCoords)
  const routeData = useRouteStore((s) => s.routeData)

  const elevationGain = useRouteStore(s => selectRouteStats(s).gain)
  const foodStops = useRefillPrefs((s) => s.foodStops)
  const [colsAttempt, setColsAttempt] = useState(0)
  const [remeasuring, setRemeasuring] = useState(false)
  const close = useCallback(() => setOpen(false), [setOpen])

  // ── A race page's line (our own line through the published towns): its own label, FIT name and counters
  const raceKey = raceKeyOfFile(session.parsed?.name)
  const raceLine = raceKey ? splitLineKey(raceKey) : null
  const raceTitle = raceLine ? raceTitleParts(session.parsed?.data.courseName ?? '') : null
  // Built from the organiser's official GPX: the card credits it; our routed fallback says it is ours
  const raceSource = raceKey ? raceLineSource(raceKey) : null
  const raceLabel = raceLine && raceTitle
    ? raceSource
      ? raceOfficialCardHeader(i18n.language, raceLine.slug, raceTitle.race, raceTitle.year, raceSource.organiser, raceSource.kind)
      : raceCardHeader(i18n.language, raceLine.slug, raceTitle.race, raceTitle.year)
    : null

  // ── D+: ours (the tiles), the file's, or none
  const { measure } = session
  const gainMeasured = measure.source === 'dem'
  // A file without (all its) heights, filled from the map terrain (build F's reason, kept)
  const filled = filledElevationText(routeData?.elevationFilled)

  // ── Cols
  const cols = useCheckCols(elevationData, colsAttempt)
  const inArea = useMemo(() => lineInSideArea(routeCoords), [routeCoords])
  const colLines = useMemo(
    () => (cols.status === 'done' ? checkColLines(elevationData, cols.climbs, cols.names, cols.via, inArea) : []),
    [cols, elevationData, inArea],
  )
  const climbs = cols.status === 'done' ? cols.climbs : climbsFor(elevationData)

  // ── Water: checked on drop, once per check ("Checking…", then the gap or "not checked yet")
  const { refill, check: checkWaterNow, checking } = useRefillGaps()
  useEffect(() => {
    if (!isAuthenticated || session.waterAsked || refill.status !== 'unchecked' || checking) return
    markWaterAsked(session.id)
    void checkWaterNow()
  }, [isAuthenticated, session.waterAsked, session.id, refill.status, checking, markWaterAsked, checkWaterNow])
  const water = checkWater(refill as Parameters<typeof checkWater>[0], checking, foodStops)

  const receipt = checkReceipt(gainMeasured, cols.status === 'done', water.state === 'gap')

  // ── Fly the final climb (opens paused: no autoplay)
  const finalPart = finalClimbFlight(climbs)
  const flyFinal = () => {
    if (!finalPart) return
    close()
    onCloseMenu()
    useRouteStore.getState().startFlyover({ ...finalPart, paused: true })
  }

  // ── Someone else's check (a link): the rider starts their own plan on a fresh planner
  // (their own draft, if any, comes back as on any plain load)
  const planOwn = () => {
    countCheck('check_to_plan')
    window.location.assign('/')
  }

  const remeasure = async () => {
    if (!session.parsed) return
    setRemeasuring(true)
    try {
      await openParsedRoute(session.parsed, { check: true, measuring: t('check.measuring') })
    } finally {
      useRouteStore.getState().setLoading(false)
      setRemeasuring(false)
    }
  }

  const hiddenCols = Math.max(0, colLines.length - MAX_COL_LINES)
  return (
    <section aria-label={t('check.label')} data-testid="check-card" className="pb-4 flex flex-col gap-3">
      {raceLabel && <p className="text-sm font-semibold">{raceLabel}</p>}
      {/* Our sample, never a rider's file: said before any figure */}
      {session.sample && (
        <p data-testid="check-sample-note" className="text-[12.5px] leading-snug text-text-main bg-bg-sunken rounded-control px-2.5 py-1.5">{t('check.sampleNote')}</p>
      )}
      <div className="flex flex-col gap-0.5">
        {gainMeasured && measure.fileGain !== null && Math.round(measure.fileGain) !== Math.round(elevationGain) && (
          <p data-testid="check-file-gain" className="text-[13px] text-text-muted tabular-nums">{t('check.fileSays', { gain: Math.round(measure.fileGain) })}</p>
        )}
        {gainMeasured && filled && (
          <p data-testid="check-filled" className="text-[12.5px] text-text-main">
            <span className="font-semibold">{t(filled.title)}.</span> {t(filled.hint)}
          </p>
        )}
        {!gainMeasured && (
          <div data-testid="check-gain-missing" className="flex flex-col gap-1.5 mt-1">
            <p className="text-[12.5px] text-text-main">
              {measure.demFailure && (measure.demFailure === 'too-long' ? t('check.gainTooLong') : t('check.gainFailed'))}
              {' '}{measure.source === 'file' ? t('check.gainFromFile') : t('check.gainNone')}
            </p>
            {measure.demFailure && measure.demFailure !== 'too-long' && session.parsed && (
              <button
                type="button"
                onClick={remeasure}
                disabled={remeasuring}
                className="self-start inline-flex items-center gap-1.5 min-h-11 px-3 rounded-control border border-border text-[13px] font-semibold text-text-main hover:bg-bg-main disabled:opacity-60"
              >
                {remeasuring ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                {t('check.measureAgain')}
              </button>
            )}
          </div>
        )}
      </div>

      <Section title={t('check.cols')} testId="check-cols">
        {cols.status === 'loading' && <p className="text-[13px] text-text-muted">{t('check.colsLoading')}</p>}
        {cols.status === 'failed' && (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[13px] text-text-main">{t('check.colsFailed')}</p>
            <button type="button" onClick={() => setColsAttempt((n) => n + 1)} className="min-h-11 px-3 rounded-control border border-border text-[13px] font-semibold text-text-main hover:bg-bg-main">{t('check.retry')}</button>
          </div>
        )}
        {cols.status === 'done' && colLines.length === 0 && (
          <p data-testid="check-cols-none" className="text-[13px] text-text-main">{climbs.length === 0 ? t('check.noClimbs') : t('check.noCols')}</p>
        )}
        {colLines.length > 0 && (
          <ul className="flex flex-col gap-2">
            {colLines.slice(0, MAX_COL_LINES).map((line) => <ColLine key={line.key} line={line} />)}
          </ul>
        )}
        {hiddenCols > 0 && <p className="text-[12.5px] text-text-muted">{t('check.moreCols', { count: hiddenCols })}</p>}
        {cols.status === 'done' && !inArea && <p data-testid="check-no-area" className="text-[12.5px] text-text-muted">{t('check.noSidesHere')}</p>}
      </Section>

      <Section title={t('check.water')} testId="check-water">
        {water.state === 'gap' && (
          <>
            <p data-testid="check-water-gap" className="text-[13.5px] font-semibold text-text-main tabular-nums">
              {t(water.food ? 'check.waterGapFood' : 'check.waterGap', { km: water.km })}
            </p>
            <p data-testid="check-water-at" className="text-[12.5px] text-text-muted tabular-nums whitespace-nowrap">
              {t('check.waterGapAt', { from: water.from, to: water.to })}
            </p>
          </>
        )}
        {water.state === 'checking' && (
          <p data-testid="check-water-checking" className="inline-flex items-center gap-1.5 text-[13px] text-warning">
            <Loader2 size={13} className="animate-spin" />{t('check.checking')}
          </p>
        )}
        {water.state === 'none' && !isAuthenticated && (
          <p className="text-[13px] text-text-muted">{t('check.waterAccount')}</p>
        )}
        {water.state === 'none' && isAuthenticated && (
          <div className="flex flex-wrap items-center gap-2">
            <p data-testid="check-water-none" className="text-[13px] text-text-main">{t('rideSheet.waterNotChecked')}</p>
            <button type="button" onClick={() => void checkWaterNow()} className="min-h-11 px-3 rounded-control border border-border text-[13px] font-semibold text-text-main hover:bg-bg-main">{t('check.checkWater')}</button>
          </div>
        )}
      </Section>

      {/* A race line: its road features, read from the race's own file (no live call) */}
      <RoadFeaturesRow />

      <p data-testid="check-receipt" className="text-[12px] leading-snug text-text-muted">
        {t('check.receipt', {
          checked: receipt.checked.length > 0 ? receipt.checked.map((i) => t(ITEM_KEYS[i])).join(', ') : t('check.nothing'),
          notChecked: receipt.notChecked.map((i) => t(ITEM_KEYS[i])).join(', '),
        })}
      </p>
      <button
        type="button"
        data-testid="check-fly"
        onClick={flyFinal}
        disabled={!finalPart}
        title={finalPart ? undefined : t('check.noClimbToFly')}
        className="w-full min-h-11 inline-flex items-center justify-center gap-2 px-4 rounded-control border border-border text-[14px] font-semibold text-text-main hover:bg-bg-main disabled:opacity-60"
      >
        {finalPart ? <Plane size={16} /> : <Mountain size={16} />}
        {finalPart ? t('check.flyFinal') : t('check.noClimbToFly')}
      </button>
      {session.shared && (
        <button
          type="button"
          data-testid="check-plan-own"
          onClick={planOwn}
          className="w-full min-h-11 inline-flex items-center justify-center gap-2 px-4 rounded-control text-[14px] font-semibold text-accent hover:bg-accent-soft"
        >
          <RouteIcon size={16} />
          {t('check.planOwn')}
        </button>
      )}
    </section>
  )
}
