/**
 * The roadbook sheet's facts line (water, surface, main roads, crosswind) for the whole route
 * or one day / stage. Each fact is a measured figure on this sheet's stretch, or says plainly
 * that it is missing: never a max, a rating or an estimate.
 *
 * Pure: the sheet passes the route-level data it already has, these slice it to its bounds.
 * With `bounds` covering the whole route (a single stage) each fact equals the whole-route one
 */
import type { MainRoadsReason, RoadClassSegment, RoadStats, RoutingProfile, SurfaceSegment } from '../types'
import type { CrosswindSector } from './crosswind'
import { legCrosswind } from './final-card'
import { computeRefillGaps, type RefillGap } from './refill-gaps'
import { clipStretches, roadStatsFromClasses } from './road-classes'
import { mainRoadShare } from './route-stats'
import { sliceSurface, surfaceCoverage } from './surface'

/** The stretch a sheet covers, in route metres. `last`: the route's finish is in it */
export interface SheetBounds {
  startM: number
  endM: number
  last: boolean
}

// ── Water ────────────────────────────────────────────────────────────────────

export type WaterFact =
  | {
      state: 'measured'
      /** Longest stretch between two refills on the sheet (its start and end count), sheet metres */
      longest: RefillGap
      /** Refills the rider can use on the sheet (open at the ETA or unknown hours) */
      refills: number
    }
  | { state: 'not-searched' }

/** The refill check's result: where the rider can refill, and the whole route's longest stretch */
export interface RefillCheck {
  stops: readonly { at: number }[]
  longest: RefillGap
}

/**
 * The longest gap and the refill count on the sheet, from the refill check (null: not
 * searched for this line). A day's start and end count as refills, like the route's
 */
export function waterFact(check: RefillCheck | null, bounds: SheetBounds | null): WaterFact {
  if (!check) return { state: 'not-searched' }
  if (!bounds) return { state: 'measured', longest: check.longest, refills: check.stops.length }
  const length = bounds.endM - bounds.startM
  const inside = check.stops.filter((s) => s.at >= bounds.startM && (s.at < bounds.endM || (bounds.last && s.at <= bounds.endM)))
  const { longest } = computeRefillGaps(inside.map((s) => s.at - bounds.startM), length)
  if (!longest) return { state: 'not-searched' }
  return { state: 'measured', longest, refills: inside.length }
}

// ── Surface ──────────────────────────────────────────────────────────────────

export type SurfaceFact =
  | { state: 'measured'; segments: SurfaceSegment[] }
  /** Under 20% of the sheet's stretch is tagged: "Surface: mostly not tagged" */
  | { state: 'mostly-untagged' }
  /** Nothing read for this line (no data, the lookup failed, or still reading) */
  | { state: 'none' }

/** The route's surface stretches on the sheet, in sheet metres, behind the same 20% gate */
export function surfaceFact(segments: SurfaceSegment[] | null, bounds: SheetBounds | null): SurfaceFact {
  const sheet = segments && bounds ? sliceSurface(segments, bounds.startM, bounds.endM) : segments
  const coverage = surfaceCoverage(sheet)
  if (coverage === 'tagged' && sheet) return { state: 'measured', segments: sheet }
  return coverage === 'mostly-untagged' ? { state: 'mostly-untagged' } : { state: 'none' }
}

// ── Main roads ───────────────────────────────────────────────────────────────

/**
 * Why there is no main-roads figure (types MainRoadsReason), printed "not measured (<reason>)".
 * A day sheet of a route measured as a whole but without stretches to cut (a col detour
 * spliced into it) says 'edited'; a day the stretches don't reach says 'none'
 */
export type MainRoadsMissing = MainRoadsReason

export type MainRoadsFact =
  | { state: 'measured'; km: number; pct: number }
  | { state: 'missing'; reason: MainRoadsMissing }

export interface MainRoadsInput {
  /** The route's road-class km (fresh line only), null when unknown */
  roadStats: RoadStats | null
  /** The stretches they were summed from, when the router sent them */
  roadClasses: readonly RoadClassSegment[] | null | undefined
  /** Why `roadStats` is null, when it is (useRouteQuality); null: still routing */
  missing: MainRoadsMissing | null
}

/** Km and share on trunk + primary roads on the sheet, cut from the route's stretches */
export function mainRoadsFact({ roadStats, roadClasses, missing }: MainRoadsInput, bounds: SheetBounds | null): MainRoadsFact {
  if (!roadStats) return { state: 'missing', reason: missing ?? 'routing' }
  if (!bounds) return { state: 'measured', ...mainRoadShare(roadStats) }
  if (!roadClasses || roadClasses.length === 0) return { state: 'missing', reason: 'edited' }
  // The last day runs to the stretches' own end: the router's line can end a few metres past the profile
  const day = roadStatsFromClasses(clipStretches(roadClasses, bounds.startM, bounds.last ? Infinity : bounds.endM, -bounds.startM))
  return day ? { state: 'measured', ...mainRoadShare(day) } : { state: 'missing', reason: 'none' }
}

// ── Crosswind ────────────────────────────────────────────────────────────────

/**
 * Why there is no crosswind figure, with what to do about it:
 * - off: the wind layer is off (or has no forecast): "not loaded · turn on the wind layer"
 * - stale: the layer's forecast is for an older version of the route: "refresh the wind"
 * - beyond: the sheet's start is more than 7 days away: "forecast opens 7 days before"
 */
export type CrosswindMissing = 'off' | 'stale' | 'beyond'

