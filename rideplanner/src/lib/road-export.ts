// Road features in the planner's exports (council 22, RF2), for race lines only: the race page's
// palette (every listed feature in the final 20 km, RF1's list rule) as FIT course points and as
// roadbook rows. It reads the line's landing file (races/landing/<key>.json, built offline from
// races/features/<key>.json): no Overpass, no Mapillary, no call of any kind.
//
// Binding (council 22 rulings): no danger word, no score, no ranking; the FIT course point type
// is always `generic`, never `danger`; km are the features file's own metres (the page's km).
// Pure: no React, no store (road-export.test.ts).

import type { POI } from '../types'
import type { RaceLandingRoad, RaceRoadPoint } from './race-landing'
import { FINISH_BLOCK_M, SUMMIT_BLOCK_M, type RoadSide } from './road-features'
import { fitText } from './route-notes'

/**
 * Course points per file, every kind together (CTO-set, RF2). Garmin Edge units are reported to
 * drop or truncate course points past about 100 on older models, so the file stays at 100. Road
 * features only take the room the other points leave: water, food, cols, sectors, descent tops
 * and the rider's notes are never displaced
 */
export const FIT_COURSE_POINT_BUDGET = 100

/** Id prefix of a road feature course point ("road-feature-226230") */
export const ROAD_POINT_PREFIX = 'road-feature-'

/**
 * The point's short Garmin name: the type and its one measured fact, ASCII but for the degree
 * sign, at most 15 UTF-8 bytes ("Bend 180° L", "Tunnel 40m", "Roundabout"). Never a warning word
 */
export function roadFitName(p: Pick<RaceRoadPoint, 'facts'>): string {
  const f = p.facts
  const name = (() => {
    switch (f.type) {
      case 'bend':
      case 'bendAfterDescent':
        return `Bend ${Math.round(f.angle)}° ${f.dir === 'left' ? 'L' : 'R'}`
      case 'roundabout':
        return 'Roundabout'
      case 'miniRoundabout':
        return 'Mini roundabout'
      case 'tunnel':
        return `Tunnel ${Math.round(f.lengthM)}m`
      case 'bridge':
        return `Bridge ${Math.round(f.lengthM)}m`
      case 'roadChange':
        return 'Road change'
      case 'surfaceChange':
        return 'Surface change'
      case 'levelCrossing':
        return f.tram ? 'Tram crossing' : 'Level crossing'
      case 'bump':
        return f.n > 1 ? `${f.n} speed bumps` : 'Speed bump'
      case 'chicane':
        return 'Chicane'
      case 'island':
        return 'Traffic island'
      case 'refuge':
        return 'Ped. refuge'
    }
  })()
  return fitText(name)
}

const ONE_LINE = new Set(['tunnel', 'bridge', 'levelCrossing', 'roadChange', 'surfaceChange'])

/** In the finish run-in (last 3 km) */
export const inFinish = (road: Pick<RaceLandingRoad, 'totalM'>, atM: number) => atM >= road.totalM - FINISH_BLOCK_M

/** In a summit's last km */
export const inSummitBlock = (road: Pick<RaceLandingRoad, 'summits'>, atM: number) =>
  road.summits.some((s) => atM >= s.atM - SUMMIT_BLOCK_M && atM <= s.atM)

/**
 * Which points go first when the file has no room for all of them: by block and kind, never by
 * a size or a score. 0 = bends after a descent, 1 = the finish run-in, 2 = a summit's last km,
 * 3 = one-off features (tunnel, bridge, level crossing, road or surface change), 4 = the rest
 * (other bends, roundabouts, islands...)
 */
export function roadFitGroup(road: Pick<RaceLandingRoad, 'totalM' | 'summits'>, p: Pick<RaceRoadPoint, 'type' | 'atM'>): number {
  if (p.type === 'bendAfterDescent') return 0
  if (inFinish(road, p.atM)) return 1
  if (inSummitBlock(road, p.atM)) return 2
  if (ONE_LINE.has(p.type)) return 3
  return 4
}

// ── One course point per spot (Léa's RF2 review, 2026-10-03)

