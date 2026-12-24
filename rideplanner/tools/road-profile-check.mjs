#!/usr/bin/env node
// @ts-check
// Road profile check (World v2, job J4): does the road profile pipeline keep a real climb's elevation gain?
// Walks the ways of a famous climb by ref between two hard-coded points, profiles them with the real
// RoadNetwork (10 m DEM samples, median, class smoothing, grade clamps, junction heights) and prints the
// total elevation gain along the road, next to the DEM's own gain and the straight start-to-top rise.
//
//   node tools/road-profile-check.mjs [alpe|ventoux|stelvio|all] [--ride] [--no-hires] [--worst] [--smooth K] [--offline] [--api URL] [--json]
//
// --ride also checks gain and peak absolute grade on the rider's track.
// Prefer local PMTiles for this run, with the normal cache/API outside pack coverage.
//
// Network (read-only GETs): the production roads tiles (/v1/world/roads?z=13, at most 60 per climb, 4 at a
// time), the Terrarium z13 tiles (public bucket) and the hires z15 tiles (/v1/terrain, 4 at a time). Every
// answer is cached in ~/.cache/rideplanner-tiles/road-profile-check, so a second run makes no call.
// Expected gains: Alpe d'Huez 1070 +-60, Mont Ventoux (Bedoin) 1600 +-80, Stelvio (Prato) 1800 +-90.
// Exit 0 when every climb run is in band, 3 when one is out.

import { build } from 'esbuild'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { inflateSync } from 'node:zlib'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const args = process.argv.slice(2)
const flag = (k, d) => {
  const i = args.indexOf(k)
  return i >= 0 ? args[i + 1] : d
}
const has = (k) => args.includes(k)
const API = flag('--api', 'http://localhost:3000/v1')
const OFFLINE = has('--offline')
const RIDE = has('--ride')
const HIRES = !has('--no-hires')
const CACHE = join(homedir(), '.cache', 'rideplanner-tiles', 'road-profile-check')
const MAX_ROADS_TILES = 60
const CONCURRENCY = 4

/** @type {Record<string, { name: string, ref: string, from: [number, number], to: [number, number], gain: number, tol: number }>} */
const CLIMBS = {
  alpe: { name: "Alpe d'Huez from Bourg-d'Oisans (D211)", ref: 'D211', from: [6.0316, 45.0546], to: [6.0702, 45.0906], gain: 1070, tol: 60 },
  ventoux: { name: 'Mont Ventoux from Bedoin (D974)', ref: 'D974', from: [5.1789, 44.1236], to: [5.2786, 44.1739], gain: 1600, tol: 80 },
  stelvio: { name: 'Stelvio from Prato (SS38)', ref: 'SS38', from: [10.5945, 46.6296], to: [10.4529, 46.5287], gain: 1800, tol: 90 },
}
const which = args.find((a) => CLIMBS[a] || a === 'all') ?? 'all'

// The library code runs as it ships: bundle it for Node once
const out = join(root, 'node_modules/.cache/road-profile-check', 'lib.mjs')
mkdirSync(dirname(out), { recursive: true })
await build({
  stdin: {
    contents: `export { RoadNetwork } from '@terrae/engine/tooling/v2/road-network'
export { OverlayTrack } from '@terrae/engine/tooling/v2/overlay-track'
export { resampleRoute } from '@terrae/engine/tooling/v2/map-match'
export { gradeAt, MAX_GRADE, GRADE_WINDOW_M } from '@terrae/engine/tooling/shared/route-track'
export { WorldPackStore } from './backend/src/pois/world-pack-store'
export { cumulative, SMOOTH_M } from '@terrae/engine/tooling/v2/road-profile'
export { localProjection } from '@terrae/engine/tooling/shared/projection'
export { sampleHeight } from './src/lib/dem-elevation'`,
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: out,
  logLevel: 'error',
})
const { RoadNetwork, cumulative, SMOOTH_M, localProjection, sampleHeight,
  OverlayTrack, resampleRoute, gradeAt, MAX_GRADE, GRADE_WINDOW_M, WorldPackStore } = await import(pathToFileURL(out).href)
const packDir = process.env.WORLD_PACKS_DIR || join(root, 'public/world-packs')
const packs = RIDE && existsSync(join(packDir, 'manifest.json')) ? await WorldPackStore.load(packDir) : null

// --smooth K scales the class smoothing lengths (to see how the gain reacts; not a setting)
if (flag('--smooth', null)) for (const k of Object.keys(SMOOTH_M)) SMOOTH_M[k] *= Number(flag('--smooth', '1'))

async function cached(file, url) {
  const path = join(CACHE, file)
  if (existsSync(path)) {
    const b = readFileSync(path)
    return b.length ? b : null
  }
  if (OFFLINE) return null
  let why = ''
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(65_000) })
      if (res.status === 404) {
        mkdirSync(dirname(path), { recursive: true })
        writeFileSync(path, Buffer.alloc(0))
        return null
      }
      if (!res.ok) {
        why = String(res.status)
        throw new Error(why)
      }
      const b = Buffer.from(await res.arrayBuffer())
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, b)
      return b
    } catch (e) {
      if (!why) why = e instanceof Error ? e.message : String(e)
      await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)))
    }
  }
  console.error(`missing ${url} (${why}); run again to retry it`)
  return null
}

