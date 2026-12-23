// The race page's finale (council 23, RD1): the per-km gradient strip of the final 20 km and
// the stretches the "On the road in the final 20 km" cards are cut into. Pure and Node-safe:
// scripts/build-race-line.mjs writes both into the facts file's `line` block, and
// src/lib/race-lines.test.ts recomputes them from the committed GPX.
//
// The strip is the Check card's own measure: each value is `nextKmGrad` (lib/final-sectors),
// the very function that names the FIT "Final 20 km sectors" markers ("KM10 -0.3%") and the
// final card's km rows. Never the page's 400-point display profile (Léa, council 23).

import type { ElevationPoint } from '../types'
import { climbsFor } from './climbs'
import { descentsFor } from './descents'
import { nextKmGrad } from './final-sectors'
import { gainBetween } from './stages'
import { climbSummitIndex, type PointMatch } from './race-lines'

/** The finale window, m before the finish */
export const FINALE_WINDOW_M = 20_000
/** The finish block (the last card), m before the finish: the road features finish block */
export const FINALE_LAST_M = 3000
/** A climb top (or descent top) this close to a named summit is that summit */
export const SUMMIT_SNAP_M = 500
/** A flat gap shorter than this joins the stretch before it */
const FLAT_MIN_M = 500

export type FinaleStretchKind = 'up' | 'down' | 'flat' | 'last3'

export interface FinaleStretch {
  kind: FinaleStretchKind
  /** Metres from the start, whole metres (the first one starts at the window start) */
  fromM: number
  toM: number
  /** D+ and D− of the stretch on our line (gainBetween: the card's D+), m */
  gain: number
  loss: number
  /** Index into line.climbs: the summit an "up" stretch tops, or a "down" stretch leaves */
  climb?: number
  /** A published town the stretch passes ("Through {town}", "Down to {town}") */
  town?: string
}

/** One decimal, never "-0" */
const round1 = (n: number) => {
  const r = Number(n.toFixed(1))
  return Object.is(r, -0) ? 0 : r
}

/**
 * The average gradient (%) of each of the last 20 km, 20 km to go first: `nextKmGrad` at
 * total - 20 km, -19 km, ... -1 km, one decimal (the FIT marker's own rounding). Null when the
 * line is shorter than the window or a km can't be measured
 */
export function final20Grades(data: ElevationPoint[]): number[] | null {
  if (data.length < 2) return null
  const total = data[data.length - 1].distance
  if (total < FINALE_WINDOW_M) return null
  const out: number[] = []
  for (let k = 20; k >= 1; k--) {
    const g = nextKmGrad(data, total - k * 1000)
    if (g == null) return null
    out.push(round1(g))
  }
  return out
}

/** Elevation at a distance, interpolated (raw samples) */
function eleAt(data: readonly ElevationPoint[], m: number): number {
  let lo = 0
  let hi = data.length - 1
  if (m <= data[0].distance) return data[0].elevation
  if (m >= data[hi].distance) return data[hi].elevation
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (data[mid].distance <= m) lo = mid
    else hi = mid
  }
  const a = data[lo]
  const b = data[hi]
  const t = b.distance > a.distance ? (m - a.distance) / (b.distance - a.distance) : 0
  return a.elevation + (b.elevation - a.elevation) * t
}

interface Cut {
  kind: FinaleStretchKind
  from: number
  to: number
  climb?: number
}

/**
 * The final 20 km cut at the summits and valley floors of our line, in km order: "up" to a
 * climb top (the app's climb detection, lib/climbs climbsFor), "down" from a descent top
 * (lib/descents), "flat" between, and the last 3 km. A top within SUMMIT_SNAP_M of a named
 * summit (`summits`, the page's climb rows, index = line.climbs index) snaps to it, so the
 * cards say where the page's climbs are. Deterministic, no ranking: every metre of the window
 * is in exactly one stretch.
 */
