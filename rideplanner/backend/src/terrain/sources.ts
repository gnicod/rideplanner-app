import { openCog, type Cog, type RangeFetcher } from '../landcover/cog-reader'
import { BlockCache, sampleCog } from './raster-sampler'
import { tileBounds, tileBounds3857, TILE_PX } from './terrain-tile'

/**
 * The terrain sources behind /terrain tiles, finest first. Each fills the pixels it has data
 * for and leaves the others NaN for the next one:
 * - France: IGN RGE ALTI® 1-5 m (Géoplateforme WMS-R, 32-bit float), Licence Ouverte Etalab 2.0
 * - Switzerland: swisstopo swissALTI3D 2 m (COG tiles on data.geo.admin.ch), free geodata (OGD)
 * - Spain: IGN España MDT05 5 m (IDEE WCS, whole metres), CC BY 4.0 scne.es
 * - South Tyrol: the province's DTM 2.5 m (its GeoServer WCS, float, reprojected to WGS84), CC0
 * - Italy: TINITALY 1.1 10 m (INGV, CC BY 4.0), the single ZSTD COG mosaic on Zenodo read by
 *   range (record 23076423, UTM 32N), so nothing is hosted
 * - Everywhere: Copernicus DEM GLO-30 30 m (COGs on AWS Open Data), free with attribution
 */

export interface Http {
  /** GET a URL: the body, or null on 404 / 403 (no data there) */
  get(url: string): Promise<Buffer | null>
  range: RangeFetcher
}

export interface TileJob {
  z: number
  x: number
  y: number
  lng: Float64Array
  lat: Float64Array
  /** Heights, NaN where nothing has filled them yet */
  out: Float32Array
}

export const SOURCE_CREDITS = {
  'IGN-FR': 'IGN – RGE ALTI® (Licence Ouverte Etalab 2.0)',
  swisstopo: '© swisstopo – swissALTI3D',
  'IGN-ES': 'MDT05 CC BY 4.0 scne.es (© Instituto Geográfico Nacional)',
  BZ: 'DTM 2.5 m © Provincia autonoma di Bolzano – Alto Adige (CC0)',
  TINITALY: 'TINITALY/1.1 © INGV, Tarquini et al. 2023 (CC BY 4.0)',
  GLO30:
    'Copernicus DEM GLO-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA',
} as const

export type SourceId = keyof typeof SOURCE_CREDITS

/** Pixel centres sit half a pixel in from the tie point, unless it is already a centre */
const half = (cog: Cog) => (cog.pixelIsPoint ? 0 : 0.5)

const missing = (out: Float32Array) => {
  for (let i = 0; i < out.length; i++) if (Number.isNaN(out[i])) return true
  return false
}

/** Copies a sampled grid into the NaN pixels of the job; true when it filled any */
function fillFrom(job: TileJob, vals: Float32Array): boolean {
  let any = false
  for (let i = 0; i < job.out.length; i++) {
    if (Number.isNaN(job.out[i]) && Number.isFinite(vals[i])) {
      job.out[i] = vals[i]
      any = true
    }
  }
  return any
}

// ---------------------------------------------------------------------------------------------
// France: one WMS GetMap per tile, in Web Mercator, so the pixels line up exactly

export const IGN_FR_WMS = 'https://data.geopf.fr/wms-r'

export function ignFranceUrl(z: number, x: number, y: number, base = IGN_FR_WMS): string {
  const b = tileBounds3857(z, x, y)
  const q = new URLSearchParams({
    SERVICE: 'WMS',
    VERSION: '1.3.0',
    REQUEST: 'GetMap',
    LAYERS: 'ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES',
    STYLES: '',
    CRS: 'EPSG:3857',
    BBOX: b.join(','),
    WIDTH: String(TILE_PX),
    HEIGHT: String(TILE_PX),
    FORMAT: 'image/x-bil;bits=32',
  })
  return `${base}?${q.toString()}`
}

export async function fillIgnFrance(job: TileJob, http: Http): Promise<boolean> {
  const body = await http.get(ignFranceUrl(job.z, job.x, job.y))
  if (!body || body.length !== TILE_PX * TILE_PX * 4) return false
  const vals = new Float32Array(TILE_PX * TILE_PX)
  for (let i = 0; i < vals.length; i++) {
    const v = body.readFloatLE(i * 4)
    // No data is written as -99999 (or similar)
    vals[i] = v > -1000 && v < 9000 ? v : NaN
  }
  return fillFrom(job, vals)
}

