// World registration audit (founder 2026-10-12: "pixel perfect" world): how far what the 3D world
// draws sits from the real world, in metres, on a world built the way a chunk build makes it
// (road-gradients-run.ts builds it and calls this). No renders. Truth = the DEM the world reads
// (fine IGN/swissALTI3D/MDT05 tiles within their reach of the road, Terrarium beyond) and OSM.
//   a) side roads: the step at a junction with our road; beside our road (5-30 m off, the
//      eased band) the height relative to our road vs the DEM's; elsewhere drawn vs DEM
//   b) roads vs terrain: the terrain at our centre line and edges; painted roads vs their own
//      profile (the triangulation's fidelity); side-road decks' ends vs the ground
//   c) houses: footprint drawn (rectangle, nudged) vs the OSM polygon; base vs ground; height
//   d) terrain mesh vs the DEM by distance band from the road; the far DEM (z10) vs z13
//   e) datum and projection: offsets the alignment absorbs, the tangent plane's scale error

import type { Track } from '@terrae/engine/tooling/shared/route-track'
import type { RouteIndex, DistanceField } from '@terrae/engine/tooling/shared/route-index'
import type { TriangleGrid } from '@terrae/engine/tooling/shared/corridor'
import { ROAD_SINK_M } from '@terrae/engine/tooling/shared/corridor'
import type { SideRoad } from '@terrae/engine/tooling/shared/side-roads'
import type { Stretch } from '@terrae/engine/tooling/shared/structures'
import { stretchAt } from '@terrae/engine/tooling/shared/structures'
import type { Footprint } from '@terrae/engine/tooling/shared/buildings'
import { TriBuilder, addHouse, clearOfHouses, footprintRects, houseKind, minAreaRect, nudgeOffRoad, rectProbes, resolveStyle, ROUTE_HALF_M, ROUTE_SHOULDER_M, type Rect } from '@terrae/engine/tooling/shared/buildings'
import { HOUSE_STYLES, houseZone } from '@terrae/engine/tooling/shared/zones'
import { metresPerDegLng, type LocalProjection } from '@terrae/engine/tooling/shared/projection'

export interface Q { n: number; p50: number; p95: number; max: number; over?: number; /** Signed median */ bias: number }

/** p50 / p95 / max of |v| (signed max kept in `max` when `signed`) and how many exceed `limit` */
export function quant(values: number[], limit = Infinity): Q {
  const a = values.map(Math.abs).sort((x, y) => x - y)
  const q = (p: number) => (a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : 0)
  const sg = [...values].sort((x, y) => x - y)
  return { bias: sg.length ? sg[Math.floor(sg.length / 2)] : 0, n: a.length, p50: q(0.5), p95: q(0.95), max: a.length ? a[a.length - 1] : 0, ...(Number.isFinite(limit) ? { over: a.filter((v) => v > limit).length } : {}) }
}

export interface RegistrationInput {
  name: string
  track: Track
  index: RouteIndex
  field: DistanceField
  grid: TriangleGrid
  painted: SideRoad[]
  decks: SideRoad[]
  /** Painted roads' profiles before the terrain (their target), by road id */
  target: Map<number, Float64Array>
  stretches: Stretch[]
  buildings: Footprint[]
  proj: LocalProjection
  /** DEM aligned on the route (local y), fine terrain blended in near the road */
  demAt: (x: number, z: number) => number | null
  /** Coarse z13 DEM alone, aligned the same way */
  coarseAt: (x: number, z: number) => number | null
  /** Far z10 DEM, aligned the same way */
  farAt: (x: number, z: number) => number | null
  /** Fine terrain alone (null beyond the fine tiles), aligned */
  fineAt: (x: number, z: number) => number | null
  hiresOffset: number | null
  offset: number
  hiresReachM: number
}

