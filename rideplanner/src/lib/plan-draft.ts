import type { PlannerWaypoint, POI, RoutingProfile, RoutingProvider, StageSplit } from '../types'
import { POI_CATEGORIES } from '../config/constants'

// The plan being built in the planner, kept on this device so a reload, a closed tab or
// the Auth0 login round-trip doesn't lose it. Only what the rider made is stored: the
// route line and its profile are recomputed by one routing call on restore (a long
// route's profile is ~1 MB of JSON, rewritten on every edit, against a ~5 MB quota).

export const PLAN_DRAFT_KEY = 'rideplanner:draft:v1'
/**
 * Logout moves the draft here: this tab's sessionStorage, read once on the page load that
 * follows, then gone. Closing the tab or the browser drops it, so the next person on a
 * shared computer doesn't get the previous rider's plan
 */
export const LOGOUT_STASH_KEY = 'rideplanner:draft:logout'

const PROFILES: readonly RoutingProfile[] = ['cycling', 'road', 'gravel', 'mtb', 'foot']
const PROVIDERS: readonly RoutingProvider[] = ['brouter', 'osrm', 'valhalla']

export interface PlanDraft {
  v: 1
  savedAt: number
  waypoints: PlannerWaypoint[]
  profile: RoutingProfile
  provider: RoutingProvider
  stages: StageSplit[]
  /** The rider's own points (route notes, custom POIs), not search results */
  pois: POI[]
  /** Which of those are in the export */
  selectedPoiIds: string[]
  /** ISO departure picked in the wind dialog, null = the default next 08:00 */
  departure: string | null
  /** A saved route edited since its last save: Update still targets it */
  savedRouteId: string | null
}

/** Planner state the draft is built from (a slice of the store) */
export interface PlanDraftSource {
  plannerWaypoints: PlannerWaypoint[]
  routingProfile: RoutingProfile
  routingProvider: RoutingProvider
  stages: StageSplit[]
  pois: POI[]
  selectedPois: POI[]
  departureTime: Date | null
  savedRouteId: string | null
  isRouteModified: boolean
}

/** Route notes and custom POIs share the `custom-` id prefix (store addRouteNote/addCustomPoi) */
export function isRiderPoi(poi: POI): boolean {
  return poi.id.startsWith('custom-')
}

/**
 * What the draft should become for this planner state:
 * - a draft to store while there is a plan in the planner that isn't safely saved
 * - null when the planner's plan is saved and unchanged (the account has it)
 * - undefined when the planner holds no plan (an opened or imported route, or nothing):
 *   the stored draft is left alone, opening a route never overwrites it
 */
export function draftFromState(s: PlanDraftSource): PlanDraft | null | undefined {
  if (s.plannerWaypoints.length === 0) return undefined
  if (s.savedRouteId !== null && !s.isRouteModified) return null
  const pois = s.pois.filter(isRiderPoi)
  const kept = new Set(pois.map((p) => p.id))
  return {
    v: 1,
    savedAt: Date.now(),
    // A race lock (RL2) is kept as its reference: the slice is read from the bundled line again
    waypoints: s.plannerWaypoints.map(({ id, lat, lng, col, locked }) => ({ id, lat, lng, ...(col ? { col } : {}), ...(locked ? { locked } : {}) })),
    profile: s.routingProfile,
    provider: s.routingProvider,
    stages: s.stages,
    pois,
    selectedPoiIds: s.selectedPois.filter((p) => kept.has(p.id)).map((p) => p.id),
    departure: s.departureTime ? s.departureTime.toISOString() : null,
    savedRouteId: s.savedRouteId,
  }
}

export function writePlanDraft(draft: PlanDraft) {
  try {
    localStorage.setItem(PLAN_DRAFT_KEY, JSON.stringify(draft))
  } catch {
    // Private mode or storage full: the plan just won't survive a reload
  }
}

export function clearPlanDraft() {
  try {
    localStorage.removeItem(PLAN_DRAFT_KEY)
  } catch {
    // Storage blocked: nothing was stored either
  }
}

/** The stored draft, or null when missing, unreadable or from another version */
export function readPlanDraft(): PlanDraft | null {
  try {
    return parsePlanDraft(localStorage.getItem(PLAN_DRAFT_KEY))
  } catch {
    return null
  }
}

