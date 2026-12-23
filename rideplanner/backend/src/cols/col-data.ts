import * as fs from 'fs'
import * as path from 'path'
import { haversineDistance } from '../shared/geo/geo.utils'
import { ColDetail, ColSummary, Versant } from './col.types'

/**
 * Curated cols: hand-picked famous climbs (data/curated-cols.json) with versants measured
 * offline by scripts/build-versants.mjs (data/curated-versants.json). Both files are
 * committed and served from memory: ~60 cols, no table, nothing for synchronize to touch.
 */
export interface CuratedCol {
  id: string
  name: string
  country: string
  ele: number | null
  lat: number
  lon: number
  /** The col's OSM elements in osm_pois id format ("node-123"), for the merge */
  osmIds: string[]
  versants: Versant[]
}

interface CuratedColsFile {
  cols: Array<{
    id: string
    name: string
    country: string
    ele: number | null
    lat: number
    lon: number
    osm?: string[]
  }>
}

interface CuratedVersantsFile {
  versants: Record<string, Versant[]>
}

export const DATA_DIR = path.join(__dirname, 'data')

/** "node/123" (OSM) -> "node-123" (osm_pois id) */
const osmRefToRowId = (ref: string) => ref.replace('/', '-')

export function loadCuratedCols(dir = DATA_DIR): CuratedCol[] {
  const cols = (JSON.parse(fs.readFileSync(path.join(dir, 'curated-cols.json'), 'utf8')) as CuratedColsFile).cols
  const measured = (JSON.parse(fs.readFileSync(path.join(dir, 'curated-versants.json'), 'utf8')) as CuratedVersantsFile)
    .versants
  return cols.map((col) => {
    const versants = measured[col.id] ?? []
    // No OSM ele (Alpe d'Huez is a resort, not a pass): the top of our measured profile
    const tops = versants.map((v) => v.profile[v.profile.length - 1]?.[1]).filter((e) => Number.isFinite(e))
    const ele = col.ele ?? (tops.length ? Math.round(Math.max(...tops)) : null)
    return {
      id: col.id,
      name: col.name,
      country: col.country,
      ele,
      lat: col.lat,
      lon: col.lon,
      osmIds: (col.osm ?? []).map(osmRefToRowId),
      versants,
    }
  })
}

export function curatedSummary(col: CuratedCol): ColSummary {
  return {
    id: col.id,
    name: col.name,
    ele: col.ele,
    lat: col.lat,
    lon: col.lon,
    hasVersants: col.versants.length > 0,
    country: col.country,
  }
}

export function curatedDetail(col: CuratedCol): ColDetail {
  return { ...curatedSummary(col), versants: col.versants }
}

/** A mountain pass or named saddle row of osm_pois */
export interface OsmColRow {
  id: string // "node-123"
  name: string
  ele: string | null // raw OSM ele tag
  lat: number | string
  lon: number | string
  /** ISO code set by the import from the extract's boundary (tags.country), if any */
  country?: string | null
}

const OSM_ROW_ID = /^(node|way|relation)-(\d{1,19})$/
const OSM_COL_ID = /^osm-(node|way|relation)(\d{1,19})$/

/** "node-123" -> "osm-node123" */
export function osmColId(rowId: string): string | null {
  const m = OSM_ROW_ID.exec(rowId)
  return m ? `osm-${m[1]}${m[2]}` : null
}

/** "osm-node123" -> "node-123" */
export function osmRowId(colId: string): string | null {
  const m = OSM_COL_ID.exec(colId)
  return m ? `${m[1]}-${m[2]}` : null
}

/** OSM ele values are free text: "2642", "2642 m", "2 642", "2642.5", "2642;2640" */
export function parseEle(raw: string | null | undefined): number | null {
  if (raw == null) return null
  const m = /^\s*(-?\d{1,4}(?:[ ,]\d{3})?(?:\.\d+)?)\s*(m|metres|meters)?\s*(;.*)?$/i.exec(String(raw))
  if (!m) return null
  const value = Number(m[1].replace(/[ ,](?=\d{3}\b)/, ''))
  return Number.isFinite(value) && value > -500 && value < 9000 ? Math.round(value) : null
}

export function osmSummary(row: OsmColRow): ColSummary | null {
  const id = osmColId(row.id)
  const lat = Number(row.lat)
  const lon = Number(row.lon)
  const name = row.name?.trim()
  if (!id || !name || !Number.isFinite(lat) || !Number.isFinite(lon)) return null
  const summary: ColSummary = { id, name, ele: parseEle(row.ele), lat, lon, hasVersants: false }
  if (row.country && /^[A-Z]{2}$/.test(row.country)) summary.country = row.country
  return summary
}

