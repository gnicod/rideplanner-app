import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Columns3, Loader2, Mountain, RefreshCw, Repeat, Route, Waypoints, X } from 'lucide-react'
import { useRouteStore } from '../../store/route-store'
import { colDetail, knownCol } from '../../services/cols'
import { kmBlocks, maxGradient, MAX_GRAD_LONG_RUN } from '../../lib/climbs'
import { distanceToRouteM, shortColName, type ColDetail, type ColSummary, type Versant } from '../../lib/cols'
import { colOnRoute, replaceWithColAndBack, rideColAndBack, rideVersant, routeOverSummit } from '../../lib/col-actions'
import { retryColFirst, useColFirst } from '../../hooks/use-col-first'
import { riderFrom } from '../../lib/ride-time'
import { sideSeconds } from '../../lib/side-compare'
import { climbEstChunks } from '../../lib/preset-label'
import { gradientColor } from '../../utils/geo'
import { KmStrip } from '../ui/KmStrip'
import { BottomSheet, type Detent } from '../ui/BottomSheet'
import { SideCompare } from './SideCompare'
import { useColDetour, type ColDetourState } from '../../hooks/use-col-detour'
import { signedKm, signedM, type ColDetour, type DetourSide } from '../../lib/col-detour'
import { isDebug } from '../../lib/debug'

/** Phone sheet peek before the header and the footer are measured */
const PEEK = 128
/** The grabber row above the header (BottomSheet: pt-1.5 + 4 px bar + pb-0.5) */
const GRABBER_PX = 12
/**
 * Desktop: the card's right edge in the map (16 px margin + 360 px card). Map fits keep the
 * route right of it while the card is open (MapView fitPadding reads --map-col-card-inset)
 */
const DESKTOP_CARD_INSET_PX = 376

type Load = { status: 'loading' } | { status: 'ready'; col: ColDetail } | { status: 'error' }

/** A measured box height (0 until mounted), kept current with a ResizeObserver */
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

/**
 * The col sheet: a half-detent bottom sheet on phones, a 360 px card at the top left of the
 * map on desktop. Name and height at once, then the curated sides one tab at a time, each
 * with its profile, figures and ride time at the rider's pace. The actions sit in a footer
 * that never scrolls away: on phones the peek detent is the header plus that footer
 */
export function ColSheet({ isDesktop }: { isDesktop: boolean }) {
  const colId = useRouteStore((s) => s.selectedColId)
  if (!colId) return null
  // A new col starts fresh: its own load, tab and detent
  return <ColSheetFor key={colId} colId={colId} isDesktop={isDesktop} />
}

