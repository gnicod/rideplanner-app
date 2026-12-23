import { BUTTON_COMPACT, BUTTON_PRIMARY, SEGMENT_TRACK, TAB_TITLE } from '../ui/styles'
import { accountsEnabled } from '../../lib/access'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouteStore, selectRouteStats, sameWaypoints } from '../../store/route-store'
import { apiClient, ApiError } from '../../services/api-client'
import { savePoisWithFeedback } from '../../services/save-pois'
import { useAuth } from '../../hooks/use-auth'
import { WaypointItem } from './WaypointItem'
import { RaceLockRow } from './RaceLockRow'
import { SaveRouteDialog } from '../dialogs/SaveRouteDialog'
import { stagesToSave } from '../../lib/stages'
import { colSheetOwnsRouting } from '../../hooks/use-col-first'
import { useRouteQuality } from '../../hooks/use-route-quality'
import { useRouteCheckStore } from '../../store/route-check-store'
import { useCheckStore } from '../../store/check-store'
import { heightsToSave } from '../../lib/saved-route'
import { fetchPlanLine } from '../../lib/plan-line'
import { planLock } from '../../lib/race-mine'
import { mainRoadsMissingWords } from '../../lib/stage-facts'
import { surfaceSummaryText, useSurface, useSurfaceState } from '../../hooks/use-surface'
import { StagesSection } from './StagesSection'
import { StartOptions } from './StartOptions'
import { GeoSearch } from '../map/GeoSearch'
import { useStages } from '../../hooks/use-stages'
import { useSplitSuggest } from '../../hooks/use-split-suggest'
import { droppedSplitDays, equalTimeSplits, MIN_STAGE_M } from '../../lib/stages'
import { reverseRoute } from '../../lib/reverse-actions'
import { canCloseLoop } from '../../lib/close-loop'
import { closeLoop } from '../../lib/close-loop-actions'
import { routeLineKey } from '../../lib/route-line-cache'
import { pendingLineLookup } from '../../hooks/use-plan-draft'
import { autoRouteReason, type RouteReason } from '../../lib/route-reason'
import type { NoGoZone, PlannerWaypoint, RouteData, RoutingProfile, RoutingProvider } from '../../types'
import { AlertTriangle, Loader2, RefreshCw, Trash2, Plus, Save, Upload, Ruler, LogIn, ArrowUp, Car, Wind, Grip, Bike, Trees, Mountain, Signpost, Footprints, MoreHorizontal, CalendarDays, FileUp, ArrowDownUp, Repeat } from 'lucide-react'
import { useTranslation } from 'react-i18next'

/**
 * The line on screen is the one routed for exactly this plan (points, profile, provider,
 * zones): a restored line, or the answer to an earlier call. Routing it again would only
 * repeat that call. An undo that brought back an older profile is not it (elevationData)
 */
function lineFitsPlan(waypoints: PlannerWaypoint[], profile: RoutingProfile, provider: RoutingProvider, zones: NoGoZone[]): boolean {
  const s = useRouteStore.getState()
  const routed = useRouteCheckStore.getState().routed
  if (!routed || !s.routeData || routed.data !== s.routeData || s.routeData.elevationData !== s.elevationData) return false
  if (!sameWaypoints(s.routeFor, waypoints)) return false
  return routed.key === routeLineKey(waypoints, profile, provider, zones)
}

const PROFILES: { key: RoutingProfile; icon: React.ElementType }[] = [
  { key: 'road', icon: Bike },
  { key: 'gravel', icon: Trees },
  { key: 'mtb', icon: Mountain },
  { key: 'cycling', icon: Signpost },
  { key: 'foot', icon: Footprints },
]

