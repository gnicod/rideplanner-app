// Multi-day stages: pure helpers. A route's `stages` is the list of places where a day
// ends (metres along the route); N splits make N + 1 days. No React, no store: the ride
// time is injected (`SecondsAt`), so every day's ETA comes from the one estimator.

import type { ElevationPoint, StageSplit } from '../types'
import { gainProfile } from './elevation-gain'
import { isDemProfile, markDemPoints } from './dem-profile'
import { isUnroutedLine, markUnroutedLine } from './check-sides'

export type { StageSplit }

/** Riding seconds from the start to a distance, null without a profile */
export type SecondsAt = (distance: number) => number | null

/** Same cap as the backend DTO */
export const MAX_STAGE_SPLITS = 30
export const STAGE_NAME_MAX_LENGTH = 80
/** A day is at least 1 km: closer splits (or a split this close to either end) are dropped */
export const MIN_STAGE_M = 1000
export const MAX_DAYS = MAX_STAGE_SPLITS + 1

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
const EMPTY: StageSplit[] = []

export function isClockValue(value: unknown): value is string {
  return typeof value === 'string' && HHMM.test(value)
}

/**
 * Valid splits for a route of `totalM` metres: sorted, at least MIN_STAGE_M from each
 * other and from both ends, capped. Anything else (a saved split past the end of an
 * edited route, garbage from the API) is dropped. Returns the input when nothing changed,
 * so it is safe in memos and selectors
 */
export function clampStages(stages: readonly StageSplit[] | null | undefined, totalM: number): StageSplit[] {
  if (!stages || stages.length === 0 || totalM <= 0) return EMPTY
  const out: StageSplit[] = []
  let prev = 0
  const sorted = [...stages]
    .filter((s) => s && typeof s.atM === 'number' && isFinite(s.atM))
    .sort((a, b) => a.atM - b.atM)
  for (const s of sorted) {
    if (out.length >= MAX_STAGE_SPLITS) break
    if (s.atM - prev < MIN_STAGE_M || totalM - s.atM < MIN_STAGE_M) continue
    const clean: StageSplit = { atM: Math.round(s.atM) }
    // Not trimmed here: this runs on every keystroke of the name field. stagesToSave trims
    const name = typeof s.name === 'string' ? s.name.slice(0, STAGE_NAME_MAX_LENGTH) : ''
    if (name.trim()) clean.name = name
    if (isClockValue(s.departure)) clean.departure = s.departure
    out.push(clean)
    prev = clean.atM
  }
  const same = out.length === stages.length && out.every((s, i) =>
    s.atM === stages[i].atM && s.name === stages[i].name && s.departure === stages[i].departure)
  return same ? (stages as StageSplit[]) : out
}

/** Insert a split at a distance, or null if it would make a day shorter than MIN_STAGE_M */
export function addSplit(stages: readonly StageSplit[], atM: number, totalM: number): StageSplit[] | null {
  if (stages.length >= MAX_STAGE_SPLITS) return null
  const next = clampStages([...stages, { atM }], totalM)
  return next.length === stages.length + 1 ? next : null
}

/**
 * Move split `index` to a distance, kept between its neighbours (MIN_STAGE_M from each),
 * so dragging a marker can't reorder the days or swallow one
 */
export function moveSplit(stages: readonly StageSplit[], index: number, atM: number, totalM: number): StageSplit[] {
  const lo = (index > 0 ? stages[index - 1].atM : 0) + MIN_STAGE_M
  const hi = (index < stages.length - 1 ? stages[index + 1].atM : totalM) - MIN_STAGE_M
  if (hi < lo) return [...stages]
  const next = [...stages]
  next[index] = { ...stages[index], atM: Math.round(Math.min(hi, Math.max(lo, atM))) }
  return next
}

/**
 * Splits for `days` days of equal riding time (the estimator's time, stops included).
 * Equal time, not equal km: a 2,500 m mountain day and a flat day of the same length are
 * not the same day on the bike. Names and departures stay on the day they belonged to
 */
