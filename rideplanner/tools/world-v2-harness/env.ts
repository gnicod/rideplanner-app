// World v2 headless harness (J13c item 1): the browser globals createWorldV2 touches, stubbed for Node. Imported first by
// harness.ts so every module sees them at load. No DOM, no WebGL: the renderer is three-headless.ts, images are PNGs decoded
// with zlib, fetch reads the render harness's tile cache (tools/world-v2-render) and the Terrarium tiles on disk.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'

export interface HarnessConfig {
  /** The render harness cache (WV2_OUT of tools/world-v2-render): roads-*, mvt-*, landcover-*, extras ... */
  cache: string
  /** Terrarium PNGs, z/x/y (public bucket, fetched once when missing) */
  dem: string
  /** Fetch misses: API kinds and roads from prod (read-only GETs, throttled), MVT from OpenFreeMap */
  fetch: boolean
  /** The query the world reads (w3ddev and friends) */
  search: string
  /** J14: a directory of baked cell blobs (tools/world-v2-bake), served at BLOBS_URL */
  blobs?: string
  /** J15 bake worker: the API base to read misses from (BAKE_API_URL) instead of prod, no 9 s throttle */
  live?: string
}

export const API = 'http://harness.invalid/v1'
export const BLOBS_URL = 'http://harness.invalid/blobs'
/** J16: what the blob source was asked (requests, distinct cells, raw bytes served) */
export const blobServed = { req: 0, bytes: 0, max: 0, cells: new Set<string>() }
const PROD = 'http://localhost:3000/v1'
const S3 = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium'
const OFM = 'https://tiles.openfreemap.org/planet'
const OFM_TILES = 'https://tiles.openfreemap.org/harness/{z}/{x}/{y}.pbf'

const g = globalThis as unknown as Record<string, unknown>
const cfg = g.__HARNESS as HarnessConfig
if (!cfg) throw new Error('env.ts: set globalThis.__HARNESS before import')
// E5: the stream budget reads the frame's CPU body. Under HARNESS_DET (or with HARNESS_BODY_MS set) the body is a constant,
// HARNESS_BODY_MS (default 8 ms), through ?w3dbody: the engine then reads no clock for it and two runs stay byte-identical
if ((process.env.HARNESS_DET || process.env.HARNESS_BODY_MS) && !/[?&]w3dbody=/.test(cfg.search)) cfg.search += `&w3dbody=${process.env.HARNESS_BODY_MS || 8}`

// HARNESS_DET=<ms per read>: a clock that only moves when the world reads it. The world meters its work in wall time (cell
// slices, the overlay and far-ring budgets, ledger decisions), so two runs on a loaded box interleave differently and differ in
// heals, replans, tree and building counts. With a read counter instead of the wall clock the interleaving, and so every
// number, depends on the code and the cache alone: byte-identical runs (serial or parallel, any node flags). Timings printed in
// this mode (r0 p50/p95, piece) are virtual. HARNESS_DET_CALIB=1 only counts the reads (reads per real ms, to pick the step).
export const realNow = performance.now.bind(performance)
export const clock = { reads: 0 }
if (process.env.HARNESS_DET) {
  const step = Number(process.env.HARNESS_DET) || 0.05
  Object.defineProperty(performance, 'now', { configurable: true, writable: true, value: () => ++clock.reads * step })
} else if (process.env.HARNESS_DET_CALIB) {
  Object.defineProperty(performance, 'now', { configurable: true, writable: true, value: () => { clock.reads++; return realNow() } })
}

export const misses = new Map<string, number>()
const miss = (k: string) => misses.set(k, (misses.get(k) ?? 0) + 1)

// ---------- PNG (8-bit RGB/RGBA, every filter) ----------
export function decodePng(buf: Buffer): { width: number; height: number; data: Uint8ClampedArray } {
  let p = 8
  let width = 0
  let height = 0
  let type = 0
  const idat: Buffer[] = []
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
  return { width, height, data: px }
}

