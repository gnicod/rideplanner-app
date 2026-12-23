#!/usr/bin/env node
// @ts-check
// J16: the blobs the e2e specs serve through page.route for "cells answered" (e2e/fixtures/world-cells/14/x/y.bin.gz).
// The fixture world is the one world-v2-data.spec.ts mocks: the E2E Annecy loop (e2e/fixtures/route-data.ts), Terrarium tiles drawn
// from the same height function, one OSM way along the first 6 km, empty vector tiles. The harness env reads a synthetic cache
// directory written here, so the bake runs offline and the same way as the real one.
//
//   nice -n 10 node tools/world-v2-bake/e2e-fixture.mjs [--out e2e/fixtures/world-cells] [--km 1.5]
//
// Re-run it (and commit the files) whenever BLOB_VERSION changes or the e2e route / height function changes.
import { bundleForNode } from '../world-v2-harness/bundle.mjs'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const args = process.argv.slice(2)
const flag = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)
const out = resolve(root, flag('--out', 'e2e/fixtures/world-cells'))
const km = Number(flag('--km', 1.5))
const work = mkdtempSync(join(tmpdir(), 'wv2-e2e-'))
const cache = join(work, 'cache')
const dem = join(work, 'dem')
mkdirSync(cache, { recursive: true })
mkdirSync(dem, { recursive: true })
globalThis.__HARNESS = { cache, dem, fetch: false, search: '?w3ddev&w3dseason=summer&w3dq=off&w3dlife=0&w3dautoprobe=off&ff=worldv2' }

const entry = [
  "import './tools/world-v2-harness/env'",
  "export * from './tools/world-v2-bake/bake-core'",
  "export { ROUTE } from './e2e/fixtures/route-data'",
  "export { terrariumTile } from './e2e/fixtures/dem-tiles'",
].join('\n')
const file = await bundleForNode(entry, 'world-v2-bake', 'e2e-fixture.mjs')
// route-data.ts reads its GPX next to itself (import.meta.url of the bundle): put it there
copyFileSync(join(root, 'e2e/fixtures/route.gpx'), join(dirname(file), 'route.gpx'))
const B = await import(pathToFileURL(file).href)

// The data spec's height function and way (keep in step with e2e/tests/world-v2-data.spec.ts)
const heightAt = (lat, lng) => 450 + 20 * Math.sin(lng * 300) + 5 * Math.sin(lat * 500)
const pts = B.ROUTE.elevationData.map((p) => ({ lng: p.lng, lat: p.lat, elevation: p.elevation, distance: p.distance }))
const near = pts.filter((p) => p.distance <= (km + 3) * 1000)

const tileAt = (lng, lat, z) => {
  const n = 2 ** z
  const r = (lat * Math.PI) / 180
  return [Math.floor(((lng + 180) / 360) * n), Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)]
}
// Terrarium tiles at z13 and z15 under the first km + 3 km, two tiles of margin
for (const z of [13, 15]) {
  const xs = near.map((p) => tileAt(p.lng, p.lat, z)[0])
  const ys = near.map((p) => tileAt(p.lng, p.lat, z)[1])
  for (let x = Math.min(...xs) - 2; x <= Math.max(...xs) + 2; x++) {
    mkdirSync(join(dem, String(z), String(x)), { recursive: true })
    for (let y = Math.min(...ys) - 2; y <= Math.max(...ys) + 2; y++) writeFileSync(join(dem, String(z), String(x), `${y}.png`), B.terrariumTile(z, x, y, heightAt))
  }
}
// /world/roads?z=13 answers: the one way along the first 6 km, whole, in every z13 tile it touches
const way = B.ROUTE.elevationData.filter((p) => p.distance <= 6000).map((p, i) => ({ id: 7000 + i, lng: p.lng, lat: p.lat }))
const keys = new Set(way.map((p) => tileAt(p.lng, p.lat, 13).join('_')))
for (const k of keys) {
  const [x, y] = k.split('_').map(Number)
  const ids = way.map((p) => p.id)
  const c = way.flatMap((p) => [Math.round(p.lng * 1e6), Math.round(p.lat * 1e6)])
  const n = way.map((_, i) => i)
  writeFileSync(join(cache, `roads-13_${x}_${y}.json`), JSON.stringify({ v: 1, credit: '© OpenStreetMap contributors (ODbL)', cached: true, graph: { z: 13, x, y, ids, c, ways: [{ id: 21, k: 'secondary', name: 'Route du Semnoz', surface: 'asphalt', n }] } }))
}

const tmpOut = join(work, 'cells')
await B.bakeRoute('e2e', '', { outDir: tmpOut, tier: 'medium', windows: [[0, km]], radius: 1, verbose: false, points: pts })
rmSync(out, { recursive: true, force: true })
let total = 0
const list = []
for (const x of readdirSync(join(tmpOut, '14'))) {
  mkdirSync(join(out, '14', x), { recursive: true })
  for (const f of readdirSync(join(tmpOut, '14', x))) {
    const gz = gzipSync(readFileSync(join(tmpOut, '14', x, f)), { level: 9 })
    writeFileSync(join(out, '14', x, `${f}.gz`), gz)
    total += gz.length
    list.push(`14/${x}/${f.replace(/\.bin$/, '')}`)
  }
}
writeFileSync(join(out, 'manifest.json'), JSON.stringify({ version: JSON.parse(readFileSync(join(tmpOut, 'manifest-e2e.json'), 'utf8')).version, km, cells: list }, null, 1))
console.log(`${list.length} cells, ${(total / 1024).toFixed(0)} kB gzip -> ${out}`)
rmSync(work, { recursive: true, force: true })
process.exit(0)