/** A bend this close after the previous bend of a run joins it: one point for hairpin flights and pairs (m) */
export const BEND_RUN_GAP_M = 350
/** A run of bends spans at most this, from its first bend to its last (m) */
export const BEND_RUN_MAX_M = 1200
/** A road or surface change this soon after a roundabout is said by the roundabout's point (m) */
export const AFTER_ROUNDABOUT_M = 100
/**
 * Road feature course points per file at most (Léa: about 30 in the final 20 km). A cap, not a
 * minimum spacing: a spacing rule would drop the bend 30 m out of the Como tunnel, which she keeps
 */
export const ROAD_FIT_MAX = 30

const BENDS = new Set(['bend', 'bendAfterDescent'])
const ROUNDABOUTS = new Set(['roundabout', 'miniRoundabout'])
const CHANGES = new Set(['roadChange', 'surfaceChange'])

/** One course point: where it is (`lead`, the first feature) and every palette feature it says */
export interface RoadFitPoint {
  lead: RaceRoadPoint
  members: RaceRoadPoint[]
  name: string
}

/** "9 bends 1.2km", "2 bends 100m": a run's count and its span, at most 15 bytes */
export function bendRunName(n: number, spanM: number): string {
  const span = spanM >= 1000 ? `${(spanM / 1000).toFixed(1)}km` : `${Math.max(10, Math.round(spanM / 10) * 10)}m`
  return fitText(`${n} bends ${span}`)
}

/**
 * The palette as course points, one per spot, km order: a run of bends (each within
 * BEND_RUN_GAP_M of the one before, BEND_RUN_MAX_M at most end to end) is one point at its first
 * bend; a road or surface change within AFTER_ROUNDABOUT_M after a roundabout is the roundabout's
 * point. Everything else keeps its own point (a tunnel and the bend out of it stay two)
 */
export function roadFitPoints(road: Pick<RaceLandingRoad, 'points'>): RoadFitPoint[] {
  const out: RoadFitPoint[] = []
  for (const p of [...road.points].sort((a, b) => a.atM - b.atM)) {
    const prev = out[out.length - 1]
    const prevLast = prev?.members[prev.members.length - 1]
    if (prev && BENDS.has(p.type) && BENDS.has(prev.lead.type) && p.atM - prevLast.atM <= BEND_RUN_GAP_M && p.atM - prev.lead.atM <= BEND_RUN_MAX_M) {
      prev.members.push(p)
      prev.name = bendRunName(prev.members.length, p.atM - prev.lead.atM)
      continue
    }
    if (prev && CHANGES.has(p.type) && ROUNDABOUTS.has(prev.lead.type) && p.atM - prevLast.atM <= AFTER_ROUNDABOUT_M) {
      prev.members.push(p)
      continue
    }
    out.push({ lead: p, members: [p], name: roadFitName(p) })
  }
  return out
}

export interface RoadFit {
  /** The course points that go in, km order */
  pois: POI[]
  /** The points the palette makes (one per spot), at most ROAD_FIT_MAX: "n of total" when the file has no room for them all */
  total: number
}

/** A point's group: its first-going member's (roadFitGroup) */
const pointGroup = (road: Pick<RaceLandingRoad, 'totalM' | 'summits'>, pt: RoadFitPoint) => Math.min(...pt.members.map((m) => roadFitGroup(road, m)))

/** The points a file takes at most (ROAD_FIT_MAX, by roadFitGroup then nearest the finish), km order */
function chosenPoints(road: Pick<RaceLandingRoad, 'points' | 'totalM' | 'summits'>, room: number): RoadFitPoint[] {
  return roadFitPoints(road)
    .map((pt, i) => ({ pt, i, g: pointGroup(road, pt) }))
    .sort((a, b) => a.g - b.g || b.pt.lead.atM - a.pt.lead.atM || a.i - b.i)
    .slice(0, Math.max(0, Math.min(ROAD_FIT_MAX, room)))
    .sort((a, b) => a.pt.lead.atM - b.pt.lead.atM || a.i - b.i)
    .map(({ pt }) => pt)
}

