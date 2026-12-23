import * as crypto from 'crypto'
import { OVERPASS_QUERY_TIMEOUT_S } from './overpass-query'
import { bboxKey, type Bbox } from '../landcover/bbox'
import { slimExtras, type ExtraFeature } from './world-extras-query'

/**
 * Landmarks for the far rings of World v2 (job S9): the few tall things a local names from 10 km, as bare points. One answer per
 * z10 tile (GET /world/marks?bbox=), made of the extras the import already holds (no new selector, no re-import): turbines, pylons,
 * ski-lift towers, bell towers, masts, lighthouses and water towers. The full extras box would hand a 25 km tile every hedge and
 * fence of it, so this one filters in the query and answers a few hundred points.
 */

export type MarkCode = 'w' | 'p' | 'l' | 'b' | 'h' | 't' | 'm'

export interface MarkFeature {
  /** w turbine, p pylon, l lift tower, b bell tower, h lighthouse, t water tower, m mast */
  k: MarkCode
  /** [lng, lat] */
  p: [number, number]
  /** Height in metres when OSM has it */
  h?: number
}

export const MARKS_CACHE_CATEGORY = 'w3d-marks'
export const MARKS_TTL_S = 30 * 24 * 3600
/** Points answered at most (a lift line or a pylon corridor is sampled before this) */
export const MAX_MARKS = 6000
/** A ski lift gets a tower this often along its line, metres */
export const LIFT_SPACING_M = 180
const CACHE_KEY_VERSION = 1
const LIFTS = /^(chair_lift|gondola|cable_car|mixed_lift|drag_lift|t-bar|j-bar|platter|rope_tow)$/
const BELL_TOWERS = new Set(['bell_tower', 'church', 'campanile'])
const MAST_TOWERS = new Set(['communication', 'transmission', 'radio', 'tv', 'telecommunication'])

/** The Overpass selectors of the landmarks (the same tag tests as the import's far rows) */
export const MARK_SELECTORS = [
  'node["generator:source"="wind"]',
  'node["power"="tower"]',
  'node["man_made"~"^(tower|mast|lighthouse|water_tower)$"]',
  'way["man_made"~"^(lighthouse|water_tower)$"]',
  'way["aerialway"]',
]

/** SQL for osm_extras rows (tags is jsonb): the same selection as MARK_SELECTORS */
export const MARKS_SQL_WHERE = `(tags->>'generator:source' = 'wind' OR tags->>'power' = 'tower'
          OR tags->>'man_made' IN ('tower', 'mast', 'lighthouse', 'water_tower') OR tags ? 'aerialway')`

export function buildMarksBoxQuery(box: Bbox): { query: string; cacheKey: string; line: [number, number][] } {
  const bb = [box.south, box.west, box.north, box.east].map((v) => v.toFixed(5)).join(',')
  const sets = MARK_SELECTORS.map((s) => `${s}(${bb});`).join('')
  return {
    query: `[out:json][timeout:${OVERPASS_QUERY_TIMEOUT_S}][maxsize:268435456];(${sets});out tags geom qt;`,
    cacheKey:
      'w3d-marks:' +
      crypto
        .createHash('sha256')
        .update(`${CACHE_KEY_VERSION}:${bboxKey(box)}`)
        .digest('hex'),
    line: [
      [box.west, box.south],
      [box.east, box.north],
    ],
  }
}

const height = (t: Record<string, string> | undefined): number | undefined => {
  const h = parseFloat(t?.height ?? '')
  return Number.isFinite(h) && h > 0 && h < 700 ? Math.round(h) : undefined
}

/** Points every `every` metres along a line (its ends included) */
function along(line: Array<[number, number]>, every: number): Array<[number, number]> {
  const kx = 111_320 * Math.cos((line[0][1] * Math.PI) / 180)
  const out: Array<[number, number]> = [line[0]]
  let carry = 0
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]]
    const len = Math.hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * 111_320)
    let at = every - carry
    while (at <= len) {
      const u = at / len
      out.push([Math.round((a[0] + (b[0] - a[0]) * u) * 1e6) / 1e6, Math.round((a[1] + (b[1] - a[1]) * u) * 1e6) / 1e6])
      at += every
    }
    carry = (carry + len) % every
  }
  return out
}

/** The extras (slimExtras output) as landmark points */
export function toMarks(features: ExtraFeature[]): MarkFeature[] {
  const out: MarkFeature[] = []
  for (const f of features) {
    const h = height(f.t)
    const put = (k: MarkCode, p: [number, number]) => out.push(h ? { k, p, h } : { k, p })
    switch (f.k) {
      case 'wind_turbine':
        if (f.p) put('w', f.p)
        break
      case 'power_tower':
        if (f.p) put('p', f.p)
        break
      case 'lighthouse':
        if (f.p) put('h', f.p)
        break
      case 'water_tower':
        if (f.p) put('t', f.p)
        break
      case 'mast':
        if (f.p) put('m', f.p)
        break
      case 'tower': {
        const type = f.t?.['tower:type'] ?? ''
        if (f.p && BELL_TOWERS.has(type)) put('b', f.p)
        else if (f.p && MAST_TOWERS.has(type)) put('m', f.p)
        break
      }
      case 'aerialway':
        // A goods ropeway or a zip line is no ski lift; a lift line gets a tower every LIFT_SPACING_M
        if (f.l && LIFTS.test(f.t?.aerialway ?? ''))
          for (const p of along(f.l, LIFT_SPACING_M).slice(0, 80)) out.push({ k: 'l', p })
        break
    }
    if (out.length >= MAX_MARKS) break
  }
  return out
}

/** Overpass elements of the marks query as landmark points */
export function marksOfElements(elements: Parameters<typeof slimExtras>[0]): MarkFeature[] {
  return toMarks(slimExtras(elements))
}
