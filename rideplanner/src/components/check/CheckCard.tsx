import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Download, Loader2, Mountain, Plane, RefreshCw, Route as RouteIcon, Share2, ShieldCheck, X } from 'lucide-react'
import { selectRouteStats, useRouteStore } from '../../store/route-store'
import { useCheckStore, type CheckSession } from '../../store/check-store'
import { useRefillPrefs } from '../../store/refill-prefs-store'
import { useRefillGaps } from '../../hooks/use-refill-gaps'
import { useRefillPlan } from '../../hooks/use-refill-plan'
import { useRouteExport } from '../../hooks/use-route-export'
import { useRouteName } from '../../hooks/use-route-name'
import { loadRouteClimbs, type RouteClimbs } from '../../hooks/use-climb-names'
import { openParsedRoute } from '../../hooks/use-route-file-import'
import { filledElevationText } from '../../lib/check-import'
import { climbsFor } from '../../lib/climbs'
import {
  checkColLines,
  checkFileStem,
  checkFitPois,
  checkReceipt,
  checkWater,
  finalClimbFlight,
  lineInSideArea,
  type CheckColLine,
  type CheckItem,
} from '../../lib/check-card'
import { countCheck } from '../../services/check-events'
import { countRace } from '../../services/race-events'
import { raceFitStem, raceKeyOfFile, splitLineKey } from '../../lib/race-lines'
import { raceCardHeader, raceOfficialCardHeader, raceTitleParts } from '../../lib/race-copy'
import { raceLineSource } from '../../lib/race-line-loader'
import { RoadFeaturesRow } from './RoadFeaturesRow'
import { useAuth } from '../../hooks/use-auth'
import { SaveRouteDialog } from '../dialogs/SaveRouteDialog'
import { BottomSheet, type Detent } from '../ui/BottomSheet'
import { sheetHeights } from '../../lib/sheet-detents'
import type { ElevationPoint } from '../../types'

/** Desktop: map fits keep the route right of the card (MapView fitPadding reads this) */
const DESKTOP_CARD_INSET_PX = 376
const GRABBER_PX = 12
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

function useHeight(): [number, (el: HTMLElement | null) => void] {
  const [height, setHeight] = useState(0)
  const observer = useRef<ResizeObserver | null>(null)
  const ref = useCallback((el: HTMLElement | null) => {
    observer.current?.disconnect()
    observer.current = null
    if (!el) { setHeight(0); return }
    const measure = () => setHeight(Math.round(el.getBoundingClientRect().height))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    observer.current = new ResizeObserver(measure)
    observer.current.observe(el)
  }, [])
  return [height, ref]
}

