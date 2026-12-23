#!/usr/bin/env node
// @ts-check
// Cell geometry budget check (World v2, job J5): builds the terrain and road geometry of the 9 R0 and 40 R1
// cells around a point with the shipped modules (cell-terrain, RoadNetwork, cell-road-mesh) and prints the
// triangles, geometry bytes and build ms per ring: the worst case if every cell were drawn (no culling).
//
//   node tools/cell-geometry-check.mjs [alpe|annecy|all] [--no-field] [--offline] [--api URL] [--json]
//
// Points (approximate, the real route km are not in the repo): alpe = the D211 vertex nearest 65 % of the way
// from Bourg-d'Oisans to the top (about km 9 of 13.8, the hairpin stretch); annecy = the old town (the densest
// road net of the Annecy loop). Network (read-only GETs): the production roads tiles (/v1/world/roads?z=13)
// and the public Terrarium z13 tiles, cached in ~/.cache/rideplanner-tiles/road-profile-check (shared with
// tools/road-profile-check.mjs, so a second run makes no call). No hires DEM, no MVT: the ground tint is not
// measured. Node runs this code about 7x faster than the capped test browser and 10-20x faster than a phone.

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
const ALL_R0 = has('--all-r0')
// --hires: z15 tiles from /v1/terrain for the R0 cells within one cell of --rider lng,lat (default: the spot), blended as the browser does
const HIRES = has('--hires')
const CACHE = join(homedir(), '.cache', 'rideplanner-tiles', 'road-profile-check')
const CONCURRENCY = 4

const SPOTS = {
  alpe: { name: "Alpe d'Huez, D211 hairpins (about km 9)", ref: 'D211', from: [6.0316, 45.0546], to: [6.0702, 45.0906], frac: 0.65 },
  annecy: { name: 'Annecy old town', at: [6.1296, 45.8992] },
  // The synthetic Paris route of the J9/J10 review (Concorde to the Etoile), km 1: Tuileries, quays, bridges
  paris: { name: 'Paris, Concorde to Etoile (km 1)', at: [2.3095, 48.8695] },
}
const which = args.find((a) => SPOTS[a] || a === 'all') ?? 'all'

