import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useRouteStore, selectRouteStats, selectWindStale } from '../../store/route-store'
import { fitMapBounds, NOTE_STRIP_COMPACT, NOTE_STRIP_TOP, useElevationChart } from '../../hooks/use-elevation-chart'
import type { DetectedClimb, SectionStats } from '../../hooks/use-elevation-chart'
import { STRETCH_ZOOM_EVENT, type StretchZoom } from '../../hooks/stretch-zoom'
import { MAX_GRAD_LONG_MIN_SECTION, MAX_GRAD_LONG_RUN, MAX_GRAD_RUN, maxGradient } from '../../lib/climbs'
import { ExportButton } from '../ui/ExportButton'
import { useRouteName } from '../../hooks/use-route-name'
import { BottomSheet, type Detent } from '../ui/BottomSheet'
import { ArrowUp, ChevronDown, ChevronUp, Clock, Eye, Loader2, MoreHorizontal, Mountain, Repeat, Share2, Wind, ZoomOut, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRefillGaps } from '../../hooks/use-refill-gaps'
import { useRouteCheck, type RouteCheck } from '../../hooks/use-route-check'
import type { RefillGap } from '../../lib/refill-gaps'
import { RefillChip, RefillStat } from './RefillStat'
import { ProfileNoteMarkers } from './ProfileNoteMarkers'
import { ProfileStageMarkers } from './ProfileStageMarkers'
import { StageDayRow, StageTints } from './ProfileStageBands'
import { ProfileWindStrip } from './ProfileWindStrip'
import { ProfileTimeline } from './ProfileTimeline'
import { PeekLine } from './PeekLine'
import { SheetPeekContext } from '../../hooks/use-sheet-peek'
import { DepartureStat } from './DepartureStat'
import { RouteQualityStats } from './RouteQualityStats'
import { GainInfo, GainWas } from './GainInfo'
import { TargetFigure } from './TargetFigure'
import { useTargets } from '../../store/target-store'
import { hasGainData, shownDistanceKm, shownMinutes } from '../../lib/target-check'
import { noElevationText } from '../../lib/import-elevation'
import { useGainMethod } from '../../hooks/use-gain-method'
import { ProfileSurfaceBand } from './ProfileSurfaceBand'
import { ProfileUnpavedMark } from './ProfileUnpavedMark'
import { RideTabPanel, RideTabs, type RideTab } from './RideSheetLists'
import { StreetSidePanel } from '../streetside/StreetSidePanel'
import { surfaceSummaryText, useSurface } from '../../hooks/use-surface'
import { refreshWind, useRideTimes } from '../../hooks/use-ride-times'
import { MARK_MIN_M } from '../../lib/unpaved-stretch'
import { useStages } from '../../hooks/use-stages'
import { climbTitle, peakLabelsFrom, useRouteClimbs, viaDetail } from '../../hooks/use-climb-names'
import { ClimbStrip } from './ClimbStrip'
import { FlyButton } from './FlyButton'
import { climbFlight, stretchFlight } from '../../lib/flyover-controls'
import { isRouteNote } from '../../lib/route-notes'
import { formatClock, formatDayClock } from '../../lib/ride-eta'
import { formatDuration, riderFrom } from '../../lib/ride-time'
import { climbEstChunks, presetLabel } from '../../lib/preset-label'
import { climbMax500, climbSeconds, climbTimeFromSide } from '../../lib/climb-time'
import { isDemProfile } from '../../lib/dem-profile'
import { useShowCheck } from '../../hooks/use-check-file'
import type { StageLeg } from '../../lib/stages'
import { SHEET_PEEK } from '../../lib/sheet-detents'
import { canCloseLoop } from '../../lib/close-loop'
import { closeLoop } from '../../lib/close-loop-actions'
import { planHoldsPeekNow, releaseRestoreHold, usePlanEdit } from '../../hooks/use-plan-peek'
import { focusPoiOnMap } from '../../lib/poi-focus'
import type { DataDensity, ElevationPoint, POI } from '../../types'
import { useRaceLanding, useRaceLandingStore, type RaceLanding } from '../../store/race-landing-store'
import { RaceClimbChips, RaceEyebrow, RaceFinalePanel, RaceFitButton, RaceFlyButton, RaceMineButton } from '../race/RaceLanding'
import { KmStrip } from '../ui/KmStrip'
import { finaleKmBlocks } from '../../lib/race-landing'
import { FINALE_M } from '../../lib/race-lines'

/** A race landing waits this long for the map to load before it gives up framing the finale */
const MAP_WAIT_MS = 30_000
/** Chart container side padding (px-4): the canvas starts there */
const INSET = 16
const NO_PROFILE: ElevationPoint[] = []

/** Tap on the sheet's stats: peek opens to half, half to full, full back to half */
const nextDetent = (d: Detent): Detent => (d === 'half' ? 'full' : 'half')

const LABEL = 'flex items-center gap-1 text-label font-medium text-text-muted whitespace-nowrap'

/** Present mode: labels and units one 1.25 step up (12 to 15 px, 11 to 14 px) */
const LABEL_PRESENT = 'flex items-center gap-1.5 text-[15px] leading-5 font-medium text-text-muted whitespace-nowrap'
const FIGURE_SIZE = { 'stat-sm': 'text-stat-sm', stat: 'text-stat', 'stat-xl': 'text-stat-xl' } as const

/** A ride card figure: sentence-case label over a condensed tabular figure */
function Stat({ label, icon: Icon, value, unit, size = 'stat', testId, title, extra }: {
  label: string
  icon?: React.ElementType
  value: ReactNode
  unit?: string
  size?: 'stat' | 'stat-sm' | 'stat-xl'
  testId?: string
  title?: string
  extra?: ReactNode
}) {
  const xl = size === 'stat-xl'
  return (
    <div className={`flex flex-col shrink-0 ${xl ? 'gap-2' : 'gap-1'}`} title={title}>
      <div className={xl ? LABEL_PRESENT : LABEL}>
        {Icon && <Icon size={xl ? 16 : 12} strokeWidth={1.75} />} {label} {extra}
      </div>
      <div className={`font-display font-semibold ${FIGURE_SIZE[size]} tabular-nums flex items-baseline text-text-main whitespace-nowrap`}>
        <span data-testid={testId}>
          {value}
          {unit && <span className={`font-sans ${xl ? 'text-[14px]' : 'text-[11px]'} font-medium text-text-muted`}>{' '}{unit}</span>}
        </span>
      </div>
    </div>
  )
}

/** A figure in the 48 px dock header: condensed number, small muted unit */
function HeaderFigure({ icon: Icon, value, unit, testId, title, extra, className = '' }: {
  icon?: React.ElementType
  value: ReactNode
  unit?: string
  testId?: string
  title: string
  extra?: ReactNode
  className?: string
}) {
  return (
    <span className={`items-center gap-1 ${className || 'inline-flex'}`} title={title}>
      {Icon && <Icon size={14} strokeWidth={2.25} className="text-text-muted" aria-hidden="true" />}
      <span className="sr-only">{title}</span>
      <span data-testid={testId}>
        {value}
        {unit && <span className="font-sans text-[11px] font-medium text-text-muted">{' '}{unit}</span>}
      </span>
      {extra}
    </span>
  )
}