/** The Route Check card for the line on the map, when one was checked and is still there */
export function CheckCard({ isDesktop }: { isDesktop: boolean }) {
  const session = useCheckStore((s) => s.session)
  const open = useCheckStore((s) => s.open)
  const routeCoords = useRouteStore((s) => s.routeCoords)
  const flying = useRouteStore((s) => s.isFlyoverActive)
  const colOpen = useRouteStore((s) => s.selectedColId !== null)
  const presenting = useRouteStore((s) => s.isPresenting)
  if (!session || !open || session.coords !== routeCoords || flying || colOpen || presenting) return null
  return <CheckCardFor key={session.id} session={session} isDesktop={isDesktop} />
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

function CheckCardFor({ session, isDesktop }: { session: CheckSession; isDesktop: boolean }) {
  const { t, i18n } = useTranslation()
  const setOpen = useCheckStore((s) => s.setOpen)
  const markWaterAsked = useCheckStore((s) => s.markWaterAsked)
  const elevationData = useRouteStore((s) => s.elevationData)
  const routeCoords = useRouteStore((s) => s.routeCoords)
  const routeData = useRouteStore((s) => s.routeData)
  const stats = useRouteStore(selectRouteStats)
  const name = useRouteName({ short: true })
  const foodStops = useRefillPrefs((s) => s.foodStops)
  const [detent, setDetent] = useState<Detent>('half')
  const [headerH, headerRef] = useHeight()
  const [footerH, footerRef] = useHeight()
  const [contentH, contentRef] = useHeight()
  const [colsAttempt, setColsAttempt] = useState(0)
  const [remeasuring, setRemeasuring] = useState(false)
  const close = useCallback(() => setOpen(false), [setOpen])

  // Desktop: the route fit (same commit as the card) frames the line right of the card
  useLayoutEffect(() => {
    if (!isDesktop) return
    const root = document.documentElement.style
    root.setProperty('--map-col-card-inset', `${DESKTOP_CARD_INSET_PX}px`)
    return () => { root.removeProperty('--map-col-card-inset') }
  }, [isDesktop])

  // Phones: toasts sit above the card (the ride sheet under it set the inset for its own
  // height); the ride sheet's value comes back when the card goes
  const savedInset = useRef<string | null>(null)
  const onSheetHeight = useCallback((px: number) => {
    const root = document.documentElement.style
    if (savedInset.current === null) savedInset.current = root.getPropertyValue('--map-bottom-inset')
    root.setProperty('--map-bottom-inset', `${px}px`)
  }, [])
  useEffect(() => () => {
    if (savedInset.current !== null) document.documentElement.style.setProperty('--map-bottom-inset', savedInset.current)
  }, [])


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
    if (session.waterAsked || refill.status !== 'unchecked' || checking) return
    markWaterAsked(session.id)
    void checkWaterNow()
  }, [session.waterAsked, session.id, refill.status, checking, markWaterAsked, checkWaterNow])
  const water = checkWater(refill as Parameters<typeof checkWater>[0], checking, foodStops)

  const receipt = checkReceipt(gainMeasured, cols.status === 'done', water.state === 'gap')

  // ── FIT: the original line (never re-routed) with the kept water, the cols and the file's own points
  const { exportRoute, exporting, canExport } = useRouteExport()
  const plan = useRefillPlan(refill.status === 'ready')
  const getFit = async () => {
    const colAndFile = checkFitPois(elevationData, climbs, cols.status === 'done' ? cols.names : new Map(), routeData?.existingCoursePoints ?? [], plan.points)
    const fileStem = raceLine && session.parsed?.data.courseName ? raceFitStem(session.parsed.data.courseName, stats.distance) : checkFileStem(name, stats.distance)
    const ok = await exportRoute('fit', [...plan.points, ...colAndFile], { fileStem })
    // The funnel counts riders' own files: the sample has its own counter (check_sample), a
    // race page's line its race's (race_fit)
    if (ok && raceLine) countRace('race_fit', raceLine.slug)
    else if (ok && !session.sample) countCheck('check_fit')
  }

  // ── Fly the final climb (opens paused: no autoplay)
  const finalPart = finalClimbFlight(climbs)
  const flyFinal = () => {
    if (!finalPart) return
    close()
    useRouteStore.getState().startFlyover({ ...finalPart, paused: true })
  }

  // ── Share the check: the existing links (expiry, revoke, open counts) on the saved route.
  // Unsaved: Save first (logged out: the login, the check comes back after it), then Links
  const { isAuthenticated, isLoading: authLoading, loginTo } = useAuth()
  const savedRouteId = useRouteStore((s) => s.savedRouteId)
  // Logged out and not saved: the button goes through the login first, and says so
  const shareNeedsLogin = !savedRouteId && !isAuthenticated && !authLoading
  const [saving, setSaving] = useState(false)
  const shareCheck = () => {
    const s = useRouteStore.getState()
    if (s.savedRouteId) { s.openExportShare({ section: 'links' }); return }
    if (!isAuthenticated) { loginTo('save-links'); return }
    setSaving(true)
  }
  // Escape closes the card, unless the Save dialog on top owns it
  useEffect(() => {
    if (saving) return
    // Export and share on top (Share the check) owns it too
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !useRouteStore.getState().exportShare) close() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close, saving])

  const afterSave = () => {
    setSaving(false)
    const s = useRouteStore.getState()
    if (s.savedRouteId) s.openExportShare({ section: 'links' })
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

  const km = (stats.distance / 1000).toFixed(1)
  const headline = gainMeasured
    ? t('check.headline', { km, gain: stats.gain })
    : t('check.headlineNoGain', { km })

  const header = (
    <div ref={headerRef} className="shrink-0 flex items-start gap-2.5 pl-4 pr-1.5 pt-1.5 pb-2">
      <span className="mt-1 w-8 h-8 shrink-0 rounded-control bg-accent-soft text-accent flex items-center justify-center" aria-hidden="true">
        <ShieldCheck size={17} />
      </span>
      <div className="flex-1 min-w-0 py-0.5">
        <p data-testid={session.sample ? 'check-sample-label' : raceLabel ? 'check-race-label' : undefined} className="text-label font-medium text-text-muted">{raceLabel ?? t(session.sample ? 'check.sampleLabel' : 'check.label')}</p>
        <h2 data-testid="check-name" className="font-display text-[20px] font-semibold leading-tight text-text-main truncate">{name}</h2>
      </div>
      <button
        type="button"
        onClick={close}
        aria-label={t('check.close')}
        title={t('check.close')}
        className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center text-text-muted hover:text-text-main hover:bg-bg-main transition-colors"
      >
        <X size={18} />
      </button>
    </div>
  )

  const hiddenCols = Math.max(0, colLines.length - MAX_COL_LINES)
  const body = (
    <div className={`${isDesktop ? 'shrink' : 'flex-1'} min-h-0 overflow-y-auto overscroll-contain flex flex-col`}>
    <div ref={contentRef} className="px-4 pb-3 flex flex-col gap-3">
      {/* Our sample, never a rider's file: said before any figure */}
      {session.sample && (
        <p data-testid="check-sample-note" className="text-[12.5px] leading-snug text-text-main bg-bg-sunken rounded-control px-2.5 py-1.5">{t('check.sampleNote')}</p>
      )}
      <div className="flex flex-col gap-0.5">
        <p data-testid="check-headline" className="font-display text-[24px] font-semibold leading-tight text-text-main tabular-nums">{headline}</p>
        {measure.fileGain !== null && (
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
              {measure.demFailure === 'too-long' ? t('check.gainTooLong') : t('check.gainFailed')}
              {' '}{measure.source === 'file' ? t('check.gainFromFile') : t('check.gainNone')}
            </p>
            {measure.demFailure !== 'too-long' && session.parsed && (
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
        {water.state === 'none' && (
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
    </div>
    </div>
  )

  const footer = (
    <div ref={footerRef} className="shrink-0 border-t border-border px-4 py-3 flex flex-col gap-2">
      <button
        type="button"
        data-testid="check-fit"
        onClick={getFit}
        disabled={!canExport || exporting !== null}
        className="w-full min-h-11 inline-flex items-center justify-center gap-2 px-4 rounded-control bg-accent text-accent-foreground text-[14px] font-bold hover:bg-accent-hover disabled:opacity-60"
      >
        {exporting === 'fit' ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
        {t('check.getFit')}
      </button>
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
      {session.shared ? (
        <button
          type="button"
          data-testid="check-plan-own"
          onClick={planOwn}
          className="w-full min-h-11 inline-flex items-center justify-center gap-2 px-4 rounded-control text-[14px] font-semibold text-accent hover:bg-accent-soft"
        >
          <RouteIcon size={16} />
          {t('check.planOwn')}
        </button>
      ) : (
        <button
          type="button"
          data-testid="check-share"
          onClick={shareCheck}
          title={t('check.shareHint')}
          aria-describedby={shareNeedsLogin ? 'check-share-login' : undefined}
          className="w-full min-h-11 inline-flex items-center justify-center gap-2 px-4 rounded-control border border-border text-[14px] font-semibold text-text-main hover:bg-bg-main"
        >
          <Share2 size={16} />
          {t('check.share')}
        </button>
      )}
      {!session.shared && shareNeedsLogin && (
        <p id="check-share-login" data-testid="check-share-login" className="-mt-1 text-center text-[12px] leading-snug text-text-muted">{t('check.shareLogin')}</p>
      )}
      {/* Above the sheet: the phone sheet moves with a transform, a fixed child would move with it */}
      {saving && createPortal(<SaveRouteDialog onClose={afterSave} />, document.body)}
    </div>
  )

  if (isDesktop) {
    return (
      <section
        role="dialog"
        aria-label={t('check.label')}
        data-testid="check-card"
        className="absolute top-4 left-4 z-20 w-[360px] max-h-[calc(100%-2rem)] overflow-hidden flex flex-col bg-bg-card border border-border rounded-2xl shadow-2xl"
      >
        {header}
        {body}
        {footer}
      </section>
    )
  }
  return (
    <BottomSheet
      detent={detent}
      onDetentChange={setDetent}
      onHeightChange={onSheetHeight}
      peekHeight={headerH > 0 && footerH > 0 ? GRABBER_PX + headerH + footerH : 160}
      // Half shows the whole card down to the receipt line (capped at full): never a cut section
      halfExtra={contentH > 0 ? Math.max(0, GRABBER_PX + headerH + contentH + footerH - sheetHeights(window.visualViewport?.height ?? window.innerHeight).half) : 0}
      label={t('check.label')}
      testId="check-card"
      className="z-40!"
      header={header}
    >
      <div className="flex-1 min-h-0 flex flex-col">
        {body}
        {footer}
      </div>
    </BottomSheet>
  )
}
