// When the plan panel suggests "Split into days?": from a distance the rider picks (per
// device), unless they said "Don't suggest for this route". Pure helpers; the storage and
// React side is hooks/use-split-suggest.ts

/** localStorage: the suggestion threshold in km, or 'never' */
export const SPLIT_SUGGEST_KEY = 'rideplanner:splitSuggestKm'
/** localStorage: JSON list of route keys the rider dismissed the suggestion for */
export const SPLIT_DISMISSED_KEY = 'rideplanner:splitDismissed:v1'

export const DEFAULT_SPLIT_SUGGEST_KM = 150
/** The choices offered; null = never suggest */
export const SPLIT_SUGGEST_CHOICES: readonly (number | null)[] = [100, 150, 200, 250, null]
/** From this distance the Days section shows a plain "Split into days" (under the threshold it doesn't ask yet) */
export const SPLIT_BUTTON_M = 120_000
/** Oldest dismissals are forgotten past this many routes */
export const MAX_DISMISSED = 100

/** Stored value -> km, null for never; anything unknown reads as the default */
export function parseSuggestKm(raw: string | null | undefined): number | null {
  if (raw === 'never') return null
  const km = Number(raw)
  return SPLIT_SUGGEST_CHOICES.includes(km) ? km : DEFAULT_SPLIT_SUGGEST_KM
}

export function serializeSuggestKm(km: number | null): string {
  return km === null ? 'never' : String(km)
}

export function parseDismissed(raw: string | null | undefined): string[] {
  try {
    const list = raw ? JSON.parse(raw) : []
    return Array.isArray(list) ? list.filter((k): k is string => typeof k === 'string') : []
  } catch {
    return []
  }
}

export interface RouteIdentity {
  savedRouteId: string | null
  /** The planner's first point: its id lives as long as the draft (reloads included) */
  firstWaypointId: string | null
  /** An imported line without points: its start and length */
  start: readonly number[] | null
  totalM: number
}

/**
 * The keys that name this route for a dismissal: the saved route id, else the draft (its
 * first planner point), else an imported line (start + km). A saved route that is still
 * the draft it was dismissed as answers to both
 */
export function routeKeys(r: RouteIdentity): string[] {
  const keys: string[] = []
  if (r.savedRouteId) keys.push(`route:${r.savedRouteId}`)
  if (r.firstWaypointId) keys.push(`draft:${r.firstWaypointId}`)
  if (keys.length === 0 && r.start && r.start.length >= 2 && r.totalM > 0) {
    keys.push(`line:${r.start[1].toFixed(4)},${r.start[0].toFixed(4)},${Math.round(r.totalM / 1000)}`)
  }
  return keys
}

export function isDismissed(list: readonly string[], keys: readonly string[]): boolean {
  return keys.some((k) => list.includes(k))
}

/** The list with `keys` added last (newest), capped to MAX_DISMISSED; the same list when nothing changes */
export function withDismissed(list: readonly string[], keys: readonly string[]): string[] {
  const fresh = keys.filter((k) => !list.includes(k))
  if (fresh.length === 0) return list as string[]
  return [...list, ...fresh].slice(-MAX_DISMISSED)
}

export function withoutDismissed(list: readonly string[], keys: readonly string[]): string[] {
  return list.filter((k) => !keys.includes(k))
}

/**
 * What an unsplit route shows: the Days section with a plain "Split into days" from
 * SPLIT_BUTTON_M (or the threshold if lower), the question over the threshold; nothing when
 * dismissed or set to never (the split stays in the course list's ⋯)
 */
export function splitSuggestion(totalM: number, thresholdKm: number | null, dismissed: boolean): { section: boolean; ask: boolean } {
  if (dismissed || thresholdKm === null) return { section: false, ask: false }
  const thresholdM = thresholdKm * 1000
  return { section: totalM >= Math.min(SPLIT_BUTTON_M, thresholdM), ask: totalM > thresholdM }
}
