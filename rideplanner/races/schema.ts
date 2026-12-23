/**
 * The race page data schema.
 * One schema, two page types: `race` (our own line through the published towns) and `cols`
 * (the Tour: the cols named in the route announcement, with our listed sides).
 *
 * Honesty, enforced here and by src/lib/race-pages.test.ts:
 * - There is NO field for organiser figures (official distance, D+, gradients, sector stars).
 *   Every figure on a race page is ours, computed from our line. The test walks every data
 *   file and fails on any key that is not listed in RACE_DATA_KEYS below: adding a field
 *   means adding it there, in review.
 * - `organiser` is a name for the disclaimer only ("not affiliated with A.S.O."). It never
 *   goes into the JSON-LD (no `organizer`, `image`, `offers` or `performer`).
 * - Race names in text only. No logos, photos, jersey colours or "official".
 *
 * R2 (council/race-handoff) interface: R2's line builder fills `RaceLine` for a `race` page
 * from our GPX (races/lines/*.gpx) with the Check card's own libs, so the page equals the
 * card to the metre. The CTA URLs and counter names R2 answers are in races/links.ts.
 */

/** Slugs are the same in every language */
export const RACE_SLUGS = [
  'tour-de-france',
  'il-lombardia',
  'milano-sanremo',
  'ronde-van-vlaanderen',
  'paris-roubaix',
  'omloop-het-nieuwsblad',
] as const
export type RaceSlug = (typeof RACE_SLUGS)[number]

/**
 * The synthetic race fixture's slug. Never published, never in a production build (only with
 * RACE_PAGES_FIXTURES=1 or on the dev server), never counted by the backend
 */
export const SAMPLE_SLUG = 'sample-classic'
export type PageSlug = RaceSlug | typeof SAMPLE_SLUG

export type RaceLang = 'en' | 'fr' | 'es'

/** Countries with no listed sides yet: the climb row reads the country line */
export type NoSidesCountry = 'IT' | 'BE' | 'CH'

/** A start or finish town, from the organiser's published text; coordinates never needed here */
export interface RaceTown {
  /** As written in the h1 ("Bergamo", "Barcelona") */
  name: string
  /** JSON-LD Place locality */
  locality: string
  /** ISO 3166-1 alpha-2 */
  country: string
}

interface RacePageBase {
  slug: PageSlug
  year: number
  /** true: this edition answers /races/<slug>; false: the archive /races/<slug>/<year> */
  current: boolean
  /**
   * The per-page switch. false renders noindex, keeps the page out of the sitemap and the hub
   * and gives it no inbound link. A page is live only when this AND the global publish switch
   * (races/publish.ts) are on. An organiser objects -> false, pushed within 24 h
   */
  published: boolean
  /** YYYY-MM-DD: when this data file last changed (sitemap lastmod) */
  updated: string
  /** YYYY-MM-DD: the organiser's route announcement the towns and climbs come from (sourceLine) */
  announced: string
  /** YYYY-MM-DD, the race day (first stage for a stage race) */
  startDate: string
  /** YYYY-MM-DD, last stage (stage races only) */
  endDate?: string
  start: RaceTown
  finish: RaceTown
  /** Disclaimer only. Never in the JSON-LD */
  organiser: string
}

/** A listed side the side matcher found on our line (full foot-to-top, in direction) */
export interface ListedSide {
  /** The side's start town ("from {place}") */
  place: string
  lengthKm: number
  avgPct: number
  /** Steepest 500 m; null when the side is shorter than 500 m (no max is shown then) */
  steepest500Pct: number | null
}

export type ClimbSide =
  | { kind: 'listed'; side: ListedSide }
  /** In the side area, but our line doesn't climb a listed side */
  | { kind: 'notListed' }
  /** Outside the side area: "No listed sides in Italy yet" (no gradient at all) */
  | { kind: 'noSides'; country: NoSidesCountry }

/** A named climb whose summit our line passes, in km order */
export interface RaceClimb {
  /** km on our line at the summit */
  km: number
  /** As named in the organiser's text */
  name: string
  side: ClimbSide
  /** Léa checked this climb row on the line. Any false row keeps the page dark */
  verified: boolean
}

/**
 * Where the line comes from when it is the organiser's own route (absent: our routed line). The
 * page credits it with a link to `url` (the organiser's route page): "Route as published by the
 * organiser on Strava" / "Route: official GPX published by {organiser}". Our figures only
 */
export interface RaceSource {
  kind: 'organiser-strava' | 'official-gpx'
  url: string
}

/** One stretch of the final 20 km (src/lib/race-finale.ts final20Stretches): the palette cards */
export interface RaceStretch {
  kind: 'up' | 'down' | 'flat' | 'last3'
  /** Metres from the start: chained, the first at the window start, the last at the finish */
  fromM: number
  toM: number
  /** D+ / D− of the stretch on our line, m */
  gain: number
  loss: number
  /** Index into `climbs`: the summit an "up" stretch tops, or a "down" stretch leaves */
  climb?: number
  /** A published town the stretch passes ("Through {town}") */
  town?: string
}

