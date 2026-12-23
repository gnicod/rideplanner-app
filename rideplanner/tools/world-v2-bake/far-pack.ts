// World v2 far blob bake (J16 phase 2): the z10 cells the far rings read, as lib/world-v2/far-blob.ts blobs. Runs under the same
// Node env as bake-core.ts (env.ts stubs the browser and reads the tile cache; --fetch makes a miss a read-only GET of prod).
// The three sources are the ones the live far rings ask, in the form every deployed backend knows (the polyline form), and the
// blob keeps the answer as the backend sent it, so the client unpacks it into the live decoders.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { rideEndpoints } from '../../src/config/world-endpoints'
import { browserTileFetcher } from '../../src/lib/dem-elevation'
import { base64Bytes } from '@terrae/engine/tooling/shared/grid-decode'
import { tileToLngLat } from '@terrae/engine/tooling/shared/tiles'
import type { CellId } from '@terrae/engine/tooling/v2/cells'
import { FAR_ZOOM, decodeFarBlob, demOfTerrarium, encodeFarBlob, type FarBlob } from '@terrae/engine/tooling/v2/far-blob'
import { builtLineQuery } from '@terrae/engine/tooling/v2-scene/far-data'
import { groundLineQuery } from '@terrae/engine/tooling/v2-scene/ground-sources'

const ENDPOINTS = rideEndpoints()
const API = ENDPOINTS.api

export interface FarBox {
  west: number
  south: number
  east: number
  north: number
}

/** The lng/lat box of a z10 tile */
export function farBox(x: number, y: number): FarBox {
  const [west, north] = tileToLngLat({ z: FAR_ZOOM, x, y }, 0, 0, 1)
  const [east, south] = tileToLngLat({ z: FAR_ZOOM, x: x + 1, y: y + 1 }, 0, 0, 1)
  return { west, south, east, north }
}

export interface FarPackStats {
  key: string
  raw: number
  gz: number
  dem: boolean
  built: boolean
  land: boolean
  /** Bytes of each section, from the encoded sizes */
  demBytes: number
  builtBytes: number
  landBytes: number
  /** The grids cover the z10 box (the client only answers an ask from a blob it covers) */
  covers: boolean
}

async function getJson(path: string, query: string): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(`${API}/${path}?${query}`)
    if (!res.ok) return null
    return (await res.json()) as Record<string, unknown>
  } catch {
    return null
  }
}

/** One z10 cell as a blob; sections whose source has nothing are left out (the client then asks the live path for them) */
export async function packFarCell(x: number, y: number): Promise<{ bytes: Uint8Array; stat: FarPackStats }> {
  const box = farBox(x, y)
  const blob: FarBlob = { z: FAR_ZOOM, x, y, dem: null, built: null, land: null }
  const px = await browserTileFetcher(ENDPOINTS.terrarium)({ z: FAR_ZOOM, x, y }, new AbortController().signal).catch(() => null)
  if (px && px.length === 256 * 256 * 4) blob.dem = demOfTerrarium(px)
  const bj = await getJson('built-up', builtLineQuery(box))
  if (bj && bj.v === 1 && typeof bj.frac === 'string' && typeof bj.hgt === 'string') {
    blob.built = {
      west: bj.west as number,
      north: bj.north as number,
      dLng: bj.dLng as number,
      dLat: bj.dLat as number,
      w: bj.w as number,
      h: bj.h as number,
      res: bj.res as number,
      heightUnitM: bj.heightUnitM as number,
      frac: base64Bytes(bj.frac),
      hgt: base64Bytes(bj.hgt),
    }
  }
  const lj = await getJson('landcover', groundLineQuery('landcover', box))
  if (lj && lj.v === 1 && typeof lj.rle === 'string') {
    blob.land = { west: lj.west as number, north: lj.north as number, dLng: lj.dLng as number, dLat: lj.dLat as number, w: lj.w as number, h: lj.h as number, res: lj.res as number, rle: base64Bytes(lj.rle) }
  }
  const grids = [blob.built, blob.land].filter((g) => g)
  const covers = grids.every((g) => g && g.west <= box.west + 0.002 && g.west + g.w * g.dLng >= box.east - 0.002 && g.north >= box.north - 0.002 && g.north - g.h * g.dLat <= box.south + 0.002)
  const bytes = encodeFarBlob(blob)
  // The bake checks its own output: a blob must decode and re-encode to the same bytes
  const again = encodeFarBlob(decodeFarBlob(bytes))
  if (again.length !== bytes.length || Buffer.compare(Buffer.from(again), Buffer.from(bytes)) !== 0) throw new Error(`far blob ${x}/${y} does not re-encode byte for byte`)
  const size = (b: FarBlob) => encodeFarBlob(b).length
  const base = size({ ...blob, dem: null, built: null, land: null })
  return {
    bytes,
    stat: {
      key: `${FAR_ZOOM}/${x}/${y}`,
      raw: bytes.length,
      gz: gzipSync(bytes, { level: 6 }).length,
      dem: !!blob.dem,
      built: !!blob.built,
      land: !!blob.land,
      demBytes: blob.dem ? size({ ...blob, built: null, land: null }) - base : 0,
      builtBytes: blob.built ? size({ ...blob, dem: null, land: null }) - base : 0,
      covers,
      landBytes: blob.land ? size({ ...blob, dem: null, built: null }) - base : 0,
    },
  }
}

/** The z10 cells to bake for z14 cells: their parents and the ring around (R2 reaches 20 km, a cell is about 25 km wide) */
export function farCellsOf(cells: readonly CellId[], ring = 1): Array<{ x: number; y: number }> {
  const seen = new Set<string>()
  const out: Array<{ x: number; y: number }> = []
  for (const c of cells) {
    const px = c.x >> 4
    const py = c.y >> 4
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        const k = `${px + dx}/${py + dy}`
        if (seen.has(k)) continue
        seen.add(k)
        out.push({ x: px + dx, y: py + dy })
      }
    }
  }
  return out
}

export async function bakeFar(outDir: string, cells: readonly CellId[], ring = 1): Promise<FarPackStats[]> {
  const stats: FarPackStats[] = []
  for (const t of farCellsOf(cells, ring)) {
    const { bytes, stat } = await packFarCell(t.x, t.y)
    const dir = join(outDir, String(FAR_ZOOM), String(t.x))
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `${t.y}.bin`), bytes)
    stats.push(stat)
  }
  return stats
}