export interface Registration {
  junction: { step: Q; rel10: Q; rel25: Q }
  beside: { rel: Q; profile: Q; mesh: Q; relWorst: Array<{ id: number; cls: string; km: number; d: number; err: number; side: number; route: number; target: number }> }
  sideDem: { near: Q; mid: Q; far: Q }
  route: { dem: Q; centreOver: Q; edgeGap: Q; edgeWorst: Array<{ km: number; side: number; gap: number }> }
  paint: { mesh: Q }
  decks: { endStep: Q; buried: number }
  houses: { n: number; baseVsFine: Q; dropped: number; uncovered: Q; pieces: number; tris: number; shift: Q; overhang: Q; areaRatio: Q; baseVsDem: Q; baseVsMesh: Q; floatGap: Q; height: Q; floors: Q; heightTagged: number; tall: number }
  terrain: { corridor: Q; near: Q; mid: Q; far: Q; coarseVsFine: Q; z10VsZ13: Q }
  /** Terrain height steps across chunk joins (filled by the runner for worlds over one chunk) */
  seams?: { chunks: number; step: Q }
  datum: { offset: number; hiresOffset: number | null; scaleEW: number; extentKm: number; routeLenErr: number }
}

function seeded(seed: number): () => number {
  let s = (seed >>> 0) || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function polyArea(ring: ReadonlyArray<[number, number]>): { a: number; cx: number; cz: number } {
  let a = 0
  let cx = 0
  let cz = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const c = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]
    a += c
    cx += (ring[j][0] + ring[i][0]) * c
    cz += (ring[j][1] + ring[i][1]) * c
  }
  if (Math.abs(a) < 1e-9) return { a: 0, cx: ring[0][0], cz: ring[0][1] }
  return { a: Math.abs(a / 2), cx: cx / (3 * a), cz: cz / (3 * a) }
}

function inRing(ring: ReadonlyArray<[number, number]>, x: number, z: number): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]
    const [xj, zj] = ring[j]
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

function distToRing(ring: ReadonlyArray<[number, number]>, x: number, z: number): number {
  let best = Infinity
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j]
    const [bx, bz] = ring[i]
    const dx = bx - ax
    const dz = bz - az
    const L = dx * dx + dz * dz
    const t = L > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L)) : 0
    best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z))
  }
  return best
}

export function rectCornersOf(r: Rect): Array<[number, number]> {
  return rectProbes(r).slice(0, 4)
}