/** How many road feature points a file takes with nothing else in it (the Check card's "in final 20 km") */
export const roadFitCount = (road: Pick<RaceLandingRoad, 'points' | 'totalM' | 'summits'>) => chosenPoints(road, Infinity).length

/**
 * The palette as course points in the room `others` leaves under the file budget, ROAD_FIT_MAX
 * at most. Over that, whole groups go first (roadFitGroup); inside a group, the points nearest
 * the finish first
 */
export function roadFitPois(road: Pick<RaceLandingRoad, 'points' | 'totalM' | 'summits'>, others: number, budget = FIT_COURSE_POINT_BUDGET): RoadFit {
  return {
    total: roadFitCount(road),
    pois: chosenPoints(road, budget - others).map(({ lead: p, name }) => ({
      id: `${ROAD_POINT_PREFIX}${Math.round(p.atM)}-${p.type}`,
      name,
      category: 'generic',
      lat: p.lat,
      lng: p.lng,
      distanceFromRoute: 0,
      distanceAlongRoute: Math.round(p.atM),
    })),
  }
}

/** The rider's road features FIT choice on this device (Export and share; off until asked) */
export const ROAD_FIT_KEY = 'rideplanner:road-fit:v1'

export function readRoadFitChoice(): boolean {
  try {
    return localStorage.getItem(ROAD_FIT_KEY) === '1'
  } catch {
    return false
  }
}

export function writeRoadFitChoice(on: boolean) {
  try {
    localStorage.setItem(ROAD_FIT_KEY, on ? '1' : '0')
  } catch {
    // Private mode or full storage: the toggle still works for this export
  }
}

// ── Roadbook rows

export type RoadbookRoadRow =
  | { kind: 'point'; point: RaceRoadPoint }
  /** "Last km · Civiglio (623 m)": a divider where the summit's last km starts */
  | { kind: 'summit'; atM: number; name: string; eleM: number }
  /** "Not mapped here: km a–b" */
  | { kind: 'gap'; atM: number; fromM: number; toM: number }

/**
 * The roadbook's road features page: the rows before the finish run-in (points, summit dividers
 * and coverage gaps in km order), then the finish block's points on their own
 */
export function roadbookRoadRows(road: Pick<RaceLandingRoad, 'points' | 'totalM' | 'summits' | 'gaps'>): { rows: RoadbookRoadRow[]; finish: RaceRoadPoint[] } {
  const finishFrom = road.totalM - FINISH_BLOCK_M
  const rank = (r: RoadbookRoadRow) => (r.kind === 'point' ? 1 : 0)
  const rows: RoadbookRoadRow[] = [
    ...road.points.filter((p) => p.atM < finishFrom).map((point) => ({ kind: 'point' as const, point })),
    ...road.summits.map((s) => ({ kind: 'summit' as const, atM: Math.max(0, s.atM - SUMMIT_BLOCK_M), name: s.name, eleM: s.eleM })),
    ...road.gaps.map((g) => ({ kind: 'gap' as const, atM: g.fromM, fromM: g.fromM, toM: g.toM })),
  ]
  const at = (r: RoadbookRoadRow) => (r.kind === 'point' ? r.point.atM : r.atM)
  rows.sort((a, b) => at(a) - at(b) || rank(a) - rank(b))
  return { rows, finish: road.points.filter((p) => p.atM >= finishFrom) }
}

// ── Row text (the race page's own wording and rounding: races/road-features-section.ts)

export type RoadLang = 'en' | 'fr' | 'es'
type Tr = (key: string, vars?: Record<string, string | number>) => string

const LOCALE: Record<RoadLang, string> = { en: 'en-GB', fr: 'fr-FR', es: 'es-ES' }

export const roadLangOf = (language: string | undefined): RoadLang => {
  const l = (language ?? 'en').slice(0, 2)
  return l === 'fr' || l === 'es' ? l : 'en'
}

export const roadNum = (n: number, lang: RoadLang, digits = 0) =>
  new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n)

/** km with one decimal, rounded like the Check card ((m / 1000).toFixed(1)), then localised */
export const roadKm = (m: number, lang: RoadLang) => roadNum(Number((m / 1000).toFixed(1)), lang, 1)

