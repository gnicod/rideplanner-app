// @ts-check
// Disk cache for map tiles in Playwright runs: Terrarium DEM tiles, OpenFreeMap vector tiles,
// the OpenFreeMap TileJSON, style, glyphs and sprites. A repeat run makes no network call for
// them. Used by tools/w3d-shots.mjs; an e2e spec can install it on its context too:
//   import { installTileCache } from '../../tools/lib/tile-cache.mjs'
//   await installTileCache(page.context())
// The TileJSON is cached like a tile, so the versioned tile URLs it names stay the cached
// ones; --refresh (refresh: true) refetches everything once.

import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const DEFAULT_TILE_CACHE = process.env.RIDEPLANNER_TILE_CACHE || join(homedir(), '.cache', 'rideplanner-tiles')

/** Hosts (and path prefixes) worth caching: immutable or slow-moving map data */
export const CACHED = [
  { host: 'tiles.openfreemap.org', prefix: '/' },
  { host: 's3.amazonaws.com', prefix: '/elevation-tiles-prod/' },
  { host: 'elevation-tiles-prod.s3.amazonaws.com', prefix: '/' },
]

/** Playwright's URL matcher for the cached hosts */
export const TILE_URL_RE = /^https:\/\/(tiles\.openfreemap\.org|s3\.amazonaws\.com\/elevation-tiles-prod|elevation-tiles-prod\.s3\.amazonaws\.com)\//

/**
 * The cache file (relative) for a URL, or null when it is not cached. Every path segment is
 * kept (sanitised) and the file gets a `.bin` suffix, so `planet` (the TileJSON) and the
 * `planet/<version>/14/x/y.pbf` tiles never collide as file and directory. A query string
 * goes in as a short hash.
 * @param {string} url
 * @returns {string | null}
 */
export function tileCacheKey(url) {
  let u
  try {
    u = new URL(url)
  } catch {
    return null
  }
  if (u.protocol !== 'https:') return null
  const rule = CACHED.find((c) => c.host === u.hostname && u.pathname.startsWith(c.prefix))
  if (!rule) return null
  const segs = u.pathname.split('/').filter(Boolean).map((s) => decodeURIComponent(s).replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '_'))
  if (segs.length === 0) segs.push('_root')
  const q = u.search ? `~${createHash('sha1').update(u.search).digest('hex').slice(0, 10)}` : ''
  segs[segs.length - 1] = `${segs[segs.length - 1]}${q}.bin`
  return [u.hostname, ...segs].join('/')
}

/** Content type from the URL when the meta file is missing */
export function guessType(url) {
  if (/\.png(\?|$)/.test(url)) return 'image/png'
  if (/\.pbf(\?|$)/.test(url)) return 'application/x-protobuf'
  if (/\.json(\?|$)/.test(url)) return 'application/json'
  return 'application/json'
}

/**
 * Install the cache on a Playwright BrowserContext (or Page).
 * @param {{ route: Function }} target
 * @param {{ dir?: string, offline?: boolean, refresh?: boolean, log?: (s: string) => void }} [opts]
 */
export async function installTileCache(target, opts = {}) {
  const dir = opts.dir ?? DEFAULT_TILE_CACHE
  const stats = { hits: 0, misses: 0, stored: 0, bytesFromDisk: 0, bytesFetched: 0, failed: 0 }
  const refreshed = new Set()
  await target.route(TILE_URL_RE, async (route) => {
    const req = route.request()
    const url = req.url()
    const key = req.method() === 'GET' ? tileCacheKey(url) : null
    if (!key) return route.fallback()
    const file = join(dir, key)
    const metaFile = `${file}.meta`
    const cors = { 'access-control-allow-origin': '*' }
    if (existsSync(file) && !(opts.refresh && !refreshed.has(key))) {
      const body = readFileSync(file)
      let meta = { status: 200, type: guessType(url) }
      try {
        meta = JSON.parse(readFileSync(metaFile, 'utf8'))
      } catch {
        // No meta: a 200 of the guessed type
      }
      stats.hits++
      stats.bytesFromDisk += body.length
      return route.fulfill({ status: meta.status, body, headers: { ...cors, 'content-type': meta.type } })
    }
    if (opts.offline) {
      stats.misses++
      opts.log?.(`tile cache miss (offline): ${url}`)
      return route.abort('internetdisconnected')
    }
    stats.misses++
    let res
    try {
      res = await route.fetch()
    } catch (e) {
      stats.failed++
      opts.log?.(`tile fetch failed: ${url} ${/** @type {Error} */ (e).message}`)
      return route.abort('failed').catch(() => {})
    }
    const status = res.status()
    const body = await res.body()
    stats.bytesFetched += body.length
    // Keep answers that never change: tiles (200), and the empty ones (204, 404 outside coverage)
    if (status === 200 || status === 204 || status === 404) {
      mkdirSync(dirname(file), { recursive: true })
      const tmp = `${file}.${process.pid}.tmp`
      writeFileSync(tmp, body)
      renameSync(tmp, file)
      writeFileSync(metaFile, JSON.stringify({ status, type: res.headers()['content-type'] ?? guessType(url), url, at: new Date().toISOString() }))
      stats.stored++
      refreshed.add(key)
    }
    return route.fulfill({ status, body, headers: { ...cors, 'content-type': res.headers()['content-type'] ?? guessType(url) } })
  })
  return stats
}

