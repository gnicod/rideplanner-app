// Route Check card: what a checked file holds, in lines a rider reads in seconds. Pure (no
// React, no store), so vitest checks every honesty rule (check-card.test.ts):
// - a side only when the side rule (lib/check-sides) listed it; never a guessed side
// - the max only for a listed side, over 500 m, from the curated side itself
// - water reads "not checked yet" until the refill check is ready (the kept FIT set)
// - outside the area with curated sides, the card says so instead of "Not a listed side"
// - the receipt line says what was checked and what wasn't

import type { CoursePoint, ElevationPoint, POI } from '../types'
import type { ClimbName, ClimbVia } from './cols'
import { climbSideOf } from './cols'
import type { DetectedClimb } from './climbs'
import { climbFlight, type FlightPart } from './flyover-controls'
import { colPointName, COL_POINT_PREFIX } from './col-fit'
import { distanceToRouteM, fitText, NOTE_MAX_OFF_ROUTE_M, snapToRoute } from './route-notes'
import { coursePointKind, coursePointText } from './staff-sheet'
import { dayNameStem } from './stage-fit'

// ── Area with curated sides (FR, ES, PT, AD, the Canaries, plus Corsica and the Balearics)

type Ring = [number, number][]

/**
 * Mainland France and the Iberian peninsula as one ring ([lng, lat]): the land borders with
 * Belgium, Luxembourg, Germany, Switzerland and Italy, then out to sea round Iberia (the
 * Balearics inside) and up the Atlantic and the Channel. Coarse on purpose: a few km either
 * side of a border only decides which empty-state line a col gets
 */
const MAINLAND: Ring = [
  [2.55, 51.09], [3.17, 50.75], [4.15, 50.27], [4.85, 50.15], [5.8, 49.55], [6.37, 49.46],
  [7.64, 49.05], [8.23, 48.97], [7.6, 47.58], [6.85, 47.17], [5.97, 46.2], [6.8, 46.2],
  [7.05, 45.9], [6.62, 45.12], [7.0, 44.85], [6.85, 44.42], [7.68, 44.15], [7.53, 43.75],
  [7.6, 43.2], [4.6, 39.6], [4.6, 38.6], [0.8, 37.4], [-2.0, 36.5], [-5.35, 36.05],
  [-6.4, 36.6], [-7.4, 36.9], [-9.1, 36.8], [-9.9, 38.5], [-9.7, 42.1], [-9.6, 43.6],
  [-7.8, 44.0], [-1.8, 43.6], [-1.5, 46.0], [-5.3, 47.6], [-5.3, 48.7], [-1.9, 49.8],
  [1.4, 50.2], [1.55, 51.0],
]
/** Corsica, the Canaries: boxes are enough out at sea */
const BOXES: [number, number, number, number][] = [
  [8.5, 41.3, 9.65, 43.05],
  [-18.3, 27.5, -13.3, 29.5],
]

function inRing(lng: number, lat: number, ring: Ring): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** A point inside the area where we have curated sides */
export function inSideArea(lng: number, lat: number): boolean {
  return inRing(lng, lat, MAINLAND) || BOXES.some(([w, s, e, n]) => lng >= w && lng <= e && lat >= s && lat <= n)
}

/** Most of the line (sampled) lies where we have curated sides */
export function lineInSideArea(coords: readonly [number, number][]): boolean {
  if (coords.length === 0) return false
  const step = Math.max(1, Math.floor(coords.length / 50))
  let inside = 0
  let total = 0
  for (let i = 0; i < coords.length; i += step) {
    total++
    if (inSideArea(coords[i][0], coords[i][1])) inside++
  }
  return inside * 2 >= total
}

// ── Cols

export type CheckColLine =
  | { kind: 'side'; key: string; name: string; place: string; km: number; avg: number; max: number; at: number }
  | { kind: 'unlisted'; key: string; name: string; at: number }
  | { kind: 'pending'; key: string; name: string; at: number }
  | { kind: 'named'; key: string; name: string; at: number }
  | { kind: 'via'; key: string; name: string; at: number }

/**
 * One line per named col, in km order. `inArea` false: names only, the card adds "No listed
 * sides in this area yet". A side line only for a side the matcher listed, with that curated
 * side's own figures (its 500 m max): never the profile's
 */
