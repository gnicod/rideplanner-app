#!/usr/bin/env node
// @ts-check
// World v2 cell blob bake (J14). Solves the corridor of a route once and writes one blob per z14 cell.
//
//   nice -n 10 node --expose-gc tools/world-v2-bake/bake.mjs <route|file.gpx>[:kmA-kmB,kmC-kmD] ... --out DIR
//                    [--tier low] [--radius 3] [--dem-n 256] [--dem-margin 16] [--cache DIR] [--dem DIR] [--fetch] [--far RINGS] [--json FILE] [--verbose]
//
// <route> is one of the harness routes (alpe annecy paris nice tibidabo) or a GPX path. A kilometre window bakes only the cells
// within --radius cells of that stretch (the 112 km Annecy loop is baked in windows). Blobs land in DIR/14/<x>/<y>.bin.
// See README.md.
import { bundleForNode } from '../world-v2-harness/bundle.mjs'
import { ROUTES } from '../world-v2-harness/routes.mjs'
import { writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const args = process.argv.slice(2)
const flag = (k, d) => {
  const i = args.indexOf(k)
  return i >= 0 ? args[i + 1] : d
}
const has = (k) => args.includes(k)
const flagVals = new Set(['--out', '--tier', '--radius', '--dem-n', '--dem-margin', '--cache', '--dem', '--json', '--far', '--far-only'].flatMap((k) => (args.includes(k) ? [args[args.indexOf(k) + 1]] : [])))
const picked = args.filter((a) => !a.startsWith('--') && !flagVals.has(a))
if (!picked.length || !flag('--out')) {
  console.log('usage: bake.mjs <route|file.gpx>[:kmA-kmB,...] ... --out DIR [--tier low] [--radius 3] [--dem-n 256] [--dem-margin 16] [--cache DIR] [--dem DIR] [--fetch] [--far RINGS] [--json FILE] [--verbose]')
  process.exit(2)
}
const specs = picked.map((a) => {
  const [what, win] = a.split(':')
  const r = ROUTES[what]
  const gpx = r ? join(root, r.gpx) : resolve(what)
  const name = r ? what : basename(what).replace(/\.gpx$/i, '')
  const windows = win ? win.split(',').map((w) => w.split('-').map(Number)) : null
  return { name, gpx, windows }
})

const cache = resolve(flag('--cache', process.env.WV2_CACHE ?? join(homedir(), '.cache', 'rideplanner-tiles', 'world-v2-render')))
const dem = resolve(flag('--dem', join(dirname(cache), 'world-v2-dem')))
globalThis.__HARNESS = { cache, dem, fetch: has('--fetch'), search: '?w3ddev&w3dseason=summer&w3dq=off&w3dlife=0&w3dautoprobe=off&ff=worldv2' }

const outFile = await bundleForNode(`import './tools/world-v2-harness/env'\nexport * from './tools/world-v2-bake/bake-core'\nexport { misses } from './tools/world-v2-harness/env'`, 'world-v2-bake', 'bake.mjs')
const B = await import(pathToFileURL(outFile).href)

const pct = (a, p) => {
  const s = [...a].sort((x, y) => x - y)
  return s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] : 0
}
const kb = (n) => (n / 1024).toFixed(1)
const reports = []
// --far-only RINGS: only the z10 far blobs of the cells a route's corridor touches (the z14 cells are left as they are)
if (has('--far-only')) {
  for (const s of specs) {
    const points = B.gpxPoints(s.gpx)
    const { order } = B.corridor(points, s.windows, Number(flag('--radius', 3)), B.localProjection(points[0].lng, points[0].lat))
    const far = await B.bakeFar(resolve(flag('--out')), order, Number(flag('--far-only', 1)))
    reports.push({ route: s.name, cells: [], solveMs: 0, packMs: 0, far })
  }
}
for (const s of has('--far-only') ? [] : specs) {
  const t = performance.now()
  try {
    const rep = await B.bakeRoute(s.name, s.gpx, {
      outDir: resolve(flag('--out')),
      tier: flag('--tier', 'low'),
      windows: s.windows,
      radius: Number(flag('--radius', 3)),
      demN: Number(flag('--dem-n', 256)),
      demMargin: has('--dem-margin') ? Number(flag('--dem-margin')) : undefined,
      verbose: has('--verbose'),
      far: has('--far') ? Number(flag('--far', 1)) : undefined,
    })
    rep.wallS = (performance.now() - t) / 1000
    reports.push(rep)
    console.log(`route ${s.name}: ${rep.cells.length} cells, solve ${(rep.solveMs / 1000).toFixed(1)} s, pack ${(rep.packMs / 1000).toFixed(1)} s, wall ${rep.wallS.toFixed(1)} s`)
  } catch (e) {
    console.log(`FAIL ${s.name}: ${e && e.stack ? e.stack.split('\n').slice(0, 8).join('\n') : e}`)
  }
}
console.log('')
console.log('route     set   cells  raw min/median/max kB      gzip-6 min/median/max kB   pack ms p50/p95')
for (const r of reports) {
  for (const [label, cells] of [['R0', r.cells.filter((c) => c.r0)], ['all', r.cells]]) {
    if (!cells.length) continue
    const raw = cells.map((c) => c.raw)
    const gz = cells.map((c) => c.gz)
    const ms = cells.map((c) => c.ms)
    console.log(`${r.route.padEnd(9)} ${label.padEnd(4)} ${String(cells.length).padStart(5)}  ${kb(Math.min(...raw)).padStart(7)} ${kb(pct(raw, 50)).padStart(7)} ${kb(Math.max(...raw)).padStart(7)}   ${kb(Math.min(...gz)).padStart(7)} ${kb(pct(gz, 50)).padStart(7)} ${kb(Math.max(...gz)).padStart(7)}   ${pct(ms, 50).toFixed(0)}/${pct(ms, 95).toFixed(0)}`)
  }
}
const SECTION_NAMES = { 1: 'meta', 2: 'strings', 3: 'dem', 4: 'ways', 5: 'nodes', 6: 'raster', 7: 'buildings', 8: 'water', 9: 'rails', 10: 'extras', 11: 'crossings', 12: 'peaks', 13: 'places', 14: 'ground', 15: 'fields', 16: 'churches' }
for (const r of reports) {
  const tot = {}
  const r0 = r.cells.filter((c) => c.r0)
  for (const c of r0) for (const [id, n] of Object.entries(c.sec)) tot[id] = (tot[id] ?? 0) + n
  console.log(`sections ${r.route} R0 mean kB: ${Object.entries(tot).sort((a, b) => b[1] - a[1]).map(([id, n]) => `${SECTION_NAMES[id] ?? id}=${(n / r0.length / 1024).toFixed(1)}`).join(' ')}`)
}
for (const r of reports) {
  if (!r.far?.length) continue
  const avg = (f) => r.far.reduce((a, c) => a + f(c), 0) / r.far.length / 1024
  const has = (k) => r.far.filter((c) => c[k]).length
  console.log(`far ${r.route}: ${r.far.length} z10 cells, raw ${avg((c) => c.raw).toFixed(1)} kB avg (dem ${avg((c) => c.demBytes).toFixed(1)} built ${avg((c) => c.builtBytes).toFixed(1)} land ${avg((c) => c.landBytes).toFixed(1)}), gzip ${avg((c) => c.gz).toFixed(1)} kB avg / ${(Math.max(...r.far.map((c) => c.gz)) / 1024).toFixed(1)} max; sections present dem ${has('dem')} built ${has('built')} land ${has('land')}, grids cover the cell ${has('covers')}`)
}
const m = [...B.misses.entries()]
if (m.length) console.log(`cache misses: ${m.map(([k, v]) => `${k}=${v}`).join(' ')}${globalThis.__HARNESS.fetch ? '' : ' (run with --fetch to fill them)'}`)
if (flag('--json')) writeFileSync(flag('--json'), JSON.stringify(reports, null, 1))
process.exit(0)