// ---------------------------------------------------------------------------------------------
// Switzerland: swissALTI3D 1 km COG tiles in LV95 (EPSG:2056)

/** WGS84 → LV95 (swisstopo's approximate formulas, about 1 m) */
export function toLv95(lng: number, lat: number): [number, number] {
  const p = (lat * 3600 - 169028.66) / 10000
  const l = (lng * 3600 - 26782.5) / 10000
  const e = 2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p * p - 44.54 * l * l * l
  const n = 1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p * p * p
  return [e, n]
}

export const SWISSTOPO_STAC = 'https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swissalti3d/items'
export const SWISSTOPO_DATA = 'https://data.geo.admin.ch/ch.swisstopo.swissalti3d/'

/** The newest swissALTI3D item per 1 km tile ("2597-1194" → "swissalti3d_2025_2597-1194") from a STAC answer */
export function newestSwissItems(json: unknown): Map<string, string> {
  const out = new Map<string, string>()
  const feats = (json as { features?: Array<{ id?: string }> })?.features ?? []
  for (const f of feats) {
    const m = /^swissalti3d_(\d{4})_(\d{4}-\d{4})$/.exec(f.id ?? '')
    if (!m) continue
    const prev = out.get(m[2])
    if (!prev || prev < f.id!) out.set(m[2], f.id!)
  }
  return out
}

export function swissTileUrl(itemId: string): string {
  return `${SWISSTOPO_DATA}${itemId}/${itemId}_2_2056_5728.tif`
}

export async function fillSwisstopo(job: TileJob, http: Http, cogs: CogCache, blocks: BlockCache): Promise<boolean> {
  const [w, s, e, n] = tileBounds(job.z, job.x, job.y)
  const stac = await http.get(`${SWISSTOPO_STAC}?bbox=${w},${s},${e},${n}&limit=100`)
  if (!stac) return false
  const items = newestSwissItems(JSON.parse(stac.toString('utf8')))
  if (!items.size) return false
  // Group the tile's pixels by km tile
  const byKm = new Map<string, number[]>()
  const en = new Float64Array(job.out.length * 2)
  for (let i = 0; i < job.out.length; i++) {
    if (!Number.isNaN(job.out[i])) continue
    const [E, N] = toLv95(job.lng[i], job.lat[i])
    en[i * 2] = E
    en[i * 2 + 1] = N
    const key = `${Math.floor(E / 1000)}-${Math.floor(N / 1000)}`
    if (!items.has(key)) continue
    let list = byKm.get(key)
    if (!list) byKm.set(key, (list = []))
    list.push(i)
  }
  let any = false
  for (const [key, idx] of byKm) {
    const cog = await cogs.get(swissTileUrl(items.get(key)!), http.range)
    if (!cog?.origin || !cog.pixelSize) continue
    const fx = new Float64Array(idx.length)
    const fy = new Float64Array(idx.length)
    idx.forEach((i, k) => {
      // Pixel-area georeferencing: centres at +0.5
      fx[k] = (en[i * 2] - cog.origin![0]) / cog.pixelSize![0] - half(cog)
      fy[k] = (cog.origin![1] - en[i * 2 + 1]) / cog.pixelSize![1] - half(cog)
    })
    const vals = await sampleCog(cog, fx, fy, http.range, blocks)
    idx.forEach((i, k) => {
      if (Number.isFinite(vals[k])) {
        job.out[i] = vals[k]
        any = true
      }
    })
  }
  return any
}

// ---------------------------------------------------------------------------------------------
// Spain: IDEE WCS 2.0 GetCoverage of MDT05 (ETRS89 geographic) over the tile, a 16-bit TIFF

export const IGN_ES_WCS = 'https://servicios.idee.es/wcs-inspire/mdt'

export function ignSpainUrl(bounds: [number, number, number, number], base = IGN_ES_WCS): string {
  const [w, s, e, n] = bounds
  // A pixel of margin so the edge pixels interpolate
  const m = 0.0001
  return `${base}?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=Elevacion4258_5&SUBSET=Lat(${(s - m).toFixed(6)},${(n + m).toFixed(6)})&SUBSET=Long(${(w - m).toFixed(6)},${(e + m).toFixed(6)})&FORMAT=image/tiff`
}

