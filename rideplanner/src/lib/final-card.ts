import type { SurfaceSegment } from '../types'
import type { DetectedClimb } from './climbs'
import type { CrosswindSector, EchelonSide } from './crosswind'
import { lastDescent, type Descent } from './descents'
import { FINAL_SECTORS_MIN_ROUTE_M, finalCobbles, isMajorClimb, nextKmGrad, steepestInWindow, type ClimbNames, type SectorSample } from './final-sectors'

// The final-10 km print card (Léa): what a DS reads out for the finale, on a card a rider
// can tape to the stem. Pure: the roadbook feeds it the profile, the climbs (climbsFor),
// the descents (descentsFor), the crosswind sectors of a fresh forecast and the surface.
// Figures only, and the precision rule holds: steepest 500 m, never a 100 m figure, no
// danger ratings, no speeds.

/** The window the card covers, metres before the finish */
export const FINAL_CARD_WINDOW_M = 10_000
/** Km-to-go markers, each with the gradient of the km that follows it */
export const FINAL_CARD_MARKERS_KM = [10, 5, 3, 2, 1] as const
/** A crosswind sector clipped to the window shorter than this is not worth a line */
const WIND_MIN_M = 50

export interface FinalCardClimb {
  /** 'climb': the last major climb (>= 3 km or >= 150 m D+) topping out in the window; 'rise': a smaller one after it */
  kind: 'climb' | 'rise'
  /** peakIdx of the climb, so the caller can name it (useRouteClimbs names) */
  peakIdx: number
  /** 1-based, as "Climb N" on the profile */
  n: number
  lengthKm: number
  gain: number
  avgGrad: number
  /**
   * Steepest 500 m (%): the climb's own when it lies in the window (the climb card's figure,
   * its listed side's when it rides one: lib/climb-time climbMax500), else the steepest 500 m
   * of the part inside the window (`max500Window`, the sectors' "Win500"). Null when that
   * part is under 600 m: never the 100 m max
   */
  max500: number | null
  max500Window: boolean
  /** Km to go at the start of that 500 m */
  max500ToGoKm: number | null
  /** Km to go at the top */
  topToGoKm: number
}

export interface FinalCardDescent {
  /** The route's final descent ("Last descent" tag) */
  last: boolean
  /** Km to go at its top (it may start before the window) */
  topToGoKm: number
  lengthKm: number
  /** Average gradient, % (negative) */
  avgGrad: number
  /** Steepest 500 m (negative %) and km to go at its start, when it reaches into the window */
  steepest: { grad: number; toGoKm: number } | null
}

export interface FinalCardMarker {
  km: number
  /** Gradient of the next km (%); null when the profile has no samples there */
  grad: number | null
}

export type FinalCardWind =
  /** No fresh forecast on: the card says "wind: not loaded", never a guess */
  | { state: 'off' }
  /** Forecast on: the strong-crosswind sectors inside the window (may be empty) */
  | { state: 'on'; sectors: { fromToGoKm: number; toToGoKm: number; side: EchelonSide }[] }

export interface FinalCardCobbles {
  fromToGoKm: number
  toToGoKm: number
  lengthKm: number
}

export interface FinalCard {
  /** Route length, metres */
  total: number
  /** The last major climb topping out in the window, then a finish rise after it: 0 to 2 rows */
  climbs: FinalCardClimb[]
  descent: FinalCardDescent | null
  markers: FinalCardMarker[]
  wind: FinalCardWind
  cobbles: FinalCardCobbles[]
}

export interface FinalCardInput {
  data: SectorSample[]
  /** climbsFor(data): the profile's climbs, in route order */
  climbs: DetectedClimb[]
  /** descentsFor(data), or [] on a sparse profile (profileDensity !== 'ok') */
  descents: readonly Descent[]
  /** Crosswind sectors (route km) of a fresh forecast; null when no forecast is on */
  crosswind: readonly CrosswindSector[] | null
  surface: SurfaceSegment[] | null
  /**
   * Shortest profile that gets a card, metres. Default FINAL_SECTORS_MIN_ROUTE_M (the whole-
   * route card, like the sectors option); 0 on a day's or a pack stage's sheet, where every
   * page carries its own card, however short
   */
  minLengthM?: number
  /** Climb names by peakIdx (useRouteClimbs): a climb on a listed side shows that side's max */
  names?: ClimbNames
}

const round1 = (x: number) => Math.round(x * 10) / 10

/**
 * The card's figures for the last FINAL_CARD_WINDOW_M of the route:
 * - the last major climb whose top is in the window (its foot may be further back; lib/final-
 *   sectors rule, >= 3 km or >= 150 m D+), then a smaller finish rise after it, each with its
 *   steepest 500 m (the part inside the window when its own lies before it) and the km to go
 *   at its top;
 * - the final descent when it reaches into the window, tagged "Last descent" when it is the
 *   route's (lib/descents lastDescent), with its steepest 500 m if that lies in the window;
 * - km markers 10/5/3/2/1 with the next km's gradient;
 * - the crosswind sectors clipped to the window (lib/crosswind, the one wind rule), or 'off';
 * - the cobbled stretches in the window (lib/final-sectors rule).
 * Null on routes shorter than FINAL_SECTORS_MIN_ROUTE_M, like the sectors option
 */