function ColSheetFor({ colId, isDesktop }: { colId: string; isDesktop: boolean }) {
  const { t } = useTranslation()
  const close = useRouteStore((s) => s.setSelectedColId)
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [detent, setDetent] = useState<Detent>('half')
  // The detour lives as long as the sheet (keyed by col): its call cap is per sheet session
  const detour = useColDetour(load.status === 'ready' ? load.col : null)
  const [headerH, headerRef] = useHeight()
  const [footerH, footerRef] = useHeight()

  // Desktop: map fits (Add to route, Ride it and back) keep the route clear of the card
  useEffect(() => {
    if (!isDesktop) return
    const root = document.documentElement.style
    root.setProperty('--map-col-card-inset', `${DESKTOP_CARD_INSET_PX}px`)
    return () => { root.removeProperty('--map-col-card-inset') }
  }, [isDesktop])

  useEffect(() => {
    let cancelled = false
    colDetail(colId)
      .then((col) => { if (!cancelled) setLoad({ status: 'ready', col }) })
      .catch(() => { if (!cancelled) setLoad({ status: 'error' }) })
    return () => { cancelled = true }
  }, [colId, attempt])

  const retry = useCallback(() => {
    setLoad({ status: 'loading' })
    setAttempt((n) => n + 1)
  }, [])

  // Escape closes it, like the other map sheets
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close])

  const summary: ColSummary | undefined = load.status === 'ready' ? load.col : knownCol(colId)
  const title = summary?.name ?? t('cols.loadingName')

  const header = (
    <div ref={headerRef} className="shrink-0 flex items-start gap-2.5 pl-4 pr-1.5 pt-1.5 pb-2">
      <span className="mt-1 w-8 h-8 shrink-0 rounded-control bg-bg-sunken text-text-main flex items-center justify-center" aria-hidden="true">
        <Mountain size={17} />
      </span>
      <div className="flex-1 min-w-0 py-0.5">
        <h2 data-testid="col-sheet-name" className="font-display text-[20px] font-semibold leading-tight text-text-main truncate">{title}</h2>
        {summary?.ele !== null && summary?.ele !== undefined && (
          <p data-testid="col-sheet-ele" className="text-[12.5px] text-text-muted tabular-nums">{t('cols.ele', { ele: Math.round(summary.ele) })}</p>
        )}
      </div>
      <button
        type="button"
        onClick={() => close(null)}
        aria-label={t('cols.close')}
        title={t('cols.close')}
        className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center text-text-muted hover:text-text-main hover:bg-bg-main transition-colors"
      >
        <X size={18} />
      </button>
    </div>
  )

  const body = (
    <ColBody
      load={load}
      detour={detour}
      onRetry={retry}
      // Desktop: the card grows with its content up to the map's height, then the body
      // scrolls. Phones: the sheet has a set height, the body takes what the footer leaves
      scrollClass={`${isDesktop ? 'shrink' : 'flex-1'} min-h-0 overflow-y-auto overscroll-contain flex flex-col`}
      footerRef={footerRef}
      onAdded={() => { if (!isDesktop) setDetent('peek') }}
    />
  )

  if (isDesktop) {
    return (
      <section
        role="dialog"
        aria-label={title}
        data-testid="col-sheet"
        className="absolute top-4 left-4 z-20 w-[360px] max-h-[calc(100%-2rem)] overflow-hidden flex flex-col bg-bg-card border border-border rounded-2xl shadow-2xl animate-in fade-in slide-in-from-left-2 duration-200"
      >
        {header}
        {body}
      </section>
    )
  }
  return (
    <BottomSheet
      detent={detent}
      onDetentChange={setDetent}
      // Peek: the header and every footer action (44 px each), whatever the footer holds
      peekHeight={headerH > 0 && footerH > 0 ? GRABBER_PX + headerH + footerH : PEEK}
      label={title}
      testId="col-sheet"
      className="z-40!"
      header={header}
    >
      {body}
    </BottomSheet>
  )
}

type FooterRef = (el: HTMLElement | null) => void

function ColBody({ load, detour, onRetry, scrollClass, footerRef, onAdded }: { load: Load; detour: ColDetourState; onRetry: () => void; scrollClass: string; footerRef: FooterRef; onAdded: () => void }) {
  const { t } = useTranslation()

  if (load.status === 'loading') {
    return (
      <div data-testid="col-sheet-loading" role="status" aria-label={t('cols.loading')} className={`${scrollClass} px-4 pb-4 gap-2.5`}>
        <div className="h-9 rounded-control bg-bg-sunken animate-pulse motion-reduce:animate-none" />
        <div className="h-20 rounded-control bg-bg-sunken animate-pulse motion-reduce:animate-none" />
        <div className="h-4 w-3/4 rounded bg-bg-sunken animate-pulse motion-reduce:animate-none" />
        <div className="h-11 rounded-control bg-bg-sunken animate-pulse motion-reduce:animate-none" />
      </div>
    )
  }

  if (load.status === 'error') {
    return (
      <div className={scrollClass}>
        <div data-testid="col-sheet-error" className="px-4 pb-4 flex items-center gap-3">
          <p className="flex-1 text-[13px] text-text-muted">{t('cols.loadError')}</p>
          <button
            type="button"
            onClick={onRetry}
            className="min-h-11 px-3 inline-flex items-center gap-1.5 rounded-control border border-border text-[13px] font-semibold text-text-main hover:border-accent/50"
          >
            <RefreshCw size={14} aria-hidden="true" />
            {t('cols.retry')}
          </button>
        </div>
      </div>
    )
  }

  const col = load.col
  if (col.versants.length === 0) return <NoVersants col={col} detour={detour} scrollClass={scrollClass} footerRef={footerRef} onAdded={onAdded} />
  return <Versants col={col} detour={detour} scrollClass={scrollClass} footerRef={footerRef} onAdded={onAdded} />
}

