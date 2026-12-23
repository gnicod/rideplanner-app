// Cyclist landmarks along the climbs (realism roadmap K2/K3): col and summit signs on the OSM
// saddles and peaks our road passes and at the named climb tops, the cyclist bornes up French
// climbs (facts only: km to the top, the next km's average %, altitude) and the hairpin panels
// (number and altitude). Taste rules: no names painted on the road, no warnings, no race identity.
// Pure: what goes where and what it says; climb-signs-scene.ts draws it.

/** A climb of the route, as the planner's climb table has it (lib/climbs.ts, names from /cols) */
import type { ClimbMark } from '@terrae/engine/contracts'
export type { ClimbMark } from '@terrae/engine/contracts'

export type ClimbCategory = 'HC' | '1' | '2' | '3' | '4' | null

/**
 * Category by a Tour-like score (average gradient squared times length, km): the Alpe d'Huez
 * (13.8 km at 8.1 %) is HC, a 5 km climb at 5 % a 3rd category, under ~4 nothing
 */
export function climbCategory(m: Pick<ClimbMark, 'startS' | 'endS' | 'avgGrad'>): ClimbCategory {
  const km = (m.endS - m.startS) / 1000
  const score = (m.avgGrad * m.avgGrad * km) / 10
  if (score >= 80) return 'HC'
  if (score >= 40) return '1'
  if (score >= 20) return '2'
  if (score >= 10) return '3'
  if (score >= 4) return '4'
  return null
}

/** Sign wording and style by country (ISO 3166 alpha-2) */
export interface SignKit {
  style: 'fr' | 'ch' | 'it' | 'es' | 'generic'
  /** Cyclist bornes up the climbs (France) */
  bornes: boolean
  summit: string
  km: string
  grade: string
  /** Prefix for a col's altitude on its sign */
  alt: string
}

export function signKit(country: string | null): SignKit {
  switch (country) {
    case 'FR':
    case 'LU':
    case 'MC':
      return { style: 'fr', bornes: true, summit: 'Sommet', km: 'km', grade: 'Pente moy.', alt: 'Alt.' }
    case 'CH':
    case 'LI':
    case 'AT':
    case 'DE':
      return { style: 'ch', bornes: false, summit: 'Passhöhe', km: 'km', grade: 'Steigung', alt: '' }
    case 'IT':
    case 'SM':
      return { style: 'it', bornes: false, summit: 'Vetta', km: 'km', grade: 'Pendenza', alt: 'm' }
    case 'ES':
    case 'AD':
    case 'PT':
      return { style: 'es', bornes: false, summit: 'Cima', km: 'km', grade: 'Pendiente', alt: '' }
    case 'NL':
      return { style: 'generic', bornes: false, summit: 'Top', km: 'km', grade: 'Helling', alt: '' }
    default:
      return { style: 'generic', bornes: false, summit: 'Summit', km: 'km', grade: 'Avg', alt: '' }
  }
}

export interface Borne {
  s: number
  /** Whole km to the summit (the borne's big number) */
  kmToTop: number
  /** Average gradient of the next km, %, one decimal */
  nextGrad: number
  /** Altitude here, metres (rounded) */
  alt: number
}

/**
 * The bornes up a climb: one every km counted down from the summit (the French way: "Sommet
 * 7 km"), none in the first 300 m of the climb, the next km's gradient from the route's heights.
 * `altAt(s)` is the route's altitude (metres above sea level) at s
 */
export function bornesFor(m: ClimbMark, altAt: (s: number) => number): Borne[] {
  const out: Borne[] = []
  for (let k = Math.floor((m.endS - m.startS) / 1000); k >= 1; k--) {
    const s = m.endS - k * 1000
    if (s < m.startS + 300) continue
    const a0 = altAt(s)
    const a1 = altAt(Math.min(m.endS, s + 1000))
    const run = Math.min(1000, m.endS - s)
    out.push({ s, kmToTop: k, nextGrad: Math.round(((a1 - a0) / run) * 1000) / 10, alt: Math.round(a0) })
  }
  return out
}

/** The col sign's lines: the name (or the summit word) and the altitude */
export function colSignLines(m: Pick<ClimbMark, 'name' | 'ele'>, kit: SignKit): [string, string] {
  const name = m.name ?? kit.summit
  const ele = m.ele !== null ? Math.round(m.ele) : null
  if (ele === null) return [name, '']
  if (kit.style === 'it') return [name, `m ${ele}`]
  return [name, `${kit.alt ? kit.alt + ' ' : ''}${ele} m`]
}

/** The planner's detected climbs (lib/climbs.ts) and their col names (by peak index) as marks, up to `endM` */
export function climbMarks(
  climbs: ReadonlyArray<{ startDist: number; endDist: number; gain: number; avgGrad: number; peakElev: number; peakIdx: number }>,
  names: ReadonlyMap<number, { name: string; ele: number | null }>,
  endM = Infinity,
): ClimbMark[] {
  return climbs
    .filter((c) => c.endDist <= endM && c.endDist > c.startDist)
    .map((c) => {
      const n = names.get(c.peakIdx)
      return { startS: c.startDist, endS: c.endDist, gain: c.gain, avgGrad: c.avgGrad, name: n?.name ?? null, ele: n?.ele ?? Math.round(c.peakElev) }
    })
}

/** A sign point on our road: an OSM saddle (a col) or peak the road passes, or a climb's top */
import type { SignPoint } from '@terrae/engine/simulation'
export type { SignPoint } from '@terrae/engine/simulation'

/**
 * The col and summit signs: every named OSM saddle or peak within reach of our road, then the
 * named climb tops (from /cols) and the tops of categorised climbs that no OSM point signs
 * within 400 m (those say the summit word and the altitude)
 */
export function signPoints(marks: ClimbMark[], osm: SignPoint[]): SignPoint[] {
  const out: SignPoint[] = []
  for (const p of [...osm].sort((a, b) => a.s - b.s)) {
    if (!p.name) continue
    if (out.some((q) => Math.abs(q.s - p.s) < 150)) continue
    out.push(p)
  }
  for (const m of marks) {
    if (out.some((q) => Math.abs(q.s - m.endS) < 400)) continue
    if (!m.name && !climbCategory(m)) continue
    out.push({ s: m.endS, name: m.name, ele: m.ele, kind: 'col' })
  }
  return out.sort((a, b) => a.s - b.s)
}

/** A hairpin panel's lines: the number (IT: "Tornante N") and the altitude */
export function hairpinLines(n: number, alt: number, kit: SignKit): [string, string] {
  return [kit.style === 'it' ? `Tornante ${n}` : String(n), `${Math.round(alt)} m`]
}
