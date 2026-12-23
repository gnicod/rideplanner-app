import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { SHEET_INSET_EVENT } from '../../lib/sheet-fit'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Bike, Check, Loader2, LogIn, MessageSquareText, Minus, Pencil, X } from 'lucide-react'
import { useRouteStore } from '../../store/route-store'
import { useSayAvailability, useSayTheRide, type SayPhase } from '../../store/say-the-ride-store'
import { useAuth } from '../../hooks/use-auth'
import { useRefillGaps } from '../../hooks/use-refill-gaps'
import { usePlaceName } from '../../hooks/use-place-name'
import { useBuildLoops } from '../../hooks/use-build-loops'
import { colDetail } from '../../services/cols'
import { lineInSideArea } from '../../lib/check-card'
import { rideLoop } from '../../lib/say-the-ride-actions'
import {
  loopReceiptItems,
  loopsBounds,
  MAX_LOOPS,
  MAX_SENTENCE_LENGTH,
  MIN_SENTENCE_LENGTH,
  missCount,
  problemEditsSentence,
  receiptTexts,
  type ColOnLine,
  type Mark,
  type PlannedLoop,
  type PlanProgress,
  type ReceiptItem,
  type SayProblem,
} from '../../lib/say-the-ride'
import type { Versant } from '../../lib/cols'
import { BottomSheet, type Detent } from '../ui/BottomSheet'

type MapBridge = Window & { __mapFitBounds?: (coords: [number, number][], padding?: number) => void }

/** Desktop: map fits keep the loops right of the panel (MapView fitPadding reads this) */
const DESKTOP_PANEL_INSET_PX = 376

const ITEM_KEYS: Record<ReceiptItem, string> = {
  distance: 'say.itemDistance',
  gain: 'check.itemGain',
  cols: 'check.itemCols',
  mainRoads: 'say.itemMainRoads',
  surface: 'check.itemSurface',
  water: 'check.itemWater',
  wind: 'check.itemWind',
}

const MARK_GLYPH: Record<Mark, string> = { hit: '✓', miss: '✗', not_checked: '–' }

/**
 * "Say the ride": the panel on the map. Mounted always (it asks the backend once whether the
 * feature is on); shows nothing while it is off, closed, or behind a flight, a col sheet or
 * the presenter view
 */
export function SayTheRidePanel({ isDesktop }: { isDesktop: boolean }) {
  const availability = useSayAvailability()
  const open = useSayTheRide((s) => s.open)
  const flying = useRouteStore((s) => s.isFlyoverActive)
  const colOpen = useRouteStore((s) => s.selectedColId !== null)
  const presenting = useRouteStore((s) => s.isPresenting)
  if (availability !== 'on' || !open || flying || colOpen || presenting) return null
  return <PanelFor isDesktop={isDesktop} />
}

