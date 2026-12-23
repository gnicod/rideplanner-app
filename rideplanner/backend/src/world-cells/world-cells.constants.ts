/**
 * World v2 baked cells (job J15). The NestJS side only enqueues, reports and serves; a separate
 * worker process (rideplanner/tools/world-v2-bake/worker.ts, Deployment world-bake) does the
 * baking. The two sides meet in three places, written down here and mirrored in worker.ts:
 *
 * 1. The Bull queue WORLD_BAKE_QUEUE (prefix `bull`), one job per corridor, job id = corridor key.
 * 2. The disk layout: `<WORLD_CELLS_DIR>/v<BLOB_VERSION>/<z>/<x>/<y>.bin.gz` (gzip at rest).
 * 3. The Redis index: `world-cells:idx:v<V>:<z>/<x>/<y>` = JSON { file, bakedAt, bytes }, 30-day TTL,
 *    written by the worker AFTER the file; `world-cells:bake-ms` is a list the worker pushes the
 *    milliseconds of every baked cell to and the API drains into the Prometheus histogram.
 */

/** Mirror of BLOB_VERSION in @terrae/engine/src/v2/cell-blob.ts (the backend image cannot see src/) */
export const BLOB_VERSION = 4

export const WORLD_BAKE_QUEUE = 'world-bake'
export const WORLD_BAKE_JOB = 'bake'

export const WORLD_CELLS_REDIS = 'WORLD_CELLS_REDIS'

export const INDEX_TTL_S = 30 * 24 * 3600
export const BAKE_MS_LIST = 'world-cells:bake-ms'

/** z14 slippy tiles, one OpenFreeMap vector tile each */
export const CELL_ZOOM = 14
/**
 * The cells baked around every route cell: 3 is the whole streamed z14 ring (R0 3x3 plus R1 out to 7x7). J16 measured radius 1
 * (R0 only): the live R1 neighbours of a baked R0 cell solve their own junctions, and Tibidabo / Annecy / Nice read 2 to 8 bad
 * junctions (class T) and a 3 to 6 cm seam; radius 3 reads junctionBad 0 and seamMax 0.00 on all three. Bake cost: a 50 km route
 * is about 200 to 300 cells (7 x 7 around a sample every 250 m, shared), 0.5 to 1.5 s a cell warm: 3 to 8 minutes, about 200 kB
 * gzip a cell (40 to 60 MB) on disk. The cap MAX_CORRIDOR_CELLS stays above a 150 km route
 */
export const CORRIDOR_RADIUS = 3
export const SAMPLE_M = 250

export const MAX_TRACK_POINTS = 2000
export const MAX_TRACK_KM = 200
export const MAX_CORRIDOR_CELLS = 1200

export const indexKey = (z: number, x: number, y: number, v = BLOB_VERSION) => `world-cells:idx:v${v}:${z}/${x}/${y}`
/** Relative to the cache dir */
export const cellFile = (z: number, x: number, y: number, v = BLOB_VERSION) => `v${v}/${z}/${x}/${y}.bin.gz`

export interface CellIndexEntry {
  file: string
  bakedAt: number
  bytes: number
}

export interface BakeJobData {
  key: string
  version: number
  /** [lng, lat, ele] thinned to at most MAX_TRACK_POINTS */
  track: Array<[number, number, number]>
  /** The corridor in route order (what the worker solves) */
  cells: Array<{ z: number; x: number; y: number }>
  radius: number
}

/** What the worker reports through job.progress() */
export interface BakeProgress {
  done?: number
  total?: number
  msPerCell?: number
  errors?: string[]
}
