/**
 * Public contract of /v1/cols (the frontend's col layer and col sheet code against it).
 * Add fields, never rename or remove them.
 */

/** A col on the map or in search results */
export interface ColSummary {
  /** Curated cols: a stable slug ("galibier"). OSM cols: "osm-<type><id>" ("osm-node123") */
  id: string
  name: string
  /** Summit elevation in metres (OSM ele tag), null when unknown */
  ele: number | null
  lat: number
  lon: number
  /** A curated col with at least one measured versant */
  hasVersants: boolean
  /**
   * ISO 3166-1 alpha-2 ("FR", "ES"). OSM cols get it from the extract they lie in; absent
   * when unknown (a col in the few km where two extracts overlap, or before the next import)
   */
  country?: string
}

/** One way up a col, measured on our own route + elevation data */
export interface Versant {
  id: string
  /** "From Valloire" */
  label: string
  startName: string
  /** Foot of the climb (after trimming the flat approach) */
  start: { lat: number; lon: number }
  /**
   * Road ref the side climbs from its foot ("D 902", "CV-715"), from OpenStreetMap. Absent
   * when OSM has no ref there: the start town is then all we say
   */
  startRoad?: string
  lengthKm: number
  /** Net elevation gain, foot to summit */
  gainM: number
  /** Average gradient, 0.1 precision */
  avgPct: number
  /** Steepest 500 m. There is deliberately no shorter max: DEM noise makes it unreliable */
  steepest500Pct: number
  /** [distKm, eleM], at most 200 points */
  profile: [number, number][]
  /** [lon, lat], simplified, at most 300 points */
  geometry: [number, number][]
  /**
   * The side ends where the road tops out, below the summit the col's name suggests
   * (the Teide at the TF-21's 2,367 m). The last profile point is that height. Absent
   * when the side ends at the col or summit itself
   */
  endsAtRoadSummit?: boolean
}

export interface ColDetail extends ColSummary {
  versants: Versant[]
}

export const COLS_BBOX_LIMIT = 300
export const COLS_SEARCH_LIMIT = 10

/**
 * GET /v1/cols/demand: anonymous daily counters summed over the window. Any count under 3
 * reads "<3" (a single rider's habits never show as an exact number)
 */
export type DemandCount = number | '<3'

export interface ColDemandRow {
  id: string
  name: string
  country: string | null
  ele: number | null
  hasVersants: boolean
  /** Sheet opens over the window (the app asks once per col per visit) */
  opens: DemandCount
}

export interface SearchMissRow {
  /** Normalised: lowercase, accents off */
  query: string
  count: DemandCount
}

export interface ColDemandReport {
  days: number
  /** The filter used: false = cols without measured sides, null = all */
  mapped: boolean | null
  cols: ColDemandRow[]
  searchMisses: SearchMissRow[]
}
