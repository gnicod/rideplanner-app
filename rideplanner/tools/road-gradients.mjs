#!/usr/bin/env node
// @ts-check
// Road gradient audit: the grade of every road the 3D world draws (painted side roads at the
// terrain's height, side-road bridge decks, our route) in real sample worlds, from the shared
// tile cache (~/.cache/rideplanner-tiles, fetched once when missing). Reports, per world, the
// max / p95 / p99 grade over 30 m windows, windows over the cap (25%), and how many of those the
// DEM itself does not support (drawn grade > DEM grade + 5 points).
//   node tools/road-gradients.mjs [tools/shots/road-gradients.json] [--route name] [--offline]
//        [--hires 300|0] [--density 1.8] [--lean] [--cap 0.25] [--worst 8] [--trails] [--json out.json]
//        [--registration]  (also: how far roads, houses and terrain sit from the real world, registration.ts;
//        tools/shots/world-registration.json lists the six registration worlds)
// Exit 0 always (it measures);
// --fail-over N exits 3 when any world has more than N unsupported roads.

import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const args = process.argv.slice(2)
const flag = (k, d) => {
  const i = args.indexOf(k)
  return i >= 0 ? args[i + 1] : d
}
const has = (k) => args.includes(k)
const cfgPath = args.find((a) => a.endsWith('.json') && args[args.indexOf(a) - 1] !== '--json') ?? join(root, 'tools/shots/road-gradients.json')
const cfg = JSON.parse(readFileSync(resolve(root, cfgPath), 'utf8'))
const only = flag('--route', null)
const worst = Number(flag('--worst', '8'))

// Per checkout (worktrees may share one node_modules)
const out = join(root, 'node_modules/.cache/road-gradients', `run-${root.replace(/[^A-Za-z0-9]+/g, '_').slice(-60)}.mjs`)
mkdirSync(dirname(out), { recursive: true })
await build({
  entryPoints: [join(here, 'lib/road-gradients-run.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: out,
  logLevel: 'error',
  define: { 'import.meta.env': '{}' },
})
const run = await import(pathToFileURL(out).href)

const pct = (g) => `${(g * 100).toFixed(1)}%`
const results = []
for (const r of cfg.routes) {
  if (only && !only.split(',').includes(r.name)) continue
  const text = readFileSync(resolve(root, r.gpx ?? r.json ?? r.geojson), 'utf8')
  // geojson: a free ride's walked line, heights from the terrain as the Ride app makes them
  let points = r.gpx ? run.parseGpx(text) : r.geojson ? await run.freeRidePoints(text, has('--offline')) : run.pointsFromJson(text)
  // A GPX with no heights (a shared route): the planner's DEM heights, as the app measures them
  if (r.gpx && points.every((p) => !Number.isFinite(p.elevation))) points = await run.freeRidePoints(JSON.stringify({ coordinates: points.map((p) => [p.lng, p.lat]) }), has('--offline'))
  const a = await run.auditWorld({ name: r.name, points, maxKm: r.maxKm }, {
    offline: has('--offline'),
    hiresReachM: Number(flag('--hires', '300')),
    density: Number(flag('--density', has('--lean') ? '1' : '1.8')),
    lean: has('--lean'),
    registration: has('--registration'),
    cap: Number(flag('--cap', '0.25')),
    log: (s) => console.log(s),
  })
  results.push(a)
  const line = (label, s) => `  ${label} ${s.roads}: max ${pct(s.max)} p95 ${pct(s.p95)} p99 ${pct(s.p99)}; over cap ${s.overCap} stretches (${pct(s.overShare)} of windows), unsupported by DEM ${s.unsupported}`
  console.log(`${a.name} (${a.km.toFixed(1)} km, ${a.ms} ms)`)
  console.log(line('roads', a.side))
  console.log(line('trails', a.trail))
  console.log(`  terrain: ${a.terrain.vertices} vertices, ${a.terrain.roadPoints} on side roads (${a.terrain.heldSamples} road samples held, ${a.terrain.groundMs} ms); profiles off the DEM p95 ${a.terrain.earth.p95.toFixed(1)} m, p99 ${a.terrain.earth.p99.toFixed(1)} m, max ${a.terrain.earth.max.toFixed(1)} m`)
  console.log(`  route: max ${pct(a.route.max)} p99 ${pct(a.route.p99)} climb ${a.route.climbM.toFixed(0)} m, ${a.route.minY.toFixed(0)}-${a.route.maxY.toFixed(0)} m; planner profile D+ ${a.route.planner.ascent.toFixed(0)} m max ${pct(a.route.planner.maxGrade)} -> ridden D+ ${a.route.profiled.ascent.toFixed(0)} m max ${pct(a.route.profiled.maxGrade)} (25 m)`)
  if (a.reg) run.printRegistration(a.reg, (s) => console.log(s))
  for (const w of [...a.roads].filter((w) => has('--trails') || w.group === 'road').sort((p, q) => q.max - p.max).slice(0, worst)) {
    console.log(`    ${w.kind} ${w.cls} #${w.id} ${w.length.toFixed(0)} m: max ${pct(w.max)} at ${w.maxAt.toFixed(0)} m (route km ${w.routeKm.toFixed(2)}), DEM ${pct(w.demG)}${w.unsupported ? ` UNSUPPORTED ${pct(w.unsupported)}` : ''}`)
  }
}
const jsonOut = flag('--json', null)
if (jsonOut) writeFileSync(resolve(jsonOut), JSON.stringify(results.map((a) => ({ ...a, roads: [...a.roads].sort((p, q) => q.max - p.max).slice(0, 50) })), null, 1))
const failOver = flag('--fail-over', null)
if (failOver !== null && results.some((a) => a.side.unsupported > Number(failOver))) process.exit(3)