export function registration(inp: RegistrationInput): Registration {
  const { track, index, grid, painted, decks, target, stretches, demAt } = inp
  const ground = (x: number, z: number) => grid.heightAt(x, z)
  const onStructure = (sAt: number) => stretchAt(stretches, sAt, undefined, 25) !== null
  const EDGE = ROUTE_HALF_M + ROUTE_SHOULDER_M

  // ---------- a) side roads ----------
  const step: number[] = []
  const rel10: number[] = []
  const rel25: number[] = []
  const rel: number[] = []
  const besideProfile: number[] = []
  const besideMesh: number[] = []
  const relWorst: Registration['beside']['relWorst'] = []
  const sNear: number[] = []
  const sMid: number[] = []
  const sFar: number[] = []
  const paintMesh: number[] = []
  /** Height of the side road relative to our road, drawn vs the DEM's (positive: drawn too high) */
  const relErr = (x: number, z: number, y: number, ni: number): number | null => {
    const ds = demAt(x, z)
    const dr = demAt(track.x[ni], track.z[ni])
    if (ds === null || dr === null) return null
    return (y - track.y[ni]) - (ds - dr)
  }
  for (const r of painted) {
    const t = r.track
    const tg = target.get(r.id)
    let worst: { err: number; k: number; d: number } | null = null
    for (let k = 0; k < t.n; k++) {
      const y = t.y[k]
      if (tg && !r.covered?.[k]) paintMesh.push(y - tg[k])
      const n = index.distanceToLine(t.x[k], t.z[k], 120)
      const d = n.i >= 0 ? n.d : Infinity
      const dem = demAt(t.x[k], t.z[k])
      if (dem !== null) (d < 30 ? sNear : d < 100 ? sMid : sFar).push(y - dem)
      if (n.i < 0 || onStructure(track.s[n.i])) continue
      const fromStart = t.s[k]
      const fromEnd = t.total - t.s[k]
      const jDist = Math.min(r.startJ ? fromStart : Infinity, r.endJ ? fromEnd : Infinity)
      if (d >= EDGE && d < EDGE + 0.6 && jDist < 15) {
        step.push(y - track.y[n.i])
        continue
      }
      // Along the side road from the junction: 10 m and 25 m out
      if (jDist < 40) {
        const e = relErr(t.x[k], t.z[k], y, n.i)
        if (e !== null && Math.abs(jDist - 10) < 1) rel10.push(e)
        if (e !== null && Math.abs(jDist - 25) < 1) rel25.push(e)
        continue
      }
      if (d >= 5 && d < 30) {
        const e = relErr(t.x[k], t.z[k], y, n.i)
        if (e === null) continue
        rel.push(e)
        besideProfile.push((tg?.[k] ?? y) - (demAt(t.x[k], t.z[k]) ?? y))
        besideMesh.push(y - (tg?.[k] ?? y))
        if (!worst || Math.abs(e) > Math.abs(worst.err)) worst = { err: e, k, d }
      }
    }
    if (worst && Math.abs(worst.err) > 1.5) {
      const n = index.nearest(t.x[worst.k], t.z[worst.k], 200)
      const k = worst.k
      const rn = index.distanceToLine(t.x[k], t.z[k], 60)
      relWorst.push({ id: r.id, cls: r.cls, km: n.i >= 0 ? track.s[n.i] / 1000 : -1, d: worst.d, err: worst.err, side: t.y[k] - (demAt(t.x[k], t.z[k]) ?? NaN), route: track.y[rn.i] - (demAt(track.x[rn.i], track.z[rn.i]) ?? NaN), target: (tg?.[k] ?? NaN) - t.y[k] })
    }
  }
  relWorst.sort((a, b) => Math.abs(b.err) - Math.abs(a.err))

  // ---------- b) our road vs the terrain ----------
  const routeDem: number[] = []
  const centreOver: number[] = []
  const edgeGap: number[] = []
  const edgeWorst: Array<{ km: number; side: number; gap: number }> = []
  const dbgKm = process.env.DEBUG_KM?.split('-').map(Number)
  if (dbgKm) {
    for (let i = 0; i < track.n; i++) {
      if (track.s[i] < dbgKm[0] * 1000 || track.s[i] > dbgKm[1] * 1000) continue
      for (let j = 0; j < track.n; j += 1) {
        if (Math.abs(track.s[j] - track.s[i]) < 300) continue
        const d = Math.hypot(track.x[j] - track.x[i], track.z[j] - track.z[i])
        if (d < 25) { console.log(`  self km ${(track.s[i] / 1000).toFixed(3)} ~ km ${(track.s[j] / 1000).toFixed(3)} d ${d.toFixed(1)} dy ${(track.y[j] - track.y[i]).toFixed(1)} struct ${stretchAt(stretches, track.s[j], undefined, 5)?.kind ?? '-'}`); i += 5; break }
      }
    }
    for (const r of [...decks, ...painted]) {
      const t = r.track
      for (let k = 0; k < t.n; k++) {
        const n = index.distanceToLine(t.x[k], t.z[k], 40)
        if (n.i < 0 || track.s[n.i] < dbgKm[0] * 1000 || track.s[n.i] > dbgKm[1] * 1000) continue
        console.log(`  road #${r.id} ${r.cls} bridge ${r.bridge} at km ${(track.s[n.i] / 1000).toFixed(3)} d ${n.d.toFixed(1)} y-road ${(t.y[k] - track.y[n.i]).toFixed(1)} len ${t.total.toFixed(0)}`)
        break
      }
    }
  }
  for (let i = 0; i < track.n; i += 2) {
    if (dbgKm && track.s[i] >= dbgKm[0] * 1000 && track.s[i] <= dbgKm[1] * 1000) {
      const row = [-12, -8, -4.3, 0, 4.3, 8, 12].map((o) => {
        const j = Math.min(track.n - 1, i + 1)
        const tx = track.x[j] - track.x[Math.max(0, i - 1)]
        const tz = track.z[j] - track.z[Math.max(0, i - 1)]
        const L = Math.hypot(tx, tz) || 1
        const x = track.x[i] + (tz / L) * o
        const z = track.z[i] - (tx / L) * o
        return `${o}:${((ground(x, z) ?? NaN) - track.y[i]).toFixed(1)}/${((demAt(x, z) ?? NaN) - track.y[i]).toFixed(1)}`
      })
      console.log(`  km ${(track.s[i] / 1000).toFixed(3)} y ${track.y[i].toFixed(1)} struct ${stretchAt(stretches, track.s[i], undefined, 25)?.kind ?? '-'} ground/dem-road: ${row.join(' ')}`)
    }
    if (onStructure(track.s[i])) continue
    const d = demAt(track.x[i], track.z[i])
    if (d !== null) routeDem.push(track.y[i] - d)
    const g = ground(track.x[i], track.z[i])
    if (g !== null) centreOver.push(Math.max(0, g - (track.y[i] - ROAD_SINK_M * 0.5)))
    const j = Math.min(track.n - 1, i + 1)
    const tx = track.x[j] - track.x[Math.max(0, i - 1)]
    const tz = track.z[j] - track.z[Math.max(0, i - 1)]
    const L = Math.hypot(tx, tz) || 1
    for (const side of [-1, 1]) {
      const o = (EDGE + 0.4) * side
      const x = track.x[i] + (tz / L) * o
      const z = track.z[i] - (tx / L) * o
      if (index.distanceToLine(x, z, EDGE).i >= 0) continue
      const ge = ground(x, z)
      // Positive: the road's edge stands over the ground beside it (a step the shoulder must hide)
      if (ge !== null) {
        edgeGap.push(track.y[i] - ge)
        if (track.y[i] - ge > 1) edgeWorst.push({ km: track.s[i] / 1000, side, gap: track.y[i] - ge })
      }
    }
  }
  const deckStep: number[] = []
  let buried = 0
  for (const r of decks) {
    const t = r.track
    for (const k of [0, t.n - 1]) {
      const g = ground(t.x[k], t.z[k])
      if (g !== null) deckStep.push(t.y[k] - g)
    }
    for (let k = 2; k < t.n - 2; k++) {
      const g = ground(t.x[k], t.z[k])
      if (g !== null && g > t.y[k] + 0.05) {
        buried++
        break
      }
    }
  }

  // ---------- c) houses (world-chunk.ts placement: footprintRects, nudged off our road, clear of the others) ----------
  const shift: number[] = []
  const overhang: number[] = []
  const areaRatio: number[] = []
  const baseVsDem: number[] = []
  const baseVsMesh: number[] = []
  const floatGap: number[] = []
  const height: number[] = []
  const floors: number[] = []
  const uncovered: number[] = []
  const baseVsFine: number[] = []
  let dropped = 0
  let tagged = 0
  let tall = 0
  let tris = 0
  let pieces = 0
  const split = process.env.REG_SPLIT !== '0'
  const cand: Array<{ b: Footprint; rects: Rect[]; d: number }> = []
  for (const b of inp.buildings) {
    const rects = split ? footprintRects(b.ring) : [minAreaRect(b.ring)].filter((r): r is Rect => !!r)
    if (!rects.length) continue
    const pa = polyArea(b.ring)
    const d = inp.field.at(pa.cx, pa.cz)
    if (d < 1000) cand.push({ b, rects, d })
  }
  cand.sort((a, b) => a.d - b.d)
  const standing: Rect[] = []
  const [lng0, lat0] = inp.proj.toLngLat(0, 0)
  const style = resolveStyle(HOUSE_STYLES[houseZone(lng0, lat0, track.baseAlt)])
  for (const c of cand) {
    const placed: Array<{ rect: Rect; g: number[]; base: number }> = []
    for (const r0 of c.rects) {
      const nudged = nudgeOffRoad(r0, rectProbes, (x, z) => {
        const nn = index.distanceToLine(x, z, 12)
        return { d: nn.d, x: nn.i >= 0 ? track.x[nn.i] : x, z: nn.i >= 0 ? track.z[nn.i] : z }
      })
      if (!nudged) continue
      const near = standing.filter((o) => Math.abs(o.cx - nudged.cx) < 80 && Math.abs(o.cz - nudged.cz) < 80)
      const rect = clearOfHouses(nudged, near)
      if (!rect) continue
      standing.push(rect)
      const g = rectProbes(rect).slice(0, 5).map(([x, z]) => ground(x, z) ?? 0)
      placed.push({ rect, g, base: Math.min(...g) })
    }
    const pa = polyArea(c.b.ring)
    if (pa.a < 4) continue
    if (!placed.length) {
      dropped++
      continue
    }
    pieces += placed.length
    let ra = 0
    let rcx = 0
    let rcz = 0
    for (const { rect } of placed) {
      const a = rect.w * rect.d
      ra += a
      rcx += rect.cx * a
      rcz += rect.cz * a
    }
    shift.push(Math.hypot(rcx / ra - pa.cx, rcz / ra - pa.cz))
    areaRatio.push(ra / pa.a - 1)
    // Excess: how far the drawn walls stand outside the OSM outline; uncovered: the outline outside them
    let oh = 0
    let un = 0
    const rings = placed.map(({ rect }) => rectCornersOf(rect))
    for (const rr of rings) for (const [x, z] of rr) if (!inRing(c.b.ring, x, z)) oh = Math.max(oh, distToRing(c.b.ring, x, z))
    for (const [x, z] of c.b.ring) {
      if (rings.some((rr) => inRing(rr, x, z))) continue
      un = Math.max(un, Math.min(...rings.map((rr) => distToRing(rr, x, z))))
    }
    overhang.push(oh)
    uncovered.push(un)
    for (const { rect, g, base } of placed) {
      const probes = rectProbes(rect).slice(0, 5)
      const dems = probes.map(([x, z]) => demAt(x, z)).filter((v): v is number => v !== null)
      if (dems.length) baseVsDem.push(base - Math.min(...dems))
      // Past the fine terrain's reach the world reads Terrarium: how far that puts the house off the fine ground (where a fine tile is loaded)
      if (c.d > inp.hiresReachM * 0.95) {
        const fines = probes.map(([x, z]) => inp.fineAt(x, z)).filter((v): v is number => v !== null)
        if (fines.length === probes.length) baseVsFine.push(base - Math.min(...fines))
      }
      // The ground under the walls (every 2 m round the footprint) vs the plinth's foot (1.2 m under the base)
      let meshLow = Infinity
      const corners = rectCornersOf(rect)
      for (let e = 0; e < 4; e++) {
        const [ax, az] = corners[e]
        const [bx, bz] = corners[(e + 1) % 4]
        const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2))
        for (let k = 0; k < n; k++) {
          const gy = ground(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n)
          if (gy !== null) meshLow = Math.min(meshLow, gy)
        }
      }
      if (Number.isFinite(meshLow)) {
        baseVsMesh.push(base - meshLow)
        floatGap.push(Math.max(0, base - 1.2 - meshLow))
      }
      const G = new TriBuilder()
      const out: { floors?: number } = {}
      // REG_OLDHEIGHT=1: the floors as before 2026-10-12 (round(render_height / 3), 10 at most, no height target)
      const old = process.env.REG_OLDHEIGHT === '1'
      const renderH = c.b.height ?? (c.b.tagged ? Math.ceil(c.b.levels * 3.66 - 1e-6) : 5)
      const lv = old ? Math.max(1, Math.min(10, Math.round(Math.max(3, renderH) / 3))) : c.b.levels
      if (addHouse(G, style, { rect, levels: lv, kind: houseKind(rect, lv), ground: g, height: old ? undefined : c.b.height, rnd: seeded(Math.round(rect.cx * 31 + rect.cz * 17)), details: c.d < 350, out })) {
        tris += G.triangles
        // Height: an OSM height tag is the roof's top; tagged floors are the floors
        if (c.b.height !== undefined) {
          let top = -Infinity
          for (let v = 1; v < G.p.length; v += 3) top = Math.max(top, G.p[v])
          height.push(top - base - c.b.height)
          if (c.b.height > 30) tall++
        } else if (c.b.tagged && out.floors !== undefined) floors.push(out.floors - c.b.levels)
      }
    }
    if (c.b.tagged) tagged++
  }

  // ---------- d) terrain vs DEM ----------
  const bands = { corridor: [] as number[], near: [] as number[], mid: [] as number[], far: [] as number[] }
  const coarseVsFine: number[] = []
  const z10: number[] = []
  const fb = inp.field.bounds
  const STEP = 23
  let k = 0
  for (let z = fb.minZ; z <= fb.maxZ; z += STEP) {
    for (let x = fb.minX; x <= fb.maxX; x += STEP, k++) {
      const px = x + ((k * 7919) % 13) - 6
      const pz = z + ((k * 104729) % 11) - 5
      const d = inp.field.at(px, pz)
      if (d > 1500) continue
      const n = index.distanceToLine(px, pz, 60)
      if (n.i >= 0 && onStructure(track.s[n.i])) continue
      const g = ground(px, pz)
      // Truth: the fine terrain wherever a tile of it is held, else Terrarium (the same for every rule the world reads)
      const h = inp.fineAt(px, pz) ?? inp.coarseAt(px, pz)
      if (g === null || h === null) continue
      const e = g - h
      if (d < 46) bands.corridor.push(e)
      else if (d < 300) bands.near.push(e)
      else if (d < 600) bands.mid.push(e)
      else bands.far.push(e)
      const f = inp.fineAt(px, pz)
      const c = inp.coarseAt(px, pz)
      if (f !== null && c !== null) coarseVsFine.push(c - f)
      if (k % 4 === 0) {
        const t10 = inp.farAt(px, pz)
        if (t10 !== null && c !== null) z10.push(t10 - c)
      }
    }
  }

  // ---------- e) datum, projection ----------
  let ext = 0
  let farLat = inp.proj.lat0
  for (let i = 0; i < track.n; i += 10) {
    const r = Math.hypot(track.x[i], track.z[i])
    if (r > ext) {
      ext = r
      farLat = inp.proj.toLngLat(track.x[i], track.z[i])[1]
    }
  }
  // East-west scale at the farthest point: the plane uses the origin's metres per degree
  const scaleEW = inp.proj.kx / metresPerDegLng(farLat) - 1
  let trueLen = 0
  let planeLen = 0
  for (let i = 1; i < track.n; i++) {
    const [, lat] = inp.proj.toLngLat(track.x[i], track.z[i])
    const dx = (track.x[i] - track.x[i - 1]) * (metresPerDegLng(lat) / inp.proj.kx)
    const dz = track.z[i] - track.z[i - 1]
    trueLen += Math.hypot(dx, dz)
    planeLen += Math.hypot(track.x[i] - track.x[i - 1], dz)
  }

  return {
    junction: { step: quant(step, 0.3), rel10: quant(rel10, 1), rel25: quant(rel25, 1) },
    beside: { rel: quant(rel, 1.5), profile: quant(besideProfile, 1.5), mesh: quant(besideMesh, 0.5), relWorst: relWorst.slice(0, 10) },
    sideDem: { near: quant(sNear, 2), mid: quant(sMid, 2), far: quant(sFar, 2) },
    route: { dem: quant(routeDem, 2), centreOver: quant(centreOver, 0.05), edgeGap: quant(edgeGap, 1), edgeWorst: edgeWorst.sort((a, b) => b.gap - a.gap).slice(0, 8) },
    paint: { mesh: quant(paintMesh, 0.5) },
    decks: { endStep: quant(deckStep, 0.5), buried },
    houses: { n: shift.length, baseVsFine: quant(baseVsFine, 2), dropped, uncovered: quant(uncovered, 2), pieces, tris, floors: quant(floors, 0.5), shift: quant(shift, 2), overhang: quant(overhang, 2), areaRatio: quant(areaRatio, 0.25), baseVsDem: quant(baseVsDem, 1), baseVsMesh: quant(baseVsMesh, 1.2), floatGap: quant(floatGap, 0.05), height: quant(height, 3), heightTagged: tagged, tall },
    terrain: { corridor: quant(bands.corridor, 2), near: quant(bands.near, 1), mid: quant(bands.mid, 1), far: quant(bands.far, 1), coarseVsFine: quant(coarseVsFine, 2), z10VsZ13: quant(z10, 5) },
    datum: { offset: inp.offset, hiresOffset: inp.hiresOffset, scaleEW, extentKm: ext / 1000, routeLenErr: planeLen / trueLen - 1 },
  }
}

