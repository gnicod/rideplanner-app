import { inflateSync } from 'node:zlib'
import { decompress as zstdDecompress } from 'fzstd'

/**
 * A minimal (Cloud-Optimized) GeoTIFF reader for single-band rasters read by HTTP range
 * requests: ESA WorldCover (8-bit), Copernicus GLO-30 and swissALTI3D (32-bit float),
 * IGN España MDT (16-bit strips), TINITALY (ZSTD). Tiled or stripped, uncompressed, DEFLATE,
 * LZW or ZSTD, with the horizontal (2) and floating-point (3) predictors. It reads the header and
 * image directories (full resolution plus overviews), then single tiles or strips on demand.
 * node:zlib and fzstd (pure JS, MIT); the range fetcher is injected so tests run without network.
 */

/** Bytes [start, end) of a URL; null when the file does not exist */
export type RangeFetcher = (url: string, start: number, end: number) => Promise<Buffer | null>

export interface CogLevel {
  width: number
  height: number
  /** Tile size; for a stripped image the full width and the rows per strip */
  tileWidth: number
  tileHeight: number
  compression: number
  predictor: number
  bitsPerSample: number
  /** 1 unsigned, 2 signed, 3 float */
  sampleFormat: number
  offsets: number[]
  byteCounts: number[]
  /** Huge offset tables (a 7 GB mosaic has millions of tiles) stay in the file, read in chunks on demand */
  lazy?: {
    offsetsAt: number
    countsAt: number
    type: number
    countsType: number
    n: number
    chunks: Map<number, Promise<[number[], number[]]>>
  }
}

/** Entries of a lazy table read at a time */
const LAZY_CHUNK = 512
/** Tables longer than this are read lazily */
const LAZY_OVER = 16384

export interface Cog {
  url: string
  littleEndian: boolean
  /** Full resolution first, then the overviews (each about half the one before) */
  levels: CogLevel[]
  /** GeoTIFF georeferencing of the full image: the top-left corner and the pixel size (CRS units) */
  origin: [number, number] | null
  pixelSize: [number, number] | null
  noData: number | null
  /** GeoTIFF RasterPixelIsPoint: the tie point is a pixel centre, not its corner */
  pixelIsPoint: boolean
}

const HEADER_BYTES = 64 * 1024

const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 11: 4, 12: 8, 16: 8, 17: 8, 18: 8 }

/** Reads byte ranges of one file, keeping the header chunk */
class FileBytes {
  private head: Buffer | null = null
  constructor(
    private readonly url: string,
    private readonly fetchRange: RangeFetcher,
  ) {}

  async init(): Promise<boolean> {
    this.head = await this.fetchRange(this.url, 0, HEADER_BYTES)
    return !!this.head
  }

  async at(offset: number, length: number): Promise<Buffer> {
    const h = this.head
    if (h && offset + length <= h.length) return h.subarray(offset, offset + length)
    const b = await this.fetchRange(this.url, offset, offset + length)
    if (!b || b.length < length) throw new Error(`COG ${this.url}: short read at ${offset}`)
    return b
  }
}