async function pool(items, n, fn) {
  let i = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) await fn(items[i++])
  }))
}

/** 8-bit RGB(A) PNG to RGBA (same decoder as tools/lib/road-gradients-run.ts) */
function decodePng(buf) {
  let p = 8
  let width = 0
  let height = 0
  let type = 0
  const idat = []
  while (p < buf.length) {
    const len = buf.readUInt32BE(p)
    const kind = buf.toString('ascii', p + 4, p + 8)
    const data = buf.subarray(p + 8, p + 8 + len)
    if (kind === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      type = data[9]
    } else if (kind === 'IDAT') idat.push(data)
    else if (kind === 'IEND') break
    p += 12 + len
  }
  const ch = type === 6 ? 4 : type === 2 ? 3 : 0
  if (!ch) throw new Error(`PNG colour type ${type}`)
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * ch
  const px = new Uint8ClampedArray(width * height * 4)
  let prev = new Uint8Array(stride)
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    const cur = new Uint8Array(stride)
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? cur[i - ch] : 0
      const b = prev[i]
      const c = i >= ch ? prev[i - ch] : 0
      let v = line[i]
      if (f === 1) v += a
      else if (f === 2) v += b
      else if (f === 3) v += (a + b) >> 1
      else if (f === 4) {
        const pp = a + b - c
        const pa = Math.abs(pp - a)
        const pb = Math.abs(pp - b)
        const pc = Math.abs(pp - c)
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      cur[i] = v & 255
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4
      px[o] = cur[x * ch]
      px[o + 1] = cur[x * ch + 1]
      px[o + 2] = cur[x * ch + 2]
      px[o + 3] = ch === 4 ? cur[x * ch + 3] : 255
    }
    prev = cur
  }
  return px
}

const tileOf = (lng, lat, z) => {
  const n = 2 ** z
  const r = (lat * Math.PI) / 180
  return { x: Math.floor(((lng + 180) / 360) * n), y: Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n) }
}

const BRIDGE_CLASSES = new Set(['trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street', 'road'])
/** A way off the ref costs this many times its length to the path search */
const OFF_REF_COST = 4
/** Ends of the ref's ways this close are one junction whose joining way the cached tiles lack */
const GAP_M = 60
const norm = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9;]/g, '')

