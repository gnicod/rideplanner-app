#!/usr/bin/env node
// @ts-check
// SL1 ride-through: the rider moves at a fixed speed over a route with the riding cadence (simulated 60 fps, the stream budget the world
// picks itself) and the run reports the cells entered before their R0 build was live, the holds, the budget spent and the live set.
//
//   nice -n 10 node --expose-gc tools/world-v2-harness/ride.mjs route[:fromKm-toKm] ... [--kph 35] [--netdelay MS] [--search '&w3dlookahead=off']
//                    [--cold] [--cache DIR] [--dem DIR] [--tier low] [--max-sim 900] [--json FILE] [--power W]
//   --power W rides the power model (the vehicle's physics) instead of the fixed --kph. Per km: the rider's s, speed, grade, Crr, heading,
//   position, rotation and camera at full precision, and a hash over every frame's pose (E1 identity check: diff two runs under HARNESS_DET)
//   one route at a time, in this process (a ride is long: run several of these in turn, never in parallel on the prod node)
import { bundleForNode } from './bundle.mjs'
import { ROUTES } from './routes.mjs'
import { writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const args = process.argv.slice(2)
const flag = (k, d) => {
  const i = args.indexOf(k)
  return i >= 0 ? args[i + 1] : d
}
const flagVals = new Set(['--tier', '--cache', '--dem', '--json', '--search', '--kph', '--netdelay', '--max-sim', '--power'].flatMap((k) => (args.includes(k) ? [args[args.indexOf(k) + 1]] : [])))
const picked = args.filter((a) => !a.startsWith('--') && !flagVals.has(a))
const cache = resolve(flag('--cache', process.env.WV2_CACHE ?? join(homedir(), '.cache', 'rideplanner-tiles', 'world-v2-render')))
const dem = resolve(flag('--dem', join(dirname(cache), 'world-v2-dem')))
globalThis.__HARNESS = {
  cache,
  dem,
  fetch: false,
  blobs: undefined,
  search: `?w3ddev&w3dseason=summer&w3dq=off&w3dlife=0&w3dautoprobe=off&ff=worldv2&w3dintro=0&w3dblobs=off${flag('--search', '')}`,
}
const out = await bundleForNode(`import './tools/world-v2-harness/env'\nexport * from './tools/world-v2-harness/harness'`, process.env.WV2_BUNDLE_DIR || 'world-v2-harness', 'harness.mjs')
const H = await import(pathToFileURL(out).href)
const kph = Number(flag('--kph', 35))
const powerW = flag('--power') !== undefined ? Number(flag('--power')) : undefined
const rows = []
for (const a of picked.length ? picked : ['montaigu', 'conliege', 'tibidabo', 'alpe']) {
  const [name, span] = a.split(':')
  const r = ROUTES[name]
  if (!r) throw new Error(`unknown route ${name}`)
  const [from, to] = span ? span.split('-').map(Number) : [r.kms[0], r.kms[0] + 3]
  const t0 = performance.now()
  const row = await H.rideThrough({ name, gpx: join(root, r.gpx), kms: r.kms }, { tier: flag('--tier', 'low'), kph, powerW, fromKm: from, toKm: to, netDelayMs: Number(flag('--netdelay', 0)), verbose: false, maxSimS: Number(flag('--max-sim', 900)), cold: args.includes('--cold') })
  const la = row.lookahead
  console.log(`ride ${name} ${powerW !== undefined ? `${powerW} W` : `${kph} km/h`} km ${from}->${row.toKm.toFixed(2)} (${row.simS} sim s, ${((performance.now() - t0) / 1000).toFixed(0)} s real) lookahead ${la.on ? 'on' : 'OFF'} ${la.lookaheadM} m`)
  console.log(`  entered ${row.entered} cells, cold ${la.enteredCold}: ${row.enteredCold.map((e) => `${e.key}@${e.s}m(build started ${e.startedM === null ? 'never before' : e.startedM + ' m before'} the edge)`).join(', ') || '-'}`)
  console.log(`  own cell not live ${row.ownNotLiveFrames} frames (longest ${row.ownNotLiveMaxS} s), queue end ${row.queueEnd} max ${row.queueMax}, live ${row.liveEnd}`)
  console.log(`  holds ${la.holds} (${(la.holdMs / 1000).toFixed(1)} s) ${row.holds.map((h) => `km ${h.atKm} ${h.simS}s ${h.reason}`).join('; ') || '-'}${row.releasedAfterLand !== null ? ` released ${row.releasedAfterLand}` : ''}, giveups ${la.holdGiveUps}, roads re-asked ${la.roadsReasked}`)
  console.log(`  budget max ${la.budgetMaxMs} ms, stream tick max ${la.streamMsMax} ms, frame callback p95 ${row.frameP95} ms max ${row.frameMax} ms, frames over 22 ms ${row.slowFrames}`)
  for (const k of row.kms) console.log(`  km ${k.km}: s ${k.s} v ${k.speedKmh} km/h grade ${k.grade} crr ${k.crr} heading ${k.heading} rider ${k.rider.join(',')} rot ${k.rot.join(',')} cam ${k.cam.join(',')}`)
  console.log(`  pose ${row.frames} frames hash ${row.poseHash} rider ${row.riderHash}`)
  rows.push(row)
}
const miss = [...H.misses.entries()]
if (miss.length) console.log(`cache misses: ${miss.map(([k, v]) => `${k}=${v}`).join(' ')}`)
if (flag('--json')) writeFileSync(flag('--json'), JSON.stringify(rows, null, 1))
process.exit(0)
