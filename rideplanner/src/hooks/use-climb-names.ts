import { useEffect, useMemo, useState } from 'react'
import type { TFunction } from 'i18next'
import type { ElevationPoint } from '../types'
import { climbsFor, type DetectedClimb } from '../lib/climbs'
import { climbSpanBboxes, climbTopsBbox, colInnerPeaks, curatedColsNearTops, nameClimbs, repeatPasses, viaClimbs, type ClimbName, type ClimbVia, type ColDetail, type ColSummary } from '../lib/cols'
import { colDetail, colsInBbox } from '../services/cols'
import { sideRuleFor } from '../lib/check-sides'

const NONE: ReadonlyMap<number, ClimbName> = new Map()
const NO_VIA: ReadonlyMap<number, ClimbVia> = new Map()

export interface RouteClimbs {
  climbs: DetectedClimb[]
  /** Col names keyed by peakIdx: the col at the climb's top */
  names: ReadonlyMap<number, ClimbName>
  /**
   * The col a climb rides over on its way up, for the climbs no col names by their top
   * ("via Col de la Forclaz, km 12.4"), keyed by peakIdx. Never a side
   */
  via: ReadonlyMap<number, ClimbVia>
}

interface Result extends RouteClimbs {
  for: ElevationPoint[]
}

/**
 * The climbs of a profile and their col names: one small /cols request around the climbs'
 * tops (cached per session), then the curated sides of the matched cols. `onNames` gets the
 * names without sides first (a quick header); the promise resolves with the final ones.
 * Rejects when the /cols request fails; a side request that fails leaves that col's sides
 * unchecked (`sidesChecked` false: "don't know", never "not a listed side")
 */
export async function loadRouteClimbs(
  elevationData: ElevationPoint[],
  baseClimbs: DetectedClimb[] = climbsFor(elevationData),
  onNames?: (climbs: RouteClimbs) => void,
  opts: { via?: boolean } = {},
): Promise<RouteClimbs> {
  const box = climbTopsBbox(elevationData, baseClimbs)
  if (!box) return { climbs: baseClimbs, names: NONE, via: NO_VIA }
  const cols = await colsInBbox(box)
  const colPeaks = cols.length > 0 ? colInnerPeaks(elevationData, baseClimbs, cols) : new Set<number>()
  const climbs = colPeaks.size > 0 ? climbsFor(elevationData, colPeaks) : baseClimbs
  // No sides loaded yet: the names alone (sidesChecked false for cols with sides)
  const first = cols.length > 0 ? nameClimbs(elevationData, climbs, cols, new Map()) : NONE
  // A col topped twice (out and back over it): the second pass is named without a side
  if (first.size > 0) onNames?.({ climbs, ...repeatPasses(elevationData, first, NO_VIA) })
  // The matched cols with curated sides, and the curated cols near a top that the pin missed:
  // a resort's pin sits in the village, while its sides end where the road tops out
  const withSides = [...new Set([
    ...[...first.values()].map((n) => n.colId).filter((id) => cols.find((c) => c.id === id)?.hasVersants),
    ...curatedColsNearTops(elevationData, climbs, cols),
  ])]
  const sidesP = withSides.length === 0
    ? Promise.resolve(first)
    : Promise.all(withSides.map((id) => colDetail(id).catch(() => null))).then((details) => {
      const byId = new Map<string, ColDetail>()
      for (const d of details) if (d) byId.set(d.id, d)
      // A line we didn't route (a checked or imported file) reads its sides by build B's
      // matcher, run once over the cols whose sides loaded (lib/check-sides)
      return nameClimbs(elevationData, climbs, cols, byId, sideRuleFor(elevationData, byId))
    })
  const viaP = opts.via ? loadVia(elevationData, climbs, first) : Promise.resolve(NO_VIA)
  const [names, via] = await Promise.all([sidesP, viaP])
  return { climbs, ...repeatPasses(elevationData, names, via) }
}

/**
 * The "via" cols of the climbs no col names by their top: a /cols request around those
 * climbs' spans (a few small boxes, cached per session). A failure leaves them unnamed
 */
async function loadVia(
  elevationData: ElevationPoint[],
  climbs: DetectedClimb[],
  named: ReadonlyMap<number, ClimbName>,
): Promise<ReadonlyMap<number, ClimbVia>> {
  const open = climbs.filter((c) => !named.has(c.peakIdx))
  if (open.length === 0) return NO_VIA
  const boxes = climbSpanBboxes(elevationData, open, (c) => c.gain)
  const lists = await Promise.all(boxes.map((b) => colsInBbox(b).catch((): ColSummary[] => [])))
  const byId = new Map<string, ColSummary>()
  for (const list of lists) for (const c of list) byId.set(c.id, c)
  if (byId.size === 0) return NO_VIA
  const via = viaClimbs(elevationData, open, [...byId.values()], named)
  return via.size > 0 ? via : NO_VIA
}

