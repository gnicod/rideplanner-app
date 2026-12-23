// Applied cols as FIT course points: every col summit via in the course ("Route over the
// summit", a detour's Apply, "Ride it") becomes one summit point named for the Garmin.
// Pure functions: no React, no store, so vitest can check them (col-fit.test.ts).

import type { ElevationPoint, PlannerWaypoint, POI } from '../types'
import { haversineDistance } from './geo'
import { matchWaypoints } from './col-detour'
import { shortColName } from './cols'
import { FIT_NAME_MAX_BYTES, fitText, utf8Length } from './route-notes'

/** Id prefix of a col summit course point ("col-summit-<colId>") */
export const COL_POINT_PREFIX = 'col-summit-'
/** The route must pass this close to the summit via for the point to go in (else: no point) */
export const COL_POINT_MAX_OFF_ROUTE_M = 300
/** A selected mountain pass POI this close to the summit is the same place: no second point */
const SAME_PLACE_M = 150

/** Words between "Col" and the name that the 15-byte field can do without ("du", "de la") */
const PARTICLES = new Set(['du', 'de', 'des', 'la', 'le', 'les', 'del', 'della', 'dello', 'di', 'da', 'el', 'of', 'the'])

/** "Col Galibier" for "Col du Galibier", "Col Iseran" for "Col de l'Iseran": the particles after the first word go */
export function compactColName(name: string): string {
  const words = name.replace(/\s+/g, ' ').trim().split(' ')
  if (words.length < 2) return words.join(' ')
  let i = 1
  while (i < words.length - 1 && PARTICLES.has(words[i].toLowerCase())) i++
  const rest = words.slice(i)
  if (/^(l|d)['’]./i.test(rest[0])) rest[0] = rest[0].slice(2)
  return [words[0], ...rest].join(' ')
}

/**
 * The course point name the Garmin shows, at most 15 UTF-8 bytes: the compact name with the
 * summit height when both fit ("Col Aspin 1490"), else the compact name ("Col Galibier"),
 * else the name without "Col" ("Croix de Fer"), cut on a word as a last resort. The height
 * only when the col has one (never estimated)
 */
export function colPointName(name: string, ele: number | null | undefined): string {
  const compact = compactColName(name)
  const short = shortColName(compact) || compact
  const height = typeof ele === 'number' && Number.isFinite(ele) ? String(Math.round(ele)) : null
  const candidates = [
    height ? `${compact} ${height}` : null,
    compact,
    height ? `${short} ${height}` : null,
    short,
  ]
  for (const c of candidates) if (c && utf8Length(c) <= FIT_NAME_MAX_BYTES) return c
  return fitText(short) || fitText(name) || 'Col'
}

/**
 * One summit course point per col summit via in the course, placed on the route sample it was
 * routed through (the vias matched in order, so a route passing the col twice keeps the right
 * pass), at that sample's km. Nothing for a via the route doesn't pass within 300 m of (a
 * stale line), nor when a selected mountain pass POI or an existing point already marks it
 */
export function colSummitPois(
  data: readonly ElevationPoint[],
  waypoints: readonly PlannerWaypoint[],
  existing: readonly Pick<POI, 'id' | 'category' | 'lat' | 'lng'>[] = [],
): POI[] {
  if (data.length < 2 || !waypoints.some((w) => w.col?.role === 'summit')) return []
  const idx = matchWaypoints(waypoints, data)
  const ids = new Set(existing.map((p) => p.id))
  const passes = existing.filter((p) => p.category === 'mountain')
  const out: POI[] = []
  waypoints.forEach((w, k) => {
    const col = w.col
    if (!col || col.role !== 'summit') return
    const id = `${COL_POINT_PREFIX}${col.colId}`
    if (ids.has(id)) return
    const p = data[idx[k]]
    if (!p || haversineDistance([w.lng, w.lat], [p.lng, p.lat]) > COL_POINT_MAX_OFF_ROUTE_M) return
    if (passes.some((q) => haversineDistance([q.lng, q.lat], [w.lng, w.lat]) <= SAME_PLACE_M)) return
    ids.add(id)
    out.push({
      id,
      name: colPointName(col.name, col.ele),
      category: 'mountain',
      lat: p.lat,
      lng: p.lng,
      distanceFromRoute: 0,
      distanceAlongRoute: Math.round(p.distance),
    })
  })
  return out
}