function PanelFor({ isDesktop }: { isDesktop: boolean }) {
  const { t } = useTranslation()
  const phase = useSayTheRide((s) => s.phase)
  const close = useSayTheRide((s) => s.close)
  const [detent, setDetent] = useState<Detent>('half')

  useLayoutEffect(() => {
    if (!isDesktop) return
    const root = document.documentElement.style
    root.setProperty('--map-col-card-inset', `${DESKTOP_PANEL_INSET_PX}px`)
    return () => { root.removeProperty('--map-col-card-inset') }
  }, [isDesktop])

  // Phones: map fits frame the loops above the sheet and toasts sit over it; the values
  // under it (the start or ride sheet's) come back when the panel goes
  const saved = useRef<{ bottom: string; sheet: string } | null>(null)
  const sheetPx = useRef(0)
  const onSheetHeight = useCallback((px: number) => {
    sheetPx.current = px
    const root = document.documentElement.style
    if (saved.current === null) saved.current = { bottom: root.getPropertyValue('--map-bottom-inset'), sheet: root.getPropertyValue('--map-sheet-inset') }
    const changed = root.getPropertyValue('--map-sheet-inset') !== `${px}px`
    root.setProperty('--map-bottom-inset', `${px}px`)
    root.setProperty('--map-sheet-inset', `${px}px`)
    if (changed) window.dispatchEvent(new Event(SHEET_INSET_EVENT))
  }, [])
  // The start sheet under it resets the insets when it goes (the first point set): ours again,
  // before the loops' fit reads them
  const points = useRouteStore((s) => s.plannerWaypoints.length)
  useEffect(() => {
    if (!isDesktop && sheetPx.current > 0) onSheetHeight(sheetPx.current)
  }, [isDesktop, points, phase.kind, onSheetHeight])
  useEffect(() => () => {
    const root = document.documentElement.style
    if (!saved.current) return
    root.setProperty('--map-bottom-inset', saved.current.bottom)
    root.setProperty('--map-sheet-inset', saved.current.sheet)
  }, [])

  // Escape closes the panel (a running job keeps going: the rail button brings it back)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close])

  // The loops in view once they come
  const loops = phase.kind === 'done' ? phase.loops : null
  useEffect(() => {
    if (!loops) return
    const bounds = loopsBounds(loops)
    if (bounds.length === 2) (window as MapBridge).__mapFitBounds?.(bounds, 60)
  }, [loops])

  const header = (
    <div className="shrink-0 flex items-start gap-2.5 pl-4 pr-1.5 pt-1.5 pb-2">
      <span className="mt-1 w-8 h-8 shrink-0 rounded-control bg-accent-soft text-accent flex items-center justify-center" aria-hidden="true">
        <MessageSquareText size={17} />
      </span>
      <div className="flex-1 min-w-0 py-0.5">
        <p className="text-label font-medium text-text-muted">{t('say.beta')}</p>
        <h2 data-testid="say-title" className="font-display text-[20px] font-semibold leading-tight text-text-main truncate">
          {loops ? t('say.resultsTitle', { count: loops.length }) : t('say.title')}
        </h2>
      </div>
      <button
        type="button"
        onClick={close}
        aria-label={t('say.close')}
        title={t('say.close')}
        className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center text-text-muted hover:text-text-main hover:bg-bg-main transition-colors"
      >
        <X size={18} />
      </button>
    </div>
  )

  const body = (
    <div className={`${isDesktop ? 'shrink' : 'flex-1'} min-h-0 overflow-y-auto overscroll-contain`}>
      <div className="px-4 pb-4 flex flex-col gap-3">
        <PhaseBody phase={phase} isDesktop={isDesktop} />
      </div>
    </div>
  )

  if (isDesktop) {
    return (
      <section
        role="dialog"
        aria-label={t('say.title')}
        data-testid="say-panel"
        data-phase={phase.kind}
        className="absolute top-4 left-4 z-20 w-[360px] max-h-[calc(100%-2rem)] overflow-hidden flex flex-col bg-bg-card border border-border rounded-2xl shadow-2xl"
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
      onHeightChange={onSheetHeight}
      peekHeight={120}
      label={t('say.title')}
      testId="say-panel"
      className="z-40!"
      header={header}
    >
      <div className="flex-1 min-h-0 flex flex-col" data-phase={phase.kind}>{body}</div>
    </BottomSheet>
  )
}

function PhaseBody({ phase, isDesktop }: { phase: SayPhase; isDesktop: boolean }) {
  if (phase.kind === 'compose') return <Compose awaitingStart={phase.awaitingStart} isDesktop={isDesktop} />
  if (phase.kind === 'waiting') return <Waiting state={phase.state} since={phase.since} progress={phase.progress ?? null} />
  if (phase.kind === 'problem') return <Problem problem={phase.problem} />
  return <Results loops={phase.loops} />
}

// ── Compose

/** The start the loop leaves from: the plan's first point, never a guess */
function useStart() {
  const wps = useRouteStore((s) => s.plannerWaypoints)
  return wps.length > 0 ? wps[0] : null
}

function StartLine({ awaitingStart, isDesktop }: { awaitingStart: boolean; isDesktop: boolean }) {
  const { t } = useTranslation()
  const start = useStart()
  const name = usePlaceName(start ? start.lat : NaN, start ? start.lng : NaN)
  if (start) {
    const where = name || `${start.lat.toFixed(4)}, ${start.lng.toFixed(4)}`
    return <p data-testid="say-start" data-state="set" className="text-[12.5px] text-text-main"><span className="font-semibold">{t('say.startFrom')}</span> {where}</p>
  }
  return (
    <p
      data-testid="say-start"
      data-state={awaitingStart ? 'asking' : 'none'}
      role={awaitingStart ? 'status' : undefined}
      className={`text-[12.5px] leading-snug rounded-control px-2.5 py-1.5 ${awaitingStart ? 'bg-accent-soft text-text-main font-semibold' : 'bg-bg-sunken text-text-main'}`}
    >
      {t(awaitingStart ? 'say.startAsk' : 'say.startNone', { how: t(isDesktop ? 'say.howClick' : 'say.howTap') })}
    </p>
  )
}

/** Logged out: why it needs an account, and the login */
export function SayLoginReason({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation()
  const { login } = useAuth()
  return (
    <div data-testid="say-login" className="flex flex-col gap-2">
      <p className="text-[12.5px] leading-snug text-text-main">{t('say.loginReason')}</p>
      <button
        type="button"
        data-testid="say-login-button"
        onClick={login}
        className={`${compact ? 'self-start' : 'w-full justify-center'} min-h-11 inline-flex items-center gap-2 px-4 rounded-control bg-accent text-accent-foreground text-[14px] font-bold hover:bg-accent-hover`}
      >
        <LogIn size={16} />
        {t('say.login')}
      </button>
    </div>
  )
}

/** The sentence box, shared by the panel and the desktop start card (one sentence in the store) */
export function SentenceBox({ id, rows = 3, onSubmit }: { id: string; rows?: number; onSubmit: () => void }) {
  const { t } = useTranslation()
  const sentence = useSayTheRide((s) => s.sentence)
  const setSentence = useSayTheRide((s) => s.setSentence)
  return (
    <>
      <label htmlFor={id} className="sr-only">{t('say.boxLabel')}</label>
      <textarea
        id={id}
        data-testid="say-sentence"
        value={sentence}
        rows={rows}
        maxLength={MAX_SENTENCE_LENGTH}
        placeholder={t('say.placeholder')}
        onChange={(e) => setSentence(e.target.value)}
        onKeyDown={(e) => {
          // Enter sends, Shift+Enter breaks the line
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSubmit() }
        }}
        className="w-full resize-none rounded-control border border-border bg-bg-card px-3 py-2 text-[14px] leading-snug text-text-main placeholder:text-text-muted focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/30"
      />
    </>
  )
}

function Compose({ awaitingStart, isDesktop }: { awaitingStart: boolean; isDesktop: boolean }) {
  const { t } = useTranslation()
  const { isAuthenticated, isLoading } = useAuth()
  const start = useStart()
  const sentence = useSayTheRide((s) => s.sentence)
  const usedToday = useSayTheRide((s) => s.usedToday)
  const dailyLimit = useSayTheRide((s) => s.dailyLimit)
  const submit = useSayTheRide((s) => s.submit)
  const { ready, build } = useBuildLoops()

  // Asked before a start was set: it goes as soon as the rider sets one (their tap was the ask)
  useEffect(() => {
    if (!awaitingStart || !start || !isAuthenticated || sentence.trim().length < MIN_SENTENCE_LENGTH) return
    void submit({ lat: start.lat, lng: start.lng })
  }, [awaitingStart, start, isAuthenticated, sentence, submit])

  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-[12.5px] leading-snug text-text-muted">{t('say.intro')}</p>
      {!isAuthenticated && !isLoading ? (
        <SayLoginReason />
      ) : (
        <>
          <SentenceBox id="say-sentence-panel" onSubmit={build} />
          <StartLine awaitingStart={awaitingStart} isDesktop={isDesktop} />
          <button
            type="button"
            data-testid="say-build"
            onClick={build}
            disabled={!ready || awaitingStart}
            className="w-full min-h-11 inline-flex items-center justify-center gap-2 px-4 rounded-control bg-accent text-accent-foreground text-[14px] font-bold hover:bg-accent-hover disabled:opacity-60"
          >
            <Bike size={16} />
            {t('say.build')}
          </button>
          <p data-testid="say-limit" className="text-[12px] leading-snug text-text-muted">
            {dailyLimit !== null
              ? usedToday !== null
                ? t('say.usedToday', { used: usedToday, limit: dailyLimit })
                : t('say.dailyLimit', { limit: dailyLimit })
              : t('say.limitUnknown')}
          </p>
        </>
      )}
    </div>
  )
}