/**
 * The actions' footer: under the scrolling body, never scrolled away (desktop card and
 * phone sheet alike). Nothing when it has nothing to hold
 */
function SheetFooter({ footerRef, children }: { footerRef: FooterRef; children: ReactNode }) {
  return (
    <div ref={footerRef} data-testid="col-sheet-footer" className="shrink-0 border-t border-border bg-bg-card px-4 pt-3 pb-3 flex flex-col gap-2 empty:hidden">
      {children}
    </div>
  )
}

/**
 * "On your route ✓": a plain line, not a disabled button (the col is in the course already,
 * there is nothing to press). Text colour on the card, so it reads at AA
 */
function OnRouteLine() {
  const { t } = useTranslation()
  return (
    <p data-testid="col-on-route" role="status" className="min-h-8 flex items-center justify-center gap-1.5 text-[13.5px] font-semibold text-text-main">
      <Check size={16} aria-hidden="true" />
      {t('cols.onRoute')}
    </p>
  )
}

/**
 * The footer's actions for a col not on the route yet.
 * - No route (no point or the start only): R34 as is, `primary` ("Ride it from X" / "Route
 *   over the summit") and "Ride it and back" (disabled without a start, and says why).
 * - A route (2 points or more): "Add to route" (the col, and the listed side's foot, as vias
 *   where they add the least, routed with the route's profile) and "Ride it and back from A",
 *   which replaces the plan: it asks first in the footer itself, then Undo is offered.
 * `versant` null: a col without listed sides, summit only (never a guessed foot)
 */
function ColActions({ col, versant, primary, onAdd, onAdded }: {
  col: ColDetail
  versant: Versant | null
  primary: { label: string; testId: string }
  onAdd: () => void
  onAdded: () => void
}) {
  const { t } = useTranslation()
  const hasStart = useRouteStore((s) => s.plannerWaypoints.length > 0)
  const hasRoute = useRouteStore((s) => s.plannerWaypoints.length >= 2)
  const [confirming, setConfirming] = useState(false)
  const keepRef = useRef<HTMLButtonElement>(null)
  const name = shortColName(col.name)

  // The question takes the focus where the action was (keyboard and screen readers)
  useEffect(() => { if (confirming) keepRef.current?.focus() }, [confirming])

  if (confirming && hasRoute) {
    return (
      <div data-testid="col-replace-confirm" role="group" aria-labelledby="col-replace-text" className="flex flex-col gap-2">
        <p id="col-replace-text" className="text-[13px] text-text-main text-center">
          {versant ? t('cols.replaceConfirmSide', { name, place: versant.startName }) : t('cols.replaceConfirm', { name })}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            data-testid="col-replace-yes"
            onClick={() => {
              setConfirming(false)
              if (replaceWithColAndBack(col, versant) === null) onAdded()
            }}
            className={`${PRIMARY} flex-1 px-2`}
          >
            {t('cols.replaceYes')}
          </button>
          <button ref={keepRef} type="button" data-testid="col-replace-no" onClick={() => setConfirming(false)} className={`${SECONDARY} flex-1`}>
            {t('cols.replaceNo')}
          </button>
        </div>
      </div>
    )
  }

  if (hasRoute) {
    return (
      <>
        <button
          type="button"
          data-testid="col-add-to-route"
          title={versant ? t('cols.addToRouteTitle', { name, place: versant.startName }) : t('cols.addToRouteSummitTitle', { name })}
          onClick={() => { onAdd(); onAdded() }}
          className={PRIMARY}
        >
          <Route size={16} aria-hidden="true" />
          {t('cols.addToRoute')}
        </button>
        <button
          type="button"
          data-testid="col-ride-back-from-a"
          title={t('cols.rideBackFromATitle', { name })}
          onClick={() => setConfirming(true)}
          className={`${SECONDARY} w-full`}
        >
          <Repeat size={15} aria-hidden="true" />
          {t('cols.rideBackFromA')}
        </button>
      </>
    )
  }

  const backLabel = versant ? t('cols.rideItBack') : t('cols.summitBack')
  const backTitle = versant ? t('cols.rideItBackTitle', { place: versant.startName }) : t('cols.summitBackTitle')
  return (
    <>
      <button type="button" data-testid={primary.testId} onClick={() => { onAdd(); onAdded() }} className={PRIMARY}>
        <Route size={16} aria-hidden="true" />
        {primary.label}
      </button>
      <button
        type="button"
        data-testid="col-ride-back"
        title={backTitle}
        disabled={!hasStart}
        aria-describedby={hasStart ? undefined : 'col-first-no-start'}
        onClick={() => { if (rideColAndBack(col, versant) === null) onAdded() }}
        className={`${SECONDARY} w-full`}
      >
        <Repeat size={15} aria-hidden="true" />
        {backLabel}
      </button>
      {!hasStart && (
        <p id="col-first-no-start" data-testid="col-first-no-start" className="text-[12.5px] text-text-muted text-center">{t('cols.backNoStart')}</p>
      )}
    </>
  )
}