/**
 * D+ while the line on screen isn't the one for the vias: "Checking…" (the new line is
 * coming), or a dash when routing failed (the refills and main roads rows offer Retry).
 * Never the old line's figure
 */
function GainPending({ check, compact = false }: { check: Exclude<RouteCheck, 'fresh'>; compact?: boolean }) {
  const { t } = useTranslation()
  if (check === 'failed') {
    return <span data-testid="route-gain-failed" title={t('routeStats.routeFailedTitle')} className="text-text-muted">–</span>
  }
  return (
    <span data-testid="route-gain-checking" role="status" className={`inline-flex items-center gap-1 font-sans ${compact ? 'text-[12px]' : 'text-[13px]'} font-medium text-text-muted`}>
      <Loader2 size={13} className="animate-spin text-accent" /> {t('routeStats.checking')}
    </span>
  )
}

/** Summary / Full data. Remembered per device; new riders start in Summary */
function DensitySwitch({ dock = false }: { dock?: boolean }) {
  const { t } = useTranslation()
  const density = useRouteStore((s) => s.dataDensity)
  const setDensity = useRouteStore((s) => s.setDataDensity)
  return (
    <div role="radiogroup" aria-label={t('rideCard.density')} className={`${dock ? 'hidden @3xl/card:inline-flex' : 'inline-flex'} shrink-0 p-0.5 rounded-control bg-bg-sunken`}>
      {(['summary', 'full'] as DataDensity[]).map((d) => (
        <button
          key={d}
          type="button"
          role="radio"
          aria-checked={density === d}
          data-testid={`density-${d}`}
          onClick={() => setDensity(d)}
          className={`h-8 pointer-coarse:h-10 px-2.5 rounded-lg text-[12.5px] font-semibold whitespace-nowrap transition-colors ${
            density === d ? 'bg-bg-card text-text-main shadow-sm' : 'text-text-muted hover:text-text-main'
          }`}
        >
          {d === 'full' ? (
            // The dock header shares its row with the route figures: the long label only on wide cards
            <>
              <span className={dock ? '@6xl/card:hidden' : 'sm:hidden'}>{t('rideCard.fullShort')}</span>
              <span className={dock ? 'hidden @6xl/card:inline' : 'hidden sm:inline'}>{t('rideCard.full')}</span>
            </>
          ) : t('rideCard.summary')}
        </button>
      ))}
    </div>
  )
}

/** Riding time, with whether the wind is in it (and an amber mark when the forecast is stale) */
function useRidingTime() {
  const { t } = useTranslation()
  const { totalSeconds, withWind, windStale } = useRideTimes()
  const marker = windStale
    ? <Wind size={11} data-testid="wind-stale-badge" className="text-warning" aria-label={t('timeline.windStale')} />
    : withWind ? <Wind size={11} className="text-text-muted" aria-label={t('timeline.withWind')} /> : null
  return { value: totalSeconds > 0 ? formatDuration(totalSeconds) : null, marker, title: windStale ? t('timeline.windStale') : withWind ? t('timeline.withWind') : t('timeline.withoutWind') }
}

/** The phone sheet's profile height at the full detent (the climb strip sits above it) */
const PHONE_FULL_PROFILE = 200

interface ElevationChartProps {
  /** 'dock': the desktop ride card under the map. 'sheet': the phone bottom sheet */
  layout: 'dock' | 'sheet'
  minimized?: boolean
  onToggleMinimize?: () => void
  /** Sheet height in px, so toasts and map fits stay clear of it */
  onSheetHeight?: (px: number) => void
  /** Present mode (dock only): big figures, no editing chrome, arrows step climb to climb */
  present?: boolean
  /** Dock: the open climb strip's height (0 when closed), so the card grows by it */
  onStripHeight?: (px: number) => void
}

/**
 * The ride card: name, density, effort and departure, one Export; the essentials, then Full
 * data; the profile with its day bands, wind strip and surface on one x axis. Docked under
 * the map on desktop, a three-detent bottom sheet on phones
 */