/** Road, gravel, MTB, mixed, walk: one tap each, icon and word, the full name as title */
function ProfileControl({ value, onChange }: { value: RoutingProfile; onChange: (p: RoutingProfile) => void }) {
  const { t } = useTranslation()
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = (i + step + PROFILES.length) % PROFILES.length
    onChange(PROFILES[next].key)
    refs.current[next]?.focus()
  }
  return (
    <div role="radiogroup" aria-label={t('plan.profileLabel')} data-testid="profile-control" className={SEGMENT_TRACK + ' grid grid-cols-5'}>
      {PROFILES.map(({ key, icon: Icon }, i) => {
        const on = value === key
        return (
          <button
            key={key}
            ref={(el) => { refs.current[i] = el }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            title={t(`plan.profiles.${key}`)}
            onClick={() => onChange(key)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={`min-h-12 flex flex-col items-center justify-center gap-1 rounded-lg px-0.5 transition-colors ${
              on ? 'bg-bg-card text-accent shadow-sm ring-1 ring-border' : 'text-text-muted hover:text-text-main'
            }`}
          >
            <Icon size={17} strokeWidth={on ? 2.1 : 1.75} className={on ? 'text-accent' : ''} />
            <span className={`text-[11.5px] leading-none truncate max-w-full ${on ? 'font-semibold' : 'font-medium'}`}>{t(`plan.profileShort.${key}`)}</span>
          </button>
        )
      })}
    </div>
  )
}

/** The course list's ⋯: less-used route actions, each a 44 px row */
function RouteActions({ onRecalculate, canRecalculate, isRouting, onSplit, onReverse }: {
  onRecalculate: () => void
  canRecalculate: boolean
  isRouting: boolean
  onSplit: (() => void) | null
  /** Same points the other way, routed again (never the line flipped) */
  onReverse: (() => void) | null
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
  if (!canRecalculate && !onSplit) return null
  const item = 'w-full min-h-11 flex items-center gap-2.5 px-3 rounded-lg text-left text-[13px] font-medium text-text-main hover:bg-bg-main disabled:opacity-60'
  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        data-testid="route-actions"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('plan.routeActions')}
        title={t('plan.routeActions')}
        onClick={() => setOpen((v) => !v)}
        className="w-11 h-11 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-text-muted hover:text-text-main hover:bg-bg-main transition-colors"
      >
        <MoreHorizontal size={16} />
      </button>
      {open && (
        <div role="menu" aria-label={t('plan.routeActions')} className="absolute right-0 top-full mt-1 z-40 min-w-52 p-1 rounded-card border border-border bg-bg-card shadow-2xl">
          {canRecalculate && (
            <button type="button" role="menuitem" className={item} disabled={isRouting} onClick={() => { setOpen(false); onRecalculate() }}>
              <RefreshCw size={15} className={`text-text-muted ${isRouting ? 'animate-spin' : ''}`} /> {t('plan.recalculate')}
            </button>
          )}
          {onReverse && (
            <button type="button" role="menuitem" data-testid="route-reverse" className={item} disabled={isRouting} onClick={() => { setOpen(false); onReverse() }}>
              <ArrowDownUp size={15} className="text-text-muted" /> {t('reverse.action')}
            </button>
          )}
          {onSplit && (
            <button type="button" role="menuitem" data-testid="stages-split" className={item} onClick={() => { setOpen(false); onSplit() }}>
              <CalendarDays size={15} className="text-text-muted" /> {t('stages.split')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function PlanPanel() {
  const plannerWaypoints = useRouteStore((s) => s.plannerWaypoints)
  const routingProvider = useRouteStore((s) => s.routingProvider)
  const routingProfile = useRouteStore((s) => s.routingProfile)
  const routeCoords = useRouteStore((s) => s.routeCoords)
  const elevationData = useRouteStore((s) => s.elevationData)
  const savedRouteId = useRouteStore((s) => s.savedRouteId)
  const selectedPois = useRouteStore((s) => s.selectedPois)
  const isRouteModified = useRouteStore((s) => s.isRouteModified)
  const removeWaypoint = useRouteStore((s) => s.removeWaypoint)
  const reorderWaypoints = useRouteStore((s) => s.reorderWaypoints)
  const insertWaypoint = useRouteStore((s) => s.insertWaypoint)
  const addToast = useRouteStore((s) => s.addToast)
  const clearRoute = useRouteStore((s) => s.clearRoute)
  const setRoutingProfile = useRouteStore((s) => s.setRoutingProfile)
  const setRouteFromPlanner = useRouteStore((s) => s.setRouteFromPlanner)
  const setRouting = useRouteStore((s) => s.setRouting)
  const isRouting = useRouteStore((s) => s.isRouting)
  const routeStats = useRouteStore(selectRouteStats)
  const setIsRouteModified = useRouteStore((s) => s.setIsRouteModified)
  const setSavedRouteId = useRouteStore((s) => s.setSavedRouteId)
  const setUserRoutes = useRouteStore((s) => s.setUserRoutes)
  const userRoutes = useRouteStore((s) => s.userRoutes)
  const noGoZones = useRouteStore((s) => s.noGoZones)
  const { mainRoads, mainRoadsMissing, crosswindKm, routeCheck, retryRoute } = useRouteQuality()
  const surface = useSurface()
  // Under 20% tagged: no shares, but the footer says so rather than dropping the stat
  const surfaceUntagged = useSurfaceState() === 'untagged'
  const stagesInfo = useStages()
  const splitSuggest = useSplitSuggest(stagesInfo.totalM)
  const setStages = useRouteStore((s) => s.setStages)

  const { isAuthenticated, isLoading: isAuthLoading, loginTo, login } = useAuth()
  const { t, i18n } = useTranslation()

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null)
  const [showSaveDialog, setShowSaveDialog] = useState(false)
  const [isUpdating, setIsUpdating] = useState(false)

  const handleUpdateRoute = async () => {
    if (!savedRouteId || !routeCoords.length) return
    setIsUpdating(true)
    try {
      const coordinates: [number, number, number][] = routeCoords.map((coord, i) => {
        const elev = elevationData[i]?.elevation || 0
        return [coord[0], coord[1], elev]
      })
      const totalDistance = elevationData[elevationData.length - 1]?.distance || 0
      const stages = stagesToSave(useRouteStore.getState().stages, totalDistance)
      // The line on screen decides: a file's own line keeps its heights source (and check), an edited one clears them
      const heights = heightsToSave(useRouteStore.getState(), useCheckStore.getState().session)
      await apiClient.updateRoute(savedRouteId, { coordinates, elevationData, totalDistance, provider: routingProvider, profile: routingProfile, stages, ...heights })
      setIsRouteModified(false)
      savePoisWithFeedback(savedRouteId, selectedPois)
      setUserRoutes(userRoutes.map((r) =>
        r.id === savedRouteId
          ? { ...r, totalDistance, provider: routingProvider, profile: routingProfile, updatedAt: new Date().toISOString() }
          : r,
      ))
      addToast(t('plan.routeUpdated'), 'success')
    } catch (err) {
      if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
        // Not the rider's route: unlink it so the Save button offers a copy instead
        setSavedRouteId(null)
        addToast(t('plan.notOwner'), 'info')
      } else {
        addToast(t('routes.loadError'), 'error')
      }
    } finally {
      setIsUpdating(false)
    }
  }

  const handleDragStart = (index: number) => setDragIndex(index)
  const handleDragOver = (e: React.DragEvent, index: number) => { e.preventDefault(); setDragOverIndex(index) }
  const handleDrop = (index: number) => {
    if (dragIndex !== null && dragIndex !== index) reorderWaypoints(dragIndex, index)
    setDragIndex(null); setDragOverIndex(null)
  }

  const handleInsertBetween = (afterIndex: number) => {
    const a = plannerWaypoints[afterIndex]
    const b = plannerWaypoints[afterIndex + 1]
    insertWaypoint(afterIndex + 1, { id: Date.now().toString(), lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 })
    addToast(t('plan.waypointAdded'), 'info')
  }

  // Only the latest request may write its result. A late response is dropped when a newer
  // request started, the waypoints changed, or another route was loaded meanwhile
  const requestIdRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  useEffect(() => () => abortRef.current?.abort(), [])

  const calculateRoute = useCallback(async (isAuto = false, why?: RouteReason) => {
    // A rider's version whose start was removed is the race slice alone: no call, still a line
    if (plannerWaypoints.length < 2 && !planLock(plannerWaypoints)) return
    // Wait for Auth0 so a logged-in rider is not counted against the anonymous limit
    if (isAuthLoading) return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    const requestId = ++requestIdRef.current
    const { plannerWaypoints: startWaypoints, routeData: startRouteData } = useRouteStore.getState()
    const lineKey = routeLineKey(plannerWaypoints, routingProfile, routingProvider, noGoZones)
    const reason = why ?? autoRouteReason(plannerWaypoints)
    const isStale = () => {
      const s = useRouteStore.getState()
      return requestId !== requestIdRef.current || s.plannerWaypoints !== startWaypoints || s.routeData !== startRouteData
    }
    setRouting(true)
    try {
      const sessionNoGoZones = noGoZones.filter((z) => z.sessionOnly).map((z) => ({ coordinates: z.geometry.coordinates[0] as [number, number][] }))
      // A rider's version of a race keeps its name and its race slice (lib/plan-line): only the
      // points up to the join are routed, whatever the edit
      const current = useRouteStore.getState().routeData
      const data: RouteData = await fetchPlanLine(plannerWaypoints, {
        provider: routingProvider,
        profile: routingProfile,
        sessionNoGoZones: sessionNoGoZones.length > 0 ? sessionNoGoZones : undefined,
        signal: controller.signal,
        reason,
        keepName: planLock(plannerWaypoints) && current?.raceFinale ? current.courseName : null,
      })
      if (isStale()) return
      useRouteCheckStore.getState().setFailedFor(null)
      const stagesBefore = useRouteStore.getState().stages
      setRouteFromPlanner(data, startWaypoints)
      // This line is the answer for this plan: the next automatic run skips it, and the
      // draft keeps it on the device so a reload doesn't ask again (hooks/use-plan-draft)
      useRouteCheckStore.getState().setRouted({ data, key: lineKey })
      // A day end past the new finish is dropped by the store: say so rather than let it vanish
      const dropped = droppedSplitDays(stagesBefore, useRouteStore.getState().stages)
      if (dropped.length > 0) {
        const days = new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(dropped.map(String))
        addToast(t('stages.splitRemoved', { count: dropped.length, days }), 'info')
      }
      if (!isAuto) addToast(t('plan.routeCreated'), 'success')
    } catch (err) {
      if (controller.signal.aborted || isStale()) return
      // The figures that depend on the line say so and offer Retry, rather than keep the old values
      useRouteCheckStore.getState().setFailedFor(startWaypoints)
      // The col sheet says it itself ("Route unavailable" + Retry) for its "Ride it and back"
      if (colSheetOwnsRouting(startWaypoints)) return
      if (err instanceof ApiError && err.status === 429) addToast(t('plan.tooManyRequests'), 'info')
      // Plain words and a Retry, never the server's "API Error: 502 - {…}"
      else addToast(t('plan.routeUnavailable'), 'error', { label: t('plan.routeRetry'), onClick: () => useRouteCheckStore.getState().retry() })
    } finally {
      // A superseded request must not clear the spinner of the one that replaced it
      if (requestId === requestIdRef.current) {
        abortRef.current = null
        setRouting(false)
      }
    }
  }, [plannerWaypoints, routingProvider, routingProfile, noGoZones, setRouteFromPlanner, setRouting, addToast, isAuthLoading, t, i18n])

  // Retry from a figure (main roads, D+, refills) after a failed routing call
  const retryTick = useRouteCheckStore((s) => s.retryTick)
  const calculateRef = useRef(calculateRoute)
  useEffect(() => { calculateRef.current = calculateRoute }, [calculateRoute])
  useEffect(() => { if (retryTick > 0) void calculateRef.current(true, 'reload') }, [retryTick])

  const plannerWaypointsRef = useRef(plannerWaypoints)
  useEffect(() => { plannerWaypointsRef.current = plannerWaypoints }, [plannerWaypoints])

  const prevWaypointCount = useRef(0)
  useEffect(() => {
    if (plannerWaypoints.length > prevWaypointCount.current) window.history.pushState({ planWaypointCount: plannerWaypoints.length }, '')
    prevWaypointCount.current = plannerWaypoints.length
  }, [plannerWaypoints.length])

  useEffect(() => {
    // Back undoes the last point only when it leaves a point's own history entry: the entry
    // it lands on says how many points it had. Closing the roadbook (its own entry) lands on
    // the entry of the current count and keeps every point
    const handlePopState = (e: PopStateEvent) => {
      const count = plannerWaypointsRef.current.length
      const target = typeof e.state?.planWaypointCount === 'number' ? e.state.planWaypointCount : 0
      if (count > target) removeWaypoint(count - 1)
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [removeWaypoint])

  // A removal needs a new route unless the line on screen is already the one for the points
  // that remain: removeWaypoint kept it (the removed point was never routed) or brought it
  // back from history. Every line knows the waypoints it was routed for (routeFor), so this
  // holds even with a request in flight (that one is dropped as stale).
  // The listener runs inside set(), so it sees the new state before the effect below runs
  const removalNeedsRecalcRef = useRef(false)
  useEffect(() => useRouteStore.subscribe((s, prev) => {
    if (s.plannerWaypoints.length >= prev.plannerWaypoints.length) return
    if (!sameWaypoints(s.routeFor, s.plannerWaypoints)) removalNeedsRecalcRef.current = true
    // The line is right already: a request still out is for points that are gone
    else abortRef.current?.abort()
  }), [])

  const prevCalcWaypointCount = useRef(plannerWaypoints.length)
  const prevCalcWaypoints = useRef(plannerWaypoints)
  useEffect(() => {
    const prev = prevCalcWaypointCount.current
    prevCalcWaypointCount.current = plannerWaypoints.length
    const waypointsChanged = prevCalcWaypoints.current !== plannerWaypoints
    prevCalcWaypoints.current = plannerWaypoints
    const removalNeedsRecalc = removalNeedsRecalcRef.current
    removalNeedsRecalcRef.current = false
    if (plannerWaypoints.length < 2 && !planLock(plannerWaypoints)) return
    if (plannerWaypoints.length < prev && !removalNeedsRecalc) return
    // A col detour's Apply put its routed line in with these very vias (setRouteFromPlanner
    // for this list, then the list): the line on screen is routed already, no second call
    const s = useRouteStore.getState()
    if (waypointsChanged && s.routeFor === plannerWaypoints && s.routeData?.elevationData === s.elevationData) return
    // The line on screen was routed for this very plan (a restored draft's saved line, or
    // this effect running again because auth finished loading): no repeat call
    if (lineFitsPlan(plannerWaypoints, routingProfile, routingProvider, noGoZones)) return
    if (timerRef.current) clearTimeout(timerRef.current)
    let cancelled = false
    const routeUnlessFits = () => {
      if (cancelled || lineFitsPlan(plannerWaypoints, routingProfile, routingProvider, noGoZones)) return
      calculateRoute(true)
    }
    timerRef.current = setTimeout(() => {
      // A restored plan: the device may still be looking its saved line up (IndexedDB is
      // async, and slow on a busy phone). Route only if it doesn't come back
      const lookup = pendingLineLookup(plannerWaypoints)
      if (lookup) void lookup.then(routeUnlessFits)
      else routeUnlessFits()
    }, 1000)
    return () => {
      cancelled = true
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [plannerWaypoints, routingProvider, routingProfile, noGoZones, calculateRoute])

  const isEmpty = plannerWaypoints.length === 0 && routeCoords.length === 0
  // Long enough to be a multi-day ride (the rider's threshold, not dismissed for this route),
  // or already split: the Days section. Otherwise "Split into days" is in ⋯
  const canSplit = routeCoords.length > 0 && stagesInfo.totalM >= 2 * MIN_STAGE_M
  const showStages = stagesInfo.splits.length > 0 || splitSuggest.section
  const offerSplitInMenu = canSplit && !showStages
  const splitInTwo = () => setStages(equalTimeSplits(2, stagesInfo.totalM, stagesInfo.secondsAt, []))

  return (
    <div className="flex flex-col h-full overflow-hidden bg-bg-main">
      <div className="shrink-0 px-4 pt-4 pb-3">
        <h2 className={TAB_TITLE + ' mb-3'}>{t('plan.title')}</h2>
        <ProfileControl value={routingProfile} onChange={setRoutingProfile} />
        {!isAuthenticated && (
          <div className="mt-3 flex items-start gap-2 text-[13px] leading-snug">
            <AlertTriangle size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-warning" />
            <p>
              {t('plan.manualNotice')}
              {accountsEnabled && <button type="button" className="ml-1 text-accent underline" onClick={login}>{t('plan.routingLogin')}</button>}
            </p>
          </div>
        )}
      </div>

      {/* Waypoints */}
      <div className="flex-1 overflow-y-auto custom-scrollbar px-4 pb-3 space-y-1.5 group/list" onDragOver={(e) => e.preventDefault()}>
        {isEmpty ? (
          <StartOptions variant="panel" />
        ) : (
          <>
          {/* The start stays as a chip in the search; the next pick is the finish or a via */}
          {plannerWaypoints.length > 0 && <div className="px-1 pt-1 pb-1.5"><GeoSearch /></div>}
          <div className="flex items-center justify-between px-1 py-1">
            <div className="flex items-center gap-2">
              <span className="text-label font-medium text-text-muted">{t('plan.course')}</span>
              {plannerWaypoints.length > 0 && (
                <span className="font-display text-[14px] font-semibold tabular-nums text-text-muted">
                  {t('plan.stopCount', { count: plannerWaypoints.length })}
                </span>
              )}
            </div>
            <div className="flex items-center gap-0.5">
              <button
                className="h-11 sm:h-8 px-2.5 rounded-lg text-[12px] font-semibold text-text-muted hover:text-danger hover:bg-danger/10 transition-colors flex items-center gap-1.5"
                onClick={clearRoute}
              >
                <Trash2 size={13} />
                {t('plan.clear')}
              </button>
              <RouteActions
                canRecalculate={plannerWaypoints.length >= 2}
                isRouting={isRouting}
                onRecalculate={() => calculateRoute(false, 'reload')}
                onSplit={offerSplitInMenu ? splitInTwo : null}
                // A rider's version of a race runs one way: the race's (its slice is never routed)
                onReverse={plannerWaypoints.length >= 2 && !planLock(plannerWaypoints) ? reverseRoute : null}
              />
            </div>
          </div>
          </>
        )}

        {plannerWaypoints.map((wp, i) => (
          <div key={wp.id}>
            {wp.locked ? <RaceLockRow lock={wp.locked} onRemove={() => removeWaypoint(i)} /> : <WaypointItem
              waypoint={wp}
              index={i}
              // A race slice's row ends the list: the race's finish is B, the points before it vias
              count={plannerWaypoints.length + (planLock(plannerWaypoints) ? 1 : 0)}
              onRemove={() => removeWaypoint(i)}
              onDragStart={handleDragStart}
              onDragOver={handleDragOver}
              onDrop={handleDrop}
              isDragOver={dragOverIndex === i}
            />}
            {i < plannerWaypoints.length - 1 && (
              // Always visible (phones have no hover). The hit area is 44px on phones and
              // overlaps the rows' padding, so the list does not grow
              <div className="flex justify-center -my-3 sm:-my-2 relative z-10 pointer-events-none">
                <button
                  onClick={() => handleInsertBetween(i)}
                  className="group/insert pointer-events-auto w-11 h-11 sm:w-8 sm:h-8 flex items-center justify-center focus-visible:outline-none"
                  title={t('plan.addWaypointBetween')}
                  aria-label={t('plan.addWaypointBetween')}
                >
                  <span className="w-6 h-6 sm:w-5 sm:h-5 rounded-full bg-bg-card border border-border text-text-muted group-hover/insert:text-accent group-hover/insert:border-accent/50 group-hover/insert:bg-accent/10 group-focus-visible/insert:ring-2 group-focus-visible/insert:ring-accent/50 flex items-center justify-center transition-colors">
                    <Plus size={11} />
                  </span>
                </button>
              </div>
            )}
          </div>
        ))}

        {canCloseLoop(plannerWaypoints) && (
          // Close the loop: one more point on A, routed like any other leg (never a copy)
          <button
            type="button"
            data-testid="plan-finish-at-start"
            onClick={() => closeLoop()}
            className="w-full min-h-11 mt-1 flex items-center gap-3 px-3 py-2 rounded-control border border-dashed border-border text-left hover:border-accent/50 hover:bg-accent/5 transition-colors"
          >
            <Repeat size={16} className="text-accent shrink-0" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold text-text-main">{t('loop.action')}</span>
              <span className="block text-[12px] text-text-muted">{t('loop.hint')}</span>
            </span>
          </button>
        )}

        {plannerWaypoints.length === 0 && routeCoords.length > 0 && (
          // An imported or opened route has a line but no points to edit
          <div className="flex items-start gap-3 px-3 py-3 rounded-control border border-dashed border-border text-left">
            <FileUp size={17} className="text-text-muted shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-[13px] font-semibold text-text-main">{t('plan.importedTitle')}</p>
              <p className="text-[12px] text-text-muted mt-0.5 leading-relaxed">{t('plan.importedHint')}</p>
            </div>
          </div>
        )}

        {routeCoords.length > 0 && showStages && <StagesSection />}
      </div>

      {/* Footer */}
      <div className="px-3 py-3 border-t border-border bg-bg-card shrink-0 empty:hidden">
        {routeStats.distance > 0 && (
          <div className="flex items-center gap-2 mb-2.5 px-1">
            <Ruler size={11} className="text-accent" />
            <span className="text-label font-medium text-text-muted">{t('plan.distance')}</span>
            <span data-testid="plan-route-stats" className="ml-auto flex items-center gap-3 font-mono-data text-[13px] font-semibold text-text-main">
              <span className="whitespace-nowrap">{(routeStats.distance / 1000).toFixed(1)} km</span>
              {/* D+ of the line on screen only when it is the line for these vias */}
              {routeCheck === 'fresh' && routeStats.gain > 0 && (
                <span className="flex items-center gap-0.5 whitespace-nowrap"><ArrowUp size={11} className="text-accent" />{routeStats.gain} m</span>
              )}
              {routeCheck === 'checking' && (
                <span data-testid="plan-gain-checking" role="status" className="flex items-center gap-1 font-sans text-[11px] font-medium text-text-muted">
                  <ArrowUp size={11} className="text-accent" /><Loader2 size={11} className="animate-spin text-accent" />{t('routeStats.checking')}
                </span>
              )}
            </span>
          </div>
        )}

        {routeStats.distance > 0 && (mainRoads || mainRoadsMissing || routeCheck !== 'fresh' || crosswindKm !== null || surface || surfaceUntagged) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 -mt-1 mb-2.5 px-1 text-[11px] text-text-muted">
            {mainRoads && (
              <span data-testid="plan-main-roads" title={t('routeStats.mainRoadsTitle')} className="flex items-center gap-1">
                <Car size={11} />
                {t('routeStats.mainRoads')}
                <b className="font-mono-data font-semibold text-text-main">{t('routeStats.mainRoadsValue', mainRoads)}</b>
              </span>
            )}
            {!mainRoads && mainRoadsMissing && mainRoadsMissing !== 'routing' && mainRoadsMissing !== 'failed' && (
              // Why the figure is missing, rather than a stat that silently comes and goes:
              // "Main roads: not measured (OSRM profile)", the sheet's words
              <span data-testid="plan-main-roads-missing" title={t(`routeStats.mainRoadsHint.${mainRoadsMissing}`)} className="flex items-center gap-1 text-text-muted/80">
                <Car size={11} />
                {`${t('roadbook.facts.label', { label: t('routeStats.mainRoads') })} ${mainRoadsMissingWords(t, mainRoadsMissing, routingProfile).join(' ')}`}
              </span>
            )}
            {routeCheck === 'checking' && routingProvider === 'brouter' && (
              <span data-testid="plan-main-roads-checking" role="status" className="flex items-center gap-1">
                <Car size={11} />
                {t('routeStats.mainRoads')}
                <Loader2 size={11} className="animate-spin text-accent" />
                {t('routeStats.checking')}
              </span>
            )}
            {routeCheck === 'failed' && (
              // The new line couldn't be routed: say so once, with the one tap that fixes it
              <span data-testid="plan-route-failed" title={t('routeStats.routeFailedTitle')} className="flex items-center gap-1 text-text-main">
                <AlertTriangle size={11} className="text-danger" />
                {t('routeStats.routeFailed')}
                <button type="button" onClick={retryRoute} className="min-h-8 px-1.5 -my-1.5 font-semibold text-accent hover:underline">
                  {t('routeStats.retry')}
                </button>
              </span>
            )}
            {crosswindKm !== null && (
              <span data-testid="plan-crosswind" title={t('routeStats.crosswindTitle')} className="flex items-center gap-1">
                <Wind size={11} className="text-info" />
                {t('routeStats.crosswind')}
                <b className="font-mono-data font-semibold text-text-main">{t('routeStats.crosswindValue', { km: crosswindKm })}</b>
              </span>
            )}
            {surface && (
              <span data-testid="plan-surface" title={t('surface.hint')} className="flex items-center gap-1">
                <Grip size={11} />
                {t('surface.title')}
                <b className="font-semibold text-text-main">{surfaceSummaryText(t, surface.segments)}</b>
              </span>
            )}
            {!surface && surfaceUntagged && (
              <span data-testid="plan-surface" title={t('surface.hint')} className="flex items-center gap-1 text-text-muted/80">
                <Grip size={11} />
                {t('surface.mostlyUntagged')}
              </span>
            )}
          </div>
        )}

        {routeCoords.length === 0 && plannerWaypoints.length >= 2 && isRouting && (
          <p className="flex items-center justify-center gap-2 min-h-10 text-[12px] font-medium text-text-muted" role="status">
            <RefreshCw size={12} className="animate-spin text-accent" />
            {t('topBar.findingRoute')}
          </p>
        )}

        {isAuthenticated && routeCoords.length > 0 && savedRouteId && isRouteModified && (
          <div className="flex gap-2 mt-2">
            <button
              className={BUTTON_PRIMARY + ' flex-1'}
              onClick={handleUpdateRoute}
              disabled={isUpdating}
            >
              <Upload size={14} />
              {isUpdating ? t('plan.updating') : t('plan.update')}
            </button>
            <button
              className={BUTTON_COMPACT + ' flex-1 py-2'}
              onClick={() => setShowSaveDialog(true)}
            >
              <Save size={14} />
              {t('plan.saveAsNew')}
            </button>
          </div>
        )}

        {isAuthenticated && routeCoords.length > 0 && !savedRouteId && (
          <button
            className={BUTTON_PRIMARY + ' w-full mt-2'}
            onClick={() => setShowSaveDialog(true)}
          >
            <Save size={14} />
            {t('plan.saveRoute')}
          </button>
        )}

        {accountsEnabled && !isAuthenticated && !isAuthLoading && routeCoords.length > 0 && (
          <button
            className={BUTTON_COMPACT + ' mt-2 w-full py-2'}
            onClick={() => loginTo('save')}
          >
            <LogIn size={14} />
            {t('auth.loginToSave')}
          </button>
        )}

        {isAuthenticated && routeCoords.length > 0 && savedRouteId && !isRouteModified && (
          <button
            className="w-full mt-2 min-h-11 sm:min-h-10 py-2 px-3 bg-bg-main text-text-muted border border-border rounded-lg text-[12.5px] font-semibold flex items-center justify-center gap-1.5 opacity-50 cursor-default"
            disabled
          >
            <Save size={14} />
            {t('plan.saved')}
          </button>
        )}
      </div>

      {showSaveDialog && <SaveRouteDialog onClose={() => setShowSaveDialog(false)} />}
    </div>
  )
}
