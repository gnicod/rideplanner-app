#!/usr/bin/env node
// @ts-check
// E6 fly-through: the ?w3dfly plane flown along a route by an autopilot (fly-through.ts), or with --saddle the bike ridden with
// the saddle camera over the same km (the calls A/B). Per km: calls and triangles drawn, R0 / R1 cells live, the far rings,
// frames with no live cell under the camera, scavenges, the stream budget granted / spent, the engine's frame body, the real
// frame callback. Two runs under HARNESS_DET give the same hash and the same deterministic columns (not real ms, not scavenges).
//
//   HARNESS_DET=0.17 nice -n 10 node --expose-gc tools/world-v2-harness/fly.mjs nice:0-5 --alt 300 [--saddle --kph 60]
//                    [--search '&w3dcpu=4'] [--tier high] [--cache DIR] [--dem DIR] [--max-sim 600] [--json FILE]
//   E8b: [--entry flight] the route flown through createFlightWorld (seeded at fromKm); [--seed lat,lon[,heading] --km 3]
//   no route: createFlightWorld at the seed, the plane holds the heading for that many km; [--fetch] prod GETs on a cache miss;
//   [--realtime] frames paced on the wall clock (for --fetch runs; leave HARNESS_DET unset with it)
//   one route at a time, in this process; never two of these in parallel on the prod node
import { bundleForNode } from './bundle.mjs'
import { ROUTES } from './routes.mjs'
import { writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { PerformanceObserver, constants } from 'node:perf_hooks'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const args = process.argv.slice(2)
const flag = (k, d) => {
  const i = args.indexOf(k)
  return i >= 0 ? args[i + 1] : d
}
const valued = ['--tier', '--cache', '--dem', '--json', '--search', '--kph', '--alt', '--max-sim', '--entry', '--seed', '--km', '--mps']
const flagVals = new Set(valued.flatMap((k) => (args.includes(k) ? [args[args.indexOf(k) + 1]] : [])))
const picked = args.filter((a) => !a.startsWith('--') && !flagVals.has(a))
const saddle = args.includes('--saddle')
const alt = Number(flag('--alt', 300))
const kph = Number(flag('--kph', 60))
const cache = resolve(flag('--cache', process.env.WV2_CACHE ?? join(homedir(), '.cache', 'rideplanner-tiles', 'world-v2-render')))
const dem = resolve(flag('--dem', join(dirname(cache), 'world-v2-dem')))
// E8b: the plane is the world's flight option now (fly-through passes it), not &w3dfly
const mode = saddle ? '&w3dview=saddle' : ''
const entry = flag('--entry', 'route')
const seedArg = flag('--seed')
const seed = seedArg ? (([lat, lon, heading]) => ({ lat, lon, heading: Number.isFinite(heading) ? heading : 0, altitude: alt }))(seedArg.split(',').map(Number)) : null
globalThis.__HARNESS = {
  cache,
  dem,
  fetch: args.includes('--fetch'),
  blobs: undefined,
  search: `?w3ddev&w3dseason=summer&w3dq=off&w3dlife=0&w3dautoprobe=off&ff=worldv2&w3dintro=0&w3dblobs=off${mode}${flag('--search', '')}`,
}
// Minor GCs (scavenges): counted as they are reported (the event loop runs between frames)
let scavenges = 0
const gcObs = new PerformanceObserver((list) => {
  for (const e of list.getEntries()) {
    const kind = /** @type {{ kind?: number }} */ (e.detail ?? {}).kind ?? /** @type {{ kind?: number }} */ (e).kind
    if (kind === constants.NODE_PERFORMANCE_GC_MINOR) scavenges++
  }
})
gcObs.observe({ entryTypes: ['gc'] })
const out = await bundleForNode(
  `import './tools/world-v2-harness/env'\nexport * from './tools/world-v2-harness/harness'\nexport { flyThrough } from './tools/world-v2-harness/fly-through'`,
  process.env.WV2_BUNDLE_DIR || 'world-v2-harness',
  'fly.mjs',
)
const H = await import(pathToFileURL(out).href)
const rows = []
for (const a of seed ? ['seed'] : picked.length ? picked : ['nice:0-5']) {
  const [name, span] = a.split(':')
  const r = seed ? { gpx: '', kms: [0, 0] } : ROUTES[name]
  if (!r) throw new Error(`unknown route ${name}`)
  const [from, to] = seed ? [0, Number(flag('--km', 3))] : span ? span.split('-').map(Number) : [r.kms[0], r.kms[0] + 3]
  const t0 = performance.now()
  const row = await H.flyThrough(
    { name, gpx: seed ? '' : join(root, r.gpx), kms: r.kms },
    { tier: flag('--tier', 'high'), mode: saddle ? 'ride' : 'fly', kph, fromKm: from, toKm: to, maxSimS: Number(flag('--max-sim', 600)), scavenges: () => scavenges, alt, realtime: args.includes('--realtime'), mps: Number(flag('--mps', 0)) || undefined, entry: entry === 'flight' ? 'flight' : 'route', seed },
  )
  const how = row.entry === 'route' ? '' : ` [${row.entry} entry, seed DEM ${row.seedDem ? 'yes' : 'no'}]`
  console.log(`fly ${row.route} ${saddle ? `saddle ${kph} km/h` : `plane ${alt} m`}${how} km ${from}->${row.toKm} ready after ${row.readyS} sim s (by ${row.readyBy}, load ${row.readyLoad}, first cell ${row.cellAtS} s, horizon ${row.horizonAtS} s), ${row.simS} sim s flown (${((performance.now() - t0) / 1000).toFixed(0)} s real)`)
  if (row.entry !== 'route') console.log(`  ready after ${row.readyRealS} real s from the call (the seed's DEM read included)`)
  console.log('  km  frames calls(mean/max)  tris(mean/max)        R0 R1 far(cells/horizon/building) no-cell granted spent  body  real  scav agl')
  for (const k of row.kms) {
    const c = `${k.callsMean}/${k.callsMax}`.padEnd(16)
    const t = `${k.trisMean}/${k.trisMax}`.padEnd(20)
    const f = `${k.farCells}/${k.farHorizon ? 'h' : '-'}/${k.farBuilding}`.padEnd(26)
    console.log(`  ${String(k.km).padStart(3)} ${String(k.frames).padStart(6)} ${c} ${t} ${String(k.r0Live).padStart(3)} ${String(k.r1Live).padStart(2)} ${f} ${String(k.noCell).padStart(7)} ${String(k.grantedMean).padStart(7)} ${String(k.spentMs).padStart(6)} ${String(k.bodyMaxMs).padStart(5)} ${String(k.realMaxMs).padStart(5)} ${String(k.scavenges).padStart(5)} ${k.agl}`)
  }
  if (row.far) console.log(`  far: builds ${row.far.builds}, build ms max ${row.far.buildMsMax} (piece max ${row.far.pieceMsMax}), shown build tris max ${row.far.trisMax} calls max ${row.far.callsMax}, start->shown max ${row.far.startToShownMaxS} sim s, R2 margin min ${row.far.marginMinM} m, frames under 5 km of R2 ahead ${row.far.framesPastReach}, slowest: ${row.far.slow}`)
  console.log(`  frames ${row.frames} no live cell under the camera ${row.noCellAll} entered ${row.entered} cold ${row.enteredCold} hash ${row.hash}`)
  rows.push(row)
}
const miss = [...H.misses.entries()]
if (miss.length) console.log(`cache misses: ${miss.map(([k, v]) => `${k}=${v}`).join(' ')}`)
if (flag('--json')) writeFileSync(flag('--json'), JSON.stringify(rows, null, 1))
gcObs.disconnect()
process.exit(0)