const PRIMARY = 'w-full min-h-11 px-4 inline-flex items-center justify-center gap-2 rounded-control bg-accent text-accent-foreground text-[14px] font-bold hover:brightness-95 active:scale-[0.99] transition disabled:opacity-60 disabled:cursor-default disabled:active:scale-100'

const SECONDARY = 'min-h-11 px-3 inline-flex items-center justify-center gap-1.5 rounded-control border border-border text-[13px] font-semibold text-text-main hover:border-accent/50 transition disabled:opacity-60 disabled:cursor-default disabled:hover:border-border'

/** "+12.4 km · +840 m D+": routed legs minus the stretch they replace, never estimated */
function detourText(t: ReturnType<typeof useTranslation>['t'], d: ColDetour) {
  return t('cols.detourResult', { km: signedKm(d.addedM), gain: signedM(d.addedGainM) })
}

/**
 * "Add as detour": a tap routes the legs next to the summit (one call, at most 3 per
 * sheet), then "+12.4 km · +840 m D+" with Apply / Cancel and the dashed preview on the map,
 * or "Detour unavailable" + Retry. Nothing on open or hover; nothing when there is no routed
 * line to measure on or the col is on it already
 */
function DetourAction({ detour, onAdded }: { detour: ColDetourState; onAdded: () => void }) {
  const { t } = useTranslation()
  const { view } = detour
  if (view.kind === 'none') return null

  if (view.kind === 'loading') {
    return (
      <div data-testid="col-detour" data-state="loading" role="status" className="min-h-11 flex items-center justify-center gap-2 text-[13px] font-semibold text-text-muted">
        <Loader2 size={15} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
        {t('cols.detourRouting')}
      </div>
    )
  }

  if (view.kind === 'ready') {
    const d = view.detour
    return (
      <div
        data-testid="col-detour"
        data-state="ready"
        // Debug only: which routing server answered and how long it took (never shown to riders)
        data-route-source={d.source ?? undefined}
        data-route-ms={d.routeMs ?? undefined}
        className="flex flex-col gap-2"
      >
        <p data-testid="col-detour-result" role="status" className="text-[14px] font-semibold text-text-main tabular-nums text-center">
          {detourText(t, d)}
        </p>
        <DetourSideLine side={detour.side} />
        {isDebug() && (
          <p data-testid="col-detour-debug" className="font-mono text-[11px] text-text-muted text-center">
            {`source=${d.source ?? 'n/a'} ms=${d.routeMs ?? 'n/a'}`}
          </p>
        )}
        <div className="flex gap-2">
          <button type="button" onClick={() => { detour.apply(); onAdded() }} className={`${PRIMARY} flex-1`}>
            {t('cols.detourApply')}
          </button>
          <button type="button" onClick={detour.cancel} className={`${SECONDARY} flex-1`}>
            {t('cols.detourCancel')}
          </button>
        </div>
      </div>
    )
  }

  if (view.kind === 'error') {
    return (
      <div data-testid="col-detour" data-state="error" className="flex items-center gap-3">
        <p role="status" className="flex-1 text-[13px] text-text-muted">{t('cols.detourUnavailable')}</p>
        <button type="button" onClick={detour.start} disabled={view.capped} className={SECONDARY}>
          <RefreshCw size={14} aria-hidden="true" />
          {t('cols.detourRetry')}
        </button>
      </div>
    )
  }

  return (
    <button
      type="button"
      data-testid="col-detour"
      data-state={view.capped ? 'capped' : 'idle'}
      onClick={detour.start}
      disabled={view.capped}
      className={`${SECONDARY} w-full`}
    >
      <Waypoints size={15} aria-hidden="true" />
      {view.capped ? t('cols.detourUnavailable') : t('cols.detourAdd')}
    </button>
  )
}