// ── Waiting: what the server says it is doing (and, running, how far it got), and the real
// seconds; no progress bar (the search has no known end: it stops early on 3 good loops)

function Waiting({ state, since, progress }: { state: 'sending' | 'queued' | 'running'; since: number; progress: PlanProgress | null }) {
  const { t } = useTranslation()
  const edit = useSayTheRide((s) => s.edit)
  const sentence = useSayTheRide((s) => s.sentence)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const seconds = Math.max(0, Math.floor((now - since) / 1000))
  return (
    <div data-testid="say-waiting" data-state={state} role="status" className="flex flex-col gap-2.5">
      <p className="text-[13px] italic text-text-muted break-words">“{sentence.trim()}”</p>
      <div className="flex items-start gap-2.5">
        <Loader2 size={18} className="mt-0.5 shrink-0 animate-spin text-accent" aria-hidden="true" />
        <div className="flex flex-col gap-0.5 min-w-0">
          <p className="text-[14px] font-semibold text-text-main">{t(`say.wait.${state}`)}</p>
          <p className="text-[12.5px] leading-snug text-text-main">{t(`say.wait.${state}Hint`)}</p>
          {progress && (
            <p data-testid="say-progress" data-stage={progress.stage} className="text-[12.5px] leading-snug font-semibold text-text-main tabular-nums">
              {progress.stage === 'reading'
                ? t('say.wait.reading')
                : t('say.wait.routing', { tried: progress.tried, onTarget: progress.onTarget, max: MAX_LOOPS })}
            </p>
          )}
          <p data-testid="say-elapsed" className="text-[12px] text-text-muted tabular-nums">{t('say.wait.elapsed', { s: seconds })}</p>
        </div>
      </div>
      <button
        type="button"
        data-testid="say-stop"
        onClick={edit}
        className="self-start min-h-11 px-3 rounded-control border border-border text-[13px] font-semibold text-text-main hover:bg-bg-main"
      >
        {t('say.wait.stop')}
      </button>
      <p className="text-[12px] leading-snug text-text-muted">{t('say.wait.stopNote')}</p>
    </div>
  )
}