export function equalTimeSplits(
  days: number,
  totalM: number,
  secondsAt: SecondsAt,
  previous: readonly StageSplit[] = [],
): StageSplit[] {
  const n = Math.max(1, Math.min(MAX_DAYS, Math.floor(days)))
  if (n < 2 || totalM <= 0) return []
  const total = secondsAt(totalM)
  const splits: StageSplit[] = []
  for (let k = 1; k < n; k++) {
    const atM = total && total > 0
      ? distanceAtSeconds(secondsAt, (total * k) / n, totalM)
      : (totalM * k) / n
    splits.push({ ...previous[k - 1], atM: Math.round(atM) })
  }
  return clampStages(splits, totalM)
}

/** Inverse of secondsAt (monotonic in distance), by bisection to about a metre */
function distanceAtSeconds(secondsAt: SecondsAt, target: number, totalM: number): number {
  let lo = 0
  let hi = totalM
  for (let i = 0; i < 40 && hi - lo > 1; i++) {
    const mid = (lo + hi) / 2
    const s = secondsAt(mid) ?? 0
    if (s < target) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/** Day `dayIndex` (0-based) starts on day 1's date + dayIndex days, at `clock` or day 1's time */
export function legDeparture(day1: Date, dayIndex: number, clock?: string): Date {
  const d = new Date(day1)
  d.setDate(d.getDate() + dayIndex)
  if (isClockValue(clock)) {
    const [h, m] = clock.split(':').map(Number)
    d.setHours(h, m, 0, 0)
  }
  return d
}

/** 'HH:MM' of a date, for a type=time input */
export function clockValue(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

export interface StageLeg {
  /** 0-based */
  index: number
  startM: number
  endM: number
  /** Where the day starts (previous overnight stop) and ends; undefined at the route ends */
  fromName?: string
  toName?: string
  /** Day 2+ only: the split this day starts at */
  startSplitIndex: number | null
  departure: Date
  /** Departure override set on this day (day 2+) */
  hasOwnDeparture: boolean
  distance: number
  gain: number
  /** Riding seconds for the day, null without a profile */
  ridingSeconds: number | null
  arrival: Date | null
}

/** One entry per day, with its km, D+ and times. ETAs restart at each day's departure */
export function buildLegs(
  data: readonly ElevationPoint[],
  splits: readonly StageSplit[],
  day1Departure: Date,
  secondsAt: SecondsAt,
): StageLeg[] {
  if (splits.length === 0 || data.length < 2) return []
  const totalM = data[data.length - 1].distance
  const bounds = [0, ...splits.map((s) => s.atM), totalM]
  const legs: StageLeg[] = []
  for (let i = 0; i < bounds.length - 1; i++) {
    const startM = bounds[i]
    const endM = bounds[i + 1]
    const startSplit = i > 0 ? splits[i - 1] : null
    const departure = i === 0 ? day1Departure : legDeparture(day1Departure, i, startSplit?.departure)
    const s0 = secondsAt(startM)
    const s1 = secondsAt(endM)
    const ridingSeconds = s0 !== null && s1 !== null ? s1 - s0 : null
    legs.push({
      index: i,
      startM,
      endM,
      fromName: startSplit?.name,
      toName: i < splits.length ? splits[i].name : undefined,
      startSplitIndex: i > 0 ? i - 1 : null,
      departure,
      hasOwnDeparture: !!startSplit?.departure,
      distance: endM - startM,
      gain: gainBetween(data, startM, endM),
      ridingSeconds,
      arrival: ridingSeconds !== null ? new Date(departure.getTime() + ridingSeconds * 1000) : null,
    })
  }
  return legs
}

/**
 * Clock time at a route distance with the days applied: the departure of the day that
 * contains it + riding time since that day's start. Without splits, one continuous ride.
 * `splits` must be valid (clampStages)
 */
export function clockAtOnDays(
  splits: readonly StageSplit[],
  day1Departure: Date,
  secondsAt: SecondsAt,
  routeM: number,
): Date | null {
  let day = 0
  while (day < splits.length && splits[day].atM <= routeM) day++
  const startM = day > 0 ? splits[day - 1].atM : 0
  const departure = day > 0 ? legDeparture(day1Departure, day, splits[day - 1].departure) : day1Departure
  return legEtaAt({ startM, departure }, secondsAt, routeM)
}

/** What the days' timing depends on (where they end, when they start); names left out */
export function stageTimingKey(stages: readonly StageSplit[]): string {
  return stages.map((s) => `${Math.round(s.atM)}@${s.departure ?? ''}`).join('|')
}

/**
 * Days (1-based) whose end was in `before` and is gone from `after`: a route edit made
 * the route too short for them. Both lists sorted, as clampStages returns them
 */
export function droppedSplitDays(before: readonly StageSplit[], after: readonly StageSplit[]): number[] {
  if (before === after || before.length === 0) return []
  const kept = new Set(after.map((s) => Math.round(s.atM)))
  const days: number[] = []
  before.forEach((s, i) => {
    if (!kept.has(Math.round(s.atM))) days.push(i + 1)
  })
  return days
}

/** Clock time at a route distance inside a leg: the day's departure + riding time since its start */
export function legEtaAt(leg: Pick<StageLeg, 'startM' | 'departure'>, secondsAt: SecondsAt, routeM: number): Date | null {
  const s0 = secondsAt(leg.startM)
  const s = secondsAt(routeM)
  if (s0 === null || s === null) return null
  return new Date(leg.departure.getTime() + (s - s0) * 1000)
}

/** Point at a distance, every field interpolated between the two profile points around it */
export function interpolatePoint(data: readonly ElevationPoint[], distance: number): ElevationPoint {
  const last = data.length - 1
  if (distance <= data[0].distance) return { ...data[0] }
  if (distance >= data[last].distance) return { ...data[last] }
  let lo = 0
  let hi = last
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (data[mid].distance <= distance) lo = mid
    else hi = mid
  }
  const a = data[lo]
  const b = data[hi]
  const span = b.distance - a.distance
  const t = span > 0 ? (distance - a.distance) / span : 0
  return {
    distance,
    elevation: a.elevation + t * (b.elevation - a.elevation),
    lat: a.lat + t * (b.lat - a.lat),
    lng: a.lng + t * (b.lng - a.lng),
  }
}

/**
 * The profile between two distances, with interpolated end points, re-based so the day
 * starts at 0 m: a day's roadbook reads day km, as the rider's counter does after a reset
 */
export function sliceProfile(data: readonly ElevationPoint[], startM: number, endM: number): ElevationPoint[] {
  if (data.length < 2 || endM <= startM) return []
  const out: ElevationPoint[] = [interpolatePoint(data, startM)]
  for (const p of data) {
    if (p.distance > startM && p.distance < endM) out.push({ ...p })
  }
  out.push(interpolatePoint(data, endM))
  const day = out.map((p) => ({ ...p, distance: p.distance - startM }))
  // A day of a checked file keeps its rules: no measured 500 m max on terrain heights, and
  // build B's side rule for a line we didn't route
  if (isDemProfile(data)) markDemPoints(day)
  if (isUnroutedLine(data)) markUnroutedLine(day)
  return day
}

/** The route's cumulative climbing at a distance, interpolated between samples */
function gainAt(data: readonly ElevationPoint[], cum: Float64Array, distance: number): number {
  const last = data.length - 1
  if (distance <= data[0].distance) return 0
  if (distance >= data[last].distance) return cum[last]
  let lo = 0
  let hi = last
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (data[mid].distance <= distance) lo = mid
    else hi = mid
  }
  const span = data[hi].distance - data[lo].distance
  const t = span > 0 ? (distance - data[lo].distance) / span : 0
  return cum[lo] + t * (cum[hi] - cum[lo])
}

/**
 * D+ between two distances: the difference of the route's cumulative climbing (the headline
 * rule, lib/elevation-gain), so the days add up to the route's D+ (to rounding)
 */
export function gainBetween(data: readonly ElevationPoint[], startM: number, endM: number): number {
  if (data.length < 2 || endM <= startM) return 0
  const cum = gainProfile(data)
  return Math.round(gainAt(data, cum, endM) - gainAt(data, cum, startM))
}

/** Valid splits for the route being saved, or null for a one-day route */
export function stagesToSave(stages: readonly StageSplit[] | null | undefined, totalM: number): StageSplit[] | null {
  const valid = clampStages(stages, totalM).map((s) => {
    const name = s.name?.trim()
    return { atM: s.atM, ...(name ? { name } : {}), ...(s.departure ? { departure: s.departure } : {}) }
  })
  return valid.length > 0 ? valid : null
}