// ---------- a 2D context that keeps the pixels drawn into it (getImageData) and ignores the rest ----------
interface Pixels { width: number; height: number; data: Uint8ClampedArray }
function fakeContext(owner: { width: number; height: number }): unknown {
  let pixels: Pixels | null = null
  const real: Record<string, unknown> = {
    canvas: owner,
    drawImage: (img: { __px?: Pixels }) => { if (img?.__px) pixels = img.__px },
    getImageData: (x: number, y: number, w: number, h: number) => {
      if (pixels && x === 0 && y === 0 && w === pixels.width && h === pixels.height) return { width: w, height: h, data: pixels.data }
      return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }
    },
    createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    measureText: (s: string) => ({ width: String(s).length * 8, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    createPattern: () => ({}),
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  }
  return new Proxy(real, {
    get: (t, k: string) => (k in t ? t[k] : () => undefined),
    set: (t, k: string, v) => { t[k] = v; return true },
  })
}

class FakeElement {
  tagName: string
  width = 300
  height = 150
  className = ''
  dataset: Record<string, string> = {}
  style: Record<string, string> = {}
  attrs = new Map<string, string>()
  children: FakeElement[] = []
  parentNode: FakeElement | null = null
  clientWidth = 960
  clientHeight = 540
  constructor(tag: string) { this.tagName = tag.toUpperCase() }
  setAttribute(k: string, v: string) {
    this.attrs.set(k, String(v))
    if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] = String(v)
  }
  getAttribute(k: string) { return this.attrs.get(k) ?? null }
  removeAttribute(k: string) { this.attrs.delete(k) }
  appendChild(c: FakeElement) { this.children.push(c); c.parentNode = this; return c }
  removeChild(c: FakeElement) { this.children = this.children.filter((x) => x !== c); return c }
  remove() { this.parentNode?.removeChild(this) }
  addEventListener() {}
  removeEventListener() {}
  setPointerCapture() {}
  releasePointerCapture() {}
  focus() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight, right: this.clientWidth, bottom: this.clientHeight, x: 0, y: 0 } }
  getContext(kind: string) { return kind === '2d' ? fakeContext(this) : null }
  toDataURL() { return 'data:,' }
  querySelector() { return null }
  querySelectorAll() { return [] }
}
export { FakeElement }

const doc = {
  createElement: (t: string) => new FakeElement(t),
  createElementNS: (_: string, t: string) => new FakeElement(t),
  body: new FakeElement('body'),
  documentElement: new FakeElement('html'),
  addEventListener() {},
  removeEventListener() {},
  hidden: false,
  visibilityState: 'visible',
  fonts: { load: async () => [], ready: Promise.resolve() },
}

class FakeOffscreenCanvas {
  width: number
  height: number
  constructor(w: number, h: number) { this.width = w; this.height = h }
  getContext(kind: string) { return kind === '2d' ? fakeContext(this) : null }
}

// ---------- rAF driven by the harness ----------
export const rafQueue: Array<(t: number) => void> = []
let rafId = 0

const storage = new Map<string, string>()
Object.assign(g, {
  window: globalThis,
  self: globalThis,
  document: doc,
  location: { search: cfg.search, href: `http://harness.invalid/ride/${cfg.search}`, origin: 'http://harness.invalid', pathname: '/ride/', hostname: 'harness.invalid' },
  devicePixelRatio: 1,
  innerWidth: 960,
  innerHeight: 540,
  screen: { width: 1920, height: 1080 },
  localStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v), removeItem: (k: string) => storage.delete(k), clear: () => storage.clear() },
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  requestAnimationFrame: (cb: (t: number) => void) => { rafQueue.push(cb); return ++rafId },
  cancelAnimationFrame: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  OffscreenCanvas: FakeOffscreenCanvas,
  HTMLCanvasElement: FakeElement,
  HTMLElement: FakeElement,
  createImageBitmap: async (blob: Blob) => {
    const buf = Buffer.from(await blob.arrayBuffer())
    const px = decodePng(buf)
    return { width: px.width, height: px.height, __px: px, close() {} }
  },
})
if (!('navigator' in g) || !(g.navigator as { hardwareConcurrency?: number }).hardwareConcurrency) {
  try { Object.defineProperty(g, 'navigator', { value: { hardwareConcurrency: 8, userAgent: 'harness' }, configurable: true }) } catch { /* Node 21+ owns it */ }
}

// ---------- fetch: the tile caches, prod GETs only with --fetch ----------
const realFetch = globalThis.fetch.bind(globalThis)
const lastAsk = new Map<string, Promise<void>>()
const slot = (kind: string): Promise<void> => {
  if (cfg.live) return Promise.resolve()
  const prev = lastAsk.get(kind) ?? Promise.resolve()
  lastAsk.set(kind, prev.then(() => new Promise<void>((r) => setTimeout(r, 9000))))
  return prev
}
const ok = (body: Buffer | string, type: string) => new Response(typeof body === 'string' ? body : new Uint8Array(body), { status: 200, headers: { 'Content-Type': type } })
const no = (status: number, body = '{}') => new Response(body, { status, headers: { 'Content-Type': 'application/json' } })
const md5 = (s: string) => createHash('md5').update(s).digest('hex')
const CLIMATE_DIR = process.env.HARNESS_CLIMATE_DIR ?? join(process.cwd(), 'public', 'world3d', 'climate', 'v1')
const API_KINDS = ['built-up', 'landcover', 'crops', 'forest-type', 'world-tint', 'extras', 'world/extras', 'pois/crossings']
mkdirSync(cfg.dem, { recursive: true })

async function terrarium(z: string, x: string, y: string): Promise<Response> {
  const dir = join(cfg.dem, z, x)
  const file = join(dir, `${y}.png`)
  if (existsSync(file)) {
    const b = readFileSync(file)
    return b.length ? ok(b, 'image/png') : no(404)
  }
  miss(`dem${z}`)
  for (let k = 0; k < 4; k++) {
    try {
      const r = await realFetch(`${S3}/${z}/${x}/${y}.png`)
      if (r.ok) {
        const b = Buffer.from(await r.arrayBuffer())
        mkdirSync(dir, { recursive: true })
        writeFileSync(file, b)
        return ok(b, 'image/png')
      }
      if (r.status === 404 || r.status === 403) {
        mkdirSync(dir, { recursive: true })
        writeFileSync(file, '')
        return no(404)
      }
    } catch { /* the bucket drops a socket now and then */ }
    await new Promise((r) => setTimeout(r, 1500))
  }
  return no(502)
}