/** "km 182.4 · 7.6 km to go", metres under 1 km to go */
export function roadKmLine(t: Tr, atM: number, totalM: number, lang: RoadLang): string {
  const left = Math.max(0, totalM - atM)
  if (left < 1000) return t('roadFeatures.mToGo', { km: roadKm(atM, lang), m: roadNum(Math.round(left / 10) * 10, lang) })
  return t('roadFeatures.kmToGo', { km: roadKm(atM, lang), toGo: roadKm(left, lang) })
}

function sideText(t: Tr, s: RoadSide, lang: RoadLang, withWidth: boolean): string {
  const parts = [t(`roadFeatures.class.${s.cls}`), ...(s.lanes === null ? [] : [s.lanes === 1 ? t('roadFeatures.lanesOne') : t('roadFeatures.lanes', { n: s.lanes })])]
  if (withWidth && s.width !== null) parts.push(t('roadFeatures.width', { w: roadNum(s.width, lang, 1) }))
  return parts.join(', ')
}

/** The row's measured facts, the page's wording (unknown fields say so in place) */
export function roadFactText(t: Tr, p: Pick<RaceRoadPoint, 'facts'>, lang: RoadLang): string {
  const x = p.facts
  const bend = (b: { dir: 'left' | 'right'; angle: number; radiusM: number }) =>
    t(b.dir === 'left' ? 'roadFeatures.bendLeft' : 'roadFeatures.bendRight', { angle: b.angle, r: roadNum(b.radiusM, lang) })
  switch (x.type) {
    case 'island':
    case 'refuge':
    case 'chicane':
    case 'miniRoundabout':
      return ''
    case 'bump':
      return x.n > 1 ? t('roadFeatures.bumpsFact', { n: x.n, m: roadNum(x.overM, lang) }) : ''
    case 'roundabout':
      return t('roadFeatures.roundaboutFact', { n: x.exit ?? '?', d: x.diameterM === null ? '?' : roadNum(x.diameterM, lang) })
    case 'roadChange':
      return t('roadFeatures.change', { from: sideText(t, x.from, lang, false), to: sideText(t, x.to, lang, true) })
    case 'bend':
      return bend(x)
    case 'bendAfterDescent':
      return `${bend(x)} · ${t('roadFeatures.afterDescent', { len: roadNum(x.descentKm, lang, 1), grade: roadNum(x.gradePct, lang, 1) })}`
    case 'levelCrossing':
      return [
        x.barrier === null ? t('roadFeatures.barrierUnknown') : x.barrier ? t('roadFeatures.barrierYes') : t('roadFeatures.barrierNo'),
        ...(x.tram ? [t('roadFeatures.tram')] : []),
        ...(x.tracks && x.tracks > 1 ? [t('roadFeatures.tracks', { n: x.tracks })] : []),
      ].join(' · ')
    case 'tunnel':
    case 'bridge':
      return `${t('roadFeatures.length', { m: roadNum(x.lengthM, lang) })} · ${x.lit === null ? t('roadFeatures.litUnknown') : x.lit ? t('roadFeatures.lit') : t('roadFeatures.unlit')}`
    case 'surfaceChange':
      return t('roadFeatures.change', { from: t(`roadFeatures.surface.${x.from}`), to: t(`roadFeatures.surface.${x.to}`) })
  }
}

/** "Mar 2024" / "mars 2024" from YYYY-MM */
export function roadMonthYear(ym: string, lang: RoadLang): string {
  return new Intl.DateTimeFormat(LOCALE[lang], { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${ym}-15T12:00:00Z`))
}

/** The row's source line: OSM tag + edit month, or our line (+ DEM) */
export function roadSourceText(t: Tr, p: Pick<RaceRoadPoint, 'source'>, lang: RoadLang): string {
  const s = p.source
  if (s.kind === 'osm') return t('roadFeatures.srcOsm', { tag: s.tag, date: s.edited ? roadMonthYear(s.edited, lang) : '?' })
  if (s.kind === 'line') return t('roadFeatures.srcLine', { m: s.stepM })
  return t('roadFeatures.srcLineDem', { dem: s.dem })
}