export function final20Stretches(
  data: ElevationPoint[],
  summits: readonly { climb: number; atM: number }[],
  towns: readonly { name: string; atM: number }[],
): FinaleStretch[] {
  if (data.length < 2) return []
  const total = data[data.length - 1].distance
  if (total < FINALE_WINDOW_M) return []
  const ws = total - FINALE_WINDOW_M
  const l3 = total - FINALE_LAST_M
  const snap = (m: number) => {
    let best: { climb: number; atM: number } | null = null
    for (const s of summits) if (Math.abs(s.atM - m) <= SUMMIT_SNAP_M && (!best || Math.abs(s.atM - m) < Math.abs(best.atM - m))) best = s
    return best
  }
  const cuts: Cut[] = []
  for (const c of climbsFor(data)) {
    if (c.endDist <= ws || c.startDist >= l3) continue
    const s = snap(c.endDist)
    const top = s ? s.atM : c.endDist
    cuts.push({ kind: 'up', from: Math.max(ws, c.startDist), to: Math.min(l3, top), ...(s ? { climb: s.climb } : {}) })
  }
  for (const d of descentsFor(data)) {
    if (d.endDist <= ws || d.startDist >= l3) continue
    const s = snap(d.startDist)
    const top = s ? s.atM : d.startDist
    cuts.push({ kind: 'down', from: Math.max(ws, top), to: Math.min(l3, d.endDist), ...(s ? { climb: s.climb } : {}) })
  }
  cuts.sort((a, b) => a.from - b.from || a.to - b.to)
  // No overlap: a stretch starts where the one before it ends
  const clean: Cut[] = []
  for (const c of cuts) {
    const prev = clean[clean.length - 1]
    const from = prev ? Math.max(c.from, prev.to) : c.from
    if (c.to - from >= 1) clean.push({ ...c, from })
  }
  // Flats fill the gaps; a short gap joins the stretch before it (or after it at the start)
  const all: Cut[] = []
  let at = ws
  for (const c of clean) {
    if (c.from - at >= FLAT_MIN_M) all.push({ kind: 'flat', from: at, to: c.from })
    else if (all.length) all[all.length - 1].to = c.from
    else c.from = at
    all.push(c)
    at = c.to
  }
  if (l3 - at >= FLAT_MIN_M || !all.length) all.push({ kind: 'flat', from: at, to: l3 })
  else all[all.length - 1].to = l3
  all.push({ kind: 'last3', from: l3, to: total })

  // Whole metres, chained, so a road feature's atM falls in exactly one stretch
  const bounds = all.map((c) => Math.round(c.from))
  bounds[0] = Math.floor(ws)
  return all.map((c, i) => {
    const fromM = bounds[i]
    const toM = i + 1 < all.length ? bounds[i + 1] : Math.ceil(total)
    const gain = gainBetween(data, fromM, Math.min(toM, total))
    const net = eleAt(data, Math.min(toM, total)) - eleAt(data, fromM)
    const loss = Math.max(0, Math.round(gain - net))
    const townHere = c.kind === 'flat' || (c.kind === 'down' && c.climb === undefined)
      ? towns.find((t) => t.atM >= fromM && t.atM < toM)?.name
      : undefined
    return {
      kind: c.kind,
      fromM,
      toM,
      gain,
      loss,
      ...(c.climb !== undefined ? { climb: c.climb } : {}),
      ...(townHere ? { town: townHere } : {}),
    }
  })
}

/**
 * The named summits (index = line.climbs index: the builder lists the climb matches in this
 * order) and the published towns where our line passes them, from the builder's matches
 */
export function finaleAnchors(
  data: readonly ElevationPoint[],
  matches: readonly PointMatch[],
): { summits: { climb: number; atM: number }[]; towns: { name: string; atM: number }[] } {
  const summits: { climb: number; atM: number }[] = []
  const towns: { name: string; atM: number }[] = []
  for (const m of matches) {
    if (!m.ok) continue
    if (m.point.kind === 'climb') summits.push({ climb: summits.length, atM: data[climbSummitIndex(data, m)].distance })
    else if (m.point.kind === 'town' || m.point.kind === 'finish') towns.push({ name: m.point.name, atM: data[m.index].distance })
  }
  return { summits, towns }
}