const f1 = (v: number) => v.toFixed(v >= 100 ? 0 : v >= 10 ? 1 : 2)
export function fmtQ(q: Q): string {
  return `${Math.abs(q.bias) > 0.3 * Math.max(0.01, q.p50) ? `bias ${q.bias > 0 ? '+' : ''}${f1(q.bias)} ` : ''}p50 ${f1(q.p50)} p95 ${f1(q.p95)} max ${f1(q.max)}${q.over !== undefined ? ` (${q.over}/${q.n} over)` : ` (n ${q.n})`}`
}

export function printRegistration(r: Registration, log: (s: string) => void): void {
  log(`  a) junction step ${fmtQ(r.junction.step)} | rel@10m ${fmtQ(r.junction.rel10)} | rel@25m ${fmtQ(r.junction.rel25)}`)
  log(`  a) beside our road 5-30 m, level vs DEM ${fmtQ(r.beside.rel)} | its profile vs DEM ${fmtQ(r.beside.profile)} | drawn vs profile ${fmtQ(r.beside.mesh)}`)
  for (const w of r.beside.relWorst.slice(0, 5)) log(`       #${w.id} ${w.cls} km ${w.km.toFixed(2)} ${w.d.toFixed(0)} m off: ${w.err > 0 ? '+' : ''}${w.err.toFixed(1)} m (side-DEM ${w.side.toFixed(1)}, route-DEM ${w.route.toFixed(1)}, profile-drawn ${w.target.toFixed(1)})`)
  log(`  a) side vs DEM: <30 m ${fmtQ(r.sideDem.near)} | 30-100 ${fmtQ(r.sideDem.mid)} | >100 ${fmtQ(r.sideDem.far)}`)
  log(`  b) route vs DEM ${fmtQ(r.route.dem)} | terrain over centre ${fmtQ(r.route.centreOver)} | edge over ground ${fmtQ(r.route.edgeGap)}`)
  if (r.route.edgeWorst.length) log(`       edge over ground: ${r.route.edgeWorst.map((w) => `km ${w.km.toFixed(2)} ${w.side > 0 ? 'L' : 'R'} ${w.gap.toFixed(1)} m`).join(', ')}`)
  log(`  b) painted road mesh vs profile ${fmtQ(r.paint.mesh)} | deck ends vs ground ${fmtQ(r.decks.endStep)}, decks buried ${r.decks.buried}`)
  const h = r.houses
  log(`  c) houses ${h.n} (${h.pieces} rectangles, ${h.tris} triangles, ${h.dropped} footprints not drawn): centre shift ${fmtQ(h.shift)} | walls outside the outline ${fmtQ(h.overhang)} | outline not drawn ${fmtQ(h.uncovered)} | area +${fmtQ(h.areaRatio)}`)
  log(`  c) base vs DEM ${fmtQ(h.baseVsDem)} | base over lowest mesh ${fmtQ(h.baseVsMesh)} | gap under plinth ${fmtQ(h.floatGap)} | past the fine reach, base vs fine ground ${fmtQ(h.baseVsFine)}`)
  log(`  c) ${h.heightTagged} tagged: height tags (${h.height.n}, ${h.tall} >30 m) top vs tag ${fmtQ(h.height)} | floor tags: floors drawn vs tag ${fmtQ(h.floors)}`)
  const t = r.terrain
  log(`  d) mesh vs DEM: <46 m ${fmtQ(t.corridor)} | 46-300 ${fmtQ(t.near)} | 300-600 ${fmtQ(t.mid)} | 600-1500 ${fmtQ(t.far)}`)
  log(`  d) coarse z13 vs fine ${fmtQ(t.coarseVsFine)} | z10 vs z13 ${fmtQ(t.z10VsZ13)}`)
  if (r.seams) log(`  e) chunk joins (${r.seams.chunks} chunks): terrain step ${fmtQ(r.seams.step)}`)
  const d = r.datum
  log(`  e) DEM-route offset ${d.offset.toFixed(1)} m, fine-coarse ${d.hiresOffset === null ? '-' : d.hiresOffset.toFixed(1)} m, extent ${d.extentKm.toFixed(1)} km, E-W scale ${(d.scaleEW * 100).toFixed(3)}%, route length ${(d.routeLenErr * 100).toFixed(3)}%`)
}
