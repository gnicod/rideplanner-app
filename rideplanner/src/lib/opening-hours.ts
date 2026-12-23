import type { POI } from '../types'
import type { HoursVerdict } from './refill-gaps'

/**
 * OSM opening_hours evaluation, backed by the `opening_hours` npm package.
 *
 * Licence: the package is LGPL-3.0-only. It is only ever loaded through a dynamic
 * import, so Vite ships it unmodified as its own chunk that can be swapped without
 * rebuilding the app (the LGPL "combined work" condition). Its notice is in
 * public/third-party-licenses.txt. Never import it statically.
 */

/** The part of the opening_hours class this app uses */
interface OpeningHoursInstance {
  getState(date?: Date): boolean
  getUnknown(date?: Date): boolean
  getNextChange(date?: Date, maxdate?: Date): Date | undefined
}

export type OpeningHoursCtor = new (
  value: string,
  nominatim?: null,
  options?: { mode?: number },
) => OpeningHoursInstance

/** How far ahead to look for the next opening ("opens Mon 07:00") */
const NEXT_CHANGE_WINDOW_MS = 7 * 24 * 3600 * 1000

/** How far ahead to look for the closing time ("till 19:00"): past a day, just "open" */
const CLOSING_WINDOW_MS = 24 * 3600 * 1000

// Parsed values by raw tag. Null = the tag doesn't parse
const parsed = new Map<string, OpeningHoursInstance | null>()

function parse(Ctor: OpeningHoursCtor, value: string): OpeningHoursInstance | null {
  if (parsed.has(value)) return parsed.get(value) ?? null
  let instance: OpeningHoursInstance | null = null
  try {
    // No nominatim object: public holiday rules (PH) can't be resolved without a
    // country and are ignored. Mode 0 = time ranges only
    instance = new Ctor(value, null, { mode: 0 })
  } catch {
    instance = null
  }
  parsed.set(value, instance)
  return instance
}

/**
 * Open, closed or unknown at `at`. `Ctor` is null while the library loads or when it
 * failed to load, and then everything with hours is "unknown" (shown as unverified)
 */
export function evaluateHours(Ctor: OpeningHoursCtor | null, value: string | undefined, at: Date): HoursVerdict {
  if (!value) return { state: 'unknown' }
  // Parser still loading: say we're checking, not that the hours are unverified
  if (!Ctor) return { state: 'unknown', unverified: true, pending: loadState !== 'failed' }
  const oh = parse(Ctor, value)
  if (!oh) return { state: 'unknown', unverified: true }
  try {
    if (oh.getUnknown(at)) return { state: 'unknown', unverified: true }
    if (oh.getState(at)) {
      const closes = oh.getNextChange(at, new Date(at.getTime() + CLOSING_WINDOW_MS))
      return { state: 'open', closesAt: closes ?? null }
    }
    const next = oh.getNextChange(at, new Date(at.getTime() + NEXT_CHANGE_WINDOW_MS))
    return { state: 'closed', opensAt: next ?? null }
  } catch {
    return { state: 'unknown', unverified: true }
  }
}

// ── Lazy loading ─────────────────────────────────────────────────────────────

type LoadState = 'idle' | 'loading' | 'ready' | 'failed'

let ctor: OpeningHoursCtor | null = null
let loadState: LoadState = 'idle'
const listeners = new Set<() => void>()

function notify() {
  for (const l of listeners) l()
}

/** Start loading the library chunk (once). Safe to call on every render */
export function loadOpeningHours(): void {
  if (loadState !== 'idle') return
  loadState = 'loading'
  import('opening_hours')
    .then((mod) => {
      ctor = mod.default as unknown as OpeningHoursCtor
      loadState = 'ready'
      notify()
    })
    .catch(() => {
      loadState = 'failed'
      notify()
    })
}

export function subscribeOpeningHours(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The loaded class, or null while loading or after a failed load */
export function getOpeningHoursCtor(): OpeningHoursCtor | null {
  return ctor
}

/** Whether any POI needs the parser */
export function needsOpeningHours(pois: POI[]): boolean {
  return pois.some((p) => !!p.openingHours)
}