export function checkColLines(
  data: readonly Pick<ElevationPoint, 'distance'>[],
  climbs: readonly Pick<DetectedClimb, 'peakIdx'>[],
  names: ReadonlyMap<number, ClimbName>,
  via: ReadonlyMap<number, ClimbVia>,
  inArea: boolean,
): CheckColLine[] {
  const out: CheckColLine[] = []
  for (const c of climbs) {
    const at = data[c.peakIdx]?.distance ?? 0
    const name = names.get(c.peakIdx)
    if (name) {
      const key = `${name.colId}-${c.peakIdx}`
      if (!inArea) { out.push({ kind: 'named', key, name: name.name, at }); continue }
      const side = climbSideOf(name)
      if (!side) out.push({ kind: 'pending', key, name: name.name, at })
      else if (side.kind === 'unlisted') out.push({ kind: 'unlisted', key, name: name.name, at })
      else if (name.versant) {
        out.push({ kind: 'side', key, name: name.name, place: side.place, km: name.versant.lengthKm, avg: name.versant.avgPct, max: name.versant.steepest500Pct, at })
      } else out.push({ kind: 'pending', key, name: name.name, at })
      continue
    }
    const v = via.get(c.peakIdx)
    if (v) out.push({ kind: 'via', key: `${v.colId}-via-${c.peakIdx}`, name: v.name, at: v.distance })
  }
  return out.sort((a, b) => a.at - b.at)
}

// ── Water

export type CheckWater =
  | { state: 'checking' }
  | { state: 'none' } // not checked yet, or the check failed
  | { state: 'gap'; km: number; from: number; to: number; food: boolean }

/** The water line from the refill status (useRefillGaps): a figure only once it is ready */
export function checkWater(
  refill: { status: string; longest?: { startDist: number; endDist: number; length: number } },
  checking: boolean,
  food: boolean,
): CheckWater {
  if (refill.status === 'ready' && refill.longest) {
    const { startDist, endDist, length } = refill.longest
    return { state: 'gap', km: Math.round(length / 1000), from: Math.round(startDist / 1000), to: Math.round(endDist / 1000), food }
  }
  if (checking || (refill.status === 'stale' && (refill as { next?: string }).next === 'checking')) return { state: 'checking' }
  return { state: 'none' }
}

// ── Receipt

export type CheckItem = 'gain' | 'cols' | 'water' | 'surface' | 'wind'

/** "Checked: D+, cols, water · Not checked: surface, wind": what the card measured, and what it didn't */
export function checkReceipt(gainMeasured: boolean, colsChecked: boolean, waterChecked: boolean): { checked: CheckItem[]; notChecked: CheckItem[] } {
  const checked: CheckItem[] = []
  const notChecked: CheckItem[] = []
  ;(gainMeasured ? checked : notChecked).push('gain')
  ;(colsChecked ? checked : notChecked).push('cols')
  ;(waterChecked ? checked : notChecked).push('water')
  notChecked.push('surface', 'wind')
  return { checked, notChecked }
}

// ── Buttons

/** "Fly the final climb": the last climb long enough to fly, or null (the button says why) */
export function finalClimbFlight(climbs: readonly DetectedClimb[]): FlightPart | null {
  for (let i = climbs.length - 1; i >= 0; i--) {
    const part = climbFlight(climbs[i])
    if (part) return part
  }
  return null
}

/** `Sunday_club_ride_62km`: the FIT file name of a checked route (accents off, safe on every file system) */
export function checkFileStem(routeName: string, distanceM: number): string {
  return `${dayNameStem(routeName)}_${Math.round(distanceM / 1000)}km`
}

/**
 * The FIT course points a check adds besides the water: one summit point per named col (on
 * the line, at its top) and the file's own course points that sit on the line (200 m), so
 * nothing the organiser marked is lost. Feed and meeting points keep their kind
 */
export function checkFitPois(
  data: ElevationPoint[],
  climbs: readonly Pick<DetectedClimb, 'peakIdx'>[],
  names: ReadonlyMap<number, ClimbName>,
  existing: readonly CoursePoint[],
  already: readonly Pick<POI, 'id'>[] = [],
): POI[] {
  const out: POI[] = []
  const ids = new Set(already.map((p) => p.id))
  for (const c of climbs) {
    const name = names.get(c.peakIdx)
    const p = data[c.peakIdx]
    if (!name || !p) continue
    const id = `${COL_POINT_PREFIX}${name.colId}`
    if (ids.has(id)) continue
    ids.add(id)
    out.push({ id, name: colPointName(name.name, name.ele), category: 'mountain', lat: p.lat, lng: p.lng, distanceFromRoute: 0, distanceAlongRoute: Math.round(p.distance) })
  }
  existing.forEach((cp, i) => {
    if (!Number.isFinite(cp.lat) || !Number.isFinite(cp.lng)) return
    const off = distanceToRouteM(data, cp.lat, cp.lng)
    const snap = snapToRoute(data, cp.lat, cp.lng)
    if (!snap || off > NOTE_MAX_OFF_ROUTE_M) return
    const text = coursePointText(cp.name || '')
    out.push({
      id: `file-point-${i}`,
      name: fitText(text) || 'Point',
      category: coursePointKind(cp) ?? 'generic',
      lat: cp.lat,
      lng: cp.lng,
      distanceFromRoute: Math.round(off),
      distanceAlongRoute: Math.round(snap.distanceAlongRoute),
    })
  })
  return out.sort((a, b) => a.distanceAlongRoute - b.distanceAlongRoute)
}