/** Parses a TIFF's directories (classic or BigTIFF, little or big endian); null when the file is missing */
export async function openCog(
  url: string,
  fetchRange: RangeFetcher,
  { lazyOver = LAZY_OVER }: { lazyOver?: number } = {},
): Promise<Cog | null> {
  const f = new FileBytes(url, fetchRange)
  if (!(await f.init())) return null
  const hdr = await f.at(0, 16)
  const le = hdr.toString('latin1', 0, 2) === 'II'
  if (!le && hdr.toString('latin1', 0, 2) !== 'MM') throw new Error(`COG ${url}: not a TIFF`)
  const u16 = (b: Buffer, o: number) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o))
  const u32 = (b: Buffer, o: number) => (le ? b.readUInt32LE(o) : b.readUInt32BE(o))
  const u64 = (b: Buffer, o: number) => Number(le ? b.readBigUInt64LE(o) : b.readBigUInt64BE(o))
  const f64 = (b: Buffer, o: number) => (le ? b.readDoubleLE(o) : b.readDoubleBE(o))
  const magic = u16(hdr, 2)
  const big = magic === 43
  if (magic !== 42 && !big) throw new Error(`COG ${url}: bad magic ${magic}`)
  let next = big ? u64(hdr, 8) : u32(hdr, 4)

  const levels: CogLevel[] = []
  let origin: [number, number] | null = null
  let pixelSize: [number, number] | null = null
  let noData: number | null = null
  let pixelIsPoint = false
  let guard = 0
  while (next && guard++ < 32) {
    const countBytes = await f.at(next, big ? 8 : 2)
    const count = big ? u64(countBytes, 0) : u16(countBytes, 0)
    const entry = big ? 20 : 12
    const dir = await f.at(next + (big ? 8 : 2), count * entry + (big ? 8 : 4))
    const tags = new Map<number, number[]>()
    const text = new Map<number, string>()
    const lazyTables = new Map<number, { at: number; type: number; n: number }>()
    for (let i = 0; i < count; i++) {
      const e = i * entry
      const tag = u16(dir, e)
      const type = u16(dir, e + 2)
      const n = big ? u64(dir, e + 4) : u32(dir, e + 4)
      const step = TYPE_SIZE[type] ?? 1
      const size = step * n
      const inline = size <= (big ? 8 : 4)
      const valueAt = e + (big ? 12 : 8)
      // Only the tags this reader needs (offsets of big arrays read lazily below)
      const wanted = [
        254, 256, 257, 258, 259, 273, 278, 279, 317, 322, 323, 324, 325, 339, 33550, 33922, 34264, 34735, 42113,
      ]
      if (!wanted.includes(tag)) continue
      if ((tag === 324 || tag === 325 || tag === 273 || tag === 279) && n > lazyOver) {
        lazyTables.set(tag, { at: big ? u64(dir, valueAt) : u32(dir, valueAt), type, n })
        continue
      }
      const data = inline
        ? dir.subarray(valueAt, valueAt + size)
        : await f.at(big ? u64(dir, valueAt) : u32(dir, valueAt), size)
      if (type === 2) text.set(tag, data.toString('latin1').replace(/\0+$/, ''))
      else if (type === 3 || type === 4 || type === 16 || type === 12) {
        const vals: number[] = []
        for (let k = 0; k < n; k++) {
          const o = k * step
          vals.push(type === 3 ? u16(data, o) : type === 4 ? u32(data, o) : type === 16 ? u64(data, o) : f64(data, o))
        }
        tags.set(tag, vals)
      }
    }
    next = big ? u64(dir, count * entry) : u32(dir, count * entry)
    const one = (t: number, d = 0) => tags.get(t)?.[0] ?? d
    // Skip masks (NewSubfileType bit 2)
    if (one(254) & 4) continue
    if (!levels.length) {
      const scale = tags.get(33550)
      const tie = tags.get(33922)
      const matrix = tags.get(34264)
      if (scale && tie && tie.length >= 6) {
        pixelSize = [scale[0], scale[1]]
        origin = [tie[3] - tie[0] * scale[0], tie[4] + tie[1] * scale[1]]
      } else if (matrix && matrix.length >= 8 && matrix[1] === 0 && matrix[4] === 0) {
        // ModelTransformationTag (GeoServer's reprojected output): north-up only
        pixelSize = [matrix[0], -matrix[5]]
        origin = [matrix[3], matrix[7]]
      }
      // GeoKeyDirectory: header of 4 shorts, then (key, location, count, value) entries
      const keys = tags.get(34735)
      if (keys)
        for (let k = 4; k + 3 < keys.length; k += 4)
          if (keys[k] === 1025 && keys[k + 1] === 0) pixelIsPoint = keys[k + 3] === 2
      const nd = text.get(42113)
      if (nd !== undefined && nd.trim() !== '' && Number.isFinite(Number(nd))) noData = Number(nd)
    }
    const width = one(256)
    const height = one(257)
    const tiled = tags.has(324) || lazyTables.has(324)
    const strips = tags.has(273) || lazyTables.has(273)
    if (!tiled && !strips) continue
    levels.push({
      width,
      height,
      tileWidth: tiled ? one(322) : width,
      tileHeight: tiled ? one(323) : Math.min(height, one(278, height)),
      compression: one(259, 1),
      predictor: one(317, 1),
      bitsPerSample: one(258, 8),
      sampleFormat: one(339, 1),
      offsets: tags.get(tiled ? 324 : 273) ?? [],
      byteCounts: tags.get(tiled ? 325 : 279) ?? [],
      ...(lazyTables.has(tiled ? 324 : 273) && lazyTables.has(tiled ? 325 : 279)
        ? {
            lazy: {
              offsetsAt: lazyTables.get(tiled ? 324 : 273)!.at,
              countsAt: lazyTables.get(tiled ? 325 : 279)!.at,
              type: lazyTables.get(tiled ? 324 : 273)!.type,
              countsType: lazyTables.get(tiled ? 325 : 279)!.type,
              n: lazyTables.get(tiled ? 324 : 273)!.n,
              chunks: new Map(),
            },
          }
        : {}),
    })
  }
  if (!levels.length) throw new Error(`COG ${url}: no image`)
  return { url, littleEndian: le, levels, origin, pixelSize, noData, pixelIsPoint }
}