export type CrosswindFact =
  | {
      state: 'measured'
      /** Whole km with a strong side wind on the sheet */
      km: number
      /** When the forecast was fetched (its oldest sample), null when the samples don't say */
      fetchedAt: number | null
    }
  | { state: 'missing'; reason: CrosswindMissing }

export interface CrosswindInput {
  /** The fresh forecast's sectors in route km, null without one */
  sectors: readonly CrosswindSector[] | null
  fetchedAt: number | null
  /** The sheet's start is more than 7 days away */
  beyondWindow: boolean
  /** The wind layer is on with a forecast for an older version of the route */
  stale?: boolean
}

/** Metres in the sectors: the same total the wind strip and the stats show */
function sectorMetres(sectors: readonly CrosswindSector[]): number {
  return sectors.reduce((sum, s) => sum + (s.toKm - s.fromKm) * 1000, 0)
}

/** Km of strong crosswind on the sheet (legCrosswind cuts the route's sectors to it) */
export function crosswindFact({ sectors, fetchedAt, beyondWindow, stale = false }: CrosswindInput, bounds: SheetBounds | null): CrosswindFact {
  if (beyondWindow) return { state: 'missing', reason: 'beyond' }
  if (!sectors) return { state: 'missing', reason: stale ? 'stale' : 'off' }
  const sheet = bounds ? legCrosswind(sectors, bounds) ?? [] : sectors
  return { state: 'measured', km: Math.round(sectorMetres(sheet) / 1000), fetchedAt }
}

// ── Words ────────────────────────────────────────────────────────────────────

export interface SheetFacts {
  water: WaterFact
  surface: SurfaceFact
  /** The surface of this line is still being read (Print all waits for it) */
  surfaceLoading: boolean
  mainRoads: MainRoadsFact
  crosswind: CrosswindFact
}

/** Each fact's printed value, as chunks that never break inside ("38 km", "07:40") */
export interface FactChunks {
  water: string[]
  surface: string[]
  mainRoads: string[]
  crosswind: string[]
}


type Translate = (key: string, options?: Record<string, unknown>) => string

/**
 * "not measured", "(Road profile)": why there is no main-roads figure, as two chunks. The
 * screen joins them; the sheet's 44 mm cell may wrap between them. The reason holds
 * no-break spaces: it never breaks inside its parentheses, on screen or paper
 */
export function mainRoadsMissingWords(t: Translate, reason: MainRoadsMissing, profile: RoutingProfile = 'road'): [string, string] {
  // An engine without road types reads as the profile pill the rider picked ("Road profile"):
  // never a router or server name
  const vars = { profile: t(`plan.profileShort.${profile}`) }
  return [t('routeStats.mainRoadsNotMeasured'), `(${t(`routeStats.mainRoadsReason.${reason}`, vars)})`.replace(/ /g, '\u00a0')]
}

/**
 * "not loaded", "· turn on the wind layer": what is missing, then what to do. The same words
 * on the facts line, the final-10 card and the screen
 */
export function crosswindMissingWords(t: Translate, reason: CrosswindMissing): [string, string] {
  return [t(`routeStats.crosswindMissing.${reason}`), `· ${t(`routeStats.crosswindNext.${reason}`)}`]
}

/**
 * The words after each label: a figure, or what is missing ("not checked yet", "not measured
 * (Road profile)", "not loaded · turn on the wind layer"). `surfaceSummary` is the app's one
 * surface sentence (hooks/use-surface), split at its " · " so each share stays whole. `clock`
 * formats the forecast's fetch time. `stampClock`: the time the sheet's header stamp already
 * prints ("Forecast fetched 07:40"); the crosswind source then doesn't repeat it
 */
export function factChunks(
  t: Translate,
  facts: SheetFacts,
  surfaceSummary: (segments: SurfaceSegment[]) => string,
  clock: (date: Date) => string,
  stampClock: string | null = null,
  profile: RoutingProfile = 'road',
): FactChunks {
  const { water, surface, mainRoads, crosswind } = facts
  const fetched = crosswind.state === 'measured' && crosswind.fetchedAt !== null ? clock(new Date(crosswind.fetchedAt)) : null
  return {
    water: water.state === 'measured'
      ? [
          t('roadbook.facts.longest', { km: Math.round(water.longest.length / 1000) }),
          // No refill on the sheet: just the gap ("longest gap 10 km"), never "· 0 refills"
          ...(water.refills > 0 ? [`· ${t('roadbook.facts.refills', { count: water.refills })}`] : []),
        ]
      : [t('roadbook.facts.notChecked')],
    surface: surface.state === 'measured'
      ? surfaceSummary(surface.segments).split(' · ').map((part, i) => (i === 0 ? part : `· ${part}`))
      : surface.state === 'mostly-untagged'
        ? [t('roadbook.facts.mostlyUntagged')]
        : [facts.surfaceLoading ? t('surface.loading') : t('roadbook.facts.notMeasured')],
    mainRoads: mainRoads.state === 'measured'
      ? [t('routeStats.mainRoadsValue', { km: mainRoads.km, pct: mainRoads.pct })]
      : mainRoadsMissingWords(t, mainRoads.reason, profile),
    crosswind: crosswind.state === 'measured'
      ? [
          t('routeStats.crosswindValue', { km: crosswind.km }),
          `· ${fetched !== null && fetched !== stampClock ? t('roadbook.facts.source', { time: fetched }) : t('roadbook.facts.sourceOnly')}`,
        ]
      : crosswindMissingWords(t, crosswind.reason),
  }
}
