import { useEffect } from 'react'
import { sameWaypoints, useRouteStore } from '../store/route-store'
import { useRouteCheckStore } from '../store/route-check-store'
import { useCheckStore } from '../store/check-store'
import { RACE_HANDOFF_AT_BOOT } from '../lib/race-line-loader'
import {
  clearPlanDraft,
  draftFromState,
  isRiderPoi,
  readPlanDraft,
  stashPlanDraftForLogout,
  takeLogoutStash,
  writePlanDraft,
  type PlanDraft,
} from '../lib/plan-draft'
import i18n from '../i18n'
import { peekLoginResume } from '../lib/login-resume'
import { markPlanRestored, releaseRestoreHold } from './use-plan-peek'
import { clearLines, finishLogoutClear, getLine, putLine, routeLineKey, type SavedLine } from '../lib/route-line-cache'
import { tagRouteReason } from '../lib/route-reason'
import type { POI, RouteData } from '../types'

// Keeps the plan in the planner on this device (lib/plan-draft) and puts it back on the
// next load. The one mechanism for reloads, closed tabs and the Auth0 login round-trip.
//
// Rules:
// - Written 500 ms after the last planner change, only while the planner holds a plan
//   (waypoints) that isn't saved and unchanged. A saved plan clears the draft.
// - Opening a saved or shared route, or importing a file, never touches the draft: it
//   comes back on the next plain load.
// - Clear, "Start new" and removing the last point remove it at once.
// - Restored once per page load, only without ?r= / ?s= and with an empty planner.
// - The routed line and the last water search on it are kept too, in IndexedDB
//   (lib/route-line-cache), keyed by the plan they belong to. When the restored plan's key
//   matches, that line goes back on the map with no routing call, and the water results
//   with it. Otherwise (other points, profile or zones, or no IndexedDB) PlanPanel's
//   auto-routing recomputes the line: one request, X-Route-Reason "restore".
// - Logout removes it from the device (a shared computer must not hand the plan to the
//   next person). The page after the logout says so and offers "Keep it" once; the plan
//   waits in this tab's sessionStorage until then, so closing the tab drops it.

const WRITE_DELAY_MS = 500

let pendingWrite: ReturnType<typeof setTimeout> | null = null
let restoreChecked = false
/** Set at logout: no write may put the draft back while the page navigates away */
let loggingOut = false

function cancelPendingWrite() {
  if (pendingWrite !== null) clearTimeout(pendingWrite)
  pendingWrite = null
}

/** Write the draft now. Called before the Auth0 redirect so a debounced write isn't lost */
export function flushPlanDraft() {
  cancelPendingWrite()
  if (loggingOut) return
  const draft = draftFromState(useRouteStore.getState())
  if (draft) writePlanDraft(draft)
  else if (draft === null) clearPlanDraft()
}

/**
 * Called just before the Auth0 logout redirect: the latest plan is taken off the device
 * and parked in this tab for the "Keep it" offer on the next load
 */
export function logoutPlanDraft(flushCurrentPlan = true) {
  // Ride shares the planner origin but its route store does not hold the planner draft.
  if (flushCurrentPlan) flushPlanDraft()
  loggingOut = true
  stashPlanDraftForLogout()
  // The routed line goes too: it draws the same plan. "Keep it" routes it again
  forgetLines(true)
}

function flushPendingWrite() {
  if (pendingWrite !== null) flushPlanDraft()
  if (pendingLineWrite !== null) flushLine()
}

// ── the routed line ──────────────────────────────────────────────────────────

let pendingLineWrite: ReturnType<typeof setTimeout> | null = null
/** What the last stored line was made from, by identity: nothing changed = no rewrite */
let lastLine: { key: string; data: RouteData; pois: POI[]; selectedPois: POI[]; search: unknown } | null = null

function cancelLineWrite() {
  if (pendingLineWrite !== null) clearTimeout(pendingLineWrite)
  pendingLineWrite = null
}

function scheduleLineWrite() {
  cancelLineWrite()
  if (loggingOut) return
  pendingLineWrite = setTimeout(flushLine, WRITE_DELAY_MS)
}

/**
 * Store the line on screen when it is the planner's routed line for the current points
 * (PlanPanel's answer or a restored one), with the water search made on it. A file, a
 * saved route left unchanged, an undo that brought back an older profile: nothing
 */
