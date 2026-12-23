#!/usr/bin/env node
// @ts-check
// World v2 headless harness (J13c item 1). Builds the real createWorldV2 under Node from cached tiles and prints one table
// per run: the J13b bar (roads, junctions, seams, density against v1, drawn triangles and calls, heap, R0 build ms).
//
//   nice -n 10 node --expose-gc tools/world-v2-harness/run.mjs [route[:km,km]] ... [--tier low] [--cache DIR] [--dem DIR]
//                    [--fetch] [--blobs DIR [--blobs-fallback]] [--json FILE] [--verbose] [--search '&w3dbudget=off'] [--jobs N] [--inline] [--semi MB]
//   --jobs N   routes run in N child processes (default min(3, cores / 2), each at least nice 10); --inline / --jobs 1: this process
//   --semi MB  V8 --max-semi-space-size of the children (off by default: no measurable gain)
//
// See README.md. No browser, no GPU: draws are counted by a stub renderer (three-headless.ts) with three.js's own cull rules.
import { bundleForNode, bundleInfo } from './bundle.mjs'
import { ROUTES } from './routes.mjs'
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { cpus, getPriority, homedir, loadavg, setPriority, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { deserialize, serialize } from 'node:v8'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const args = process.argv.slice(2)
const flag = (k, d) => {
  const i = args.indexOf(k)
  return i >= 0 ? args[i + 1] : d
}
const has = (k) => args.includes(k)
const T0 = performance.now()

const flagVals = new Set(['--blobs', '--tier', '--cache', '--dem', '--json', '--search', '--settle', '--jobs', '--emit', '--semi'].flatMap((k) => (args.includes(k) ? [args[args.indexOf(k) + 1]] : [])))
const picked = args.filter((a) => !a.startsWith('--') && !flagVals.has(a))
const specs = (picked.length ? picked : Object.keys(ROUTES)).map((a) => {
  const [name, kms] = a.split(':')
  const r = ROUTES[name]
  if (!r) throw new Error(`unknown route ${name} (${Object.keys(ROUTES).join(', ')})`)
  return { name, gpx: join(root, r.gpx), kms: kms ? kms.split(',').map(Number) : r.kms }
})

const cache = resolve(flag('--cache', process.env.WV2_CACHE ?? join(homedir(), '.cache', 'rideplanner-tiles', 'world-v2-render')))
const dem = resolve(flag('--dem', join(dirname(cache), 'world-v2-dem')))
globalThis.__HARNESS = {
  cache,
  dem,
  fetch: has('--fetch'),
  blobs: has('--blobs') ? resolve(flag('--blobs')) : undefined,
  search: `?w3ddev&w3dseason=summer&w3dq=off&w3dlife=0&w3dautoprobe=off&ff=worldv2&w3dintro=0${has('--blobs') ? `&w3dblobs=http://harness.invalid/blobs${has('--blobs-fallback') ? '&w3dfall=1' : ''}` : '&w3dblobs=off'}${flag('--search', '')}`,
}

// WV2_BUNDLE_DIR names the cache dir under node_modules/.cache: workers sharing one node_modules (a symlink to another worktree's) overwrite
// each other's harness.mjs mid-run otherwise, and a child then loads someone else's code (J16 read 168 'blob none' errors that way)
// One bundle: env.ts first (the browser stubs), `three` through the counting renderer, Vite's import.meta.env baked in.
// Cached by the content hash of every file it read (bundle.mjs / bundle-cache.mjs): nothing changed, no esbuild run.
const out = await bundleForNode(`import './tools/world-v2-harness/env'\nexport * from './tools/world-v2-harness/harness'\nexport * from './tools/world-v2-harness/elev-metrics'`, process.env.WV2_BUNDLE_DIR || 'world-v2-harness', 'harness.mjs')
const H = await import(pathToFileURL(out).href)
const BUILT = performance.now()

const runOpts = { tier: flag('--tier', 'low'), settleMaxMs: Number(flag('--settle', 120000)), verbose: has('--verbose') }
const failText = (name, e) => `FAIL ${name}: ${e && e.stack ? e.stack.split('\n').slice(0, 8).join('\n') : e}`

// Child mode (--emit FILE): run the given routes here, write the rows (v8-serialized: NaN and Infinity survive) and the cache misses
if (flag('--emit')) {
  const res = []
  for (const s of specs) {
    const r0 = performance.now()
    let rows = []
    let fail = ''
    try {
      rows = await H.runRoute(s, runOpts)
    } catch (e) {
      fail = failText(s.name, e)
    }
    res.push({ name: s.name, rows, fail, secs: (performance.now() - r0) / 1000 })
  }
  writeFileSync(flag('--emit'), serialize({ res, misses: [...H.misses.entries()] }))
  process.exit(0)
}

// Jobs: one child process per route, at most min(3, cores / 2) at a time (the box is the prod node), each at least nice 10.
// --jobs 1 or --inline runs everything in this process, in order, as before.
const JOBS = Math.max(1, Math.min(specs.length, Number(flag('--jobs', Math.min(3, Math.floor(cpus().length / 2))))))
const inline = has('--inline') || JOBS === 1 && has('--jobs')
const v1 = JSON.parse(readFileSync(join(here, 'v1-baseline.json'), 'utf8')).rows
const rows = []
const missTotal = new Map()
if (inline) {
  for (const s of specs) {
    const r0 = performance.now()
    try {
      rows.push(...(await H.runRoute(s, runOpts)))
    } catch (e) {
      console.log(failText(s.name, e))
    }
    console.log(`route ${s.name}: ${((performance.now() - r0) / 1000).toFixed(1)} s`)
  }
  for (const [k, v] of H.misses.entries()) missTotal.set(k, v)
} else {
  if (loadavg()[0] >= 3) console.error(`harness: 1-min load ${loadavg()[0].toFixed(1)} at the start (the rule is < 3): timings are not comparable`)
  const dir = join(tmpdir(), `wv2-harness-${process.pid}`)
  mkdirSync(dir, { recursive: true })
  /** Longest first, so the pool is not waiting on the big route at the end */
  const cost = (s) => 35 + 6 * s.kms.length
  const order = specs.map((s, i) => i).sort((x, y) => cost(specs[y]) - cost(specs[x]))
  const done = new Array(specs.length)
  const semi = flag('--semi', '')
  const passthrough = ['--tier', runOpts.tier, '--settle', String(runOpts.settleMaxMs), '--search', flag('--search', ''), '--cache', cache, '--dem', dem, ...(has('--blobs') ? ['--blobs', flag('--blobs')] : []), ...(has('--blobs-fallback') ? ['--blobs-fallback'] : []), ...(has('--fetch') ? ['--fetch'] : []), ...(has('--verbose') ? ['--verbose'] : [])]
  const startOne = (i) => new Promise((res) => {
    const s = specs[i]
    const file = join(dir, `${i}.bin`)
    const child = spawn(process.execPath, ['--expose-gc', ...(semi ? [`--max-semi-space-size=${semi}`] : []), fileURLToPath(import.meta.url), `${s.name}:${s.kms.join(',')}`, ...passthrough, '--emit', file], { stdio: ['ignore', 'pipe', 'inherit'] })
    try { setPriority(child.pid, Math.max(10, getPriority())) } catch { /* already gone */ }
    const chunks = []
    child.stdout.on('data', (c) => chunks.push(c))
    child.on('close', (code) => {
      let r = null
      try { r = deserialize(readFileSync(file)) } catch { /* the child died before it wrote */ }
      done[i] = { log: Buffer.concat(chunks).toString('utf8'), r, code }
      res()
    })
  })
  const queue = [...order]
  await Promise.all(Array.from({ length: JOBS }, async () => {
    for (let i = queue.shift(); i !== undefined; i = queue.shift()) await startOne(i)
  }))
  rmSync(dir, { recursive: true, force: true })
  // Fixed order of the spec, whatever finished first
  for (let i = 0; i < specs.length; i++) {
    const d = done[i]
    process.stdout.write(d.log)
    if (!d.r) {
      console.log(`FAIL ${specs[i].name}: child exited ${d.code} without rows`)
      continue
    }
    for (const x of d.r.res) {
      if (x.fail) console.log(x.fail)
      rows.push(...x.rows)
      console.log(`route ${x.name}: ${x.secs.toFixed(1)} s`)
    }
    for (const [k, v] of d.r.misses) missTotal.set(k, (missTotal.get(k) ?? 0) + v)
  }
}

const jb = (j) => {
  const r = j.rings
  const by = Object.entries(j.badBy ?? {}).map(([k, v]) => `${k}:${v}`).join(',')
  return `${j.bad}${by ? ` {${by}}` : ''} [short ${j.short} fork ${j.forks} wide ${j.wider} deck ${j.deckJoins} abut ${j.abutBad}/${j.abut} ring ${r.slanted}s/${r.open}o/${r.noIsland}i/${r.lumpy}l of ${r.rings} med ${j.medians.steep}/${j.medians.medians}] ${j.worstStep.toFixed(2)}m`
}
/** Ground artefacts within 40 m: the gate is the sum (target 0), the parts as spikes/needles/translucent/over-road */
const groundCell = (g) => `${g.spikes + g.needles + g.translucentN + g.overRoad} (${g.spikes}s/${g.needles}n/${g.translucentN}t/${g.overRoad}o)`
/** The carriageway under the rider, metres, and BAD when it is under 5 m with a primary/secondary/tertiary within 25 m beside it */
const snapCell = (q) => `${q.width}${q.snapBad ? ` BAD(${q.major.cls} ${q.major.d}m)` : ''}`
const pair = (a, b) => (b === undefined ? `${a}/-` : `${a}/${b}`)
const head = ['route', 'km', 'roadBad', 'above150', 'junctionBad by class', 'seamMax', 'clear', 'ground', 'snap', 'furn100 v2/v1', 'sky24 v2/v1', 'trees60 v2/v1', 'bldTris120 v2/v1', 'fp/built', 'built', 'drawn v2/v1', 'calls v2/v1', 'heapMB', 'r0 p50/p95', 'gain/km road/dem/gpx', 'gradeMax road/dem/gpx']
const table = [head]
for (const r of rows) {
  const b = v1[`${r.route} ${r.km}`] ?? {}
  table.push([
    r.route, String(r.km), String(r.roadBad), String(r.roadAbove150), jb(r.junctions), r.seamMax.toFixed(2), String(r.clearance),
    groundCell(r.ground), snapCell(r.rider), pair(r.frame.furniture100, b.furniture100), pair(r.frame.skyline24, b.skyline24),
    pair(r.trees60, b.trees60), pair(r.bldTris120, b.bldTris120), `${r.bldFootprints}/${r.bldBuilt}`, String(r.trisBuilt),
    pair(r.trisDrawn, b.tris), pair(r.callsDrawn, b.calls), r.heapMb.toFixed(0), `${r.r0p50}/${r.r0p95}`, H.elevCell(r.elev), H.gradeCell(r.elev),
  ])
}
const w = head.map((_, i) => Math.max(...table.map((row) => row[i].length)))
console.log('')
for (const row of table) console.log(row.map((c, i) => c.padEnd(w[i])).join(' | '))
console.log('')
for (const r of rows) {
  console.log(`detail ${r.route} ${r.km}: settle ${r.settleMs} ms, cells ${r.cellsLive}, replans ${r.replans}, piece ${r.pieceMs} ms, water2 ${r.water2}, facade ${r.facade}, buf ${r.bufMb.toFixed(0)} MB, seam at ${r.seamAt} (hook ${r.seamHook}), roadAboveAll ${r.roadAboveAll}${r.roadBadAt ? `, roadBadAt ${r.roadBadAt}` : ''}, edge ${r.edge120}, dropped ${r.bldDropped}${r.blob && !r.blob.startsWith('none') ? `, blob ${r.blob}` : ''}`)
  if (r.frame.map) console.log(`  slots: right ${r.frame.map[0]} | left ${r.frame.map[1]}`)
  console.log(`  frame: furniture by ${JSON.stringify(r.frame.furnitureBy)}, ground ${JSON.stringify({ ...r.ground, at: undefined })}, rider ${JSON.stringify(r.rider)}`)
  console.log(`  drawn by: ${Object.entries(r.drawnBy).sort((a, b) => b[1] - a[1]).filter(([k], i) => i < 14 || /\.(flowers|plants)$/.test(k)).map(([k, v]) => `${k}=${v}`).join(' ')}`)
  if (r.callsBy) console.log(`  calls by: ${Object.entries(r.callsBy).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join(' ')}`)
  console.log(`  S2: tier ${r.tier} cap ${r.cap} drawn ${r.trisDrawn} calls ${r.callsDrawn} overCap ${r.overCap} shadow ${r.shadowCalls} calls / ${r.shadowTris} tris (${Object.entries(r.shadowBy ?? {}).sort((a, b) => b[1].tris - a[1].tris).map(([k, v]) => `${k}=${v.calls}c/${v.tris}t/${v.n}m`).join(' ')}) lines ${r.lineTris} smudges ${r.smudgeTris}`)
  console.log(`  S2b: popCells ${r.popCells} changed ${r.popChanged} riderCellTrees ${r.riderCellTrees} trees60 ${r.trees60} bld120 ${r.bldTris120} terrainR0 ${r.terrainR0} terrainAll ${r.terrainAll} replans ${r.replansAttr} r0 p50/p95 ${r.r0p50}/${r.r0p95} settle ${r.settleMs}`)
  for (const q of r.pop ?? []) console.log(`  pop ${q.key} near ${q.near ? 1 : 0} builds ${q.builds} grant ${q.pop.planned}->${q.pop.final} trees ${q.planned.trees}->${q.final.trees} full ${q.planned.full}->${q.final.full} bld ${q.planned.bld}->${q.final.bld} fell ${q.fell ? 1 : 0} changed ${q.changed ? 1 : 0} terrain ${q.terrainTris} kinds ${(q.kinds ?? []).join("/")} refine ${q.refine}`)
  if (r.bldPerCell) console.log(`  bld per cell: ${r.bldPerCell}`)
  for (const h of r.junctions.worst.slice(0, 6)) console.log(`  jbad ${Math.round(h.x)},${Math.round(h.z)} ${h.cls2 ?? h.kind} ${h.kinds ?? ''} ${h.why.join('+')} step ${h.step.toFixed(2)} gap ${h.gap.toFixed(1)} ov ${h.overlap.toFixed(1)} ${h.cls.join('>')} t0 ${h.t0.toFixed(1)} w ${h.ways.join('/')}`)
}
// J13d: the route-wide elevation audit over every live sample the settles saw (per s, the dump of the nearest rider behind it wins)
for (const name of [...new Set(rows.map((r) => r.route))]) {
  const rr = rows.filter((r) => r.route === name)
  const merged = H.mergeElev(rr.map((r) => ({ riderS: r.km * 1000, rows: r.elevRows })))
  const e = H.elevSums(merged)
  console.log(`elev ${name}: ${(e.m / 1000).toFixed(2)} km measured, gain road ${e.gainRoad.toFixed(0)} dem ${e.gainDem.toFixed(0)} demLp ${e.gainDemLp.toFixed(0)} gpx ${e.gainGpx.toFixed(0)} m (road/dem ${(e.gainRoad / Math.max(1, e.gainDem)).toFixed(3)}, road/demLp ${(e.gainRoad / Math.max(1, e.gainDemLp)).toFixed(3)}), down road ${e.downRoad.toFixed(0)} gpx ${e.downGpx.toFixed(0)}, gradeMax road ${e.gradeRoad.toFixed(1)} dem ${e.gradeDem.toFixed(1)} gpx ${e.gradeGpx.toFixed(1)} %, grade30 road ${e.grade30Road.toFixed(1)} gpx ${e.grade30Gpx.toFixed(1)} %, dips ${e.falseDown}/${e.windows}, off ${e.offMax.toFixed(1)} m`)
  console.log(`GATE relief ${name}: ${H.reliefOk(e) ? 'ok' : 'FAIL'} (${H.reliefCell(e)}; gain ${H.GAIN_GATE.join('..')} of demLp, dips < ${100 * H.DIP_GATE}%)`)
  for (const k of [...new Set(merged.map((q) => Math.floor(q[0] / 1000)))]) {
    const ek = H.elevSums(merged, k * 1000, k * 1000 + 1000)
    if (ek.m > 300) console.log(`  elev ${name} km ${k}-${k + 1}: ${(ek.m / 1000).toFixed(2)} km, gain ${ek.gainRoad.toFixed(1)}/${ek.gainDem.toFixed(1)}/${ek.gainGpx.toFixed(1)} (${(ek.gainRoad / Math.max(0.1, ek.gainDem)).toFixed(3)}), relief ${H.reliefCell(ek)}, grade ${H.gradeCell(ek)}, off ${ek.offMax.toFixed(1)}`)
  }
  for (const w of H.worstSegments(merged)) console.log(`  worst ${name} ${w.from}-${w.from + 200}: lost ${w.lost.toFixed(1)} m (road ${w.road.toFixed(1)} dem ${w.dem.toFixed(1)} gpx ${w.gpx.toFixed(1)}) grade ${w.gradeRoad.toFixed(1)}/${w.gradeDem.toFixed(1)} ${w.cls}`)
  if (process.env.HARNESS_ELEV_DUMP) writeFileSync(`${process.env.HARNESS_ELEV_DUMP}-${name}.json`, JSON.stringify(merged))
}
const m = [...missTotal.entries()]
if (m.length) console.log(`cache misses: ${m.map(([k, v]) => `${k}=${v}`).join(' ')}${globalThis.__HARNESS.fetch ? '' : ' (run with --fetch to fill them)'}`)
console.log(`bundle ${((BUILT - T0) / 1000).toFixed(1)} s${bundleInfo.hit ? ' (cached)' : ''}, ${inline ? 'inline' : `${JOBS} jobs`}, total ${((performance.now() - T0) / 1000).toFixed(1)} s`)
if (flag('--json')) writeFileSync(flag('--json'), JSON.stringify(rows.map((r) => ({ ...r, elevRows: undefined, junctions: { ...r.junctions, ringList: undefined } })), null, 1))
process.exit(0)