/** A Google encoded polyline (precision 5) as [lng, lat] points */
export function decodePolyline(s) {
  /** @type {Array<[number, number]>} */
  const out = []
  let i = 0
  let lat = 0
  let lng = 0
  const next = () => {
    let result = 0
    let shift = 0
    let b
    do {
      b = s.charCodeAt(i++) - 63
      result |= (b & 0x1f) << shift
      shift += 5
    } while (b >= 0x20 && i < s.length)
    return result & 1 ? ~(result >> 1) : result >> 1
  }
  while (i < s.length) {
    lat += next()
    lng += next()
    out.push([lng / 1e5, lat / 1e5])
  }
  return out
}

/**
 * Stand-in for the backend's GET /pois/crossings in review runs (the review build has no
 * backend): asks Overpass from here, once per line, and keeps the answer on disk with the tiles.
 * Not for e2e specs (they mock the backend).
 * @param {{ route: Function }} target
 * @param {{ dir?: string, offline?: boolean, log?: (s: string) => void }} [opts]
 */
export async function installCrossingsProxy(target, opts = {}) {
  const dir = join(opts.dir ?? DEFAULT_TILE_CACHE, 'crossings')
  await target.route(/\/pois\/crossings\?/, async (/** @type {any} */ route) => {
    const cors = { 'access-control-allow-origin': '*', 'content-type': 'application/json' }
    const line = new URL(route.request().url()).searchParams.get('line') ?? ''
    const file = join(dir, `${createHash('sha1').update(line).digest('hex')}.json`)
    if (existsSync(file)) return route.fulfill({ status: 200, body: readFileSync(file), headers: cors })
    if (opts.offline) return route.fulfill({ status: 503, body: '{}', headers: cors })
    const a = `around:450,${decodePolyline(line).map(([x, y]) => `${y},${x}`).join(',')}`
    const query = `[out:json][timeout:25];(node["highway"="crossing"]["crossing"~"^(zebra|marked|uncontrolled)$"](${a});node["highway"="crossing"]["crossing:markings"]["crossing:markings"!="no"](${a}););out;`
    try {
      const res = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'RidePlanner review tool' },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(40000),
      })
      if (!res.ok) throw new Error(`Overpass ${res.status}`)
      const json = await res.json()
      const body = JSON.stringify({ elements: json.elements ?? [], cached: false })
      mkdirSync(dir, { recursive: true })
      writeFileSync(file, body)
      return route.fulfill({ status: 200, body, headers: cors })
    } catch (e) {
      opts.log?.(`crossings proxy: ${/** @type {Error} */ (e).message}`)
      return route.fulfill({ status: 502, body: '{}', headers: cors })
    }
  })
}

/**
 * The backend's GET /landcover (ESA WorldCover along the corridor) answered from the
 * production API once, then from disk: the review build's backend host is a mock
 */
export async function installLandcoverProxy(target, opts = {}) {
  await installCachedApiProxy(target, 'landcover', opts)
}

/**
 * The backend's GET /world-tint (Sentinel-2 ground colour along the corridor), the same way:
 * the production API once, then disk
 */
export async function installCropsProxy(target, opts = {}) {
  await installCachedApiProxy(target, 'crops', opts)
}

export async function installForestTypeProxy(target, opts = {}) {
  await installCachedApiProxy(target, 'forest-type', opts)
}

/** WSF 3D built-up land (the distant cities); W3D_BUILT_UP_API points it at another backend (one not yet deployed) */
export async function installBuiltUpProxy(target, opts = {}) {
  await installCachedApiProxy(target, 'built-up', { ...opts, api: opts.api ?? process.env.W3D_BUILT_UP_API })
}

export async function installWorldTintProxy(target, opts = {}) {
  await installCachedApiProxy(target, 'world-tint', { ...opts, binary: true })
}