// ── Problems: each with its reason and what to do

/** A retry spends one more of today's sentences: only offered where trying again can help */
const RETRY: SayProblem[] = ['busy', 'router', 'model', 'failed', 'network']

function Problem({ problem }: { problem: SayProblem }) {
  const { t } = useTranslation()
  const edit = useSayTheRide((s) => s.edit)
  const close = useSayTheRide((s) => s.close)
  const dailyLimit = useSayTheRide((s) => s.dailyLimit)
  const sentence = useSayTheRide((s) => s.sentence)
  const { login } = useAuth()
  const { build } = useBuildLoops()
  return (
    <div data-testid="say-problem" data-problem={problem} role="alert" className="flex flex-col gap-2.5">
      {sentence.trim() && <p className="text-[13px] italic text-text-muted break-words">“{sentence.trim()}”</p>}
      <div className="flex items-start gap-2.5">
        <AlertTriangle size={18} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
        <div className="flex flex-col gap-0.5 min-w-0">
          <p className="text-[14px] font-semibold text-text-main">{t(`say.problem.${problem}`, { limit: dailyLimit ?? '' })}</p>
          <p className="text-[12.5px] leading-snug text-text-main">{t(`say.problem.${problem}Hint`)}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {problem === 'login' && (
          <button type="button" onClick={login} className="min-h-11 inline-flex items-center gap-2 px-4 rounded-control bg-accent text-accent-foreground text-[14px] font-bold hover:bg-accent-hover">
            <LogIn size={16} />{t('say.login')}
          </button>
        )}
        {RETRY.includes(problem) && (
          <button type="button" data-testid="say-retry" onClick={build} className="min-h-11 px-4 rounded-control bg-accent text-accent-foreground text-[14px] font-bold hover:bg-accent-hover">
            {t('say.retry')}
          </button>
        )}
        {(problemEditsSentence(problem) || problem === 'expired' || problem === 'timeout') && (
          <button type="button" data-testid="say-edit" onClick={edit} className="min-h-11 inline-flex items-center gap-2 px-4 rounded-control border border-border text-[14px] font-semibold text-text-main hover:bg-bg-main">
            <Pencil size={15} />{t('say.edit')}
          </button>
        )}
        <button type="button" onClick={close} className="min-h-11 px-4 rounded-control text-[14px] font-semibold text-text-muted hover:text-text-main hover:bg-bg-main">
          {t('say.planOnMap')}
        </button>
      </div>
    </div>
  )
}

// ── Results