/** TIFF LZW (MSB-first codes, 9 to 12 bits, early change) */
export function lzwDecode(input: Uint8Array, expected: number): Uint8Array {
  const out = new Uint8Array(expected)
  let o = 0
  const dict: Uint8Array[] = []
  const reset = () => {
    dict.length = 258
    for (let i = 0; i < 256; i++) dict[i] = new Uint8Array([i])
  }
  reset()
  let bits = 9
  let pos = 0
  let prev: Uint8Array | null = null
  const read = (): number => {
    let v = 0
    for (let i = 0; i < bits; i++) {
      const byte = input[(pos + i) >> 3]
      if (byte === undefined) return 257
      v = (v << 1) | ((byte >> (7 - ((pos + i) & 7))) & 1)
    }
    pos += bits
    return v
  }
  for (;;) {
    const code = read()
    if (code === 257) break
    if (code === 256) {
      reset()
      bits = 9
      prev = null
      continue
    }
    let entry: Uint8Array
    if (code < dict.length && dict[code]) entry = dict[code]
    else if (prev) {
      entry = new Uint8Array(prev.length + 1)
      entry.set(prev)
      entry[prev.length] = prev[0]
    } else break
    const n = Math.min(entry.length, expected - o)
    out.set(entry.subarray(0, n), o)
    o += n
    if (prev) {
      const add = new Uint8Array(prev.length + 1)
      add.set(prev)
      add[prev.length] = entry[0]
      dict.push(add)
    }
    prev = entry
    if (dict.length + 1 >= 1 << bits && bits < 12) bits++
    if (o >= expected) break
  }
  return out
}

/** Offset and byte count of tile i, from the table or (lazy) a chunk of it read by range */
async function tileEntry(cog: Cog, l: CogLevel, i: number, fetchRange: RangeFetcher): Promise<[number, number]> {
  if (!l.lazy) return [l.offsets[i], l.byteCounts[i]]
  const z = l.lazy
  if (i >= z.n) return [0, 0]
  const c = Math.floor(i / LAZY_CHUNK)
  let p = z.chunks.get(c)
  if (!p) {
    const first = c * LAZY_CHUNK
    const count = Math.min(LAZY_CHUNK, z.n - first)
    const read = async (at: number, type: number): Promise<number[]> => {
      const step = type === 16 ? 8 : type === 3 ? 2 : 4
      const b = await fetchRange(cog.url, at + first * step, at + (first + count) * step)
      if (!b) throw new Error(`COG ${cog.url}: offsets unreadable`)
      const le = cog.littleEndian
      return Array.from({ length: count }, (_, k) =>
        step === 8
          ? Number(le ? b.readBigUInt64LE(k * 8) : b.readBigUInt64BE(k * 8))
          : step === 2
            ? le
              ? b.readUInt16LE(k * 2)
              : b.readUInt16BE(k * 2)
            : le
              ? b.readUInt32LE(k * 4)
              : b.readUInt32BE(k * 4),
      )
    }
    p = Promise.all([read(z.offsetsAt, z.type), read(z.countsAt, z.countsType)])
    z.chunks.set(c, p)
    while (z.chunks.size > 256) z.chunks.delete(z.chunks.keys().next().value as number)
  }
  const [offs, counts] = await p
  return [offs[i % LAZY_CHUNK], counts[i % LAZY_CHUNK]]
}