/** A production GET endpoint `/<name>?…` answered once, then from <tile cache>/<name>/ (`binary`: raw bytes, not JSON text) */
async function installCachedApiProxy(target, name, opts = {}) {
  const dir = join(opts.dir ?? DEFAULT_TILE_CACHE, name)
  const api = opts.api ?? 'http://localhost:3000/v1'
  await target.route(new RegExp(`/${name}\\?`), async (/** @type {any} */ route) => {
    const cors = { 'access-control-allow-origin': '*', 'content-type': opts.binary ? 'application/octet-stream' : 'application/json' }
    const query = new URL(route.request().url()).search
    const file = join(dir, `${createHash('sha1').update(query).digest('hex')}${opts.binary ? '.bin' : '.json'}`)
    if (existsSync(file)) return route.fulfill({ status: 200, body: readFileSync(file), headers: cors })
    if (opts.offline) return route.fulfill({ status: 503, body: '{}', headers: cors })
    try {
      const res = await fetch(`${api}/${name}${query}`, { signal: AbortSignal.timeout(90000) })
      if (!res.ok) throw new Error(`${name} ${res.status}`)
      const body = opts.binary ? Buffer.from(await res.arrayBuffer()) : await res.text()
      mkdirSync(dir, { recursive: true })
      writeFileSync(file, body)
      return route.fulfill({ status: 200, body, headers: cors })
    } catch (e) {
      opts.log?.(`${name} proxy: ${/** @type {Error} */ (e).message}`)
      return route.fulfill({ status: 502, body: '{}', headers: cors })
    }
  })
}

/**
 * The backend's GET /world/extras (OSM extras along the corridor: walls, power lines, turbines...)
 * answered from the production API once, then from disk: the review build has no backend
 */
export async function installExtrasProxy(target, opts = {}) {
  const dir = join(opts.dir ?? DEFAULT_TILE_CACHE, 'extras')
  const api = opts.api ?? 'http://localhost:3000/v1'
  await target.route(/\/world\/extras\?/, async (/** @type {any} */ route) => {
    const cors = { 'access-control-allow-origin': '*', 'content-type': 'application/json' }
    const query = new URL(route.request().url()).search
    const file = join(dir, `${createHash('sha1').update(query).digest('hex')}.json`)
    if (existsSync(file)) return route.fulfill({ status: 200, body: readFileSync(file), headers: cors })
    if (opts.offline) return route.fulfill({ status: 503, body: '{}', headers: cors })
    try {
      const res = await fetch(`${api}/world/extras${query}`, { signal: AbortSignal.timeout(90000) })
      if (!res.ok) throw new Error(`extras ${res.status}`)
      const body = Buffer.from(await res.arrayBuffer())
      mkdirSync(dir, { recursive: true })
      writeFileSync(file, body)
      return route.fulfill({ status: 200, body, headers: cors })
    } catch (e) {
      opts.log?.(`extras proxy: ${/** @type {Error} */ (e).message}`)
      return route.fulfill({ status: 502, body: '{}', headers: cors })
    }
  })
}

/** The backend's fine terrain tiles (GET /terrain/{z}/{x}/{y}.png) from production once, then from disk */
export async function installTerrainProxy(target, opts = {}) {
  const dir = join(opts.dir ?? DEFAULT_TILE_CACHE, 'hires')
  const api = opts.api ?? 'http://localhost:3000/v1'
  await target.route(/\/v1\/terrain\/\d+\/\d+\/\d+\.png/, async (/** @type {any} */ route) => {
    const tail = new URL(route.request().url()).pathname.split('/terrain/')[1]
    const file = join(dir, tail.replace(/\//g, '_'))
    const headers = { 'access-control-allow-origin': '*', 'content-type': 'image/png' }
    if (existsSync(file)) return route.fulfill({ status: 200, body: readFileSync(file), headers })
    if (opts.offline) return route.fulfill({ status: 404, body: '', headers })
    try {
      const res = await fetch(`${api}/terrain/${tail}`, { signal: AbortSignal.timeout(30000) })
      if (!res.ok) return route.fulfill({ status: res.status, body: '', headers })
      const body = Buffer.from(await res.arrayBuffer())
      mkdirSync(dir, { recursive: true })
      writeFileSync(file, body)
      return route.fulfill({ status: 200, body, headers })
    } catch (e) {
      opts.log?.(`terrain proxy: ${/** @type {Error} */ (e).message}`)
      return route.fulfill({ status: 502, body: '', headers })
    }
  })
}