function Results({ loops }: { loops: PlannedLoop[] }) {
  const { t } = useTranslation()
  const sentence = useSayTheRide((s) => s.sentence)
  const selected = useSayTheRide((s) => s.selected)
  const edit = useSayTheRide((s) => s.edit)
  const anyOnTarget = loops.some((l) => l.onTarget)
  return (
    <div data-testid="say-results" className="flex flex-col gap-3">
      <p className="text-[13px] italic text-text-muted break-words">“{sentence.trim()}”</p>
      {!anyOnTarget && <p data-testid="say-best-found" className="text-[12.5px] leading-snug text-text-main bg-bg-sunken rounded-control px-2.5 py-1.5">{t('say.noneOnTarget')}</p>}
      <ol className="flex flex-col gap-2.5">
        {loops.map((loop, i) => <LoopCard key={i} loop={loop} index={i} selected={i === selected} />)}
      </ol>
      <button
        type="button"
        data-testid="say-edit"
        onClick={edit}
        className="self-start min-h-11 inline-flex items-center gap-2 px-3 rounded-control border border-border text-[13px] font-semibold text-text-main hover:bg-bg-main"
      >
        <Pencil size={14} />{t('say.edit')}
      </button>
    </div>
  )
}

function MarkGlyph({ mark }: { mark: Mark }) {
  const { t } = useTranslation()
  const tone = mark === 'hit' ? 'text-success' : mark === 'miss' ? 'text-danger' : 'text-text-muted'
  return (
    <>
      <span aria-hidden="true" className={`w-4 shrink-0 text-center font-bold ${tone}`}>{MARK_GLYPH[mark]}</span>
      <span className="sr-only">{t(`say.mark.${mark}`)}</span>
    </>
  )
}

function LoopCard({ loop, index, selected }: { loop: PlannedLoop; index: number; selected: boolean }) {
  const { t, i18n } = useTranslation()
  const select = useSayTheRide((s) => s.select)
  const lines = useMemo(() => receiptTexts(loop.receipt, i18n.language), [loop.receipt, i18n.language])
  const misses = missCount(loop.receipt)
  const km = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(loop.distanceKm)
  const gain = new Intl.NumberFormat(i18n.language).format(Math.round(loop.gainM))
  // Picked from its number on the map: the card comes into view
  const ref = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView?.({ block: 'nearest' })
  }, [selected])

  return (
    <li
      ref={ref}
      data-testid="say-loop"
      data-selected={selected ? 'true' : undefined}
      data-on-target={loop.onTarget ? 'true' : 'false'}
      className={`rounded-xl border ${selected ? 'border-accent ring-1 ring-accent' : 'border-border'} bg-bg-card`}
    >
      <button
        type="button"
        data-testid="say-loop-select"
        onClick={() => select(index)}
        aria-pressed={selected}
        className="w-full min-h-11 text-left px-3 pt-2.5 pb-1 flex flex-col gap-0.5"
      >
        <span className="flex items-center gap-2">
          <span className={`w-6 h-6 rounded-full text-[12px] font-bold flex items-center justify-center shrink-0 ${selected ? 'bg-accent text-accent-foreground' : 'bg-bg-sunken text-text-main'}`} aria-hidden="true">{index + 1}</span>
          <span className="text-label font-medium text-text-muted">{t('say.loopN', { n: index + 1 })}</span>
          <span
            data-testid="say-loop-status"
            className={`ml-auto text-[11.5px] font-semibold rounded-full px-2 py-0.5 ${loop.onTarget ? 'bg-success/15 text-success' : 'bg-warning/15 text-text-main'}`}
          >
            {loop.onTarget ? t('say.onTarget') : t('say.bestFound', { count: misses })}
          </span>
        </span>
        <span data-testid="say-loop-headline" className="font-display text-[19px] font-semibold leading-tight text-text-main tabular-nums">{t('say.headline', { km, gain })}</span>
      </button>
      <ul className="px-3 pb-2 flex flex-col gap-1">
        {lines.map((l) => (
          <li key={l.key} data-testid="say-receipt-line" data-mark={l.mark} className="flex flex-col">
            <span className="flex items-start gap-1.5 text-[13px] leading-snug text-text-main">
              <MarkGlyph mark={l.mark} />
              <span className="min-w-0">{t(l.text, l.params)}</span>
            </span>
            {l.note && <span className="pl-[22px] text-[12px] text-text-muted">{t(l.note.text, l.note.params)}</span>}
          </li>
        ))}
      </ul>
      {selected && <SelectedDetails loop={loop} index={index} />}
    </li>
  )
}

