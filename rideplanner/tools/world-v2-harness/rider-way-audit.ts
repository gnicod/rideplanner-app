// HARNESS_RIDERWAY=1 (job FC): every 10 m along each route, the way the rider is matched to, its highway value, class and surface tag,
// the surface the ridden road is drawn with, and drawn / onRoad. Flags the samples a rider would call "a track" on a road that is not one:
//   unpaved-main  a primary, secondary or tertiary drawn gravel or dirt (a mapping slip on a through road: it is paved)
//   gravcycle     a cycleway with no surface tag drawn gravel or dirt
//   ribbon-road   the route road (off the drawn network) is gravel or dirt while the route is matched to a classed road within 25 m that has no unpaved tag
//   parallel      matched to a path-kind way while a carriageway lies within PARALLEL_M (the road's half width + 2 m) and the way is drawn gravel
// Not flagged, listed as info: `info-nomatch` (no way within 25 m: the route is a line in the open, its route road is gravel by design),
// `info-tag` (a lane, track or path the OSM surface tag says is unpaved, drawn as tagged), `info-undrawn` (matched, not drawn, short)
import { SURFACE_ID } from '@terrae/engine/tooling/shared/surface'

export type RiderWayRow = [s: number, wayId: number, k: string, cls: string, surface: string, drawn: number, onRoad: number, d: number, sid: number, x: number, z: number, nearD: number, nearK: string, any: string]

const CLASSED = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'service', 'living_street', 'tertiary_link', 'secondary_link', 'primary_link', 'trunk', 'road'])
const PATHS = new Set(['footway', 'path', 'pedestrian', 'steps', 'cycleway', 'bridleway', 'corridor', 'sidewalk', 'crossing', 'track'])
const PARALLEL_M = 7
const MAIN = new Set(['primary', 'secondary', 'tertiary', 'trunk', 'primary_link', 'secondary_link', 'tertiary_link', 'trunk_link'])
const UNPAVED = new Set([SURFACE_ID.gravel, SURFACE_ID.path])
const SID = ['asphalt', 'concrete', 'gravel', 'cobbles', 'paving', 'path']

const collected = new Map<string, Map<number, RiderWayRow>>()

/** Keep the live samples of one settle: per route, keyed by 4 m sample, the later (nearer the rider) settle wins */
export function collectRiderWays(route: string, rows: RiderWayRow[]): void {
  let m = collected.get(route)
  if (!m) collected.set(route, (m = new Map()))
  for (const r of rows) m.set(Math.round(r[0] / 4), r)
}

export function flagsOf(r: RiderWayRow): string[] {
  const [, w, k, , surface, drawn, onRoad, , sid, , , nearD, nearK] = r
  const f: string[] = []
  const unpaved = UNPAVED.has(sid)
  if (drawn && MAIN.has(k) && unpaved) f.push('unpaved-main')
  if (drawn && k === 'cycleway' && !surface && unpaved) f.push('gravcycle')
  if (!drawn && w && !onRoad && CLASSED.has(k) && unpaved && (!surface || MAIN.has(k))) f.push('ribbon-road')
  if (drawn && PATHS.has(k) && unpaved && nearD >= 0 && nearD <= PARALLEL_M && nearK) f.push(`parallel(${nearK}@${nearD})`)
  return f
}

export function infosOf(r: RiderWayRow): string[] {
  const [, w, k, , surface, drawn, , , sid] = r
  const f: string[] = []
  if (!drawn && !w) f.push('info-nomatch')
  if (UNPAVED.has(sid) && surface && !MAIN.has(k) && (drawn || w)) f.push('info-tag')
  if (drawn && UNPAVED.has(sid) && !surface && PATHS.has(k)) f.push('info-untagged-path')
  return f
}

export function reportRiderWays(only: string): { flagged: number; total: number } {
  let flagged = 0
  let total = 0
  for (const [route, m] of collected) {
    if (route !== only) continue
    const rows = [...m.values()].sort((a, b) => a[0] - b[0])
    let last = -1e9
    const out: string[] = []
    let n = 0
    const byKind = new Map<string, number>()
    for (const r of rows) {
      if (r[0] - last < 10) continue
      last = r[0]
      n++
      const f = flagsOf(r)
      if (!f.length) continue
      for (const q of f) byKind.set(q.replace(/\(.*/, ''), (byKind.get(q.replace(/\(.*/, '')) ?? 0) + 1)
      out.push(`  RIDERWAY ${route} s${r[0].toFixed(0)} way ${r[1]} k=${r[2] || '-'} cls=${r[3] || '-'} surface=${r[4] || '-'} drawn=${r[5]} onRoad=${r[6]} d=${r[7]} sid=${SID[r[8]] ?? r[8]} near=${r[12] || '-'}@${r[11]} any=${r[13] || '-'} xz=${r[9]},${r[10]} :: ${f.join(',')}`)
    }
    const runs = (name: string) => {
      const ss = [...m.values()].filter((r) => flagsOf(r).some((q) => q.startsWith(name))).map((r) => r[0]).sort((a, b) => a - b)
      const o: string[] = []
      let a = -1
      let p = -1
      for (const s of ss) {
        if (a < 0) a = p = s
        else if (s - p <= 12) p = s
        else { o.push(`${a.toFixed(0)}-${p.toFixed(0)}`); a = p = s }
      }
      if (a >= 0) o.push(`${a.toFixed(0)}-${p.toFixed(0)}`)
      return o.join(' ')
    }
    const info = new Map<string, number>()
    for (const r of rows) for (const q of infosOf(r)) info.set(q, (info.get(q) ?? 0) + 1)
    console.log(`RIDERWAY ${route}: ${n} samples every 10 m, ${out.length} flagged ${[...byKind].map(([k, v]) => `${k}=${v}`).join(' ')} | ${[...info].map(([k, v]) => `${k}=${v}`).join(' ')}`)
    for (const l of out) console.log(l)
    for (const name of byKind.keys()) console.log(`  RIDERWAY-RUNS ${route} ${name}: ${runs(name)}`)
    flagged += out.length
    total += n
  }
  return { flagged, total }
}