/**
 * Whose line it is (council 23, a hard rule): 'organiser' only when the line is the organiser's
 * own route as published (the page has a `source`), 'ours' for our routed line or an organiser
 * file we changed (Il Lombardia: 85 gaps snapped by us, Léa review 4; it keeps its source
 * credit). Required, no default: the eyebrow reads it, and checkPages fails a missing value or
 * an 'organiser' line without a source
 */
export type RaceLineSource = 'organiser' | 'ours'

/** Our line, measured at build by the Check card's libs (R2's builder) */
export interface RaceLine {
  source: RaceLineSource
  /** Distance of our line, km */
  km: number
  /** D+ of our line (lib/elevation-gain.ts), m */
  gain: number
  /** D+ of the final 20 km of our line (gainBetween), m */
  final20Gain: number
  /** [km, ele m], at most 400 points, km ascending, last km = `km` */
  profile: [number, number][]
  /** [lon, lat], simplified, at most 400 points: the inline outline */
  outline: [number, number][]
  climbs: RaceClimb[]
  /**
   * The average gradient of each of the last 20 km, 20 km to go first, one decimal: the Check
   * card's nextKmGrad, the FIT "Final 20 km sectors" values (src/lib/race-finale.ts). Never
   * interpolated from `profile`
   */
  final20Grades: number[]
  /** The final 20 km cut at our line's summits and valley floors, in km order */
  final20Stretches: RaceStretch[]
}

export interface RaceLinePage extends RacePageBase {
  kind: 'race'
  /**
   * The next edition, when its route is not published yet: "The 2027 route is not published
   * yet. This is our line through the 2026 towns."
   */
  nextNotPublished?: number
  /** The organiser's own route, credited and linked; absent for our routed line */
  source?: RaceSource
  line: RaceLine
}

/** One col named in the Tour route announcement */
export interface RaceCol {
  /** As named in the announcement */
  name: string
  /** Stage numbers, ascending */
  stages: number[]
  /**
   * Our curated col (backend/src/cols/data/curated-cols.json), only when Léa confirmed the
   * mapping. null: "Not in our listed cols yet" (also for an ambiguous one)
   */
  colId: string | null
  /** A col outside the side area ("No listed sides in Switzerland yet") */
  noSides?: NoSidesCountry
  /**
   * Léa checked this row (name, stage, mapping) against the announcement text. Any false row
   * keeps the page dark, and publishing it fails the build
   */
  verified: boolean
}

export interface ColsPage extends RacePageBase {
  kind: 'cols'
  cols: RaceCol[]
}

export type RacePageData = RaceLinePage | ColsPage

/**
 * Every key a data file may hold. The honesty test fails on any other key (an organiser
 * figure has no place to go). Keep in step with the interfaces above.
 */
export const RACE_DATA_KEYS = new Set([
  // RacePageBase
  'slug', 'year', 'current', 'published', 'updated', 'announced', 'startDate', 'endDate', 'start', 'finish', 'organiser', 'kind',
  // RaceTown
  'name', 'locality', 'country',
  // RaceLinePage + RaceLine
  'nextNotPublished', 'line', 'km', 'gain', 'final20Gain', 'profile', 'outline', 'climbs',
  // RaceClimb + ClimbSide + ListedSide
  'side', 'place', 'lengthKm', 'avgPct', 'steepest500Pct',
  // ColsPage + RaceCol
  'cols', 'stages', 'colId', 'noSides', 'verified',
  // RaceSource (and RaceLine.source)
  'source', 'url',
  // The finale (RD1): RaceLine + RaceStretch
  'final20Grades', 'final20Stretches', 'fromM', 'toM', 'loss', 'climb', 'town',
])

/** The curated col data the cols page reads (the backend's committed JSON files) */
export interface CuratedColRecord {
  id: string
  name: string
  country: string
  /** OSM ele of the summit; null: no altitude shown (only our curated record counts) */
  ele: number | null
}

export interface CuratedSideRecord {
  id: string
  startName: string
  lengthKm: number
  avgPct: number
  steepest500Pct: number
}

export interface CuratedData {
  cols: CuratedColRecord[]
  /** colId -> its measured sides */
  sides: Record<string, CuratedSideRecord[]>
}

/** Keys of a data object (at any depth) the schema doesn't know: an organiser figure, a typo */
export function unknownDataKeys(value: unknown, path = ''): string[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => unknownDataKeys(v, `${path}[${i}]`))
  if (value && typeof value === 'object')
    return Object.entries(value).flatMap(([k, v]) => [
      ...(RACE_DATA_KEYS.has(k) ? [] : [`${path}.${k}`]),
      ...unknownDataKeys(v, `${path}.${k}`),
    ])
  return []
}