/** A range fetcher over a buffer in memory */
export const memoryRange =
  (buf: Buffer): RangeFetcher =>
  (_url, start, end) =>
    Promise.resolve(buf.subarray(start, Math.min(end, buf.length)))

export async function fillIgnSpain(job: TileJob, http: Http): Promise<boolean> {
  const url = ignSpainUrl(tileBounds(job.z, job.x, job.y))
  const tif = await http.get(url)
  if (!tif || tif.length < 16 || tif.toString('latin1', 0, 2) !== 'II') return false
  const range = memoryRange(tif)
  const cog = await openCog(url, range)
  if (!cog?.origin || !cog.pixelSize) return false
  const fx = new Float64Array(job.out.length)
  const fy = new Float64Array(job.out.length)
  for (let i = 0; i < job.out.length; i++) {
    fx[i] = Number.isNaN(job.out[i]) ? (job.lng[i] - cog.origin[0]) / cog.pixelSize[0] - half(cog) : NaN
    fy[i] = Number.isNaN(job.out[i]) ? (cog.origin[1] - job.lat[i]) / cog.pixelSize[1] - half(cog) : NaN
  }
  // A one-off file: its blocks go through a private cache
  const vals = await sampleCog(cog, fx, fy, range, new BlockCache(64))
  return fillFrom(job, vals)
}

// ---------------------------------------------------------------------------------------------
// South Tyrol: the provincial DTM 2.5 m through its WCS, asked in WGS84 over the tile

export const BZ_WCS = 'https://geoservices9.civis.bz.it/geoserver/ows'

export function southTyrolUrl(bounds: [number, number, number, number], base = BZ_WCS): string {
  const [w, s, e, n] = bounds
  const m = 0.0001
  const crs = 'http://www.opengis.net/def/crs/EPSG/0/4326'
  return `${base}?service=WCS&version=2.0.1&request=GetCoverage&coverageId=p_bz-Elevation__DigitalTerrainModel-2.5m&subset=Long(${(w - m).toFixed(6)},${(e + m).toFixed(6)})&subset=Lat(${(s - m).toFixed(6)},${(n + m).toFixed(6)})&subsettingCrs=${crs}&outputCrs=${crs}&format=image/tiff`
}

export async function fillSouthTyrol(job: TileJob, http: Http): Promise<boolean> {
  const url = southTyrolUrl(tileBounds(job.z, job.x, job.y))
  const tif = await http.get(url)
  if (!tif || tif.length < 16 || (tif.toString('latin1', 0, 2) !== 'II' && tif.toString('latin1', 0, 2) !== 'MM'))
    return false
  const range = memoryRange(tif)
  const cog = await openCog(url, range)
  if (!cog?.origin || !cog.pixelSize) return false
  const fx = new Float64Array(job.out.length)
  const fy = new Float64Array(job.out.length)
  for (let i = 0; i < job.out.length; i++) {
    fx[i] = Number.isNaN(job.out[i]) ? (job.lng[i] - cog.origin[0]) / cog.pixelSize[0] - half(cog) : NaN
    fy[i] = Number.isNaN(job.out[i]) ? (cog.origin[1] - job.lat[i]) / cog.pixelSize[1] - half(cog) : NaN
  }
  return fillFrom(job, await sampleCog(cog, fx, fy, range, new BlockCache(64)))
}

// ---------------------------------------------------------------------------------------------
// Italy: TINITALY 1.1, one 13 GB ZSTD COG in UTM 32N (EPSG:32632), read by range

export const TINITALY_URL = 'https://zenodo.org/api/records/23076423/files/tinitaly.tiff/content'

