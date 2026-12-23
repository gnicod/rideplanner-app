import type { TFunction } from 'i18next'
import type { POI } from '../types'
import { formatClock } from './ride-eta'
import { EFFORTS, type Effort } from './ride-time'
import { legDeparture, type SecondsAt, type StageSplit } from './stages'

// The soigneur window: when the car must be at a feed or meeting point, and when it can
// leave. Always an estimate and always a range: the early edge is the fastest plausible
// pace (Race), the late edge the slowest (Endurance), both from the single ride-time model.
// Times are rounded to 5 min on the safe side: "ready by" and "passes from" round down,
// "passes until" and "car leaves" round up

export const DEFAULT_MARGIN_MIN = 10
export const MAX_MARGIN_MIN = 60
/** Quick margins offered as chips; anything else 0-60 goes through the custom field */
export const MARGIN_CHOICES = [5, 10, 15, 30] as const
/** Race running late (+) or early (-): quick chips, anything else -60..60 through the custom field */
export const SHIFT_CHOICES = [-10, 10] as const
export const MAX_SHIFT_MIN = 60

const STEP_MS = 5 * 60 * 1000

/** Notes a soigneur drives to: feed zones and meeting points */
export function isSoigneurNote(poi: Pick<POI, 'category'>): boolean {
  return poi.category === 'feed' || poi.category === 'meeting'
}

/** A whole number of minutes in 0..60, or null for anything else */
export function parseMargin(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN
  if (!Number.isInteger(n) || n < 0 || n > MAX_MARGIN_MIN) return null
  return n
}

/** A whole number of minutes in -60..60 (the race late or early), or null for anything else */
export function parseShift(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value.replace('−', '-')) : NaN
  if (!Number.isInteger(n) || Math.abs(n) > MAX_SHIFT_MIN) return null
  return n === 0 ? 0 : n
}

/** "+10" / "−10" with a true minus sign; "0" */
export function signedMinutes(min: number): string {
  if (min === 0) return '0'
  return min > 0 ? `+${min}` : `−${Math.abs(min)}`
}

export function floorTo5(date: Date): Date {
  return new Date(Math.floor(date.getTime() / STEP_MS) * STEP_MS)
}

export function ceilTo5(date: Date): Date {
  return new Date(Math.ceil(date.getTime() / STEP_MS) * STEP_MS)
}

/** Where the day containing `routeM` starts, and when (day 1: the trip's departure) */
export function dayStartAt(
  splits: readonly StageSplit[],
  day1Departure: Date,
  routeM: number,
): { startM: number; departure: Date } {
  let day = 0
  while (day < splits.length && splits[day].atM <= routeM) day++
  if (day === 0) return { startM: 0, departure: day1Departure }
  return { startM: splits[day - 1].atM, departure: legDeparture(day1Departure, day, splits[day - 1].departure) }
}

export interface SoigneurWindow {
  /** Bottles and car in place by then: the early edge minus the margin */
  readyBy: Date
  /** The peloton passes between these (est.) */
  early: Date
  late: Date
  /** The car can leave: the late edge plus the margin */
  carLeaves: Date
  /** Minutes the whole window was moved (race late +, early −); 0 on schedule */
  shiftMin: number
}

export interface SoigneurInput {
  /**
   * Riding seconds along the route at the fast pace. Several: the early edge is the
   * earliest of them (Race still air and Race with the forecast wind)
   */
  early: readonly SecondsAt[]
  /** Same at the slow pace; the late edge is the latest of them (Endurance) */
  late: readonly SecondsAt[]
  /** The day's start (route metres) and departure */
  startM: number
  departure: Date
  /** The note's route distance */
  routeM: number
  marginMin: number
  /**
   * The race is running late (+) or early (−) by this many minutes: the whole window moves,
   * before the 5 min rounding, so a shift never widens the range
   */
  shiftMin?: number
}