/** Lowercase, accents off, punctuation to single spaces: "Col de l'Iseran" -> "col de l iseran" */
export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Generic words of col names in French, Spanish, Catalan, Occitan, Basque and English */
const GENERIC = new Set(
  'col coll colle collado puerto port porte portillo alto pas pass passo cime cima sommet summit mont monte de du des la le les l d del dels els el lo los las sa ses es et y i the of'.split(
    ' ',
  ),
)

function distinctiveWords(name: string): string[] {
  return normalizeName(name)
    .split(' ')
    .filter((w) => w.length >= 3 && !GENERIC.has(w))
}

/** Two names share a distinctive word: "Col du Galibier" ~ "Galibier" */
export function namesMatch(a: string, b: string): boolean {
  const words = new Set(distinctiveWords(a))
  return distinctiveWords(b).some((w) => words.has(w))
}

/** Same point whatever the name (the saddle node next to the pass node) */
export const MERGE_ANY_NAME_M = 200
/** Same name nearby (the pass node vs the resort or road-top point we curated) */
export const MERGE_SAME_NAME_M = 1500

/** The curated col an OSM row stands for, if any */
export function matchCurated(row: ColSummary & { rowId?: string }, curated: CuratedCol[]): CuratedCol | null {
  const rowId = row.rowId ?? osmRowId(row.id)
  for (const col of curated) {
    if (rowId && col.osmIds.includes(rowId)) return col
  }
  for (const col of curated) {
    const d = haversineDistance([row.lon, row.lat], [col.lon, col.lat])
    if (d <= MERGE_ANY_NAME_M || (d <= MERGE_SAME_NAME_M && namesMatch(row.name, col.name))) return col
  }
  return null
}

/**
 * OSM rows with their curated twins swapped in, each col once. Curated cols come first,
 * then the OSM order (the SQL sorts by elevation), cut at `limit`
 */
export function mergeCols(
  rows: ColSummary[],
  curated: CuratedCol[],
  alsoCurated: CuratedCol[],
  limit: number,
): ColSummary[] {
  const curatedOut = new Map<string, ColSummary>()
  for (const col of alsoCurated) curatedOut.set(col.id, curatedSummary(col))
  const osmOut = new Map<string, ColSummary>()
  const byName = new Map<string, ColSummary[]>()
  for (const row of rows) {
    const twin = matchCurated(row, curated)
    if (twin) {
      curatedOut.set(twin.id, curatedSummary(twin))
      continue
    }
    if (osmOut.has(row.id)) continue
    // OSM often has the same col twice (a pass node on the road, a saddle node beside
    // it): keep the first (the SQL order puts road cols and the highest first)
    const key = normalizeName(row.name)
    const same = byName.get(key) ?? []
    if (same.some((kept) => haversineDistance([kept.lon, kept.lat], [row.lon, row.lat]) <= MERGE_SAME_NAME_M)) continue
    same.push(row)
    byName.set(key, same)
    osmOut.set(row.id, row)
  }
  return [...curatedOut.values(), ...osmOut.values()].slice(0, limit)
}

const ACCENTS: Record<string, string> = {
  a: 'aàáâãäåAÀÁÂÃÄÅ',
  e: 'eèéêëEÈÉÊË',
  i: 'iìíîïIÌÍÎÏ',
  o: 'oòóôõöOÒÓÔÕÖ',
  u: 'uùúûüUÙÚÛÜ',
  c: 'cçCÇ',
  n: 'nñNÑ',
  y: 'yýÿYÝŸ',
}

/**
 * An accent- and case-blind regex for the typed text, valid in both Postgres (~*) and JS:
 * "telegraphe" matches "Télégraphe", "alpe d huez" matches "Alpe d'Huez". Built here so it
 * needs neither the unaccent nor the pg_trgm extension
 */
export function accentPattern(query: string): string {
  const q = normalizeName(query)
  let out = ''
  for (const ch of q) {
    if (ch === ' ') out += "[ '’.-]+"
    else if (ACCENTS[ch]) out += `[${ACCENTS[ch]}]`
    else if (/[a-z]/.test(ch)) out += `[${ch}${ch.toUpperCase()}]`
    else out += ch // digits
  }
  return out
}

/** Curated cols whose name contains the typed text (accent-blind) */
export function searchCurated(curated: CuratedCol[], query: string): CuratedCol[] {
  const q = normalizeName(query)
  if (!q) return []
  return curated.filter((col) => normalizeName(col.name).includes(q))
}

export function inBbox(p: { lat: number; lon: number }, bbox: Bbox): boolean {
  return p.lon >= bbox.minLon && p.lon <= bbox.maxLon && p.lat >= bbox.minLat && p.lat <= bbox.maxLat
}

export interface Bbox {
  minLon: number
  minLat: number
  maxLon: number
  maxLat: number
}