/**
 * The route's climbs and their col names (loadRouteClimbs). Names are a bonus: on any
 * failure the climbs simply stay "Climb N". A climb merged across a short dip is split
 * again when the top of the dip turns out to be a named col (the climbs change once, when
 * cols load)
 */
export function useRouteClimbs(elevationData: ElevationPoint[]): RouteClimbs {
  const baseClimbs = useMemo(() => climbsFor(elevationData), [elevationData])
  const bbox = useMemo(() => climbTopsBbox(elevationData, baseClimbs), [elevationData, baseClimbs])
  const bboxKey = bbox?.join(',') ?? ''
  const [result, setResult] = useState<Result | null>(null)

  useEffect(() => {
    if (!bboxKey) return
    let cancelled = false
    const keep = (r: RouteClimbs) => {
      // Nothing matched: the climbs keep their numbers (and no re-render)
      if (cancelled || (r.names.size === 0 && r.via.size === 0)) return
      setResult({ for: elevationData, climbs: r.climbs, names: r.names, via: r.via })
    }
    loadRouteClimbs(elevationData, baseClimbs, keep, { via: true })
      .then(keep)
      .catch(() => {
        // No names this time: the climbs keep their numbers
      })
    return () => { cancelled = true }
  }, [bboxKey, elevationData, baseClimbs])

  return useMemo(
    () => (result && result.for === elevationData
      ? { climbs: result.climbs, names: result.names, via: result.via }
      : { climbs: baseClimbs, names: NONE, via: NO_VIA }),
    [result, elevationData, baseClimbs],
  )
}

/**
 * "Col du Galibier (from Valloire)", "Col du Galibier (2642 m)", "Col de la Forclaz 1147 m
 * · km 12.4" (a col the climb passes on its way up, `via`), or "Climb 2". `withSide: false`
 * for the cards that carry the side on their own line (ClimbSideLine). A height beside a
 * col's name is always that col's own map height, never the climb's measured top (the
 * strip's "Top" figure)
 */
export function climbTitle(t: TFunction, name: ClimbName | undefined, n: number, withSide = true, via?: ClimbVia): string {
  if (!name && via) return viaTitle(t, via)
  if (!name) return t('rideSheet.climb', { n })
  if (withSide && name.startName) return t('cols.nameFrom', { name: name.name, place: name.startName })
  if (name.ele !== null) return t('cols.nameEle', { name: name.name, ele: Math.round(name.ele) })
  return name.name
}

/**
 * The roadbook's line for a climb: "Col du Galibier, 2642 m" (the col's own height), "Col
 * X · top 1480 m" when the col has no height (the route's top, labelled as such), or
 * "Climb 3, top 1480 m" when no col (curated or OSM) matches. The side is its own line
 * under it (ClimbSideLine)
 */
export function roadbookClimbLine(t: TFunction, name: ClimbName | undefined, n: number, topEle: number, via?: ClimbVia): string {
  if (!name && via) return t('roadbook.climbVia', { title: viaTitle(t, via), ele: Math.round(topEle) })
  if (!name) return t('roadbook.climbTop', { n, ele: Math.round(topEle) })
  if (name.ele === null) return t('roadbook.climbNamedTop', { name: name.name, ele: Math.round(topEle) })
  return t('roadbook.climbNamed', { name: name.name, ele: Math.round(name.ele) })
}

/**
 * "Col de la Forclaz 1147 m · km 12.4": the col's own map height (left out when it has
 * none, never the route's) and its km on the route, one decimal
 */
export function viaTitle(t: TFunction, via: ClimbVia): string {
  return t('cols.viaName', { name: via.name, detail: viaDetail(t, via) })
}

/**
 * The part after a via col's name, "1147 m · km 12.4" ("· km 12.4" without a height): it
 * stays whole on a narrow screen, only the name truncates
 */
export function viaDetail(t: TFunction, via: ClimbVia): string {
  const km = (via.distance / 1000).toFixed(1)
  return via.ele !== null ? t('cols.viaDetail', { ele: Math.round(via.ele), km }) : t('cols.viaDetailNoEle', { km })
}

/** Short labels for the profile's summit ticks: the col's name alone */
export function peakLabelsFrom(names: ReadonlyMap<number, ClimbName>): ReadonlyMap<number, string> {
  const out = new Map<number, string>()
  for (const [idx, n] of names) out.set(idx, n.name)
  return out
}