/**
 * "Via the Bourg d'Oisans side" under the routed result: the curated side the routed line
 * climbs, or "Not a listed side" when it tops out at the col by none of them. Nothing when
 * it can't tell (no curated sides, no climb to the col on the line): never a guessed side
 */
function DetourSideLine({ side }: { side: DetourSide | null }) {
  const { t } = useTranslation()
  if (!side) return null
  return (
    <p data-testid="col-detour-side" data-side={side.kind === 'side' ? side.versantId : 'unlisted'} className="-mt-1 text-[12.5px] text-text-muted text-center">
      {side.kind === 'side' ? t('cols.detourSide', { place: side.place }) : t('cols.detourSideUnlisted')}
    </p>
  )
}

function NoVersants({ col, detour, scrollClass, footerRef, onAdded }: { col: ColDetail; detour: ColDetourState; scrollClass: string; footerRef: FooterRef; onAdded: () => void }) {
  const { t } = useTranslation()
  const onRoute = useRouteStore((s) => colOnRoute(s.plannerWaypoints, col.id).length > 0)
  const status = useColFirst(col.id)
  return (
    <>
      <div className={scrollClass}>
        <div data-testid="col-sheet-no-versants" className="px-4 pb-4 flex flex-col gap-3">
          <p className="text-[13px] text-text-muted">{t('cols.noVersants')}</p>
          <SummitFromRoute col={col} detour={detour.cached} />
          <DetourAction detour={detour} onAdded={onAdded} />
        </div>
      </div>
      <SheetFooter footerRef={footerRef}>
        <ColFirstStatusLine col={col} />
        {onRoute && status.kind === 'none' && <OnRouteLine />}
        {!onRoute && (
          <ColActions
            col={col}
            versant={null}
            primary={{ label: t('cols.routeOverSummit'), testId: 'col-route-summit' }}
            // Once the detour is routed, the same line goes in (same km and D+ as shown)
            onAdd={() => { if (detour.cached) detour.apply(); else routeOverSummit(col) }}
            onAdded={onAdded}
          />
        )}
      </SheetFooter>
    </>
  )
}

