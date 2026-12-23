import { openCog, readCogTile, type Cog, type RangeFetcher } from './cog-reader'
import { cellCentre, NO_DATA, OUTSIDE, type GridSpec } from './landcover-grid'

/**
 * ESA WorldCover 10 m 2021 v200 (CC BY 4.0), read from the public Cloud-Optimized GeoTIFFs on
 * AWS Open Data (one 3° × 3° file per land tile, overviews halving down to ~5 km). We read
 * the overview closest to the asked cell size, only the 1024 px tiles under the corridor.
 *
 * Classes: 10 tree cover, 20 shrubland, 30 grassland, 40 cropland, 50 built-up,
 * 60 bare / sparse vegetation, 70 snow and ice, 80 permanent water, 90 herbaceous wetland,
 * 95 mangroves, 100 moss and lichen (0 = no data).
 */

export const WORLDCOVER_BASE = 'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/'
export const WORLDCOVER_CLASSES = [10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 100] as const
export const WORLDCOVER_CREDIT = 'ESA WorldCover 2021 v200 (CC BY 4.0)'

/** Full-resolution pixel, degrees (3° over 36000 px) */
const PX_DEG = 3 / 36000
const M_PER_DEG_LAT = 111_320

/** The 3° tile name a point falls in, e.g. N45E006 (named by its south-west corner) */
export function worldCoverTile(lng: number, lat: number): { name: string; lng0: number; lat0: number } {
  const lat0 = Math.floor(lat / 3) * 3
  const lng0 = Math.floor(lng / 3) * 3
  const ns = lat0 < 0 ? 'S' : 'N'
  const ew = lng0 < 0 ? 'W' : 'E'
  const name = `${ns}${String(Math.abs(lat0)).padStart(2, '0')}${ew}${String(Math.abs(lng0)).padStart(3, '0')}`
  return { name, lng0, lat0 }
}

export function worldCoverUrl(name: string, base = WORLDCOVER_BASE): string {
  return `${base}ESA_WorldCover_10m_2021_v200_${name}_Map.tif`
}

/** The overview whose pixel is the largest not coarser than `res` metres (0 = full 10 m) */
export function levelFor(res: number, levels: number): number {
  const fullM = PX_DEG * M_PER_DEG_LAT
  let k = 0
  while (k + 1 < levels && fullM * 2 ** (k + 1) <= res) k++
  return k
}

export interface SampleLimits {
  /** Distinct 1024 px source tiles read at most */
  maxTiles: number
  /** Concurrent range requests */
  concurrency: number
}

/**
 * Fills the corridor cells of `grid` with WorldCover classes (nearest pixel of the chosen
 * overview). Cells outside the mask stay OUTSIDE; a missing file or tile gives NO_DATA.
 * Throws when the corridor needs more than `maxTiles` source tiles
 */
export async function sampleWorldCover(
  grid: GridSpec,
  mask: Uint8Array,
  fetchRange: RangeFetcher,
  limits: SampleLimits = { maxTiles: 96, concurrency: 6 },
  base = WORLDCOVER_BASE,
): Promise<Uint8Array> {
  const out = new Uint8Array(grid.w * grid.h).fill(OUTSIDE)
  // Which cell needs which source tile: file|level|tx|ty → cell indices and pixel offsets
  const cogs = new Map<string, Promise<Cog | null>>()
  const openOnce = (name: string) => {
    let p = cogs.get(name)
    if (!p) {
      p = openCog(worldCoverUrl(name, base), fetchRange)
      cogs.set(name, p)
    }
    return p
  }
  interface Need {
    name: string
    cells: number[]
    lngs: number[]
    lats: number[]
  }
  const byFile = new Map<string, Need>()
  for (let y = 0; y < grid.h; y++) {
    for (let x = 0; x < grid.w; x++) {
      const k = y * grid.w + x
      if (!mask[k]) continue
      const [lng, lat] = cellCentre(grid, x, y)
      const t = worldCoverTile(lng, lat)
      let need = byFile.get(t.name)
      if (!need) {
        need = { name: t.name, cells: [], lngs: [], lats: [] }
        byFile.set(t.name, need)
      }
      need.cells.push(k)
      need.lngs.push(lng)
      need.lats.push(lat)
      out[k] = NO_DATA
    }
  }

  // Group the cells by source tile, per file, once its directories are known
  const jobs: Array<{ cog: Cog; level: number; tx: number; ty: number; cells: number[]; pix: number[] }> = []
  for (const need of byFile.values()) {
    const cog = await openOnce(need.name)
    if (!cog) continue
    const level = levelFor(grid.res, cog.levels.length)
    const l = cog.levels[level]
    const { lng0, lat0 } = worldCoverTile(need.lngs[0], need.lats[0])
    const byTile = new Map<number, { tx: number; ty: number; cells: number[]; pix: number[] }>()
    for (let i = 0; i < need.cells.length; i++) {
      const px = Math.min(l.width - 1, Math.max(0, Math.floor(((need.lngs[i] - lng0) / 3) * l.width)))
      const py = Math.min(l.height - 1, Math.max(0, Math.floor(((lat0 + 3 - need.lats[i]) / 3) * l.height)))
      const tx = Math.floor(px / l.tileWidth)
      const ty = Math.floor(py / l.tileHeight)
      const key = ty * 65536 + tx
      let j = byTile.get(key)
      if (!j) {
        j = { tx, ty, cells: [], pix: [] }
        byTile.set(key, j)
      }
      j.cells.push(need.cells[i])
      j.pix.push((py - ty * l.tileHeight) * l.tileWidth + (px - tx * l.tileWidth))
    }
    for (const j of byTile.values()) jobs.push({ cog, level, ...j })
  }
  if (jobs.length > limits.maxTiles)
    throw new Error(`corridor needs ${jobs.length} source tiles (max ${limits.maxTiles})`)

  let next = 0
  const worker = async () => {
    while (next < jobs.length) {
      const j = jobs[next++]
      const tile = await readCogTile(j.cog, j.level, j.tx, j.ty, fetchRange)
      if (!tile) continue
      for (let i = 0; i < j.cells.length; i++) out[j.cells[i]] = tile[j.pix[i]]
    }
  }
  await Promise.all(Array.from({ length: Math.min(limits.concurrency, jobs.length) }, worker))
  return out
}
