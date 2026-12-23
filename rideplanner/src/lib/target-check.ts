import type { ElevationPoint } from '../types'

// The target check: a rider's own distance, D+ and riding time goals, set on this device
// and held against whatever route is loaded. Pure: no React, no store. The gap is the
// figure on screen minus the target, so the sum reads right ("2140 · target 2500 (−360)").
// Nothing here suggests a change or touches the route.

export type TargetKind = 'distance' | 'gain' | 'time'

export const TARGET_KINDS: TargetKind[] = ['distance', 'gain', 'time']

/** Distance in km, D+ in m, riding time in minutes. null = no target */
export type Targets = Record<TargetKind, number | null>

export const NO_TARGETS: Targets = { distance: null, gain: null, time: null }

export const TARGETS_KEY = 'rideplanner:targets:v1'

/** Largest target we keep per kind: anything above is a typo, not a goal */
export const TARGET_MAX: Record<TargetKind, number> = { distance: 5000, gain: 30000, time: 100 * 60 }

/** A target as stored: a positive finite number within range, rounded to its unit's step */
export function cleanTarget(kind: TargetKind, value: unknown, max: Record<TargetKind, number> = TARGET_MAX): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  const rounded = kind === 'distance' ? Math.round(value * 10) / 10 : Math.round(value)
  return rounded > 0 && rounded <= max[kind] ? rounded : null
}

interface KeyValueStorage {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

/** Where a set of targets lives on this device, and the largest value it keeps per kind */
export interface TargetSlot {
  key: string
  max: Record<TargetKind, number>
}

const ROUTE_SLOT: TargetSlot = { key: TARGETS_KEY, max: TARGET_MAX }

/** The targets kept on this device; none when storage is blocked or holds junk */
export function readTargets(storage: KeyValueStorage | undefined, slot: TargetSlot = ROUTE_SLOT): Targets {
  try {
    const raw = storage?.getItem(slot.key)
    if (!raw) return NO_TARGETS
    const parsed = JSON.parse(raw) as Partial<Record<TargetKind, unknown>> | null
    if (!parsed || typeof parsed !== 'object') return NO_TARGETS
    return {
      distance: cleanTarget('distance', parsed.distance, slot.max),
      gain: cleanTarget('gain', parsed.gain, slot.max),
      time: cleanTarget('time', parsed.time, slot.max),
    }
  } catch {
    return NO_TARGETS
  }
}

/** Keep the targets on this device; with none set, the key goes. Blocked storage: no-op */
export function writeTargets(storage: KeyValueStorage | undefined, targets: Targets, slot: TargetSlot = ROUTE_SLOT) {
  try {
    if (TARGET_KINDS.every((k) => targets[k] === null)) storage?.removeItem(slot.key)
    else storage?.setItem(slot.key, JSON.stringify(targets))
  } catch {
    // Storage blocked: the targets hold until the page closes
  }
}

/**
 * The editor's field(s) to a target. Distance and D+ are one number; time is hours plus
 * minutes. Blank = no target (Save clears). Returns 'invalid' for a number we can't keep
 */
export function parseTargetInput(kind: TargetKind, text: string, minutesText = '', max: Record<TargetKind, number> = TARGET_MAX): number | null | 'invalid' {
  const a = text.trim()
  const b = minutesText.trim()
  if (a === '' && b === '') return null
  const first = a === '' ? 0 : Number(a.replace(',', '.'))
  const second = b === '' ? 0 : Number(b.replace(',', '.'))
  if (!Number.isFinite(first) || !Number.isFinite(second) || first < 0 || second < 0) return 'invalid'
  const value = kind === 'time' ? first * 60 + second : first
  return cleanTarget(kind, value, max) ?? 'invalid'
}

/**
 * Whether the loaded profile carries elevation at all. A file without usable heights, or a
 * routed line whose elevation lookup failed, keeps a flat placeholder line (NO_ELEVATION_M,
 * lib/import-elevation; RouteData.elevationMissing says why): missing data, not a flat
 * route, so its target check reads "no data", never a gap
 */
export function hasGainData(elevationData: readonly Pick<ElevationPoint, 'elevation'>[]): boolean {
  if (elevationData.length < 2) return false
  const first = elevationData[0].elevation
  return elevationData.some((p) => p.elevation !== first)
}

export type TargetCheck =
  | { state: 'none' }
  | { state: 'nodata'; target: number }
  | { state: 'set'; target: number; gap: number }

/**
 * A figure against its target. `shown` is the figure as the rider reads it on screen, in
 * the target's unit (km to one decimal, whole metres, whole minutes), or null when there
 * is no figure (no D+ in the file, no time estimate). Gap = shown - target
 */
export function targetCheck(kind: TargetKind, shown: number | null, target: number | null): TargetCheck {
  if (target === null) return { state: 'none' }
  if (shown === null || !Number.isFinite(shown)) return { state: 'nodata', target }
  const gap = shown - target
  return { state: 'set', target, gap: kind === 'distance' ? Math.round(gap * 10) / 10 : Math.round(gap) }
}

/** The figures on screen, in target units: what the header shows, rounded the same way */
export function shownDistanceKm(distanceM: number): number | null {
  return distanceM > 0 ? Number((distanceM / 1000).toFixed(1)) : null
}

/** Whole minutes, as formatDuration floors them */
export function shownMinutes(totalSeconds: number): number | null {
  return totalSeconds > 0 ? Math.floor(totalSeconds / 60) : null
}

/** "6h 05m" or "45m", like formatDuration (lib/ride-time) */
function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h > 0 ? `${h}h ${m.toString().padStart(2, '0')}m` : `${m}m`
}

/** A target in its unit's words, without the unit for km and m (the figure carries it) */
export function formatTarget(kind: TargetKind, value: number): string {
  if (kind === 'time') return formatMinutes(value)
  if (kind === 'distance') return Number.isInteger(value) ? String(value) : value.toFixed(1)
  return String(value)
}

const MINUS = '−'

/** A signed gap: "−360", "+12.4", "−0h 28m" as "−28m", "±0" on the target */
export function formatGap(kind: TargetKind, gap: number): string {
  if (gap === 0) return '±0'
  const sign = gap < 0 ? MINUS : '+'
  const abs = Math.abs(gap)
  if (kind === 'time') return `${sign}${formatMinutes(abs)}`
  return `${sign}${kind === 'distance' ? abs.toFixed(1) : abs}`
}
