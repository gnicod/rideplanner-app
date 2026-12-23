// The flyover's controls and HUD, driven by one number: metres along the route. Pure: no
// React, no MapLibre. The camera (lib/flyover-camera, build A) reads the same distance.

import type { ElevationSample, SectionStats } from './climbs'

/** Playback multipliers, uniform in distance. Labelled "1× playback", never a speed */
export const FLYOVER_RATES = [0.5, 1, 2, 4] as const

/** One press of a step button (or ←/→), metres along the route */
export const FLYOVER_STEP_M = 100

/** The HUD names a climb and its average only from this length up (500 m precision rule) */
export const HUD_CLIMB_MIN_M = 500

/**
 * "Fly this climb" starts this far before the foot (the run-in), clamped to the route start;
 * ⏮/⏭ land there too (except in reduced motion, which cuts to the foot itself)
 */
export const CLIMB_LEAD_IN_M = 500

/** "Final 10 km" on the Fly over chevron */
export const FINAL_SPAN_M = 10_000

/** A profile selection gets "Fly this stretch" from this length up (the 500 m precision unit) */
export const STRETCH_MIN_M = 500

/** A part of the route to fly, metres along it */
export interface FlightPart {
  fromM: number
  toM: number
}

/**
 * CSS variables (px, on the root element) the controls set for the room they take over the
 * map: the camera loop pads the map by them so the rider dot stays in view
 */
export const FLYOVER_INSET_VARS = { top: '--flyover-inset-top', bottom: '--flyover-inset-bottom' } as const

/** The next rate after `rate`, wrapping round to the slowest */
export function nextRate(rate: number): number {
  const i = FLYOVER_RATES.findIndex((r) => r === rate)
  return FLYOVER_RATES[(i + 1) % FLYOVER_RATES.length]
}

/** "0.5", "1", "2": the number in "1× playback" */
export function rateLabel(rate: number): string {
  return String(rate)
}

/** The rider asked the system for less motion: the flight opens paused and moves in cuts */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

export function clampDistance(distanceM: number, totalM: number): number {
  if (!Number.isFinite(distanceM)) return 0
  return Math.min(Math.max(0, distanceM), Math.max(0, totalM))
}

/** Elevation at `distanceM`, interpolated between samples. Null without samples */
export function elevationAt(data: readonly ElevationSample[], distanceM: number): number | null {
  if (data.length === 0) return null
  if (distanceM <= data[0].distance) return data[0].elevation
  const last = data[data.length - 1]
  if (distanceM >= last.distance) return last.elevation
  let lo = 0
  let hi = data.length - 1
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1
    if (data[mid].distance <= distanceM) lo = mid
    else hi = mid
  }
  const a = data[lo]
  const b = data[hi]
  const span = b.distance - a.distance
  const t = span > 0 ? (distanceM - a.distance) / span : 0
  return a.elevation + (b.elevation - a.elevation) * t
}

/** The climbs the HUD may name: 500 m or longer, in route order */
export function hudClimbs<C extends SectionStats>(climbs: readonly C[]): C[] {
  return climbs.filter((c) => c.climbDist >= HUD_CLIMB_MIN_M).sort((a, b) => a.startDist - b.startDist)
}

/** The climb (500 m or longer) under `distanceM`, foot to top inclusive, or null */
export function climbAt<C extends SectionStats>(climbs: readonly C[], distanceM: number): C | null {
  for (const c of climbs) {
    if (c.climbDist >= HUD_CLIMB_MIN_M && distanceM >= c.startDist && distanceM <= c.endDist) return c
  }
  return null
}

/**
 * "Fly this climb": from 500 m before the foot (never before the route start) to the top.
 * Null for a climb under 500 m (the HUD would not name it, so it gets no flight of its own)
 */
export function climbFlight(climb: SectionStats): FlightPart | null {
  if (climb.climbDist < HUD_CLIMB_MIN_M) return null
  return { fromM: Math.max(0, climb.startDist - CLIMB_LEAD_IN_M), toM: climb.endDist }
}

/** "Final 10 km": the last 10 km to the finish. Null on a route of 10 km or less (that is the whole route) */
export function finalFlight(totalM: number): FlightPart | null {
  if (totalM <= FINAL_SPAN_M) return null
  return { fromM: totalM - FINAL_SPAN_M, toM: totalM }
}

/** "Fly this stretch": a profile selection as it is. Null under 500 m */
export function stretchFlight(startM: number, endM: number): FlightPart | null {
  const fromM = Math.max(0, Math.min(startM, endM))
  const toM = Math.max(startM, endM)
  return toM - fromM >= STRETCH_MIN_M ? { fromM, toM } : null
}

/** The flight covers a part, not the whole route (1 m of slack for rounding) */
export function isPartFlight(startM: number, endM: number, totalM: number): boolean {
  return startM > 1 || endM < totalM - 1
}

/**
 * Where ⏮/⏭ go inside the flown part (`startM`..`totalM`): `leadInM` before the foot of each
 * climb of 500 m or more (500 m for everyone, 0 in reduced motion: a still frame at the foot
 * names the climb). A part without one gets ten even stops (at least 1 km apart), so the
 * steps still cover it
 */
export function climbStops(climbs: readonly SectionStats[], totalM: number, startM = 0, leadInM = 0): number[] {
  const feet = hudClimbs(climbs)
    .map((c) => Math.max(startM, c.startDist - leadInM))
    .filter((d) => d > startM && d < totalM)
  if (feet.length > 0) return [...new Set(feet)]
  const every = Math.max(1000, (totalM - startM) / 10)
  const out: number[] = []
  for (let d = startM + every; d < totalM - 1; d += every) out.push(Math.round(d))
  return out
}

/** The next stop after `distanceM` (the finish after the last one) */
export function nextStop(stops: readonly number[], distanceM: number, totalM: number): number {
  return stops.find((s) => s > distanceM + 1) ?? totalM
}

/** The stop before `distanceM` (the flight's start, `startM`, before the first one) */
export function prevStop(stops: readonly number[], distanceM: number, startM = 0): number {
  let out = startM
  for (const s of stops) if (s < distanceM - 1) out = s
  return out
}

/** "12.3": km with one decimal */
export function kmText(distanceM: number): string {
  return (distanceM / 1000).toFixed(1)
}