function flushLine() {
  cancelLineWrite()
  if (loggingOut) return
  const s = useRouteStore.getState()
  const routed = useRouteCheckStore.getState().routed
  if (!routed || !s.routeData || routed.data !== s.routeData || s.routeData.elevationData !== s.elevationData) return
  if (s.plannerWaypoints.length < 2 || !sameWaypoints(s.routeFor, s.plannerWaypoints)) return
  if (s.savedRouteId !== null && !s.isRouteModified) return
  const search = s.poiSearch && s.poiSearch.routeCoords === s.routeCoords ? s.poiSearch : null
  if (lastLine && lastLine.key === routed.key && lastLine.data === routed.data && lastLine.pois === s.pois
    && lastLine.selectedPois === s.selectedPois && lastLine.search === search) return
  lastLine = { key: routed.key, data: routed.data, pois: s.pois, selectedPois: s.selectedPois, search }
  const d = routed.data
  const line: SavedLine = {
    key: routed.key,
    points: s.plannerWaypoints.length,
    route: {
      coordinates: d.coordinates,
      elevationData: d.elevationData,
      totalDistance: d.totalDistance,
      courseName: d.courseName,
      ...(d.autoName ? { autoName: true } : {}),
      roadStats: d.roadStats ?? null,
      roadClasses: d.roadClasses ?? null,
      surface: d.surface ?? null,
    },
    search: search ? {
      pois: s.pois.filter((p) => !isRiderPoi(p)),
      selectedIds: s.selectedPois.filter((p) => !isRiderPoi(p)).map((p) => p.id),
      categories: search.categories,
      ...(search.radius !== undefined ? { radius: search.radius } : {}),
      ...(search.staleFrom ? { staleFrom: search.staleFrom } : {}),
      ...(search.dataDate ? { dataDate: search.dataDate } : {}),
    } : null,
  }
  void putLine(line)
}

/** Forget every stored line (Start new, logout) */
function forgetLines(beforeUnload = false) {
  cancelLineWrite()
  lastLine = null
  void clearLines(beforeUnload)
}

/**
 * Put the saved line back for the restored plan, with no routing call, when nothing moved
 * meanwhile: same points (by identity), no line yet, no call out, same plan key. Late
 * (after PlanPanel's 1 s wait already routed): dropped, the routed line is on screen
 */
export function applySavedLine(waypoints: PlanDraft['waypoints'], line: SavedLine) {
  const s = useRouteStore.getState()
  if (s.plannerWaypoints !== waypoints || s.routeCoords.length > 0 || s.isRouting) return
  if (routeLineKey(waypoints, s.routingProfile, s.routingProvider, s.noGoZones) !== line.key) return
  const data: RouteData = { ...line.route, existingCoursePoints: [] }
  s.setRouteFromPlanner(data, waypoints)
  if (line.search) applySearch(line.search)
  // What is on screen now is what is stored: no rewrite of the same line
  const after = useRouteStore.getState()
  const search = after.poiSearch && after.poiSearch.routeCoords === after.routeCoords ? after.poiSearch : null
  lastLine = { key: line.key, data, pois: after.pois, selectedPois: after.selectedPois, search }
  // Marked as routed last: PlanPanel skips its call, and the writer finds nothing new to store
  useRouteCheckStore.getState().setRouted({ data, key: line.key })
}

function applySearch(saved: NonNullable<SavedLine['search']>) {
  // The water (and other) search made on this line: same answer, same coverage, so the
  // refill figures read "checked" and nothing searches again
  const { pois: riderPois, selectedPois: riderKept } = useRouteStore.getState()
  const ids = new Set(riderPois.map((p) => p.id))
  const pois = [...riderPois, ...saved.pois.filter((p) => !ids.has(p.id))]
  const keptSearched = new Set(saved.selectedIds)
  useRouteStore.getState().setPoiSearchResult(pois, saved.categories, saved.radius, {
    staleFrom: saved.staleFrom,
    dataDate: saved.dataDate,
  })
  useRouteStore.setState({ selectedPois: [...riderKept, ...pois.filter((p) => keptSearched.has(p.id) && !ids.has(p.id))] })
}

/** Longest wait for the device's answer before PlanPanel routes the restored plan anyway */
const LINE_LOOKUP_MAX_MS = 3000

/** The saved-line lookup of the restored plan, while it runs */
let lineLookup: { waypoints: PlanDraft['waypoints']; done: Promise<void> } | null = null

/**
 * The lookup still running for exactly this point list, or null. PlanPanel waits for it
 * before routing: on a slow device IndexedDB can take longer than its 1 s debounce
 */
export function pendingLineLookup(waypoints: readonly unknown[]): Promise<void> | null {
  return lineLookup && lineLookup.waypoints === waypoints ? lineLookup.done : null
}

/** Look the restored plan's line up on the device; PlanPanel routes if it isn't there in time */
function restoreLine(draft: PlanDraft) {
  const s = useRouteStore.getState()
  const key = routeLineKey(draft.waypoints, s.routingProfile, s.routingProvider, s.noGoZones)
  const found = getLine(key).then((line) => {
    if (line) applySavedLine(draft.waypoints, line)
  }).catch(() => {})
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, LINE_LOOKUP_MAX_MS))
  const lookup = { waypoints: draft.waypoints, done: Promise.race([found, timeout]) }
  lineLookup = lookup
  void lookup.done.then(() => {
    if (lineLookup === lookup) lineLookup = null
  })
}