/** The picked card's cols, water and "Ride this loop" (one instance: one refill hook) */
function SelectedDetails({ loop, index }: { loop: PlannedLoop; index: number }) {
  const { t } = useTranslation()
  const { check } = useRefillGaps()
  const onRide = (withWater: boolean) => {
    rideLoop(loop, index)
    // Water is checked on the plan's line, with the app's refill check (the kept FIT set)
    if (withWater) void check()
  }
  const inArea = useMemo(() => lineInSideArea(loop.coordinates.map((c) => [c[0], c[1]] as [number, number])), [loop.coordinates])
  const receipt = loopReceiptItems(loop.receipt)
  return (
    <div className="border-t border-border px-3 py-2.5 flex flex-col gap-2.5">
      <Section title={t('check.cols')} testId="say-cols">
        {loop.cols.length === 0
          ? <p className="text-[13px] text-text-main">{inArea ? t('say.noCols') : t('check.noSidesHere')}</p>
          : <ul className="flex flex-col gap-1.5">{loop.cols.map((c) => <ColRow key={`${c.colId}-${c.atKm}`} col={c} inArea={inArea} />)}</ul>}
      </Section>
      <Section title={t('check.water')} testId="say-water">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[13px] text-text-main">{t('rideSheet.waterNotChecked')}</p>
          <button
            type="button"
            data-testid="say-check-water"
            onClick={() => onRide(true)}
            title={t('say.checkWaterHint')}
            className="min-h-11 px-3 rounded-control border border-border text-[13px] font-semibold text-text-main hover:bg-bg-main"
          >
            {t('check.checkWater')}
          </button>
        </div>
        <p className="text-[12px] text-text-muted">{t('say.checkWaterHint')}</p>
      </Section>
      <p data-testid="say-receipt" className="text-[12px] leading-snug text-text-muted">
        {t('say.receipt', {
          checked: receipt.checked.map((i) => t(ITEM_KEYS[i])).join(', '),
          notChecked: receipt.notChecked.map((i) => t(ITEM_KEYS[i])).join(', '),
        })}
      </p>
      <button
        type="button"
        data-testid="say-ride"
        onClick={() => onRide(false)}
        className="w-full min-h-11 inline-flex items-center justify-center gap-2 px-4 rounded-control bg-accent text-accent-foreground text-[14px] font-bold hover:bg-accent-hover"
      >
        <Check size={16} />
        {t('say.ride')}
      </button>
      <p className="-mt-1 text-[12px] leading-snug text-text-muted">{t('say.rideNote')}</p>
    </div>
  )
}

function Section({ title, children, testId }: { title: string; children: ReactNode; testId: string }) {
  return (
    <section data-testid={testId} className="flex flex-col gap-1">
      <h3 className="text-label font-medium text-text-muted">{title}</h3>
      {children}
    </section>
  )
}

/** A listed side's figures, from the curated side itself (its 500 m max), once loaded */
function useVersant(colId: string, versantId: string | null): Versant | null {
  const [state, setState] = useState<{ id: string; versant: Versant | null } | null>(null)
  const key = `${colId}:${versantId}`
  useEffect(() => {
    if (!versantId) return
    let cancelled = false
    colDetail(colId)
      .then((d) => { if (!cancelled) setState({ id: key, versant: d.versants.find((v) => v.id === versantId) ?? null }) })
      // No figures then: the side line stays, never an estimate
      .catch(() => {})
    return () => { cancelled = true }
  }, [colId, versantId, key])
  return state && state.id === key ? state.versant : null
}

function ColRow({ col, inArea }: { col: ColOnLine; inArea: boolean }) {
  const { t } = useTranslation()
  const versant = useVersant(col.colId, col.side.kind === 'side' ? col.side.versantId : null)
  const detail = !inArea
    ? null
    : col.side.kind === 'side'
      ? t('check.colSide', { place: col.side.place })
      : col.side.kind === 'unlisted'
        ? t('cols.notListedSide')
        : t('say.colNoSides')
  return (
    <li data-testid="say-col" data-kind={col.side.kind} className="flex flex-col min-w-0">
      <span className="text-[13.5px] font-semibold text-text-main truncate">{col.colName}</span>
      {detail && (
        <span data-testid="say-col-side" className="flex items-center gap-1 text-[12.5px] text-text-main truncate">
          {col.side.kind !== 'side' && <Minus size={12} className="text-text-muted shrink-0" aria-hidden="true" />}
          {detail}
        </span>
      )}
      {col.side.kind === 'side' && versant && (
        <span data-testid="say-col-figures" title={t('elevation.gradeCaveat')} className="text-[12.5px] text-text-muted tabular-nums truncate">
          {t('check.colFigures', { km: versant.lengthKm.toFixed(1), avg: versant.avgPct.toFixed(1), max: versant.steepest500Pct.toFixed(1) })}
        </span>
      )}
    </li>
  )
}