function clockAt(secondsAt: SecondsAt, startM: number, departure: Date, routeM: number): number | null {
  const s0 = secondsAt(startM)
  const s = secondsAt(routeM)
  if (s0 === null || s === null) return null
  return departure.getTime() + (s - s0) * 1000
}

/** The window at one note, or null without a profile */
export function soigneurWindow(input: SoigneurInput): SoigneurWindow | null {
  const { startM, departure, routeM } = input
  const earlies = input.early.map((f) => clockAt(f, startM, departure, routeM)).filter((v): v is number => v !== null)
  const lates = input.late.map((f) => clockAt(f, startM, departure, routeM)).filter((v): v is number => v !== null)
  if (earlies.length === 0 || lates.length === 0) return null
  const margin = (parseMargin(input.marginMin) ?? DEFAULT_MARGIN_MIN) * 60_000
  const shiftMin = parseShift(input.shiftMin ?? 0) ?? 0
  const shift = shiftMin * 60_000
  // Never a zero-width or inverted range, whatever the paces say
  const a = Math.min(...earlies, ...lates) + shift
  const b = Math.max(...earlies, ...lates) + shift
  const early = floorTo5(new Date(a))
  let late = ceilTo5(new Date(b))
  if (late.getTime() <= early.getTime()) late = new Date(early.getTime() + STEP_MS)
  return {
    readyBy: floorTo5(new Date(a - margin)),
    early,
    late,
    carLeaves: ceilTo5(new Date(Math.max(b, late.getTime()) + margin)),
    shiftMin,
  }
}

// ── Share link params ─────────────────────────────────────────────────────────
// `&t=HH:MM&e=race|endurance|tempo&m=<margin>`: the owner's start, effort and margin, so
// the rider or soigneur opening the link sees the same window. No schema change: the
// link itself carries them

export interface SoigneurParams {
  /** 'HH:MM' */
  clock: string
  effort: Effort
  margin: number
}

const pad = (n: number) => String(n).padStart(2, '0')

/** The query string tail to append to a share URL (starts with '&') */
export function soigneurQuery(departure: Date, effort: Effort, margin: number): string {
  const m = parseMargin(margin) ?? DEFAULT_MARGIN_MIN
  return `&t=${pad(departure.getHours())}:${pad(departure.getMinutes())}&e=${effort}&m=${m}`
}

/** Whatever valid params the URL carries; each one independent of the others */
export function parseSoigneurQuery(params: URLSearchParams): Partial<SoigneurParams> {
  const out: Partial<SoigneurParams> = {}
  const t = params.get('t')
  if (t && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) out.clock = t
  const e = params.get('e')
  if (e && (EFFORTS as string[]).includes(e)) out.effort = e as Effort
  const m = parseMargin(params.get('m'))
  if (m !== null) out.margin = m
  return out
}

/**
 * "Bottles ready by 13:40 · peloton passes 13:50–14:10 (est.) · car leaves 14:40": the
 * sentence printed under a feed note and copied for the soigneur. "est." is mandatory, and a
 * moved window says so ("· shifted +10 min")
 */
export function soigneurWindowText(t: TFunction, w: SoigneurWindow): string {
  return [
    t('soigneur.readyBy', { time: formatClock(w.readyBy) }),
    `${t('soigneur.passes', { from: formatClock(w.early), to: formatClock(w.late) })} ${t('soigneur.est')}`,
    t('soigneur.carLeaves', { time: formatClock(w.carLeaves) }),
    ...(w.shiftMin ? [t('soigneur.shifted', { min: signedMinutes(w.shiftMin) })] : []),
  ].join(' · ')
}

/** Today at 'HH:MM': a shared link is opened on race day */
export function todayAt(clock: string, now: Date = new Date()): Date {
  const [h, m] = clock.split(':').map(Number)
  const d = new Date(now)
  d.setHours(h, m, 0, 0)
  return d
}