export function finalCardData({ data, climbs, descents, crosswind, surface, minLengthM = FINAL_SECTORS_MIN_ROUTE_M, names }: FinalCardInput): FinalCard | null {
  if (data.length < 2) return null
  const total = data[data.length - 1].distance
  if (total <= 0 || total < minLengthM) return null
  const windowStart = total - FINAL_CARD_WINDOW_M
  const toGo = (m: number) => round1((total - m) / 1000)

  const topsInWindow = (c: DetectedClimb) => c.endDist >= windowStart && c.endDist <= total
  const row = (c: DetectedClimb, kind: FinalCardClimb['kind']): FinalCardClimb => {
    const steep = steepestInWindow(data, c, windowStart, names?.get(c.peakIdx))
    return {
      kind,
      peakIdx: c.peakIdx,
      n: climbs.indexOf(c) + 1,
      lengthKm: round1(c.climbDist / 1000),
      gain: c.gain,
      avgGrad: c.avgGrad,
      max500: steep?.grad ?? null,
      max500Window: steep ? !steep.own : false,
      max500ToGoKm: steep ? toGo(steep.at) : null,
      topToGoKm: toGo(c.endDist),
    }
  }
  const reversed = [...climbs].reverse()
  const major = reversed.find((c) => topsInWindow(c) && isMajorClimb(c)) ?? null
  const rise = reversed.find((c) => topsInWindow(c) && !isMajorClimb(c) && (!major || c.startDist >= major.endDist)) ?? null
  const cardClimbs = [...(major ? [row(major, 'climb')] : []), ...(rise ? [row(rise, 'rise')] : [])]

  let descent: FinalCardDescent | null = null
  const d = descents.length > 0 ? descents[descents.length - 1] : null
  if (d && d.endDist > windowStart) {
    const s = d.steepest
    descent = {
      last: lastDescent(descents, total) === d,
      topToGoKm: toGo(d.startDist),
      lengthKm: round1(d.lengthM / 1000),
      avgGrad: d.avgGrad,
      steepest: s && s.end * 1000 > windowStart ? { grad: s.grad, toGoKm: toGo(Math.max(s.start * 1000, windowStart)) } : null,
    }
  }

  const markers: FinalCardMarker[] = FINAL_CARD_MARKERS_KM.map((km) => {
    const at = total - km * 1000
    return { km, grad: at >= 0 ? nextKmGrad(data, at) : null }
  })

  const wind: FinalCardWind = crosswind === null
    ? { state: 'off' }
    : {
        state: 'on',
        sectors: crosswind
          .map((s) => ({ from: Math.max(s.fromKm * 1000, windowStart), to: Math.min(s.toKm * 1000, total), side: s.side }))
          .filter((s) => s.to - s.from >= WIND_MIN_M)
          .map((s) => ({ fromToGoKm: toGo(s.from), toToGoKm: toGo(s.to), side: s.side })),
      }

  const cobbles = finalCobbles(data, surface, FINAL_CARD_WINDOW_M).map((c) => ({
    fromToGoKm: toGo(c.from),
    toToGoKm: toGo(c.to),
    lengthKm: round1((c.to - c.from) / 1000),
  }))

  return { total, climbs: cardClimbs, descent, markers, wind, cobbles }
}

/** A day of a multi-day route, in route metres (lib/stages StageLeg bounds) */
export interface FinalCardLeg {
  startM: number
  endM: number
}

/**
 * The crosswind sectors of a fresh forecast (route km) on one day: the ones that overlap it,
 * cut at its ends and re-based to day km. null (no forecast) stays null
 */
export function legCrosswind(crosswind: readonly CrosswindSector[] | null, leg: FinalCardLeg): CrosswindSector[] | null {
  if (crosswind === null) return null
  const from = leg.startM / 1000
  const to = leg.endM / 1000
  return crosswind
    .filter((s) => s.toKm > from && s.fromKm < to)
    .map((s) => ({ fromKm: Math.max(s.fromKm, from) - from, toKm: Math.min(s.toKm, to) - from, side: s.side }))
}

export interface SheetFinalCardInput extends Omit<FinalCardInput, 'minLengthM'> {
  /**
   * The day this sheet covers, or null for the whole route. With a day, `data`, `climbs`,
   * `descents` and `surface` are already the day's (sliceProfile, re-based to day km) and
   * `crosswind` is in route km
   */
  leg: FinalCardLeg | null
  /** A pack stage's sheet (its own route): a card at any length, like a day */
  everyPage?: boolean
}

/**
 * The final card a roadbook sheet prints: the whole route's finish on the whole-route sheet,
 * each day's own finish on a day's sheet (its last climb, last descent and km-to-go gradients,
 * measured from that day's finish). A day or pack stage gets a card at any length; a day
 * with no climb in its last 10 km gets a card that says so
 */
export function sheetFinalCard({ leg, everyPage = false, crosswind, ...input }: SheetFinalCardInput): FinalCard | null {
  return finalCardData({
    ...input,
    crosswind: leg ? legCrosswind(crosswind, leg) : crosswind,
    minLengthM: leg || everyPage ? 0 : FINAL_SECTORS_MIN_ROUTE_M,
  })
}
