// Print all's cover page: one row per stage of a Team pack, in the pack order, with the
// figures each stage page prints. Pure: the start, the rider and the col names are passed in.
//
// The same numbers as the stage pages, never recomputed another way:
// - km and D+ are the stage sheet's header figures (sheetFigures over the route stats:
//   computeRouteStats, the one D+ rule of lib/elevation-gain). one-number.test checks it.
// - the finish is the sheet's finish in still air: the ride-time model from the start.
// - the col is the last climb on a curated side ("Col X (from Y)"); a climb on no listed
//   side never stands in for one, and a stage whose sides could not be checked says so.

import type { ElevationPoint } from '../types'
import type { DetectedClimb } from './climbs'
import type { ClimbName } from './cols'
import { climbSideOf } from './cols'
import { sheetFigures } from './roadbook'
import { computeRouteStats } from './route-stats'
import { rideTimes, type Rider } from './ride-time'
import { hasGainData } from './target-check'

/** The stage's last listed col, none, or not known (cols not loaded, sides not checked) */
export type CoverCol =
  | { kind: 'col'; name: string; place: string }
  | { kind: 'none' }
  | { kind: 'unknown' }

/** What a stage's climbs and col names are known to be when the cover prints */
export type CoverClimbs =
  | { status: 'ready'; climbs: readonly DetectedClimb[]; names: ReadonlyMap<number, ClimbName> }
  | { status: 'loading' | 'failed' }

export interface CoverStage {
  name: string
  data: { elevationData: ElevationPoint[]; totalDistance: number }
  /** The stage's usable start (ms), or null: "NO START SET" */
  start: number | null
}

export interface CoverRow {
  /** 1-based, in the pack order */
  n: number
  name: string
  /** Metres, the stage sheet's distance */
  distance: number
  /** Metres, the stage sheet's D+ (rounded); null for a file without elevation data ("—") */
  gain: number | null
  start: number | null
  /** ms, still air; null without a start (or without a profile to time) */
  finish: number | null
  /**
   * Whole minutes of riding in still air, as the stage page prints its riding time
   * (formatElapsed rounds). null without elevation data: a flat 0 m line would time a
   * mountain stage as a flat one, so it never counts in a week's time
   */
  minutes: number | null
  col: CoverCol
}

export interface CoverTotals {
  /** Tenths of a km: the sum of the km the rows print, so the column adds up on paper */
  kmTenths: number
  /** Metres: the sum of the D+ the rows print, stages without elevation data left out */
  gain: number
  /** Stages left out of `gain` (no elevation data): the total then carries a footnote */
  gainMissing: number
}

/**
 * The stage sheet's header figures: what RoadbookSheet prints for a pack row (selectRouteStats
 * on the row's route, then sheetFigures for the whole route). gain is null when the file has
 * no elevation data (no profile, or a flat 0 m line): the sheet and the cover print "—",
 * never "0 m"
 */
export function stageFigures(data: CoverStage['data']): { distance: number; gain: number | null } {
  const stats = data.elevationData.length > 1 ? computeRouteStats(data.elevationData) : { distance: data.totalDistance, gain: 0 }
  const { distance, gain } = sheetFigures(null, stats)
  return { distance, gain: hasGainData(data.elevationData) ? gain : null }
}

/** km with one decimal, as the stage sheet prints it ("123.4") */
export const km1 = (m: number) => (m / 1000).toFixed(1)

/** The printed km in tenths (12.3 km -> 123), from the very string the row prints */
export const kmTenths = (m: number) => Math.round(Number(km1(m)) * 10)

/** The finish in still air from `start`, the stage sheet's arrival without wind */
export function stageFinish(elevationData: readonly ElevationPoint[], start: number | null, rider: Rider): number | null {
  if (start === null || elevationData.length < 2) return null
  const times = rideTimes(elevationData, rider)
  return start + times[times.length - 1] * 1000
}

/** Still-air riding seconds of a whole stage (the ride-time model), null without a profile */
function stageSeconds(elevationData: readonly ElevationPoint[], rider: Rider): number | null {
  if (elevationData.length < 2) return null
  const times = rideTimes(elevationData, rider)
  return times[times.length - 1]
}

/**
 * The last climb on the stage that rides a curated side. Climbs are read from the finish
 * back: a climb with no col or on no listed side is passed over; a climb whose col sides
 * were not checked stops the search with "unknown" (an earlier listed col might not be the last)
 */
export function lastListedCol(climbs: CoverClimbs): CoverCol {
  if (climbs.status !== 'ready') return { kind: 'unknown' }
  const byTop = [...climbs.climbs].sort((a, b) => b.peakIdx - a.peakIdx)
  for (const climb of byTop) {
    const name = climbs.names.get(climb.peakIdx)
    if (!name) continue
    const side = climbSideOf(name)
    if (!side) return { kind: 'unknown' }
    if (side.kind === 'side') return { kind: 'col', name: name.name, place: side.place }
  }
  return { kind: 'none' }
}

/** One cover row per stage, in the given (pack) order */
export function coverRows(stages: readonly CoverStage[], climbs: readonly CoverClimbs[], rider: Rider): CoverRow[] {
  return stages.map((stage, i) => {
    const { distance, gain } = stageFigures(stage.data)
    // One run of the ride-time model per stage: the finish and the riding time read it
    const seconds = stageSeconds(stage.data.elevationData, rider)
    return {
      n: i + 1,
      name: stage.name,
      distance,
      gain,
      start: stage.start,
      finish: stage.start !== null && seconds !== null ? stage.start + seconds * 1000 : null,
      minutes: seconds !== null && gain !== null ? Math.max(0, Math.round(seconds / 60)) : null,
      col: lastListedCol(climbs[i] ?? { status: 'loading' }),
    }
  })
}

/**
 * The totals row: the sums of what the rows print. The D+ adds up the stages with elevation
 * data only and counts the others, so the total never passes a missing figure off as 0
 */
export function coverTotals(rows: readonly CoverRow[]): CoverTotals {
  return rows.reduce(
    (t, r) => ({
      kmTenths: t.kmTenths + kmTenths(r.distance),
      gain: t.gain + (r.gain ?? 0),
      gainMissing: t.gainMissing + (r.gain === null ? 1 : 0),
    }),
    { kmTenths: 0, gain: 0, gainMissing: 0 },
  )
}

/** "123.4" for the totals row */
export const formatKmTenths = (tenths: number) => (tenths / 10).toFixed(1)