function Versants({ col, detour, scrollClass, footerRef, onAdded }: { col: ColDetail; detour: ColDetourState; scrollClass: string; footerRef: FooterRef; onAdded: () => void }) {
  const { t } = useTranslation()
  // The side already on the route, if any: its tab opens first
  const routeVersantId = useRouteStore((s) => colOnRoute(s.plannerWaypoints, col.id).find((w) => w.col?.role === 'foot')?.col?.versantId ?? null)
  const onRoute = useRouteStore((s) => colOnRoute(s.plannerWaypoints, col.id).length > 0)
  const [tabId, setTabId] = useState<string>(() => routeVersantId ?? col.versants[0].id)
  // "Compare": every side in one table instead of one tab (two sides or more)
  const [comparing, setComparing] = useState(false)
  const versant = col.versants.find((v) => v.id === tabId) ?? col.versants[0]

  // On the route: "Other side" climbs the tab shown, or the next side when the shown one is
  // the side already ridden
  const other = versant.id !== routeVersantId ? versant : col.versants[(col.versants.indexOf(versant) + 1) % col.versants.length]
  const status = useColFirst(col.id)
  // Compare: the table's rows carry their own Ride buttons; the footer keeps the status only
  const showActions = !(comparing && col.versants.length > 1)

  return (
    <>
      <div className={scrollClass}>
        <div className="flex flex-col gap-3 px-4 pb-4">
          {col.versants.length > 1 && (
            <div role="tablist" aria-label={t('cols.sides')} className="flex border-b border-border -mx-1">
              {col.versants.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  role="tab"
                  id={`col-tab-${v.id}`}
                  aria-label={t('cols.fromTab', { place: v.startName })}
                  aria-selected={!comparing && v.id === versant.id}
                  aria-controls="col-versant-panel"
                  title={t('cols.fromTab', { place: v.startName })}
                  onClick={() => { setTabId(v.id); setComparing(false) }}
                  className={`flex-1 min-w-0 min-h-11 px-2 py-1 text-[13px] font-semibold border-b-2 transition-colors ${
                    !comparing && v.id === versant.id ? 'border-accent text-accent' : 'border-transparent text-text-muted hover:text-text-main'
                  }`}
                >
                  {/* Three sides and Compare share the row: the town alone, on up to two lines, so
                      two sides from one town ("Luz (D918)", "Luz (Fignon)") never read alike */}
                  <span className="leading-tight line-clamp-2 break-words hyphens-auto">
                    {col.versants.length > 2 ? v.startName : t('cols.fromTab', { place: v.startName })}
                  </span>
                </button>
              ))}
              <button
                type="button"
                role="tab"
                id="col-tab-compare"
                data-testid="col-compare-tab"
                aria-selected={comparing}
                aria-controls="col-versant-panel"
                onClick={() => setComparing(true)}
                className={`shrink-0 min-h-11 px-3 inline-flex items-center gap-1.5 text-[13px] font-semibold border-b-2 transition-colors ${
                  comparing ? 'border-accent text-accent' : 'border-transparent text-text-muted hover:text-text-main'
                }`}
              >
                <Columns3 size={14} aria-hidden="true" />
                {t('cols.compare')}
              </button>
            </div>
          )}
          {/* Below the side tabs: the detour is over the summit, whichever side BRouter takes */}
          <DetourAction detour={detour} onAdded={onAdded} />
          {comparing && col.versants.length > 1 ? (
            <SideCompare
              col={col}
              footVersantId={routeVersantId}
              onRide={(id) => {
                // The tab's Ride it for that side ("Other side" when the route has one already)
                const v = col.versants.find((x) => x.id === id)
                if (!v) return
                rideVersant(col, v)
                setTabId(id)
                onAdded()
              }}
            />
          ) : (
            <div id="col-versant-panel" role={col.versants.length > 1 ? 'tabpanel' : undefined} aria-labelledby={col.versants.length > 1 ? `col-tab-${versant.id}` : undefined} className="flex flex-col gap-2.5">
              {col.versants.length === 1 && (
                <div>
                  <p className="text-[13px] font-semibold text-text-main">{t('cols.fromTab', { place: versant.startName })}</p>
                  <p data-testid="col-sheet-one-side" className="text-[12px] text-text-muted">{t('cols.otherSidesUnmapped')}</p>
                </div>
              )}
              <VersantProfile versant={versant} />
              <p data-testid="col-versant-figures" title={t('elevation.gradeCaveat')} className="text-[13px] font-semibold text-text-main tabular-nums">
                {t('cols.figures', {
                  km: versant.lengthKm.toFixed(1),
                  gain: Math.round(versant.gainM),
                  avg: versant.avgPct.toFixed(1),
                  steepest: versant.steepest500Pct.toFixed(1),
                })}
              </p>
              {versant.endsAtRoadSummit && <RoadSummitNote versant={versant} />}
              <VersantStart versant={versant} />
            </div>
          )}
        </div>
      </div>
      <SheetFooter footerRef={footerRef}>
        <ColFirstStatusLine col={col} />
        {onRoute && status.kind === 'none' && <OnRouteLine />}
        {showActions && onRoute && other.id !== routeVersantId && (
          // On the route: the foot moves to the tab shown, or to the next side
          <button
            type="button"
            data-testid="col-ride-it"
            onClick={() => { rideVersant(col, other); setTabId(other.id); onAdded() }}
            className={`${SECONDARY} w-full`}
          >
            <Route size={16} aria-hidden="true" />
            {t('cols.otherSide', { place: other.startName })}
          </button>
        )}
        {showActions && !onRoute && (
          <ColActions
            col={col}
            versant={versant}
            primary={{ label: t('cols.rideIt', { place: versant.startName }), testId: 'col-ride-it' }}
            onAdd={() => rideVersant(col, versant)}
            onAdded={onAdded}
          />
        )}
      </SheetFooter>
    </>
  )
}

