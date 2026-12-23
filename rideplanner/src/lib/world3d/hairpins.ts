// Hairpins and climb facts for the bornes and panels (the realism roadmap's Y3): hairpin apexes
// on our route (the road turns 130° or more within 120 m, on a climb), numbered from the bottom
// (N) to the top (1) like the panels of Alpe d'Huez (21) and the Stelvio's tornanti (48), and
// what a cyclist borne says: the next km's average gradient and the km to the top. Pure.

import { climbSummits, type Summit } from '@terrae/engine/landscape'
import type { Track } from '@terrae/engine/routes'

export const HAIRPIN_TURN_DEG = 130
export const HAIRPIN_WINDOW_M = 120
/** A hairpin counts on a climb: the road rises at least this much over ±150 m around it */
export const HAIRPIN_MIN_GRADE = 0.025

export interface Hairpin {
  /** Metres along the route of the apex (the bend's middle) */
  s: number
  x: number
  z: number
  /** Height of the apex, metres above the route start (Track.y) */
  y: number
  /** +1 a left-hand bend, -1 a right-hand one (x east, z south) */
  side: 1 | -1
  /** Degrees turned through the bend */
  turnDeg: number
  /** Panel number on its climb: N at the bottom down to 1 at the top; 0 when not on a climb */
  number: number
  /** The climb's summit, metres along the route (null when not on a climb) */
  summitS: number | null
}

/** Unwrapped heading (radians) at each sample: the direction to the next sample */
function headings(track: Track): Float64Array {
  const n = track.n
  const h = new Float64Array(n)
  let prev = 0
  for (let i = 0; i < n; i++) {
    const a = Math.min(i, n - 2)
    let th = Math.atan2(track.z[a + 1] - track.z[a], track.x[a + 1] - track.x[a])
    if (i > 0) {
      while (th - prev > Math.PI) th -= 2 * Math.PI
      while (th - prev < -Math.PI) th += 2 * Math.PI
    }
    h[i] = th
    prev = th
  }
  return h
}

function yAt(track: Track, s: number): number {
  const step = track.s[1] - track.s[0]
  const i = Math.min(track.n - 1, Math.max(0, Math.round(s / step)))
  return track.y[i]
}

/**
 * The hairpins on the route: windows of at most `windowM` metres where the heading turns
 * `turnDeg` or more one way; overlapping windows of the same hand are one bend, its apex where
 * half the turn is done. Numbered per climb (climbSummits) from the bottom
 */
export function findHairpins(
  track: Track,
  { turnDeg = HAIRPIN_TURN_DEG, windowM = HAIRPIN_WINDOW_M, minGrade = HAIRPIN_MIN_GRADE, summits }: { turnDeg?: number; windowM?: number; minGrade?: number; summits?: Summit[] } = {},
): Hairpin[] {
  const n = track.n
  if (n < 3) return []
  const step = track.s[1] - track.s[0]
  const h = headings(track)
  const need = (turnDeg * Math.PI) / 180
  const win = Math.max(2, Math.round(windowM / step))
  // Bends as [i0, i1, side], merged while they overlap with the same hand
  const bends: Array<{ i0: number; i1: number; side: 1 | -1 }> = []
  for (let i = 0; i < n - 1; i++) {
    const jMax = Math.min(n - 1, i + win)
    let found = -1
    let side: 1 | -1 = 1
    for (let j = i + 1; j <= jMax; j++) {
      const d = h[j] - h[i]
      if (Math.abs(d) >= need) {
        found = j
        side = d > 0 ? -1 : 1
        break
      }
    }
    if (found < 0) continue
    const last = bends[bends.length - 1]
    if (last && last.side === side && i <= last.i1) last.i1 = Math.max(last.i1, found)
    else bends.push({ i0: i, i1: found, side })
  }
  const tops = (summits ?? climbSummits(track.s, track.y, n)).map((t) => t.s).sort((a, b) => a - b)
  const out: Hairpin[] = []
  for (const b of bends) {
    // Apex: where half the bend's turn is done
    const half = (h[b.i0] + h[b.i1]) / 2
    let k = b.i0
    while (k < b.i1 && (b.side === -1 ? h[k] < half : h[k] > half)) k++
    const s = track.s[k]
    const rise = (yAt(track, s + 150) - yAt(track, s - 150)) / 300
    if (rise < minGrade) continue
    const summitS = tops.find((t) => t >= s) ?? null
    out.push({ s, x: track.x[k], z: track.z[k], y: track.y[k], side: b.side, turnDeg: Math.round((Math.abs(h[b.i1] - h[b.i0]) * 180) / Math.PI), number: 0, summitS })
  }
  // Number per climb, bottom = N
  const byTop = new Map<number, Hairpin[]>()
  for (const hp of out) {
    if (hp.summitS === null) continue
    const list = byTop.get(hp.summitS) ?? []
    list.push(hp)
    byTop.set(hp.summitS, list)
  }
  for (const list of byTop.values()) list.forEach((hp, i) => (hp.number = list.length - i))
  return out
}

/**
 * A climb whose panels are known to number `count` (the iconic-places manifest: Alpe d'Huez
 * 21, Stelvio 48): keeps the top `count` bends numbered `count`..1 and leaves any extra ones
 * further down unnumbered (0). Returns false when fewer were found: then the manifest's apex
 * ids should place the panels
 */
export function fitCount(hairpins: Hairpin[], summitS: number, count: number): boolean {
  const climb = hairpins.filter((h) => h.summitS === summitS).sort((a, b) => a.s - b.s)
  const keep = climb.slice(Math.max(0, climb.length - count))
  for (const h of climb) h.number = 0
  keep.forEach((h, i) => (h.number = keep.length - i))
  return climb.length >= count
}

export interface ClimbFacts {
  /** Average gradient of the next km, % (to the top when it is closer) */
  nextKmPct: number
  /** Distance to the top, km */
  kmToTop: number
  /** Height of the top above sea level, m */
  topAltM: number
}

/** What a cyclist borne at `s` reads, on the climb to `summitS` */
export function climbFacts(track: Track, s: number, summitS: number): ClimbFacts {
  const to = Math.min(summitS, s + 1000)
  const d = Math.max(1, to - s)
  return {
    nextKmPct: Math.round(((yAt(track, to) - yAt(track, s)) / d) * 1000) / 10,
    kmToTop: Math.round((summitS - s) / 100) / 10,
    topAltM: Math.round(yAt(track, summitS) + track.baseAlt),
  }
}