const out = join(root, 'node_modules/.cache/cell-geometry-check', 'lib.mjs')
mkdirSync(dirname(out), { recursive: true })
await build({
  stdin: {
    contents: `export { RoadNetwork } from '@terrae/engine/tooling/v2/road-network'
export { cellBorder, GRID_R0_M, GRID_R1_M, planTerrain, terrainHeights, terrainSlopes } from '@terrae/engine/tooling/v2/cell-terrain'
export { makeCellDem, hiresTilesOf } from '@terrae/engine/tooling/v2/cell-dem'
export { sampleWay as sampleWayOf } from '@terrae/engine/tooling/v2/road-profile'
export { cellBounds, cellOf, neighbours, cellKey } from '@terrae/engine/tooling/v2/cells'
export { buildRoadMesh, createRoadMaterial } from '@terrae/engine/tooling/v2-scene/cell-road-mesh'
export { nearBorder } from '@terrae/engine/tooling/v2-scene/cell-builder'
export { DistanceField } from '@terrae/engine/tooling/v2/distance-field'
export { runSync } from '@terrae/engine/tooling/shared/steps'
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
const L = await import(pathToFileURL(out).href)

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

const norm = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9;]/g, '')
const pct = (a, q) => {
  if (!a.length) return 0
  const s = [...a].sort((x, y) => x - y)
  return +s[Math.min(s.length - 1, Math.floor(q * s.length))].toFixed(1)
}

async function runSpot(key) {
  const spot = SPOTS[key]
  let centre = spot.at
  // Roads tiles: z13 tiles of a 4x4 block around the centre (the 7x7 z14 cells reach 3 cells out)
  const roadTiles = new Map()
  const loadRoads = async (lng, lat, r) => {
    const t = tileOf(lng, lat, 13)
    const want = []
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) want.push({ x: t.x + dx, y: t.y + dy })
    await pool(want, CONCURRENCY, async ({ x, y }) => {
      if (roadTiles.has(`${x}/${y}`)) return
      const buf = await cached(`roads/13/${x}/${y}.json`, `${API}/world/roads?z=13&x=${x}&y=${y}`)
      if (buf) roadTiles.set(`${x}/${y}`, JSON.parse(buf.toString('utf8')).graph)
    })
  }
  if (spot.ref) {
    const mid = [spot.from[0] + (spot.to[0] - spot.from[0]) * spot.frac, spot.from[1] + (spot.to[1] - spot.from[1]) * spot.frac]
    await loadRoads(mid[0], mid[1], 1)
    let best = Infinity
    for (const t of roadTiles.values()) {
      for (const w of t.ways) {
        if (!norm(w.ref).split(';').includes(spot.ref)) continue
        for (const j of w.n) {
          const lng = t.c[2 * j] / 1e6
          const lat = t.c[2 * j + 1] / 1e6
          const d = Math.hypot((lng - mid[0]) * 78, (lat - mid[1]) * 111)
          if (d < best) {
            best = d
            centre = [lng, lat]
          }
        }
      }
    }
    if (!centre) throw new Error(`${key}: no ${spot.ref} ways near the spot`)
  }
  const proj = L.localProjection(centre[0], centre[1])
  const c0 = L.cellOf(0, 0, proj)
  const rings = new Map()
  for (const c of L.neighbours(c0, 3)) rings.set(L.cellKey(c), { cell: c, ring: ALL_R0 || Math.max(Math.abs(c.x - c0.x), Math.abs(c.y - c0.y)) <= 1 ? 0 : 1 })
  await loadRoads(centre[0], centre[1], 2)
  // Ways in the local frame
  const ways = []
  for (const t of roadTiles.values()) {
    for (const w of t.ways) {
      if (w.n.length < 2) continue
      const x = new Float64Array(w.n.length)
      const z = new Float64Array(w.n.length)
      const osm = []
      w.n.forEach((j, i) => {
        const [px, pz] = proj.toLocal(t.c[2 * j] / 1e6, t.c[2 * j + 1] / 1e6)
        x[i] = px
        z[i] = pz
        osm.push(t.ids[j])
      })
      ways.push({ id: w.id, k: w.k, br: w.br, tu: w.tu, layer: w.layer, surface: w.surface, osm, x, z })
    }
  }
  // Terrarium z13 tiles around every cell
  const coarse = new Map()
  const need = new Set()
  const t13 = tileOf(centre[0], centre[1], 13)
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) need.add(`${t13.x + dx}/${t13.y + dy}`)
  await pool([...need], CONCURRENCY, async (id) => {
    const buf = await cached(`terrarium/13/${id}.png`, `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/${id}.png`)
    if (buf) coarse.set(`13/${id}`, decodePng(buf))
  })
  const hiresPx = new Map()
  const hiresCells = new Set()
  if (HIRES) {
    const rider = flag('--rider', '')
    const [rlng, rlat] = rider ? rider.split(',').map(Number) : centre
    const rc = L.cellOf(...proj.toLocal(rlng, rlat), proj)
    const want = []
    for (const { cell } of rings.values()) {
      if (Math.max(Math.abs(cell.x - rc.x), Math.abs(cell.y - rc.y)) > 1) continue
      hiresCells.add(L.cellKey(cell))
      for (const t of L.hiresTilesOf(cell)) want.push(t)
    }
    await pool(want, 1, async (t) => {
      const id = `15/${t.x}/${t.y}`
      if (hiresPx.has(id)) return
      for (let k = 0; k < 20; k++) {
        const file = join(CACHE, 'hires', '15', String(t.x), `${t.y}.png`)
        let buf = existsSync(file) ? readFileSync(file) : null
        if (!buf) {
          const r = await fetch(`${API}/terrain/15/${t.x}/${t.y}.png`).catch(() => null)
          if (r && r.status === 429) {
            await new Promise((res) => setTimeout(res, 9000))
            continue
          }
          if (!r || !r.ok) return
          buf = Buffer.from(await r.arrayBuffer())
          mkdirSync(dirname(file), { recursive: true })
          writeFileSync(file, buf)
        }
        hiresPx.set(id, decodePng(buf))
        return
      }
    })
    console.log(`hires tiles held: ${hiresPx.size} of ${want.length}`)
  }
  const tryDemAt = (x, z) => {
    const [lng, lat] = proj.toLngLat(x, z)
    const h = L.sampleHeight(lng, lat, 13, (id) => coarse.get(id))
    return h === null ? NaN : h
  }
  const dem = { tryDemAt, groundAt: (x, z) => {
    const h = tryDemAt(x, z)
    return Number.isNaN(h) ? 0 : h
  } }
  const net = new L.RoadNetwork()
  net.addWays(ways)
  const road = L.createRoadMaterial()
  const stat = { 0: { tris: 0, bytes: 0, ms: [], verts: 0, roadTris: 0 }, 1: { tris: 0, bytes: 0, ms: [], verts: 0, roadTris: 0 } }
  const cellRows = []
  const phases = []
  // R0 first (they profile their ways), then R1 (only the near-border ways, as the builder does)
  const order = [...rings.values()].sort((a, b) => a.ring - b.ring)
  let cdem = dem
  for (const { cell, ring } of order) {
    const bounds = L.cellBounds(cell, proj)
    const t0 = performance.now()
    const ph = {}
    let tp = t0
    const lap = (k) => {
      const n = performance.now()
      ph[k] = (ph[k] ?? 0) + (n - tp)
      tp = n
    }
    const slice = ways.filter((w) => {
      for (let i = 0; i < w.x.length; i++) if (w.x[i] > bounds.minX - 50 && w.x[i] < bounds.maxX + 50 && w.z[i] > bounds.minZ - 50 && w.z[i] < bounds.maxZ + 50) return true
      return false
    })
    const mine = ring === 0 ? slice : slice.filter((w) => L.nearBorder(w, bounds))
    const held = L.hiresTilesOf(cell).map((t) => hiresPx.has(`15/${t.x}/${t.y}`))
    cdem = HIRES && hiresCells.has(L.cellKey(cell)) ? L.makeCellDem({ cell, proj, coarse: (id) => coarse.get(id), hires: (id) => hiresPx.get(id), held }) : dem
    net.ensureProfiles({ dem: cdem, graph: { ways: mine }, bounds })
    lap('profile')
    const lines = net.linesNear(bounds, 50, ring === 0 ? undefined : (_c, e) => L.nearBorder(e.way, bounds))
    lap('lines')
    const fdata = await net.distanceField(bounds, ring === 0 ? undefined : 5)
    const field = new L.DistanceField(fdata)
    lap('field')
    const tl = lines.map((l) => ({ cls: l.cls, x: l.x, z: l.z, sx: l.sx, sz: l.sz, bench: l.bench }))
    const plan = L.planTerrain({ bounds, border: L.cellBorder(cell, proj), grid: ring === 0 ? L.GRID_R0_M : L.GRID_R1_M, rowsNearBorderOnly: ring === 1, lines: tl })
    lap('plan')
    const src = {
      dem: (x, z) => cdem.groundAt(x, z),
      nearest: (x, z) => {
        if (x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ && field.at(x, z) > 56) return null
        const h = net.roadAt(x, z, 48)
        return h ? { y: h.y, kind: h.kind, cls: h.cls, d: h.d } : null
      },
      road: (li, si) => {
        const p = lines[li]?.profile
        return p && si < p.y.length ? { y: p.y[si], kind: p.kind[si] } : null
      },
      cls: (li) => lines[li].cls,
    }
    const shape = L.runSync(L.terrainHeights(plan, src))
    lap('heights')
    let roadTris = 0
    let roadBytes = 0
    if (ring === 0 && lines.length) {
      const mesh = L.runSync(L.buildRoadMesh(lines, bounds, road))
      if (mesh) {
        roadTris = mesh.geometry.index.count / 3
        for (const a of Object.values(mesh.geometry.attributes)) roadBytes += a.array.byteLength
        roadBytes += mesh.geometry.index.array.byteLength
      }
    }
    lap('mesh')
    const ms = performance.now() - t0
    phases.push({ ring, ...Object.fromEntries(Object.entries(ph).map(([k, v]) => [k, +v.toFixed(0)])) })
    const tris = plan.tris.length / 3
    const bytes = shape.position.byteLength + shape.normal.byteLength + plan.kind.length * 12 + plan.tris.length * (plan.kind.length < 65536 ? 2 : 4) + roadBytes
    const s = stat[ring]
    s.tris += tris + roadTris
    s.roadTris += roadTris
    s.bytes += bytes
    s.verts += plan.kind.length
    s.ms.push(ms)
    const sl = L.terrainSlopes(plan, shape)
    if (has('--dump-steep')) {
      void 0
      const T = plan.tris
      const P = shape.position
      for (let k = 0; k < T.length; k += 3) {
        const ys = [P[3 * T[k] + 1], P[3 * T[k + 1] + 1], P[3 * T[k + 2] + 1]]
        const a = T[k]
        const b = T[k + 1]
        const c = T[k + 2]
        const ux = P[3 * b] - P[3 * a]
        const uy = P[3 * b + 1] - P[3 * a + 1]
        const uz = P[3 * b + 2] - P[3 * a + 2]
        const vx = P[3 * c] - P[3 * a]
        const vy = P[3 * c + 1] - P[3 * a + 1]
        const vz = P[3 * c + 2] - P[3 * a + 2]
        const slope = Math.hypot(uy * vz - uz * vy, ux * vy - uy * vx) / Math.abs(uz * vx - ux * vz)
        if (slope < Number(flag('--dump-steep', 2.5))) continue
        const desc = [0, 1, 2].map((q) => {
          const v = T[k + q]
          const li = plan.line[v]
          return `${['B', 'L', 'R', 'S'][plan.kind[v]]}(${P[3 * v].toFixed(0)},${P[3 * v + 2].toFixed(0)}) y=${P[3 * v + 1].toFixed(1)} dem=${cdem.groundAt(P[3 * v], P[3 * v + 2]).toFixed(1)}${li >= 0 ? ` ${lines[li].cls} way=${lines[li].way?.id ?? '?'} off=${plan.off[v].toFixed(1)}` : ''}`
        })
        console.log(`   ${L.cellKey(cell)} tri slope ${slope.toFixed(2)}: ${desc.join(' | ')}`)
      }
    }
    cellRows.push({ cell: L.cellKey(cell), ring, ways: mine.length, verts: plan.kind.length, terrainTris: tris, roadTris, ms: +ms.toFixed(0), maxSlope: +sl.max.toFixed(2), steep: sl.steep, maxDy: +sl.maxDy.toFixed(1) })
  }
  for (const id of args.filter((a) => /^\d+$/.test(a))) {
    const pr = net.profileOf(Number(id))
    const w = net.wayOf(Number(id))
    if (!pr || !w) {
      console.log(`way ${id}: no profile`)
      continue
    }
    console.log(`way ${id} cls=${pr.cls} br=${w.br} tu=${w.tu} layer=${w.layer} samples=${pr.s.length} len=${pr.s[pr.s.length - 1].toFixed(0)}`)
    const sm = L.sampleWayOf ? L.sampleWayOf(w.x, w.z) : null
    for (let i = 0; i < pr.s.length; i += 3) {
      const x = sm ? sm.x[i] : NaN
      const z = sm ? sm.z[i] : NaN
      console.log(`   s=${pr.s[i].toFixed(0)} y=${pr.y[i].toFixed(1)} dem=${tryDemAt(x, z).toFixed(1)} ${pr.kind[i]} (${x.toFixed(0)},${z.toFixed(0)})`)
    }
  }
  const total = stat[0].tris + stat[1].tris
  return {
    spot: key,
    name: spot.name,
    centre: centre.map((v) => +v.toFixed(5)),
    ways: ways.length,
    r0: { cells: stat[0].ms.length, tris: stat[0].tris, roadTris: stat[0].roadTris, verts: stat[0].verts, mb: +(stat[0].bytes / 1048576).toFixed(2), msP50: pct(stat[0].ms, 0.5), msP95: pct(stat[0].ms, 0.95) },
    r1: { cells: stat[1].ms.length, tris: stat[1].tris, verts: stat[1].verts, mb: +(stat[1].bytes / 1048576).toFixed(2), msP50: pct(stat[1].ms, 0.5), msP95: pct(stat[1].ms, 0.95) },
    totalTris: total,
    totalMb: +((stat[0].bytes + stat[1].bytes) / 1048576).toFixed(2),
    drawCallsIfAllDrawn: stat[0].ms.length * 2 + stat[1].ms.length,
    cells: cellRows,
    phases,
  }
}

const keys = which === 'all' ? Object.keys(SPOTS) : [which]
let bad = false
for (const k of keys) {
  try {
    const r = await runSpot(k)
    if (has('--json')) console.log(JSON.stringify(r))
    else {
      console.log(`${r.name} (${r.centre.join(', ')}, ${r.ways} ways in the tiles)`)
      console.log(`  R0 ${r.r0.cells} cells: ${r.r0.tris} tris (${r.r0.roadTris} road), ${r.r0.verts} verts, ${r.r0.mb} MB, build p50 ${r.r0.msP50} / p95 ${r.r0.msP95} ms (node)`)
      console.log(`  R1 ${r.r1.cells} cells: ${r.r1.tris} tris, ${r.r1.verts} verts, ${r.r1.mb} MB, build p50 ${r.r1.msP50} / p95 ${r.r1.msP95} ms (node)`)
      console.log(`  all drawn: ${r.totalTris} tris (budget 450000), ${r.totalMb} MB, ${r.drawCallsIfAllDrawn} draw calls (budget 160)`)
      for (const ring of [0, 1]) {
        const rows = r.phases.filter((p) => p.ring === ring)
        const mean = (k) => Math.round(rows.reduce((a, p) => a + (p[k] ?? 0), 0) / Math.max(1, rows.length))
        console.log(`  R${ring} mean ms per cell: profile ${mean('profile')}, lines ${mean('lines')}, field ${mean('field')} (worker on the phone), plan ${mean('plan')} (Delaunay, worker on the phone), heights ${mean('heights')}, road mesh ${mean('mesh')}`)
      }
      const worst = [...r.cells].sort((a, b) => b.ms - a.ms)[0]
      for (const c of r.cells) if (c.maxSlope > 1.5) console.log(`  steep cell ${c.cell} R${c.ring}: max slope ${c.maxSlope} (${c.steep} tris over 1.5, dy up to ${c.maxDy} m)`)
      console.log(`  slowest cell ${worst.cell} R${worst.ring}: ${worst.ms} ms, ${worst.terrainTris} + ${worst.roadTris} tris, ${worst.ways} ways`)
    }
    if (r.totalTris > 450000) bad = true
  } catch (e) {
    bad = true
    console.error(`${k}: ${e instanceof Error ? e.stack : e}`)
  }
}
process.exit(bad ? 3 : 0)