/** WGS84 → UTM (northern hemisphere) easting/northing, metres (Snyder's series, < 1 mm in the zone) */
export function toUtm(lng: number, lat: number, zone: number): [number, number] {
  const a = 6378137
  const f = 1 / 298.257223563
  const e2 = f * (2 - f)
  const ep2 = e2 / (1 - e2)
  const k0 = 0.9996
  const rad = Math.PI / 180
  const phi = lat * rad
  const lam0 = (zone * 6 - 183) * rad
  const sin = Math.sin(phi)
  const cos = Math.cos(phi)
  const tan = Math.tan(phi)
  const n = a / Math.sqrt(1 - e2 * sin * sin)
  const t = tan * tan
  const c = ep2 * cos * cos
  const A = cos * (lng * rad - lam0)
  const e4 = e2 * e2
  const e6 = e4 * e2
  const m =
    a *
    ((1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi -
      ((3 * e2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi) -
      ((35 * e6) / 3072) * Math.sin(6 * phi))
  const east =
    k0 * n * (A + ((1 - t + c) * A ** 3) / 6 + ((5 - 18 * t + t * t + 72 * c - 58 * ep2) * A ** 5) / 120) + 500000
  const north =
    k0 *
    (m +
      n *
        tan *
        (A ** 2 / 2 +
          ((5 - t + 9 * c + 4 * c * c) * A ** 4) / 24 +
          ((61 - 58 * t + t * t + 600 * c - 330 * ep2) * A ** 6) / 720))
  return [east, north]
}

export async function fillTinitaly(job: TileJob, http: Http, cogs: CogCache, blocks: BlockCache): Promise<boolean> {
  const cog = await cogs.get(TINITALY_URL, http.range)
  if (!cog?.origin || !cog.pixelSize) return false
  const fx = new Float64Array(job.out.length)
  const fy = new Float64Array(job.out.length)
  for (let i = 0; i < job.out.length; i++) {
    if (!Number.isNaN(job.out[i])) {
      fx[i] = NaN
      fy[i] = NaN
      continue
    }
    const [e, n] = toUtm(job.lng[i], job.lat[i], 32)
    fx[i] = (e - cog.origin[0]) / cog.pixelSize[0] - half(cog)
    fy[i] = (cog.origin[1] - n) / cog.pixelSize[1] - half(cog)
  }
  return fillFrom(job, await sampleCog(cog, fx, fy, http.range, blocks))
}

// ---------------------------------------------------------------------------------------------
// Everywhere: Copernicus GLO-30 1° COGs

export const GLO30_BASE = 'https://copernicus-dem-30m.s3.amazonaws.com/'

export function glo30Url(lng: number, lat: number, base = GLO30_BASE): string {
  const la = Math.floor(lat)
  const lo = Math.floor(lng)
  const ns = `${la < 0 ? 'S' : 'N'}${String(Math.abs(la)).padStart(2, '0')}`
  const ew = `${lo < 0 ? 'W' : 'E'}${String(Math.abs(lo)).padStart(3, '0')}`
  const name = `Copernicus_DSM_COG_10_${ns}_00_${ew}_00_DEM`
  return `${base}${name}/${name}.tif`
}

export async function fillGlo30(job: TileJob, http: Http, cogs: CogCache, blocks: BlockCache): Promise<boolean> {
  const byFile = new Map<string, number[]>()
  for (let i = 0; i < job.out.length; i++) {
    if (!Number.isNaN(job.out[i])) continue
    const u = glo30Url(job.lng[i], job.lat[i])
    let list = byFile.get(u)
    if (!list) byFile.set(u, (list = []))
    list.push(i)
  }
  let any = false
  for (const [url, idx] of byFile) {
    const cog = await cogs.get(url, http.range)
    if (!cog?.origin || !cog.pixelSize) continue
    const fx = new Float64Array(idx.length)
    const fy = new Float64Array(idx.length)
    idx.forEach((i, k) => {
      fx[k] = (job.lng[i] - cog.origin![0]) / cog.pixelSize![0] - half(cog)
      fy[k] = (cog.origin![1] - job.lat[i]) / cog.pixelSize![1] - half(cog)
    })
    const vals = await sampleCog(cog, fx, fy, http.range, blocks)
    idx.forEach((i, k) => {
      if (Number.isFinite(vals[k])) {
        job.out[i] = vals[k]
        any = true
      }
    })
  }
  return any
}

/** Opened COG directories by URL (small), so each file's header is read once */
export class CogCache {
  private readonly map = new Map<string, Promise<Cog | null>>()
  constructor(private readonly max = 64) {}

  get(url: string, range: RangeFetcher): Promise<Cog | null> {
    let p = this.map.get(url)
    if (!p) {
      p = openCog(url, range).catch(() => null)
      this.map.set(url, p)
      while (this.map.size > this.max) this.map.delete(this.map.keys().next().value as string)
    }
    return p
  }
}

export { missing as hasMissing }