export function ElevationChart({ layout, minimized = false, onToggleMinimize, onSheetHeight, present = false, onStripHeight }: ElevationChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // The climb strip's outer height: the phone sheet's half detent and the desktop card grow by it
  const [stripH, setStripH] = useState(0)
  useEffect(() => { onStripHeight?.(present ? 0 : stripH) }, [onStripHeight, stripH, present])
  const elevationData = useRouteStore((s) => s.elevationData)
  const routeStats = useRouteStore(selectRouteStats)
  const selectedPois = useRouteStore((s) => s.selectedPois)
  const isRouting = useRouteStore((s) => s.isRouting)
  const density = useRouteStore((s) => s.dataDensity)
  const currentUser = useRouteStore((s) => s.currentUser)
  const isStreetViewEnabled = useRouteStore((s) => s.isStreetViewEnabled)
  const toggleStreetView = useRouteStore((s) => s.toggleStreetView)
  const canLoop = useRouteStore((s) => canCloseLoop(s.plannerWaypoints))
  // Route Check: the card of the checked file on the map, closed: open it again
  const showCheck = useShowCheck()
  const openExportShare = useRouteStore((s) => s.openExportShare)
  const addToast = useRouteStore((s) => s.addToast)
  const setSelectedColId = useRouteStore((s) => s.setSelectedColId)
  const windStale = useRouteStore((s) => s.isWindLayerEnabled && selectWindStale(s))
  const { t } = useTranslation()
  const { refill, gaps, stale: gapsStale, isHotDay, toggleHotDay, check: checkRefills, checking: checkingRefills, failed: refillFailed, retrying: retryingRefills, staleFrom: refillStaleFrom, dataDate: refillDataDate, retryRoute } = useRefillGaps({ auto: true })
  const { check: routeCheck } = useRouteCheck()
  const { effort, position, departure, totalSeconds } = useRideTimes()
  const { legs } = useStages()
  const gapLabel = useCallback(
    (km: number) => t('refill.noRefill', { km }),
    [t],
  )
  const routeNotes = useMemo(
    () => (selectedPois ?? []).filter(isRouteNote).sort((a, b) => a.distanceAlongRoute - b.distanceAlongRoute),
    [selectedPois],
  )
  const noteDistances = useMemo(() => routeNotes.map((n) => n.distanceAlongRoute), [routeNotes])
  // A file without altitude parses to a flat 0 m line: that is missing data, not a flat
  // route. The chart then draws nothing (no axes, climbs or gradient) and says so, the way
  // the D+ figure reads "no data" (lib/target-check)
  const gainData = useMemo(() => hasGainData(elevationData), [elevationData])
  const noElevation = elevationData.length > 1 && !gainData
  const chartData = noElevation ? NO_PROFILE : elevationData
  // Why (an imported file without heights, a failed lookup), while the profile is that line's
  const elevationMissing = useRouteStore((s) => (s.routeData?.elevationData === s.elevationData ? s.routeData?.elevationMissing : undefined))
  const noElevationCopy = noElevationText(elevationMissing)
  // Climbs whose top is a known col get its name, on the cards, the lists and the profile
  const { climbs: routeClimbs, names: climbNames, via: climbVia } = useRouteClimbs(chartData)
  const peakLabels = useMemo(() => peakLabelsFrom(climbNames), [climbNames])
  const {
    handleMouseDown, handleMouseMove, handleMouseUp, handleMouseLeave,
    handleTouchStart, handleTouchMove, handleTouchEnd, handleTouchCancel, handleContextMenu, hover,
    maxElevation, climbs, selectedClimb, setSelectedClimb, selectionStats, setSelectionStats,
    zoomToSelection, zoomToRange, resetZoom, isZoomed, viewRange, notesOverlay,
  } =
    useElevationChart(canvasRef, chartData, gaps, gapLabel, gapsStale, noteDistances, peakLabels, routeClimbs)

  // Zoom the profile to a stretch and frame it on the map
  const zoomToStretch = useCallback((startDist: number, endDist: number) => {
    zoomToRange(startDist, endDist)
    const coords = elevationData
      .filter((p) => p.distance >= startDist && p.distance <= endDist)
      .map((p) => [p.lng, p.lat] as [number, number])
    if (coords.length > 1) fitMapBounds(coords, 80)
  }, [zoomToRange, elevationData])
  // The map's unpaved pill asks for a stretch: zoom there, unless the profile already shows it
  useEffect(() => {
    const onZoom = (e: Event) => {
      const { startM, endM } = (e as CustomEvent<StretchZoom>).detail
      e.preventDefault()
      if (isZoomed && Math.abs(viewRange.start - startM) < 1 && Math.abs(viewRange.end - endM) < 1) return
      zoomToStretch(startM, endM)
    }
    window.addEventListener(STRETCH_ZOOM_EVENT, onZoom)
    return () => window.removeEventListener(STRETCH_ZOOM_EVENT, onZoom)
  }, [zoomToStretch, isZoomed, viewRange])
  const zoomToGap = useCallback((gap: RefillGap) => zoomToStretch(gap.startDist, gap.endDist), [zoomToStretch])

  // ── A race page's landing (council 24): the profile opens on the final 20 km and the map
  // frames it, once per landing. A view, not a selection: no climb strip with figures for it
  // (the km strip carries the finale's grades), "Whole race" resets it
  const landing = useRaceLanding()
  const zoomToPart = useCallback((startDist: number, endDist: number) => {
    zoomToStretch(startDist, endDist)
    setSelectionStats(null)
  }, [zoomToStretch, setSelectionStats])
  const landedRef = useRef<number | null>(null)
  useEffect(() => {
    if (!landing || landedRef.current === landing.id || elevationData.length < 2) return
    landedRef.current = landing.id
    const total = elevationData[elevationData.length - 1].distance
    const from = Math.max(0, total - FINALE_M)
    // Once the map has loaded (a race link opens the line at boot, before the map's style is
    // in, and a fit asked earlier is lost), profile and map frame the finale together. Still
    // this landing's line only
    const coords = elevationData.filter((p) => p.distance >= from).map((p) => [p.lng, p.lat] as [number, number])
    const id = landing.id
    const started = Date.now()
    const frame = () => {
      if (useRaceLandingStore.getState().landing?.id !== id) return
      if (document.querySelector<HTMLElement>('.maplibregl-map')?.dataset.loaded !== 'true') {
        if (Date.now() - started < MAP_WAIT_MS) window.setTimeout(frame, 150)
        return
      }
      zoomToRange(from, total)
      setSelectionStats(null)
      fitMapBounds(coords, 80)
    }
    frame()
  }, [landing, elevationData, zoomToRange, setSelectionStats])
  const finaleBlocks = useMemo(() => (landing ? finaleKmBlocks(elevationData) : []), [landing, elevationData])
  const zoomToDay = useCallback((leg: StageLeg) => zoomToStretch(leg.startM, leg.endM), [zoomToStretch])

  // ── Present mode: left and right arrows step climb to climb, before the first is the whole route
  const orderedClimbs = useMemo(() => [...climbs].sort((a, b) => a.startDist - b.startDist), [climbs])
  const [presentIdx, setPresentIdx] = useState(-1)
  const [wasPresent, setWasPresent] = useState(present)
  if (wasPresent !== present) {
    setWasPresent(present)
    setPresentIdx(-1)
  }
  const showClimb = useCallback((i: number) => {
    setPresentIdx(i)
    const store = useRouteStore.getState()
    if (i < 0) {
      resetZoom()
      setSelectedClimb(null)
      setSelectionStats(null)
      store.setSelectedSegment(null)
      if (store.routeCoords.length > 1) fitMapBounds(store.routeCoords, 60)
      return
    }
    const c = orderedClimbs[i]
    zoomToStretch(c.startDist, c.endDist)
    store.setSelectedSegment(
      elevationData.filter((p) => p.distance >= c.startDist && p.distance <= c.endDist).map((p) => [p.lng, p.lat] as [number, number]),
    )
  }, [orderedClimbs, zoomToStretch, resetZoom, setSelectedClimb, setSelectionStats, elevationData])
  useEffect(() => {
    if (!present) return
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return
      // Presentation clickers send PageDown / PageUp
      const next = e.key === 'ArrowRight' || e.key === 'PageDown'
      const prev = e.key === 'ArrowLeft' || e.key === 'PageUp'
      if (e.key === 'Home') { e.preventDefault(); showClimb(-1); return }
      if (!next && !prev) return
      e.preventDefault()
      const last = orderedClimbs.length - 1
      showClimb(next ? Math.min(presentIdx + 1, last) : Math.max(presentIdx - 1, -1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [present, presentIdx, orderedClimbs, showClimb])

  const refillProps = {
    refill,
    checking: checkingRefills,
    failed: refillFailed,
    retrying: retryingRefills,
    staleFrom: refillStaleFrom,
    dataDate: refillDataDate,
    isHotDay,
    onToggleHotDay: toggleHotDay,
    onCheck: checkRefills,
    onRetryRoute: retryRoute,
    onZoom: zoomToGap,
  }

  const surface = useSurface()
  const showSurface = maxElevation !== null && surface !== null
  // The longest unpaved stretch gets an outline and a caption over the band (only when 70%
  // of the surface is known, and worth outlining)
  const unpavedMark = showSurface && surface.verdict.state === 'known' && surface.verdict.stretch
    && surface.verdict.stretch.lengthM >= MARK_MIN_M ? surface.verdict.stretch : null
  const full = density === 'full'
  const riding = useRidingTime()
  // A saved route whose D+ dropped with the new method: its old figure, struck through once
  const gainWas = useGainMethod().previous

  const displayStats: SectionStats | null = selectedClimb ?? selectionStats
  const selectedClimbName = selectedClimb ? climbNames.get(selectedClimb.peakIdx) : undefined
  const selectedClimbVia = selectedClimb ? climbVia.get(selectedClimb.peakIdx) : undefined
  const overlayTop = 12 + (routeNotes.length > 0 ? (notesOverlay ? NOTE_STRIP_COMPACT : NOTE_STRIP_TOP) : 0)
  const hasProfile = elevationData.length > 0

  const avgGrade = gainData && routeStats.distance >= 1 ? ((routeStats.gain / routeStats.distance) * 100).toFixed(1) : null
  // Steepest sustained 500 m of the whole route (Full data)
  const steepest = useMemo(() => {
    if (chartData.length < 2 || chartData[chartData.length - 1].distance < MAX_GRAD_LONG_MIN_SECTION) return null
    // Terrain-tile heights (a checked file): no measured 500 m max (lib/dem-profile)
    if (isDemProfile(chartData)) return null
    return maxGradient(chartData, 0, chartData.length - 1, MAX_GRAD_LONG_RUN)
  }, [chartData])
  const rider = riderFrom(currentUser, { effort, position })
  const power = Math.round(rider.ftpWkg * rider.weightKg * rider.ftpFraction)

  // The climb's "est." time: the one climb time (lib/climb-time) at the rider's preset, still
  // air: the listed side's time when the climb rides one (the col sheet's number), else the
  // routed climb. Labelled with the preset, W/kg and kg like the roadbook's times. Climbs only
  const climbEst = useMemo(() => {
    if (!selectedClimb) return null
    const climbRider = riderFrom(currentUser, { effort, position })
    const chunks = climbEstChunks(t, climbSeconds(chartData, selectedClimb, selectedClimbName, climbRider), effort, position, climbRider.ftpWkg)
    if (chunks.length === 0) return null
    const preset = presetLabel(t, effort, position)
    const fromSide = climbTimeFromSide(selectedClimbName) && selectedClimbName?.startName
    return {
      chunks,
      title: fromSide
        ? t('elevation.climbEstSideTitle', { place: selectedClimbName.startName, preset, ftp: climbRider.ftpWkg, weight: climbRider.weightKg })
        : t('elevation.climbEstTitle', { preset, ftp: climbRider.ftpWkg, weight: climbRider.weightKg }),
    }
  }, [selectedClimb, selectedClimbName, chartData, currentUser, effort, position, t])

  const showMaxGrad = !!displayStats && displayStats.climbDist >= MAX_GRAD_RUN
  // Precision rule: never a max over less than 500 m (a 100 m window is DEM-noise sized).
  // Climbs under 600 m have none: "—", not the 100 m figure
  // A climb: from the same profile as its time (lib/climb-time climbMax500), so the card and
  // the col sheet show one max. A free selection: its own samples
  const maxShown = selectedClimb
    ? climbMax500(chartData, selectedClimb, selectedClimbName)
    : selectionStats?.maxGrad500 != null ? { grade: selectionStats.maxGrad500, atKm: selectionStats.maxGrad500At ?? 0 } : null
  const max500 = maxShown?.grade ?? null
  const maxGradLabel = !displayStats
    ? ''
    : maxShown
      ? t('elevation.maxOver500', { grade: maxShown.grade.toFixed(1), km: maxShown.atKm.toFixed(1) })
      : t('elevation.maxOver500None')
  // Always these four, labelled, on one line: the strip has room for them at 360 px
  const cardValues = displayStats
    ? [
        { key: 'top', label: t('elevation.top'), value: `${displayStats.peakElev}`, unit: 'm' },
        { key: 'climbing', label: t('elevation.climbing'), value: `+${displayStats.gain}`, unit: 'm' },
        { key: 'avg', label: t('elevation.avgGrade'), value: displayStats.avgGrad.toFixed(1), unit: '%' },
        { key: 'distance', label: t('elevation.distance'), value: (displayStats.climbDist / 1000).toFixed(1), unit: 'km' },
      ]
    : []

  const streetSideLabel = isStreetViewEnabled ? t('elevation.streetSideOff') : t('elevation.streetSideOn')
  const distanceText = `${(routeStats.distance / 1000).toFixed(1)}`
  // Target check (lib/target-check): the figures as shown, in target units. A file without
  // elevation has no D+ to hold a target against ("no data", never a gap)
  const targetShown = {
    distance: shownDistanceKm(routeStats.distance),
    gain: gainData ? routeStats.gain : null,
    time: shownMinutes(totalSeconds),
  }
  // No gain data (a file without altitude): the figure reads "—", never "0 m"
  const gainText = gainData ? String(routeStats.gain) : '—'
  const gainUnit = gainData ? ' m' : ''
  const gainFigure = `${t('elevation.gain')} ${gainText}${gainUnit}`
  const anyTarget = useTargets((s) => s.targets.distance !== null || s.targets.gain !== null || (s.targets.time !== null && !!riding.value))
  // The distance figure sits beside the title: a planned route's name without its km
  const name = useRouteName({ short: true })
  const showWind = full && maxElevation !== null
  // Bottom padding of the chart: 4 px, the surface band (20), the wind strip (12)
  const windBottom = showSurface ? 20 : 4
  const chartPadBottom = windBottom + (showWind ? 14 : 0)

  // ── Full data: every other figure we compute. Hidden, not unmounted, in Summary ──
  // The phone sheet's header is one big button: its Gain Info tap lives here (Full data)
  const fullData = (size: 'stat' | 'stat-sm', withGain = false) => (
    <>
      {withGain && routeCheck === 'fresh' && (
        <Stat size={size} label={t('elevation.gain')} icon={ArrowUp} value={gainText} unit={gainData ? 'm' : undefined} extra={<GainInfo size={12} />} />
      )}
      {maxElevation !== null && <Stat size={size} label={t('elevation.summit')} icon={Mountain} value={Math.round(maxElevation)} unit="m" />}
      {avgGrade !== null && <Stat size={size} label={t('elevation.avgGrade')} value={avgGrade} unit="%" />}
      {steepest && (
        <Stat
          size={size}
          label={t('rideCard.steepest500')}
          testId="ride-steepest-500"
          // The label says 500 m; the DEM caveat (a couple of points loose on hairpins) is the tooltip
          value={steepest.grad.toFixed(1)}
          unit="%"
          title={t('rideCard.steepestAt', { km: steepest.at.toFixed(1) })}
        />
      )}
      <RouteQualityStats size={size} onZoomStretch={zoomToStretch} />
      {totalSeconds > 0 && (
        <Stat size={size} label={t('rideCard.power')} value={power} unit="W" title={t('timeline.effortHint', { pct: Math.round(rider.ftpFraction * 100) })} />
      )}
    </>
  )

  // "Fly this climb": a climb of 500 m or more, from its run-in to its top (the HUD names it).
  // "Fly this stretch": a profile selection of 500 m or more, as selected. Both open paused
  const climbFly = selectedClimb
    ? climbFlight(selectedClimb)
    : selectionStats ? stretchFlight(selectionStats.startDist, selectionStats.endDist) : null
  const flyPart = (part: { fromM: number; toM: number }) => useRouteStore.getState().startFlyover({ ...part, paused: true })

  // ── The plot: day row, selection strip, profile, notes, stage tints, wind and surface ──
  // `fixedProfile`: the profile keeps PHONE_FULL_PROFILE px and the strip adds to it (the
  // phone sheet's full detent, where the lists take the rest)
  const renderPlot = (compact: boolean, fixedProfile = false) => (
    <div className={`flex flex-col min-w-0 ${fixedProfile ? 'shrink-0 w-full' : 'flex-1 min-h-0'}`}>
      {/* A race landing: the race's climbs (name, km to go, summit), until a climb or stretch is picked */}
      {landing && !displayStats && <RaceClimbChips landing={landing} onZoom={zoomToPart} />}
      {/* The selected climb sits above the profile it describes, never over it */}
      {displayStats && (
        <ClimbStrip
          stats={displayStats}
          figures={cardValues}
          // A via col: its name truncates, "1147 m · km 18.3" stays whole beside it
          title={selectedClimb
            ? (!selectedClimbName && selectedClimbVia ? selectedClimbVia.name : climbTitle(t, selectedClimbName, climbs.findIndex((c) => c.peakIdx === selectedClimb.peakIdx) + 1, false, selectedClimbVia))
            : null}
          titleDetail={selectedClimb && !selectedClimbName && selectedClimbVia ? viaDetail(t, selectedClimbVia) : null}
          colId={selectedClimbName?.colId ?? selectedClimbVia?.colId ?? null}
          sideName={selectedClimbName}
          est={climbEst}
          maxLabel={showMaxGrad ? maxGradLabel : null}
          max500={max500}
          compact={compact}
          climb={selectedClimb}
          climbs={climbs}
          phone={layout === 'sheet'}
          onOpenCol={setSelectedColId}
          onZoom={zoomToSelection}
          onFly={climbFly ? () => flyPart(climbFly) : null}
          onClose={() => { setSelectedClimb(null); setSelectionStats(null) }}
          onHeight={setStripH}
        />
      )}
      {legs.length > 1 && !noElevation && <StageDayRow view={viewRange} inset={INSET} onZoom={zoomToDay} />}
      {/* touch-pan-y: a horizontal finger drag scrubs, a vertical swipe stays the page's
          (the sheet only drags from its header, so the two never fight) */}
      <div
        className={`@container ${fixedProfile ? 'shrink-0' : 'flex-1 min-h-0'} min-w-0 px-4 pt-3 cursor-crosshair select-none overflow-hidden relative touch-pan-y [-webkit-touch-callout:none]`}
        style={{ paddingBottom: chartPadBottom, height: fixedProfile ? PHONE_FULL_PROFILE : undefined }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        onContextMenu={handleContextMenu}
      >
        <canvas ref={canvasRef} className={`w-full h-full ${noElevation ? 'hidden' : 'block'}`} />
        {noElevation ? (
          <div data-testid="profile-no-elevation" data-missing={elevationMissing ?? ''} className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-4 text-center">
            <p className="text-[13px] font-medium text-text-muted">{t(noElevationCopy.title)}</p>
            {noElevationCopy.hint && <p className="text-[12px] text-text-muted">{t(noElevationCopy.hint)}</p>}
            {elevationMissing === 'lookup' && (
              <button
                type="button"
                data-testid="profile-no-elevation-retry"
                onClick={retryRoute}
                className="inline-flex items-center gap-1 min-h-[44px] px-4 text-accent text-[13px] font-semibold"
              >
                {t('plan.routeRetry')}
              </button>
            )}
          </div>
        ) : (
          <>
            <StageTints view={viewRange} inset={{ left: INSET, top: 12, bottom: chartPadBottom }} />
            <ProfileNoteMarkers notes={routeNotes} view={viewRange} inset={{ left: INSET, top: 12 }} compact={notesOverlay} />
            <ProfileStageMarkers view={viewRange} inset={{ left: INSET, top: 12, bottom: chartPadBottom }} />
          </>
        )}
        {showWind && <ProfileWindStrip view={viewRange} inset={INSET} bottom={windBottom} />}
        {showSurface && (
          <ProfileSurfaceBand segments={surface.segments} view={viewRange} inset={INSET} summary={surfaceSummaryText(t, surface.segments)} />
        )}
        {unpavedMark && <ProfileUnpavedMark stretch={unpavedMark} view={viewRange} inset={INSET} onZoom={zoomToStretch} />}
        <ProfileTimeline hover={hover} inset={INSET} top={overlayTop} refill={layout === 'dock' && refill.status === 'ready' ? refill : null} />

        {isZoomed && (
          <button
            onClick={resetZoom}
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            title={landing ? t('race.wholeRace') : t('elevation.resetZoom')}
            aria-label={landing ? t('race.wholeRace') : t('elevation.resetZoom')}
            style={{ top: overlayTop }}
            className={`absolute right-4 z-40 flex items-center gap-1 h-[28px] pointer-coarse:h-11 px-2.5 rounded-lg text-[11px] font-semibold bg-bg-card/95 border border-border text-text-muted hover:text-accent hover:border-accent/50 transition-all pointer-events-auto`}
          >
            <ZoomOut size={13} />
            <span className="hidden sm:inline">{landing ? t('race.wholeRace') : t('elevation.resetZoom')}</span>
          </button>
        )}
      </div>
      {landing && layout === 'sheet' && finaleBlocks.length > 1 && (
        <div className="shrink-0 flex items-center gap-2 px-4 pb-1.5">
          <span className="shrink-0 text-[11px] font-medium text-text-muted">{t('race.finale')}</span>
          <div className="flex-1 min-w-0"><KmStrip blocks={finaleBlocks} /></div>
        </div>
      )}
    </div>
  )

  const streetSideButton = (className: string) => (
    <button
      type="button"
      onClick={toggleStreetView}
      title={streetSideLabel}
      aria-label={streetSideLabel}
      aria-pressed={isStreetViewEnabled}
      className={`shrink-0 flex items-center justify-center rounded-control border transition-colors ${className} ${
        isStreetViewEnabled ? 'bg-accent-soft text-accent border-accent' : 'border-border text-text-muted hover:border-accent/50 hover:text-text-main'
      }`}
    >
      <Eye size={16} />
    </button>
  )

  const racePanel = (l: RaceLanding, variant: 'dock' | 'sheet') => (
    <RaceFinalePanel
      landing={l}
      variant={variant}
      water={<RefillStat {...refillProps} size="stat" />}
      waterUnchecked={refill.status === 'unchecked' || refill.status === 'none'}
      waterChecking={checkingRefills}
      onCheckWater={() => void checkRefills()}
    />
  )

  if (layout === 'sheet') {
    return (
      <RideSheet
        race={landing ? { panel: racePanel(landing, 'sheet') } : null}
        plot={(detent) => renderPlot(detent !== 'full', detent === 'full')}
        stripHeight={displayStats ? stripH : 0}
        streetSide={isStreetViewEnabled}
        header={(detent, setDetent) => (
          <>
          {landing && (
            <div className="flex items-center gap-2 pl-4 pr-3 h-11 min-w-0">
              <div className="flex-1 min-w-0">
                <RaceEyebrow landing={landing} className="leading-4" />
                <h2 className="truncate font-display text-[16px] leading-5 font-semibold text-text-main">{name}</h2>
              </div>
              <RaceFitButton variant="sheet" />
            </div>
          )}
          <div data-testid="elevation-header" className="flex items-center gap-2 pl-4 pr-3 h-11 min-w-0 overflow-hidden">
            {/* Each figure opens its target sheet. The row behind them is still the one
                big button that moves the sheet: a tap between or after the figures lands
                on it (the figures sit above it, the gaps let taps through) */}
            <div className="relative flex-1 min-w-0 h-11">
            <button
              type="button"
              aria-expanded={detent !== 'peek'}
              aria-label={t(detent === 'full' ? 'rideSheet.collapse' : 'rideSheet.expand')}
              onClick={() => setDetent(nextDetent(detent))}
              className="absolute inset-0 flex items-center justify-end rounded-md text-text-muted"
            >
              <span data-testid="sheet-expand-chevron" className="w-5 flex justify-end">
                {detent === 'full' ? <ChevronDown size={18} aria-hidden="true" /> : <ChevronUp size={18} aria-hidden="true" />}
              </span>
            </button>
            {/* The figures stop before the chevron (mr-6): one nowrap row, never under it. Tighter
                gaps and 18 px figures under 380 px so "2h 34m" stays whole at 360 */}
            <div data-testid="sheet-stat-row" className="relative mr-6 h-11 flex flex-nowrap items-center gap-2 min-[380px]:gap-2.5 overflow-clip pointer-events-none *:pointer-events-auto *:shrink-0 font-display font-semibold text-[18px] leading-none min-[380px]:text-stat-sm tabular-nums text-text-main whitespace-nowrap">
              <TargetFigure
                kind="distance"
                variant="phone"
                shown={targetShown.distance}
                figure={`${t('elevation.distance')} ${distanceText} km`}
                title={t('elevation.distance')}
                reserveChip={anyTarget}
              >
                <span data-testid="route-distance">{distanceText}<span className="font-sans text-[11px] font-medium text-text-muted">{' '}km</span></span>
              </TargetFigure>
              {routeCheck === 'fresh'
                ? (
                  <TargetFigure
                    kind="gain"
                    variant="phone"
                    icon={ArrowUp}
                    shown={targetShown.gain}
                    figure={gainFigure}
                    title={t('elevation.gain')}
                    reserveChip={anyTarget}
                  >
                    <span className="whitespace-nowrap"><span data-testid="route-gain">{gainText}</span>{gainData && <span className="font-sans text-[11px] font-medium text-text-muted">{' '}m</span>}</span>
                    {gainWas !== null && <GainWas previous={gainWas} className="ml-1" />}
                  </TargetFigure>
                )
                : (
                  <span className="inline-flex items-center gap-0.5">
                    <ArrowUp size={14} strokeWidth={2.25} className="text-text-muted" />
                    <GainPending check={routeCheck} compact />
                  </span>
                )}
              {isRouting && routeCheck === 'fresh' ? (
                <span role="status" className="inline-flex items-center gap-1 font-sans text-[12px] font-medium text-text-muted">
                  <Loader2 size={13} className="animate-spin text-accent" /> {t('topBar.findingRoute')}
                </span>
              ) : riding.value && !landing && (
                <TargetFigure
                  kind="time"
                  variant="phone"
                  icon={Clock}
                  shown={targetShown.time}
                  figure={`${t('rideCard.ridingTime')} ${riding.value}`}
                  title={`${t('rideCard.ridingTime')} · ${t('elevation.wholeRoute')} · ${riding.title}`}
                  reserveChip={anyTarget}
                  extra={riding.marker}
                >
                  {riding.value}
                </TargetFigure>
              )}
            </div>
            </div>
            {routeCheck === 'fresh' && gainWas !== null && <GainInfo size={14} />}
            {!landing && <ExportButton variant="sheet" />}
          </div>
          </>
        )}
        peekLine={(setDetent) => landing ? (
          <div className="flex items-center gap-2 px-3 py-1 min-w-0">
            <RaceFlyButton variant="sheet" className="flex-1" />
            <RaceMineButton variant="sheet" />
          </div>
        ) : (
          <PeekLine
            refill={refill}
            hover={hover}
            windStale={windStale}
            checking={checkingRefills}
            failed={refillFailed}
            onGap={(g) => { zoomToGap(g); setDetent('half') }}
            onRefill={() => setDetent('peek')}
            onRefreshWind={() => refreshWind(() => addToast(t('wind.error'), 'error'))}
            onCheck={checkRefills}
            onRetryRoute={retryRoute}
            info={totalSeconds > 0 ? t('rideSheet.leavesArrives', {
              from: formatDayClock(departure),
              to: formatClock(new Date(departure.getTime() + totalSeconds * 1000)),
            }) : ''}
            onInfo={() => setDetent('half')}
          />
        )}
        controls={
          <>
            {/* Fits 360 px without sideways scroll. The effort choice lives in the departure
                popover; Share and StreetSide wait behind the ⋯ */}
            <div data-testid="ride-controls" className="shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 min-w-0">
              <DensitySwitch />
              <DepartureStat variant="departure" />
              {!(landing && (refill.status === 'unchecked' || refill.status === 'none')) && <RefillChip {...refillProps} />}
              <MoreMenu
                className="ml-auto"
                onShare={() => openExportShare({ section: 'links' })}
                streetSide={isStreetViewEnabled}
                onStreetSide={toggleStreetView}
                onFinishAtStart={canLoop ? closeLoop : null}
                onShowCheck={showCheck}
              />
            </div>
            <div data-testid="ride-full-data" className={`${full ? 'flex' : 'hidden'} shrink-0 items-start gap-5 px-4 pb-2 overflow-x-auto [scrollbar-width:none]`}>
              {fullData('stat-sm', true)}
            </div>
          </>
        }
        lists={{
          climbs,
          names: climbNames,
          via: climbVia,
          onClimb: (c: DetectedClimb) => setSelectedClimb(c),
          onFlyClimb: (c: DetectedClimb) => { const part = climbFlight(c); if (part) flyPart(part) },
          refill,
          checking: checkingRefills,
          onCheck: checkRefills,
          onRetryRoute: retryRoute,
          onGap: zoomToGap,
          onStop: focusPoiOnMap,
          notes: routeNotes,
          onNote: (n: POI) => (window as Window & { __mapFlyTo?: (c: [number, number], z?: number) => void }).__mapFlyTo?.([n.lng, n.lat], 15),
          legs,
          onDay: zoomToDay,
        }}
        label={t('rideSheet.label', { name })}
        onHeight={onSheetHeight}
      />
    )
  }

  // ── Desktop ride card ──
  return (
    <div data-testid="elevation-profile" data-present={present || undefined} className="@container/card flex-1 min-w-0 flex flex-col bg-bg-card">
      <div data-testid="elevation-header" className={`flex items-center gap-2.5 shrink-0 min-w-0 border-b border-border ${present ? 'px-6 h-16' : 'px-4 h-12'}`}>
        <div className="flex-1 min-w-0 flex items-center gap-2.5">
          {landing && !present ? (
            // A race landing: "Race · Sat, Oct 10" over the race's name, at every card width
            <div className="min-w-0 flex flex-col justify-center">
              <RaceEyebrow landing={landing} className="leading-4" />
              <h2 className="min-w-0 truncate font-display font-semibold text-text-main text-[17px] leading-5" title={name}>{name}</h2>
            </div>
          ) : (
            <h2 className={`min-w-0 truncate font-display font-semibold text-text-main ${present ? 'text-[30px] leading-9' : 'hidden @4xl/card:block text-[19px] leading-6'}`} title={name}>{name}</h2>
          )}
          {present && (
            <span data-testid="present-climb" className="shrink-0 ml-3 text-[15px] font-medium text-text-muted whitespace-nowrap">
              {orderedClimbs.length === 0
                ? t('present.noClimbs')
                : presentIdx < 0
                  ? t('present.climbCount', { count: orderedClimbs.length })
                  : [
                      t('present.climbOf', { n: presentIdx + 1, total: orderedClimbs.length }),
                      climbNames.get(orderedClimbs[presentIdx]?.peakIdx)?.name,
                    ].filter(Boolean).join(' · ')}
            </span>
          )}
          {/* The route's three figures sit beside its name: the row under the header is the
              profile's. Narrow cards (StreetSide open) drop the name, then the riding time */}
          {!present && hasProfile && (
            <div
              data-testid="ride-header-stats"
              className="shrink-0 flex items-center gap-3.5 font-display font-semibold text-stat-sm tabular-nums text-text-main whitespace-nowrap"
            >
              {/* Each figure opens its target popover (lib/target-check) */}
              <TargetFigure
                kind="distance"
                variant="dock"
                reserveChip={anyTarget}
                shown={targetShown.distance}
                figure={`${t('elevation.distance')} ${distanceText} km`}
                title={t('elevation.distance')}
              >
                <span data-testid="route-distance">{distanceText}<span className="font-sans text-[11px] font-medium text-text-muted">{' '}km</span></span>
              </TargetFigure>
              {routeCheck === 'fresh'
                ? (
                  <TargetFigure
                    kind="gain"
                    variant="dock"
                    reserveChip={anyTarget}
                    icon={ArrowUp}
                    shown={targetShown.gain}
                    figure={gainFigure}
                    title={t('elevation.gain')}
                    extra={<>{gainWas !== null && <GainWas previous={gainWas} />}<GainInfo /></>}
                  >
                    <span data-testid="route-gain">{gainText}{gainData && <span className="font-sans text-[11px] font-medium text-text-muted">{' '}m</span>}</span>
                  </TargetFigure>
                )
                : <HeaderFigure title={t('elevation.gain')} icon={ArrowUp} value={<GainPending check={routeCheck} compact />} />}
              {riding.value && !landing && (
                <TargetFigure
                  kind="time"
                  variant="dock"
                  reserveChip={anyTarget}
                  icon={Clock}
                  shown={targetShown.time}
                  figure={`${t('rideCard.ridingTime')} ${riding.value}`}
                  title={`${t('rideCard.ridingTime')} · ${t('elevation.wholeRoute')} · ${riding.title}`}
                  extra={riding.marker}
                  className="hidden @3xl/card:inline-flex"
                >
                  {riding.value}
                </TargetFigure>
              )}
            </div>
          )}
          {isRouting && !(hasProfile && !present) && (
            <span role="status" className="shrink-0 inline-flex items-center gap-1 text-[12px] font-medium text-text-muted">
              <Loader2 size={13} className="animate-spin text-accent" /> {t('topBar.findingRoute')}
            </span>
          )}
        </div>
        {landing && !present ? (
          // A race landing: three actions at most, Fly the only accent, the FIT in the Export slot
          <>
            <RaceFlyButton variant="dock" />
            <RaceMineButton variant="dock" />
            <RaceFitButton variant="dock" />
            <button
              onClick={onToggleMinimize}
              title={minimized ? t('elevation.expand') : t('elevation.minimize')}
              aria-label={minimized ? t('elevation.expand') : t('elevation.minimize')}
              aria-expanded={!minimized}
              className="shrink-0 w-9 h-9 flex items-center justify-center rounded-control text-text-muted hover:text-text-main hover:bg-bg-sunken transition-colors"
            >
              {minimized ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
          </>
        ) : <>
        <DensitySwitch dock={!present} />
        {/* The departure popover holds the effort too: the chip is a shortcut for wide cards */}
        <span className={present ? 'contents' : 'hidden @6xl/card:contents'}>
          <DepartureStat variant="effort" />
        </span>
        <DepartureStat variant="departure" />
        {!present && <>
        <span className="w-px h-6 bg-border mx-0.5 shrink-0" aria-hidden="true" />
        <FlyButton variant="card" />
        {streetSideButton('w-9 h-9')}
        <button
          type="button"
          onClick={() => openExportShare({ section: 'links' })}
          aria-haspopup="dialog"
          title={t('exportShare.share')}
          aria-label={t('exportShare.share')}
          className="shrink-0 h-9 w-9 @6xl/card:w-auto @6xl/card:px-3 inline-flex items-center justify-center gap-1.5 rounded-control border border-border text-text-main text-[12.5px] font-semibold hover:border-accent/50 hover:text-accent transition-colors"
        >
          <Share2 size={15} />
          <span className="hidden @6xl/card:inline">{t('exportShare.share')}</span>
        </button>
        <ExportButton variant="card" />
        <button
          onClick={onToggleMinimize}
          title={minimized ? t('elevation.expand') : t('elevation.minimize')}
          aria-label={minimized ? t('elevation.expand') : t('elevation.minimize')}
          aria-expanded={!minimized}
          className="shrink-0 w-9 h-9 flex items-center justify-center rounded-control text-text-muted hover:text-text-main hover:bg-bg-sunken transition-colors"
        >
          {minimized ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
        </>}
        </>}
      </div>

      {/* Present mode: the big figures row over the profile, for a room to read */}
      {present && hasProfile && (
        <div className="shrink-0 flex flex-wrap items-start min-w-0 px-6 pt-4 pb-3 gap-x-10 gap-y-3">
          <div className="flex items-start gap-10">
            <Stat size="stat-xl" label={t('elevation.distance')} value={distanceText} unit="km" testId="route-distance" />
            {routeCheck === 'fresh'
              ? <Stat size="stat-xl" label={t('elevation.gain')} icon={ArrowUp} value={gainText} unit={gainData ? 'm' : undefined} testId="route-gain" extra={<GainInfo size={15} />} />
              : <Stat size="stat-xl" label={t('elevation.gain')} icon={ArrowUp} value={<GainPending check={routeCheck} />} />}
            {riding.value && <Stat size="stat-xl" label={t('rideCard.ridingTime')} icon={Clock} value={riding.value} title={riding.title} extra={riding.marker} />}
            <RefillStat {...refillProps} size="stat-xl" />
          </div>
          <div data-testid="ride-full-data" className={`${full ? 'flex' : 'hidden'} flex-wrap items-start border-l border-border self-stretch gap-x-8 gap-y-3 pl-10`}>
            {fullData('stat')}
          </div>
        </div>
      )}

      {present ? renderPlot(false) : (
        // The profile takes the whole body; the figures the header can't hold (water, and
        // Full data) are a column on its right that scrolls on its own. A narrow card
        // (StreetSide open) hides the density switch, so it reads as Summary there
        <div className={`${minimized ? 'hidden' : 'flex'} flex-1 min-h-0 min-w-0`}>
          {!minimized && renderPlot(false)}
          {hasProfile && (
            <aside
              data-testid="ride-figures"
              aria-label={t('rideCard.figures')}
              className={`${landing ? 'flex w-80' : !full && refill.status === 'none' ? 'hidden' : 'flex'} ${full && !landing ? '@3xl/card:w-72' : ''} shrink-0 flex-col items-start gap-3 border-l border-border px-4 pt-2.5 pb-3 overflow-y-auto overscroll-contain [scrollbar-width:thin]`}
            >
              {landing ? racePanel(landing, 'dock') : <RefillStat {...refillProps} size="stat" />}
              <div data-testid="ride-full-data" className={`${full ? 'hidden @3xl/card:flex' : 'hidden'} self-stretch flex-wrap content-start gap-x-5 gap-y-3 ${refill.status === 'none' ? '' : 'pt-3 border-t border-border'}`}>
                {fullData('stat-sm')}
              </div>
            </aside>
          )}
        </div>
      )}
    </div>
  )
}

/** The phone controls row's ⋯: the less-used actions, each a 44 px row */
function MoreMenu({ onShare, streetSide, onStreetSide, onFinishAtStart, onShowCheck, className = '' }: {
  onShare: () => void
  /** Route Check: open the card again for the checked file on the map; null when there is none */
  onShowCheck: (() => void) | null
  streetSide: boolean
  onStreetSide: () => void
  /** Close the loop (a real routed leg back to A); null when the plan can't */
  onFinishAtStart: (() => void) | null
  className?: string
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const item = 'w-full min-h-11 flex items-center gap-3 px-3 rounded-lg text-left text-[13.5px] font-medium text-text-main hover:bg-bg-main'
  return (
    <div ref={rootRef} className={`relative shrink-0 ${className}`}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('rideSheet.more')}
        title={t('rideSheet.more')}
        onClick={() => setOpen((v) => !v)}
        className={`w-11 h-11 flex items-center justify-center rounded-control border transition-colors ${
          open || streetSide ? 'bg-accent-soft text-accent border-accent' : 'border-border text-text-main'
        }`}
      >
        <MoreHorizontal size={18} />
      </button>
      {open && (
        <div role="menu" aria-label={t('rideSheet.more')} className="absolute right-0 top-full mt-1.5 z-40 min-w-52 p-1 rounded-card border border-border bg-bg-card shadow-2xl">
          {onShowCheck && (
            <button type="button" role="menuitem" data-testid="sheet-show-check" className={item} onClick={() => { setOpen(false); onShowCheck() }}>
              <ShieldCheck size={17} className="text-text-muted" /> {t('check.reopen')}
            </button>
          )}
          {onFinishAtStart && (
            <button type="button" role="menuitem" data-testid="sheet-finish-at-start" className={item} onClick={() => { setOpen(false); onFinishAtStart() }}>
              <Repeat size={17} className="text-text-muted" /> {t('loop.action')}
            </button>
          )}
          <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); onShare() }}>
            <Share2 size={17} className="text-text-muted" /> {t('exportShare.share')}
          </button>
          <button type="button" role="menuitemcheckbox" aria-checked={streetSide} className={item} onClick={() => { setOpen(false); onStreetSide() }}>
            <Eye size={17} className={streetSide ? 'text-accent' : 'text-text-muted'} />
            {streetSide ? t('elevation.streetSideOff') : t('elevation.streetSideOn')}
          </button>
        </div>
      )}
    </div>
  )
}

interface RideSheetProps {
  /** The plot for a detent: compact strip at half, a fixed-height profile at full */
  plot: (detent: Detent) => ReactNode
  /**
   * The climb strip's height (0 when closed): the half detent grows by it, so the profile
   * under the strip keeps its size. At full the strip adds to the fixed profile instead
   */
  stripHeight: number
  streetSide: boolean
  header: (detent: Detent, setDetent: (d: Detent) => void) => ReactNode
  peekLine: (setDetent: (d: Detent) => void) => ReactNode
  controls: ReactNode
  lists: Omit<React.ComponentProps<typeof RideTabPanel>, 'tab'>
  label: string
  onHeight?: (px: number) => void
  /** A race landing: its name row and actions make the peek taller, its panel is the first tab */
  race: { panel: ReactNode } | null
}

/** A race landing's peek: the name row (44), the figures (44), the actions row (52) */
const RACE_PEEK = SHEET_PEEK + 44 + 8

/**
 * The phone ride card: one sheet owns the stats, the profile and the lists. Peek: stats,
 * Export and the priority line. Half: controls and the profile. Full: the picked list
 */
function RideSheet({ plot, stripHeight, streetSide, header, peekLine, controls, lists, label, onHeight, race }: RideSheetProps) {
  // A new route opens at half: the profile is the answer to "what did I just draw". Not while
  // the plan is still being drawn (under 3 points, or a point added or dragged in the last
  // 10 s): the sheet stays at peek, so the route stays in view and the next tap lands on the
  // map. The rider can still open it; the next added or dragged point drops it back.
  // A plan restored from the device draft opens at peek too, until the rider opens it
  // A share link's flight (`&fly=`) can start before the sheet mounts: peek from the start
  const [detent, setDetent] = useState<Detent>(() => (planHoldsPeekNow() || useRouteStore.getState().isFlyoverActive ? 'peek' : 'half'))
  const toPeekOnEdit = useCallback(() => setDetent('peek'), [])
  usePlanEdit(toPeekOnEdit)
  useEffect(() => { if (detent !== 'peek') releaseRestoreHold() }, [detent])
  // A flyover starting: the sheet drops to peek, the map and the flight's bar take the screen
  useEffect(() => useRouteStore.subscribe((s, prev) => {
    if (s.isFlyoverActive && !prev.isFlyoverActive) setDetent('peek')
    // A share link's flight left ("Open in planner"): the profile, with its cursor at the km
    else if (!s.isFlyoverActive && prev.isFlyoverActive && prev.flyoverLink) setDetent('half')
  }), [])
  const [tab, setTab] = useState<RideTab>(race ? 'race' : 'climbs')
  const tabs: RideTab[] = [...(race ? ['race' as const] : []), 'climbs', 'refills', 'notes', ...(lists.legs.length > 1 ? ['days' as const] : [])]
  const activeTab = tabs.includes(tab) ? tab : 'climbs'

  // Picking something on the map side: bring the map back into view
  const toHalf = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => { fn(...a); setDetent('half') }
  const toPeek = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => { fn(...a); setDetent('peek') }

  return (
    <BottomSheet
      detent={detent}
      onDetentChange={setDetent}
      peekHeight={race ? RACE_PEEK : SHEET_PEEK}
      label={label}
      testId="elevation-profile"
      onHeightChange={onHeight}
      halfExtra={streetSide ? 0 : stripHeight}
      header={
        <>
          {header(detent, setDetent)}
          {peekLine(setDetent)}
        </>
      }
    >
      <SheetPeekContext value={() => setDetent('peek')}>
      <div className={`flex-1 min-h-0 flex flex-col ${detent === 'peek' ? 'invisible' : ''}`}>
        <div className="border-t border-border" />
        {controls}
        <div className={detent !== 'full' ? 'flex-1 min-h-0 flex' : streetSide ? 'h-[200px] shrink-0 flex' : 'shrink-0 flex'}>
          {streetSide ? <div className="flex-1 min-w-0 flex"><StreetSidePanel /></div> : plot(detent)}
        </div>
        <RideTabs tabs={tabs} active={detent === 'full' ? activeTab : null} onPick={(t) => { setTab(t); setDetent('full') }} />
        {detent === 'full' && activeTab === 'race' && race && (
          <div id="ride-tab-panel" role="tabpanel" aria-labelledby="ride-tab-race" className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3">
            {race.panel}
          </div>
        )}
        {detent === 'full' && activeTab !== 'race' && (
          <RideTabPanel
            {...lists}
            tab={activeTab}
            onClimb={toHalf(lists.onClimb)}
            onGap={toHalf(lists.onGap)}
            onDay={toHalf(lists.onDay)}
            onNote={toPeek(lists.onNote)}
            onStop={toPeek(lists.onStop)}
          />
        )}
      </div>
      </SheetPeekContext>
    </BottomSheet>
  )
}
