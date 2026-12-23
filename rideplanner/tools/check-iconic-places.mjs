// Verify hosted landmarks against OpenStreetMap contributors’ data (ODbL).

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const OUT = fileURLToPath(new URL('../src/lib/world3d/iconic-places.json', import.meta.url))
const MIRRORS = (process.env.OVERPASS_URLS ?? 'https://overpass-api.de/api/interpreter,https://overpass.kumi.systems/api/interpreter').split(',')
const UA = 'RidePlanner/1.0 (+https://rideplanner.app)'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function overpass(query) {
  let last
  for (let i = 0; i < Math.max(6, MIRRORS.length * 2); i++) {
    const url = MIRRORS[i % MIRRORS.length]
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(query)}` })
      if (res.ok) return await res.json()
      last = new Error(`${url}: HTTP ${res.status}`)
    } catch (err) {
      last = err
    }
    await sleep(10000)
  }
  throw last
}

function distM([lat1, lng1], [lat2, lng2]) {
  const r = Math.PI / 180
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lng2 - lng1) * r) / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(a))
}

const where = (e) => (e.type === 'node' ? [e.lat, e.lon] : e.center ? [e.center.lat, e.center.lon] : null)

/** Every stored id still in OSM, within its radius of the hint; exits 1 otherwise */
async function check() {
  const m = JSON.parse(readFileSync(OUT, 'utf8'))
  const ids = { node: [], way: [], relation: [] }
  for (const p of m.places) for (const a of p.anchors) if (a.osm) {
    const [t, id] = a.osm.split('/')
    ids[t].push(id)
  }
  const parts = Object.entries(ids).filter(([, v]) => v.length).map(([t, v]) => `${t}(id:${v.join(',')});`)
  if (!parts.length) throw new Error('Missing hosted anchors')
  const json = await overpass(`[out:json][timeout:60];(${parts.join('')});out center tags;`)
  const found = new Map((json.elements ?? []).map((e) => [`${e.type}/${e.id}`, where(e)]))
  let bad = 0
  for (const p of m.places) for (const a of p.anchors) {
    if (!a.osm) {
      console.log(`UNRESOLVED ${p.id}/${a.key}`)
      continue
    }
    const at = found.get(a.osm)
    if (!at) {
      console.log(`MISSING ${p.id}/${a.key} ${a.osm}`)
      bad++
    } else if (distM(a.hint, at) > a.radius) {
      console.log(`MOVED ${p.id}/${a.key} ${a.osm} ${Math.round(distM(a.hint, at))} m from its hint`)
      bad++
    }
  }
  console.log(bad ? `${bad} anchor(s) failed` : 'all anchors OK')
  process.exit(bad ? 1 : 0)
}

await check()