/**
 * Where the last "Ride it and back" on this col stands (lib/col-first), from the planner's
 * own call: "Routing…" only, the routed km and D+ of the whole plan, or "Route unavailable"
 * + Retry. Nothing once the plan changed
 */
function ColFirstStatusLine({ col }: { col: ColDetail }) {
  const { t } = useTranslation()
  const status = useColFirst(col.id)

  if (status.kind === 'routing') {
    return (
      <p data-testid="col-first-status" data-state="routing" role="status" className="min-h-11 flex items-center justify-center gap-2 text-[13px] font-semibold text-text-muted">
        <Loader2 size={15} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
        {t('cols.backRouting')}
      </p>
    )
  }
  if (status.kind === 'failed') {
    return (
      <div data-testid="col-first-status" data-state="failed" className="flex items-center gap-3">
        <p role="status" className="flex-1 text-[13px] font-semibold text-text-main">{t('cols.backUnavailable')}</p>
        <button type="button" onClick={retryColFirst} className={SECONDARY}>
          <RefreshCw size={14} aria-hidden="true" />
          {t('cols.backRetry')}
        </button>
      </div>
    )
  }
  if (status.kind === 'done') {
    return (
      <div data-testid="col-first-status" data-state="done" role="status" className="flex flex-col items-center gap-0.5 text-center">
        {/* "There and back" only when the plan is start → (foot →) col → start; any other shape says what happened */}
        <p data-testid="col-first-routed" data-shape={status.andBack ? 'and-back' : 'via'} className="text-[13.5px] font-semibold text-text-main tabular-nums">
          {status.andBack
            ? t('cols.backRouted', { km: (status.distanceM / 1000).toFixed(1), gain: Math.round(status.gainM) })
            : t('cols.backAddedVia', { name: col.name, km: (status.distanceM / 1000).toFixed(1) })}
        </p>
        {/* A col without listed sides: no side is guessed, the climb card measures the route's climb */}
        {!status.listed && <p data-testid="col-first-side" className="text-[12.5px] text-text-muted">{t('cols.notListedSide')}</p>}
      </div>
    )
  }
  return null
}

/** The side's profile, filled per km in the grade ramp, with the km strip under it */
function VersantProfile({ versant }: { versant: Versant }) {
  const { t } = useTranslation()
  const samples = useMemo(() => versant.profile.map(([km, ele]) => ({ distance: km * 1000, elevation: ele })), [versant])
  const blocks = useMemo(() => (samples.length >= 2 ? kmBlocks(samples, 0, samples.length - 1) : []), [samples])
  // Where the steepest 500 m is: outlined on the km strip (its % is in the figures line)
  const steepestAt = useMemo(
    () => (samples.length >= 2 && samples[samples.length - 1].distance > MAX_GRAD_LONG_RUN ? maxGradient(samples, 0, samples.length - 1, MAX_GRAD_LONG_RUN).at : null),
    [samples],
  )
  if (samples.length < 2) return null

  const W = 320
  const H = 84
  const maxD = samples[samples.length - 1].distance || 1
  const eles = samples.map((s) => s.elevation)
  const minE = Math.min(...eles)
  const range = Math.max(1, Math.max(...eles) - minE)
  const x = (d: number) => (d / maxD) * W
  const y = (e: number) => H - 4 - ((e - minE) / range) * (H - 10)
  const line = samples.map((s) => `${x(s.distance).toFixed(1)},${y(s.elevation).toFixed(1)}`).join(' ')

  // One filled polygon per km block, under the line, in that km's grade colour
  const fills = blocks.map((b) => {
    const d0 = b.start * 1000
    const d1 = b.end * 1000
    const inside = samples.filter((s) => s.distance >= d0 && s.distance <= d1)
    const at = (d: number) => {
      const i = samples.findIndex((s) => s.distance >= d)
      if (i <= 0) return samples[Math.max(0, i)].elevation
      const a = samples[i - 1]
      const c = samples[i]
      return a.elevation + ((c.elevation - a.elevation) * (d - a.distance)) / Math.max(1, c.distance - a.distance)
    }
    const pts = [[d0, at(d0)], ...inside.map((s) => [s.distance, s.elevation]), [d1, at(d1)]]
    const top = pts.map(([d, e]) => `${x(d).toFixed(1)},${y(e).toFixed(1)}`).join(' ')
    return { key: b.start, points: `${x(d0).toFixed(1)},${H} ${top} ${x(d1).toFixed(1)},${H}`, color: gradientColor(b.grad) }
  })

  return (
    <div className="flex flex-col gap-1">
      <svg data-testid="col-versant-profile" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block w-full h-20" role="img" aria-label={t('cols.profileLabel', { place: versant.startName })}>
        {fills.map((f) => <polygon key={f.key} points={f.points} fill={f.color} opacity={0.85} />)}
        <polyline points={line} fill="none" className="stroke-ink dark:stroke-paper" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      </svg>
      <KmStrip
        blocks={blocks}
        mark={steepestAt !== null ? { start: steepestAt, end: steepestAt + MAX_GRAD_LONG_RUN / 1000, label: t('cols.steepestMark') } : undefined}
      />
    </div>
  )
}