/**
 * Logout: take the draft off the device (localStorage) and keep it in this tab only, so
 * the page that loads after the logout can offer it back. Returns whether there was one
 */
export function stashPlanDraftForLogout(): boolean {
  const draft = readPlanDraft()
  clearPlanDraft()
  if (!draft) return false
  try {
    sessionStorage.setItem(LOGOUT_STASH_KEY, JSON.stringify(draft))
  } catch {
    // Storage blocked: the plan is just gone, which is the safe side
  }
  return true
}

/** The draft stashed at logout, removed as it is read: offered once */
export function takeLogoutStash(): PlanDraft | null {
  try {
    const raw = sessionStorage.getItem(LOGOUT_STASH_KEY)
    sessionStorage.removeItem(LOGOUT_STASH_KEY)
    return parsePlanDraft(raw)
  } catch {
    return null
  }
}

function parsePlanDraft(raw: string | null): PlanDraft | null {
  try {
    if (!raw) return null
    const d = JSON.parse(raw) as Partial<PlanDraft> | null
    if (!d || d.v !== 1 || !Array.isArray(d.waypoints)) return null
    const waypoints = d.waypoints.filter(isWaypoint).map(cleanWaypoint)
    if (waypoints.length === 0) return null
    const pois = Array.isArray(d.pois) ? d.pois.filter(isPoi) : []
    const departure = typeof d.departure === 'string' && !isNaN(Date.parse(d.departure)) ? d.departure : null
    return {
      v: 1,
      savedAt: typeof d.savedAt === 'number' ? d.savedAt : 0,
      waypoints,
      profile: PROFILES.includes(d.profile as RoutingProfile) ? d.profile as RoutingProfile : 'road',
      provider: PROVIDERS.includes(d.provider as RoutingProvider) ? d.provider as RoutingProvider : 'brouter',
      stages: Array.isArray(d.stages) ? d.stages.filter(isStage) : [],
      pois,
      selectedPoiIds: Array.isArray(d.selectedPoiIds) ? d.selectedPoiIds.filter((id): id is string => typeof id === 'string') : [],
      departure,
      savedRouteId: typeof d.savedRouteId === 'string' ? d.savedRouteId : null,
    }
  } catch {
    return null
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isWaypoint(value: unknown): value is PlannerWaypoint {
  if (!value || typeof value !== 'object') return false
  const wp = value as Record<string, unknown>
  return typeof wp.id === 'string' && isFiniteNumber(wp.lat) && isFiniteNumber(wp.lng)
}

/** Id and position, plus the col tag when it is well formed (a bad one is dropped, not the point) */
function cleanWaypoint(wp: PlannerWaypoint): PlannerWaypoint {
  const { id, lat, lng } = wp
  const col = wp.col as Record<string, unknown> | undefined
  const validCol = !!col && typeof col === 'object' && typeof col.colId === 'string' && typeof col.name === 'string'
    && (col.role === 'foot' || col.role === 'summit') && (col.versantId === null || typeof col.versantId === 'string')
  const lock = wp.locked as unknown as Record<string, unknown> | undefined
  const validLock = !!lock && typeof lock === 'object' && lock.kind === 'race' && typeof lock.lineKey === 'string'
    && typeof lock.slug === 'string' && typeof lock.title === 'string' && isFiniteNumber(lock.fromM) && isFiniteNumber(lock.toM)
  return { id, lat, lng, ...(validCol ? { col: wp.col } : {}), ...(validLock ? { locked: wp.locked } : {}) }
}

function isStage(value: unknown): value is StageSplit {
  if (!value || typeof value !== 'object') return false
  return isFiniteNumber((value as Record<string, unknown>).atM)
}

function isPoi(value: unknown): value is POI {
  if (!value || typeof value !== 'object') return false
  const p = value as Record<string, unknown>
  return typeof p.id === 'string' && p.id.startsWith('custom-') && typeof p.name === 'string'
    && typeof p.category === 'string' && p.category in POI_CATEGORIES && isFiniteNumber(p.lat) && isFiniteNumber(p.lng)
    && isFiniteNumber(p.distanceAlongRoute) && isFiniteNumber(p.distanceFromRoute)
}