function applyDraft(draft: PlanDraft) {
  const store = useRouteStore.getState()
  const kept = new Set(draft.selectedPoiIds)
  const departure = draft.departure ? new Date(draft.departure) : null
  useRouteStore.setState({
    routingProfile: draft.profile,
    routingProvider: draft.provider,
    // Clamped against the recomputed route by setRouteFromPlanner
    stages: draft.stages,
    pois: draft.pois,
    selectedPois: draft.pois.filter((p) => kept.has(p.id)),
    // A departure already gone would put every ETA in the past: back to the default
    departureTime: departure && departure.getTime() > Date.now() ? departure : null,
    savedRouteId: draft.savedRouteId,
    isRouteModified: draft.savedRouteId !== null,
  })
  // Phones: the sheet opens at peek, the route stays in view (hooks/use-plan-peek)
  markPlanRestored()
  // If the line has to be routed again, the call says why
  tagRouteReason(draft.waypoints, 'restore')
  // Sets the plan panel; its auto-routing effect waits 1 s, then recomputes the line unless
  // the saved line was put back meanwhile
  store.setPlannerWaypoints(draft.waypoints)
  restoreLine(draft)
  // Back from a login asked for by Save: Save reopens, which already means Continue. A
  // "Start new" under it would throw the plan away: no prompt
  if (peekLoginResume()) return
  // Continue is the likely choice (the plan is what they came back for): primary. Start new
  // is the neutral second choice, never magenta. Phones: a small chip at the top of the map,
  // not a banner over the route
  store.addToast(i18n.t('plan.draftRestored'), 'info', {
    label: i18n.t('plan.continueDraft'),
    onClick: () => {},
  }, {
    label: i18n.t('plan.startNew'),
    onClick: () => {
      releaseRestoreHold()
      useRouteStore.getState().clearRoute()
    },
  }, 'top')
}

/** Back from a logout that removed a plan: say so, and let the rider keep it after all */
function offerLogoutStash(draft: PlanDraft) {
  useRouteStore.getState().addToast(i18n.t('plan.draftRemovedOnLogout'), 'info', {
    label: i18n.t('plan.keepDraft'),
    onClick: () => {
      const { plannerWaypoints, routeCoords } = useRouteStore.getState()
      // The rider started something else meanwhile: that plan wins
      if (plannerWaypoints.length > 0 || routeCoords.length > 0) return
      writePlanDraft(draft)
      applyDraft(draft)
    },
  })
}

function restoreOnce() {
  if (restoreChecked) return
  restoreChecked = true
  finishLogoutClear()
  const stash = takeLogoutStash()
  const params = new URLSearchParams(window.location.search)
  // A shared route is loading: it wins, the draft stays for the next plain load
  if (params.has('r') || params.has('s')) return
  // A checked file is coming back after the login (Share the check): same rule
  if (useCheckStore.getState().resuming) return
  // A race page's button opened this tab: the race line wins (and no plan is routed under it)
  if (RACE_HANDOFF_AT_BOOT) return
  if (stash) {
    offerLogoutStash(stash)
    return
  }
  const { plannerWaypoints, routeCoords } = useRouteStore.getState()
  if (plannerWaypoints.length > 0 || routeCoords.length > 0) return
  const draft = readPlanDraft()
  if (draft) applyDraft(draft)
}

export function usePlanDraft() {
  useEffect(() => {
    restoreOnce()
    const unsubscribe = useRouteStore.subscribe((s, prev) => {
      const changed = s.plannerWaypoints !== prev.plannerWaypoints
        || s.routeCoords !== prev.routeCoords
        || s.routingProfile !== prev.routingProfile
        || s.routingProvider !== prev.routingProvider
        || s.stages !== prev.stages
        || s.pois !== prev.pois
        || s.selectedPois !== prev.selectedPois
        || s.departureTime !== prev.departureTime
        || s.savedRouteId !== prev.savedRouteId
        || s.isRouteModified !== prev.isRouteModified
      if (!changed) return
      cancelPendingWrite()
      // Emptied (Clear, Start new, last point removed): forget the plan right away
      const emptied = s.plannerWaypoints.length === 0 && s.routeCoords.length === 0
      if (emptied && (prev.plannerWaypoints.length > 0 || prev.routeCoords.length > 0)) {
        clearPlanDraft()
        forgetLines()
        return
      }
      pendingWrite = setTimeout(flushPlanDraft, WRITE_DELAY_MS)
      // A new search answer is stored at once (a reload right after it keeps it); the
      // rider ticking POIs in and out is batched
      if (s.poiSearch !== prev.poiSearch) flushLine()
      else if (s.selectedPois !== prev.selectedPois) scheduleLineWrite()
    })
    // PlanPanel marks its answer as routed right after it puts the line in: stored at once,
    // so a reload or the login redirect a moment later still finds it
    const unsubscribeRouted = useRouteCheckStore.subscribe((s, prev) => {
      if (s.routed !== prev.routed) flushLine()
    })
    // Closing the tab inside the debounce window still keeps the last edit
    window.addEventListener('pagehide', flushPendingWrite)
    return () => {
      unsubscribe()
      unsubscribeRouted()
      window.removeEventListener('pagehide', flushPendingWrite)
      flushPendingWrite()
    }
  }, [])
}