async function readRaw(cog: Cog, level: number, tx: number, ty: number, fetchRange: RangeFetcher) {
  const l = cog.levels[level]
  const across = Math.ceil(l.width / l.tileWidth)
  const i = ty * across + tx
  const [off, n] = await tileEntry(cog, l, i, fetchRange)
  if (!off || !n) return null
  const raw = await fetchRange(cog.url, off, off + n)
  if (!raw) return null
  const bytes = l.tileWidth * l.tileHeight * (l.bitsPerSample / 8)
  let px: Uint8Array
  if (l.compression === 1) px = raw
  else if (l.compression === 8 || l.compression === 32946) px = inflateSync(raw)
  else if (l.compression === 5) px = lzwDecode(raw, bytes)
  else if (l.compression === 50000) px = zstdDecompress(raw)
  else throw new Error(`COG ${cog.url}: compression ${l.compression} not supported`)
  if (px.length < bytes) {
    // The last strip is short: pad
    const full = new Uint8Array(bytes)
    full.set(px)
    px = full
  }
  return { l, px: px.subarray(0, bytes) }
}

/** One tile of an 8-bit level as tileWidth × tileHeight bytes; null when the tile is empty (sparse COG) */
export async function readCogTile(
  cog: Cog,
  level: number,
  tx: number,
  ty: number,
  fetchRange: RangeFetcher,
): Promise<Uint8Array | null> {
  const r = await readRaw(cog, level, tx, ty, fetchRange)
  if (!r) return null
  if (r.l.bitsPerSample !== 8) throw new Error(`COG ${cog.url}: not 8-bit`)
  if (r.l.predictor === 2) {
    const w = r.l.tileWidth
    for (let y = 0; y < r.l.tileHeight; y++)
      for (let x = 1; x < w; x++) r.px[y * w + x] = (r.px[y * w + x] + r.px[y * w + x - 1]) & 255
  }
  return r.px
}

/**
 * One tile (or strip) as numbers, tileWidth × tileHeight: 16/32-bit integers or 32-bit
 * floats, the predictor undone; no-data stays as stored (compare with cog.noData)
 */
export async function readCogTileValues(
  cog: Cog,
  level: number,
  tx: number,
  ty: number,
  fetchRange: RangeFetcher,
): Promise<Float32Array | null> {
  const r = await readRaw(cog, level, tx, ty, fetchRange)
  if (!r) return null
  const { l } = r
  let px = r.px
  const w = l.tileWidth
  const h = l.tileHeight
  const bps = l.bitsPerSample / 8
  const le = cog.littleEndian
  if (l.predictor === 3) {
    // Floating-point predictor: bytes differenced along the row, then split by byte plane (big endian order)
    const row = w * bps
    const out = new Uint8Array(px.length)
    for (let y = 0; y < h; y++) {
      const base = y * row
      for (let i = 1; i < row; i++) px[base + i] = (px[base + i] + px[base + i - 1]) & 255
      for (let x = 0; x < w; x++) {
        for (let b = 0; b < bps; b++) {
          const v = px[base + b * w + x]
          // Plane b holds the b-th most significant byte
          out[base + x * bps + (le ? bps - 1 - b : b)] = v
        }
      }
    }
    px = out
  }
  const dv = new DataView(px.buffer, px.byteOffset, px.byteLength)
  const vals = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) {
    const o = i * bps
    if (l.sampleFormat === 3) vals[i] = bps === 8 ? dv.getFloat64(o, le) : dv.getFloat32(o, le)
    else if (bps === 2) vals[i] = l.sampleFormat === 2 ? dv.getInt16(o, le) : dv.getUint16(o, le)
    else if (bps === 4) vals[i] = l.sampleFormat === 2 ? dv.getInt32(o, le) : dv.getUint32(o, le)
    else vals[i] = px[o]
  }
  if (l.predictor === 2 && l.sampleFormat !== 3) {
    for (let y = 0; y < h; y++) for (let x = 1; x < w; x++) vals[y * w + x] += vals[y * w + x - 1]
  }
  return vals
}