g.fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (init?.signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' })
  let m = url.match(/elevation-tiles-prod\/terrarium\/(\d+)\/(\d+)\/(\d+)\.png/)
  if (m) return terrarium(m[1], m[2], m[3])
  // HARNESS_CLIMATE=1: the app's climate files (public/world3d/climate/v1, gzip as served), so the biome rows (S4 facades, PF1 palette) see FR/ES like the app does
  m = url.match(/^\/world3d\/climate\/v1\/([\w.-]+)$/)
  if (m && process.env.HARNESS_CLIMATE) {
    const file = join(CLIMATE_DIR, m[1])
    return existsSync(file) ? ok(readFileSync(file), 'application/octet-stream') : no(404)
  }
  if (url.startsWith(`${BLOBS_URL}/`)) {
    const b = url.slice(BLOBS_URL.length + 1).match(/^(\d+)\/(\d+)\/(\d+)\.bin(?:\?v=\d+)?$/)
    const file = cfg.blobs && b ? join(cfg.blobs, b[1], b[2], `${b[3]}.bin`) : ''
    blobServed.req++
    if (file && existsSync(file)) {
      const bytes = readFileSync(file)
      blobServed.bytes += bytes.length
      blobServed.max = Math.max(blobServed.max, bytes.length)
      blobServed.cells.add(`${b![1]}/${b![2]}/${b![3]}`)
      return ok(bytes, 'application/octet-stream')
    }
    miss('blob')
    return no(404)
  }
  if (url.startsWith(API)) {
    const u = new URL(url)
    const path = u.pathname.replace(/^\/v1\//, '')
    m = path.match(/^terrain\/(\d+)\/(\d+)\/(\d+)\.png$/)
    if (m) return terrarium(m[1], m[2], m[3])
    if (path === 'world/roads') {
      const key = `${u.searchParams.get('z')}_${u.searchParams.get('x')}_${u.searchParams.get('y')}`
      const file = join(cfg.cache, `roads-${key}.json`)
      if (existsSync(file)) return ok(readFileSync(file, 'utf8'), 'application/json')
      miss('roads')
      if (!cfg.fetch) return no(502)
      const r = await realFetch(`${cfg.live ?? PROD}/world/roads${u.search}`)
      const t = await r.text()
      if (r.ok && t.startsWith('{"v"')) {
        writeFileSync(file, t)
        return ok(t, 'application/json')
      }
      return no(502)
    }
    const kind = API_KINDS.find((k) => path === k)
    if (kind) {
      if (u.searchParams.has('bbox')) return no(400, '{"message":"line must be a polyline"}')
      const bin = kind === 'world-tint'
      const file = join(cfg.cache, `${kind.replace('/', '_')}-${md5(u.search)}.${bin ? 'bin' : 'json'}`)
      const type = bin ? 'application/octet-stream' : 'application/json'
      if (existsSync(file)) return ok(readFileSync(file), type)
      miss(kind)
      if (!cfg.fetch) return no(404)
      for (let k = 0; k < 6; k++) {
        await slot(kind)
        const r = await realFetch(`${cfg.live ?? PROD}/${kind}${u.search}`)
        if (r.ok) {
          const b = Buffer.from(await r.arrayBuffer())
          writeFileSync(file, b)
          return ok(b, type)
        }
        if (r.status !== 429 && r.status >= 400 && r.status < 500) break
      }
      return no(404)
    }
    miss(`api:${path}`)
    return no(404)
  }
  if (url === OFM) return ok(JSON.stringify({ tilejson: '3.0.0', tiles: [OFM_TILES] }), 'application/json')
  m = url.match(/tiles\.openfreemap\.org\/harness\/(\d+)\/(\d+)\/(\d+)\.pbf$/)
  if (m) {
    const file = join(cfg.cache, `mvt-${m[1]}_${m[2]}_${m[3]}.pbf`)
    if (existsSync(file)) return ok(readFileSync(file), 'application/x-protobuf')
    miss('mvt')
    if (!cfg.fetch) return ok(Buffer.alloc(0), 'application/x-protobuf')
    const tj = (await (await realFetch(OFM)).json()) as { tiles: string[] }
    const r = await realFetch(tj.tiles[0].replace('{z}', m[1]).replace('{x}', m[2]).replace('{y}', m[3]))
    const b = r.ok ? Buffer.from(await r.arrayBuffer()) : Buffer.alloc(0)
    if (r.ok || r.status === 404) writeFileSync(file, b)
    return ok(b, 'application/x-protobuf')
  }
  miss(`other:${url.slice(0, 60)}`)
  return no(404)
}