/**
 * "From Valloire · starts on the D 902 · ~1h 35m at your pace" ("Starts in Valloire · ..." when
 * OSM has no road ref at the foot). The time uses the rider's effort preset, the one estimator
 */
function VersantStart({ versant }: { versant: Versant }) {
  const { t } = useTranslation()
  const currentUser = useRouteStore((s) => s.currentUser)
  const effort = useRouteStore((s) => s.rideEffort)
  const position = useRouteStore((s) => s.ridePosition)
  // The one climb time and its one label (lib/climb-time, climbEstChunks): the Compare table's
  // number, and the climb card's when a route rides this side
  const seconds = useMemo(() => sideSeconds(versant, currentUser, { effort, position }), [versant, currentUser, effort, position])
  const est = climbEstChunks(t, seconds, effort, position, riderFrom(currentUser).ftpWkg).join(' · ')
  const place = versant.startName
  const road = versant.startRoad
  const text = road
    ? est ? t('cols.startsOnTime', { place, road, est }) : t('cols.startsOn', { place, road })
    : est ? t('cols.startsInTime', { place, est }) : t('cols.startsIn', { place })
  return <p data-testid="col-versant-start" className="text-[12.5px] text-text-muted">{text}</p>
}

/** A side that stops at the road's top, below the named summit (Teide): say where it ends */
function RoadSummitNote({ versant }: { versant: Versant }) {
  const { t } = useTranslation()
  const top = versant.profile[versant.profile.length - 1]?.[1]
  if (top === undefined) return null
  return <p data-testid="col-road-summit" className="text-[12.5px] text-text-muted">{t('cols.endsAtRoadSummit', { ele: Math.round(top) })}</p>
}

/**
 * Under "Route over the summit", when there is a route: the summit's height and how far it
 * is from the route ("2058 m · 14 km from your route"); once the detour is routed, its
 * figures instead, the same as the detour's ("2058 m · +12.4 km · +840 m D+")
 */
function SummitFromRoute({ col, detour }: { col: ColSummary; detour: ColDetour | null }) {
  const { t } = useTranslation()
  const routeCoords = useRouteStore((s) => s.routeCoords)
  const metres = useMemo(() => (routeCoords.length >= 2 ? distanceToRouteM(col, routeCoords) : null), [col, routeCoords])
  if (metres === null) return null
  const km = metres / 1000
  const distance = detour ? detourText(t, detour) : metres < 150
    ? t('cols.byRoute')
    : t('cols.fromRoute', { km: km < 10 ? km.toFixed(1) : Math.round(km) })
  return (
    <p data-testid="col-summit-from-route" className="-mt-1 text-[12.5px] text-text-muted tabular-nums text-center">
      {[col.ele !== null ? t('cols.ele', { ele: Math.round(col.ele) }) : null, distance].filter(Boolean).join(' · ')}
    </p>
  )
}
