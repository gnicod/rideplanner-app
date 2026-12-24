import { gunzipSync } from 'node:zlib'
import type { RangeFetcher } from '../landcover/cog-reader'

/**
 * A minimal PMTiles v3 reader over HTTP range requests (https://github.com/protomaps/PMTiles,
 * spec v3): the header, the root and leaf directories (gzip or uncompressed), then single tiles.
 * Used for Overture buildings and regional World packs. No dependency beyond node:zlib.
 */

export interface PmHeader {
  rootOffset: number
  rootLength: number
  leafOffset: number
  tileDataOffset: number
  internalCompression: number
  tileCompression: number
  tileType: number
  minZoom: number
  maxZoom: number
}

interface Entry {
  tileId: number
  offset: number
  length: number
  runLength: number
}

const u64 = (b: Buffer, o: number) => Number(b.readBigUInt64LE(o))

export function parseHeader(b: Buffer): PmHeader {
  if (b.length < 127 || b.toString('latin1', 0, 7) !== 'PMTiles') throw new Error('not a PMTiles archive')
  if (b[7] !== 3) throw new Error(`PMTiles version ${b[7]} not supported`)
  return {
    rootOffset: u64(b, 8),
    rootLength: u64(b, 16),
    leafOffset: u64(b, 40),
    tileDataOffset: u64(b, 56),
    internalCompression: b[97],
    tileCompression: b[98],
    tileType: b[99],
    minZoom: b[100],
    maxZoom: b[101],
  }
}

function decompress(b: Buffer, kind: number): Buffer {
  if (kind === 1 || kind === 0) return b
  if (kind === 2) return gunzipSync(b)
  throw new Error(`PMTiles compression ${kind} not supported`)
}

/** The directory entries of a (decompressed) directory blob */
export function parseDirectory(b: Buffer): Entry[] {
  let p = 0
  const varint = (): number => {
    let v = 0
    let mul = 1
    for (;;) {
      if (p >= b.length || mul > Number.MAX_SAFE_INTEGER) throw new Error('Malformed PMTiles directory')
      const c = b[p++]
      v += (c & 127) * mul
      if (c < 128) return v
      mul *= 128
    }
  }
  const n = varint()
  if (n > (b.length - p) / 4) throw new Error('Truncated PMTiles directory')
  const entries: Entry[] = Array.from({ length: n }, () => ({ tileId: 0, offset: 0, length: 0, runLength: 0 }))
  let last = 0
  for (const e of entries) {
    last += varint()
    e.tileId = last
  }
  for (const e of entries) e.runLength = varint()
  for (const e of entries) e.length = varint()
  entries.forEach((e, i) => {
    const v = varint()
    e.offset = v === 0 && i > 0 ? entries[i - 1].offset + entries[i - 1].length : v - 1
  })
  return entries
}

/** Hilbert tile id of z/x/y (PMTiles numbering: all lower zooms first) */
export function tileId(z: number, x: number, y: number): number {
  let acc = 0
  for (let i = 0; i < z; i++) acc += 4 ** i
  const n = 2 ** z
  let d = 0
  let tx = x
  let ty = y
  for (let s = n / 2; s >= 1; s /= 2) {
    const rx = (tx & s) > 0 ? 1 : 0
    const ry = (ty & s) > 0 ? 1 : 0
    d += s * s * ((3 * rx) ^ ry)
    // Rotate
    if (ry === 0) {
      if (rx === 1) {
        tx = s - 1 - tx
        ty = s - 1 - ty
      }
      const t = tx
      tx = ty
      ty = t
    }
  }
  return acc + d
}

function findEntry(entries: Entry[], id: number): Entry | null {
  let lo = 0
  let hi = entries.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const c = entries[mid].tileId
    if (c === id) return entries[mid]
    if (c < id) lo = mid + 1
    else hi = mid - 1
  }
  // The entry before covers a run (or is a leaf directory)
  if (hi >= 0) {
    const e = entries[hi]
    if (e.runLength === 0 || id - e.tileId < e.runLength) return e
  }
  return null
}

/** One archive: header and directories cached (directories are small, a few KB to a few hundred KB) */
export class PmTiles {
  private header: Promise<PmHeader> | null = null
  private readonly dirs = new Map<string, Promise<Entry[]>>()

  constructor(
    readonly url: string,
    private readonly fetchRange: RangeFetcher,
    private readonly maxDirs = 64,
  ) {}

  private async bytes(offset: number, length: number): Promise<Buffer> {
    const b = await this.fetchRange(this.url, offset, offset + length)
    if (!b || b.length < length) throw new Error(`PMTiles ${this.url}: short read at ${offset}`)
    return b
  }

  getHeader(): Promise<PmHeader> {
    if (!this.header) this.header = this.bytes(0, 127).then(parseHeader)
    return this.header
  }

  private dir(offset: number, length: number, compression: number): Promise<Entry[]> {
    const key = `${offset}:${length}`
    let p = this.dirs.get(key)
    if (!p) {
      p = this.bytes(offset, length).then((b) => parseDirectory(decompress(b, compression)))
      this.dirs.set(key, p)
      while (this.dirs.size > this.maxDirs) this.dirs.delete(this.dirs.keys().next().value as string)
    }
    return p
  }

  /** The tile's bytes (decompressed), null when the archive has none */
  async tile(z: number, x: number, y: number): Promise<Buffer | null> {
    const h = await this.getHeader()
    if (z < h.minZoom || z > h.maxZoom) return null
    const id = tileId(z, x, y)
    let offset = h.rootOffset
    let length = h.rootLength
    for (let depth = 0; depth < 4; depth++) {
      const e = findEntry(await this.dir(offset, length, h.internalCompression), id)
      if (!e) return null
      if (e.runLength > 0) {
        const b = await this.bytes(h.tileDataOffset + e.offset, e.length)
        return decompress(b, h.tileCompression)
      }
      offset = h.leafOffset + e.offset
      length = e.length
    }
    return null
  }
}