async function runClimb(key) {
  const c = CLIMBS[key]
  // 1. Roads tiles over the box between the ends, grown (hairpins leave the straight line)
  const grow = 0.03
  const a = tileOf(Math.min(c.from[0], c.to[0]) - grow, Math.max(c.from[1], c.to[1]) + grow, 13)
  const b = tileOf(Math.max(c.from[0], c.to[0]) + grow, Math.min(c.from[1], c.to[1]) - grow, 13)
  const want = []
  for (let y = a.y; y <= b.y; y++) for (let x = a.x; x <= b.x; x++) want.push({ x, y })
  if (want.length > MAX_ROADS_TILES) throw new Error(`${key}: ${want.length} roads tiles is over the ${MAX_ROADS_TILES} limit`)
  const tiles = []
  let packTiles = 0
  await pool(want, packs ? 1 : CONCURRENCY, async ({ x, y }) => {
    const tile = await packs?.detail({ x, y })
    if (tile) {
      packTiles++
      tiles.push(tile.graph)
      return
    }
    const buf = await cached(`roads/13/${x}/${y}.json`, `${API}/world/roads?z=13&x=${x}&y=${y}`)
    if (buf) tiles.push(JSON.parse(buf.toString('utf8')).graph)
  })
  // 2. The climb's ways (by ref), whole, in the local frame
  const proj = localProjection(c.from[0], c.from[1])
  const ways = new Map()
  for (const t of tiles) {
    for (const w of t.ways) {
      if (ways.has(w.id) || w.n.length < 2) continue
      const onRef = norm(w.ref).split(';').includes(c.ref)
      // Town streets where the road carries no ref tag join the ref's ways (the path prefers the ref)
      if (!onRef && !BRIDGE_CLASSES.has(w.k)) continue
      const x = new Float64Array(w.n.length)
      const z = new Float64Array(w.n.length)
      const osm = []
      const lng = []
      const lat = []
      w.n.forEach((j, i) => {
        lng.push(t.c[2 * j] / 1e6)
        lat.push(t.c[2 * j + 1] / 1e6)
        const [px, pz] = proj.toLocal(lng[i], lat[i])
        x[i] = px
        z[i] = pz
        osm.push(t.ids[j])
      })
      const way = { id: w.id, k: w.k, br: w.br, tu: w.tu, layer: w.layer, osm, x, z, lng, lat, onRef }
      ways.set(w.id, way)
    }
  }
  if (!ways.size) throw new Error(`${key}: no ways with ref ${c.ref} in ${tiles.length} tiles`)
  // 3. Shortest path between the nodes nearest the ends (Dijkstra over the ref's ways)
  const nodes = new Map()
  const adj = new Map()
  const cums = new Map()
  for (const w of ways.values()) {
    const cum = cumulative(w.x, w.z)
    cums.set(w.id, cum)
    w.osm.forEach((id, i) => {
      if (!nodes.has(id)) nodes.set(id, [w.x[i], w.z[i]])
      if (!adj.has(id)) adj.set(id, [])
    })
    for (let i = 0; i + 1 < w.osm.length; i++) {
      const len = (cum[i + 1] - cum[i]) * (w.onRef ? 1 : OFF_REF_COST)
      adj.get(w.osm[i]).push({ to: w.osm[i + 1], way: w.id, i, j: i + 1, len })
      adj.get(w.osm[i + 1]).push({ to: w.osm[i], way: w.id, i: i + 1, j: i, len })
    }
  }
  // The prod roads cache holds tiles of different dates: a way edited since may end 40 m short of its
  // neighbour in the next tile. Ends of the ref's ways closer than GAP_M are joined by a gap edge (no profile)
  const ends = []
  for (const w of ways.values()) if (w.onRef) ends.push(w.osm[0], w.osm[w.osm.length - 1])
  let gaps = 0
  for (let a = 0; a < ends.length; a++) {
    for (let b = a + 1; b < ends.length; b++) {
      if (ends[a] === ends[b]) continue
      const [ax, az] = nodes.get(ends[a])
      const [bx, bz] = nodes.get(ends[b])
      const d = Math.hypot(ax - bx, az - bz)
      if (d > GAP_M) continue
      adj.get(ends[a]).push({ to: ends[b], way: null, i: 0, j: 0, len: d * 2 * OFF_REF_COST })
      adj.get(ends[b]).push({ to: ends[a], way: null, i: 0, j: 0, len: d * 2 * OFF_REF_COST })
      gaps++
    }
  }
  const snap = (p) => {
    const [px, pz] = proj.toLocal(p[0], p[1])
    let best = null
    let bd = Infinity
    for (const [id, [x, z]] of nodes) {
      const d = Math.hypot(x - px, z - pz)
      if (d < bd) {
        bd = d
        best = id
      }
    }
    return { id: best, d: bd }
  }
  const s0 = snap(c.from)
  const s1 = snap(c.to)
  const dist = new Map([[s0.id, 0]])
  const via = new Map()
  const todo = new Set([s0.id])
  while (todo.size) {
    let u = null
    for (const id of todo) if (u === null || dist.get(id) < dist.get(u)) u = id
    todo.delete(u)
    if (u === s1.id) break
    for (const e of adj.get(u)) {
      const nd = dist.get(u) + e.len
      if (nd < (dist.get(e.to) ?? Infinity)) {
        dist.set(e.to, nd)
        via.set(e.to, { from: u, e })
        todo.add(e.to)
      }
    }
  }
  if (!via.has(s1.id)) throw new Error(`${key}: the ${c.ref} ways do not connect the two ends (snapped ${s0.d.toFixed(0)} m / ${s1.d.toFixed(0)} m)`)
  const spans = []
  for (let u = s1.id; u !== s0.id; u = via.get(u).from) spans.unshift(via.get(u).e)
  // Only the ways the path uses are profiled (and need DEM)
  const used = new Map()
  for (const sp of spans) if (sp.way !== null) used.set(sp.way, ways.get(sp.way))
  // 4. DEM: Terrarium z13 everywhere the ways go, hires z15 where the backend has it
  const coarse = new Map()
  const hires = new Map()
  const need13 = new Set()
  const need15 = new Set()
  for (const w of used.values()) {
    for (let i = 0; i < w.lng.length; i++) {
      const t13 = tileOf(w.lng[i], w.lat[i], 13)
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) need13.add(`${t13.x + dx}/${t13.y + dy}`)
      const t15 = tileOf(w.lng[i], w.lat[i], 15)
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) need15.add(`${t15.x + dx}/${t15.y + dy}`)
    }
  }
  await pool([...need13], CONCURRENCY, async (id) => {
    const buf = await cached(`terrarium/13/${id}.png`, `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/${id}.png`)
    if (buf) coarse.set(`13/${id}`, decodePng(buf))
  })
  if (HIRES) {
    await pool([...need15], CONCURRENCY, async (id) => {
      const buf = await cached(`hires/15/${id}.png`, `${API}/terrain/15/${id}.png`)
      if (buf) {
        try {
          hires.set(`15/${id}`, decodePng(buf))
        } catch {
          /* not a PNG: no hires here */
        }
      }
    })
  }
  const tryDemAt = (x, z) => {
    const [lng, lat] = proj.toLngLat(x, z)
    const c13 = sampleHeight(lng, lat, 13, (id) => coarse.get(id))
    if (c13 === null) return NaN
    if (!hires.size) return c13
    const f = sampleHeight(lng, lat, 15, (id) => hires.get(id))
    return f !== null && Math.abs(f - c13) < 60 ? f : c13
  }
  // 5. Profile with the real network, then measure along the path
  const net = new RoadNetwork()
  const all = [...used.values()]
  const big = { minX: -1e6, minZ: -1e6, maxX: 1e6, maxZ: 1e6 }
  const t0 = performance.now()
  net.ensureProfiles({ dem: { tryDemAt }, graph: { ways: all }, bounds: big })
  const ms = performance.now() - t0
  let gain = 0
  let demGain = 0
  let len = 0
  let last = NaN
  let lastDem = NaN
  let first = NaN
  let spanT0 = 0
  const dips = []
  const push = (way, t) => {
    const h = net.heightAt(way.id, t)
    const [px, pz] = [at(way.x, way.z, cums.get(way.id), t, 0), at(way.x, way.z, cums.get(way.id), t, 1)]
    const d = tryDemAt(px, pz)
    if (Number.isNaN(first)) first = h
    if (!Number.isNaN(last)) gain += Math.max(0, h - last)
    if (!Number.isNaN(last) && h < last) dips.push({ km: len / 1000 + Math.abs(t - spanT0) / 1000, way: way.id, k: way.k, drop: last - h, h })
    if (!Number.isNaN(lastDem) && !Number.isNaN(d)) demGain += Math.max(0, d - lastDem)
    last = h
    lastDem = d
  }
  let skip = false
  for (const sp of spans) {
    if (sp.way === null) {
      skip = true
      len += sp.len / (2 * OFF_REF_COST)
      continue
    }
    const way = ways.get(sp.way)
    const cum = cums.get(sp.way)
    const t0s = cum[sp.i]
    const t1s = cum[sp.j]
    spanT0 = t0s
    const n = Math.max(1, Math.round(Math.abs(t1s - t0s) / 10))
    for (let k = 0; k <= n; k++) {
      if (skip) {
        last = NaN
        lastDem = NaN
        skip = false
      }
      push(way, t0s + ((t1s - t0s) * k) / n)
    }
    len += Math.abs(t1s - t0s)
  }
  if (has('--worst')) {
    // Where the profile goes DOWN on a climb (km along the path, way, class, metres lost in one 10 m step), per 100 m
    const bins = new Map()
    for (const d of dips) bins.set(`${Math.floor(d.km * 10) / 10}|${d.way}|${d.k}`, (bins.get(`${Math.floor(d.km * 10) / 10}|${d.way}|${d.k}`) ?? 0) + d.drop)
    console.log([...bins].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k} -${v.toFixed(1)} m`).join('\n'))
  }
  // Junction smoothing affects the trainer and HUD even when the underlying
  // road heights are unchanged. Test the same path through the ride overlay.
  let ride
  if (RIDE) {
    const path = [s0.id, ...spans.map(sp => sp.to)].map(id => nodes.get(id))
    const xs = path.map(p => p[0]), zs = path.map(p => p[1])
    const samples = resampleRoute(xs, zs, cumulative(xs, zs))
    const overlay = new OverlayTrack(net, samples, s => first + (last - first) * s / len, tryDemAt)
    const track = overlay.track
    overlay.refresh(0, track.total)
    let ascent = 0, peakStep = 0, peakHud = Math.abs(gradeAt(track, 0))
    for (let i = 1; i < track.n; i++) {
      const dy = track.gradeY[i] - track.gradeY[i - 1]
      ascent += Math.max(0, dy)
      peakStep = Math.max(peakStep, Math.abs(dy) / (track.s[i] - track.s[i - 1]))
      peakHud = Math.max(peakHud, Math.abs(gradeAt(track, track.s[i])))
    }
    ride = {
      gain: Math.round(ascent), packTiles, samples: track.n, onRoad: overlay.stats().onRoad,
      peakStepPct: +(100 * peakStep).toFixed(2), peakHudPct: +(100 * peakHud).toFixed(2),
      ok: Math.abs(ascent - c.gain) <= c.tol && Math.max(peakStep, peakHud) <= MAX_GRADE + 1e-6,
    }
  }
  const gainInBand = Math.abs(gain - c.gain) <= c.tol
  const result = {
    climb: key,
    name: c.name,
    km: +(len / 1000).toFixed(2),
    gain: Math.round(gain),
    demGain: Math.round(demGain),
    rise: Math.round(last - first),
    expected: c.gain,
    tol: c.tol,
    ok: gainInBand && (!ride || ride.ok),
    ride,
    ways: used.size,
    spans: spans.length,
    nodesSolved: net.stats().nodesSolved,
    roadsTiles: tiles.length,
    coarseTiles: coarse.size,
    hiresTiles: hires.size,
    profileMsTotal: +ms.toFixed(0),
    profileMs: net.stats().profileMs,
    gapEdges: gaps,
    snapM: [Math.round(s0.d), Math.round(s1.d)],
  }
  return { result, gainInBand }
}

/** Coordinate `k` (0 x, 1 z) at distance `t` along a polyline */
function at(xs, zs, cum, t, k) {
  const arr = k === 0 ? xs : zs
  let lo = 0
  let hi = cum.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (cum[mid] <= t) lo = mid
    else hi = mid
  }
  const span = cum[hi] - cum[lo]
  const u = span > 0 ? Math.max(0, Math.min(1, (t - cum[lo]) / span)) : 0
  return arr[lo] + (arr[hi] - arr[lo]) * u
}

const keys = which === 'all' ? Object.keys(CLIMBS) : [which]
let bad = false
for (const k of keys) {
  try {
    const { result: r, gainInBand } = await runClimb(k)
    if (!r.ok) bad = true
    if (has('--json')) console.log(JSON.stringify(r))
    else console.log(`${r.name}: gain ${r.gain} m (expected ${r.expected} +-${r.tol}, ${gainInBand ? 'in band' : 'OUT OF BAND'}), DEM gain ${r.demGain} m, rise ${r.rise} m over ${r.km} km; ${r.ways} ways, ${r.nodesSolved} nodes solved, ${r.gapEdges} gap edges, ${r.roadsTiles} roads / ${r.coarseTiles} terrarium / ${r.hiresTiles} hires tiles, profile ${r.profileMsTotal} ms (p95 ${r.profileMs.p95} ms per way), ends snapped ${r.snapM.join(' / ')} m`)
    if (r.ride && !has('--json')) {
      const v = r.ride
      console.log(`  Ride ${v.ok ? 'OK' : 'FAILED'} · gain ${v.gain} m · peak absolute grade ${v.peakStepPct}% between samples, ${v.peakHudPct}% over ${GRADE_WINDOW_M} m · ${v.onRoad}/${v.samples} matched · ${v.packTiles}/${r.roadsTiles} road tiles from packs`)
    }
  } catch (e) {
    bad = true
    console.error(`${k}: ${e instanceof Error ? e.message : e}`)
  }
}
process.exit(bad ? 3 : 0)
