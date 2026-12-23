// Photon (photon.komoot.io), the OpenStreetMap geocoder behind "Where do you start?" and
// the waypoint place names. Its public API is fair-use only and a browser can't send an
// identifying User-Agent, so every call here is cheap by design: results are cached (search
// per query and language, reverse per ~10 m cell, kept on the device), requests are spaced
// at least a second apart, and a newer search aborts the one in flight

const BASE = 'https://photon.komoot.io'
/** Minimum spacing between two requests to Photon, all kinds together */
const MIN_INTERVAL_MS = 1100
const SEARCH_LIMIT = 6
// v2: names cached before businesses were dropped ("Swing Folie's, Annecy") are not reused
const REVERSE_CACHE_KEY = 'rideplanner:placeNames:v2'
const REVERSE_CACHE_MAX = 300
const SEARCH_CACHE_MAX = 60

export interface PhotonFeature {
  type: 'Feature'
  geometry: { type: 'Point'; coordinates: [number, number] }
  properties: {
    name?: string
    street?: string
    housenumber?: string
    city?: string
    district?: string
    locality?: string
    county?: string
    state?: string
    country?: string
    osm_key?: string
    osm_value?: string
    type?: string
    /** [minLon, maxLat, maxLon, minLat] */
    extent?: [number, number, number, number]
  }
}

/** Photon translates names for these; other languages get the local names */
const PHOTON_LANGS = ['en', 'fr', 'de', 'it']

export function photonLang(language: string): string | null {
  const code = language.slice(0, 2).toLowerCase()
  return PHOTON_LANGS.includes(code) ? code : null
}

// ── Throttle: one request per MIN_INTERVAL_MS, in order ──────────────────────
let nextSlot = 0
function waitForSlot(signal?: AbortSignal): Promise<void> {
  const now = Date.now()
  const at = Math.max(now, nextSlot)
  nextSlot = at + MIN_INTERVAL_MS
  const delay = at - now
  if (delay === 0) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(resolve, delay)
    signal?.addEventListener('abort', () => {
      window.clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    }, { once: true })
  })
}

// ── Search ───────────────────────────────────────────────────────────────────
const searchCache = new Map<string, PhotonFeature[]>()

export async function searchPlaces(
  query: string,
  language: string,
  bias: { lng: number; lat: number } | null,
  signal?: AbortSignal,
): Promise<PhotonFeature[]> {
  const q = query.trim()
  const lang = photonLang(language)
  const key = `${lang ?? '-'}|${q.toLowerCase()}`
  const cached = searchCache.get(key)
  if (cached) return cached

  await waitForSlot(signal)
  const params = new URLSearchParams({ q, limit: String(SEARCH_LIMIT) })
  if (lang) params.set('lang', lang)
  // Rounded bias: nearby places first, and a cache-friendly URL
  if (bias) {
    params.set('lon', bias.lng.toFixed(2))
    params.set('lat', bias.lat.toFixed(2))
  }
  const res = await fetch(`${BASE}/api/?${params}`, { signal })
  if (!res.ok) throw new Error(`Photon ${res.status}`)
  const data = await res.json() as { features?: PhotonFeature[] }
  const features = data.features ?? []
  searchCache.set(key, features)
  if (searchCache.size > SEARCH_CACHE_MAX) searchCache.delete(searchCache.keys().next().value as string)
  return features
}

/** "Annecy, Haute-Savoie, France" */
export function featureLabel(f: PhotonFeature): string {
  const p = f.properties
  const parts: string[] = []
  const first = p.name ?? (p.street ? [p.street, p.housenumber].filter(Boolean).join(' ') : undefined)
  if (first) parts.push(first)
  if (p.city && p.city !== first) parts.push(p.city)
  if (p.state && p.state !== first) parts.push(p.state)
  if (p.country && p.country !== first) parts.push(p.country)
  return parts.join(', ')
}

/** Short name for a waypoint: the place itself, not its country */
export function featureShortName(f: PhotonFeature): string | null {
  const p = f.properties
  const place = p.name ?? p.street
  const town = p.city ?? p.locality ?? p.district
  if (place && town && town !== place) return `${place}, ${town}`
  return place ?? town ?? p.county ?? null
}

/** Photon types that name a settlement, never a stop, a street or a business */
const TOWN_TYPES = new Set(['city', 'town', 'village', 'hamlet', 'locality', 'suburb', 'district'])

/**
 * The town of a reverse answer (a rider's version is "the finale from Como"): city, then
 * locality, then the feature's own name only when it is a place itself. Null: no town known
 */
export function townOf(f: PhotonFeature): string | null {
  const p = f.properties
  if (p.city) return p.city
  if (p.locality) return p.locality
  const isPlace = p.osm_key === 'place' || (p.type !== undefined && TOWN_TYPES.has(p.type))
  return isPlace && p.name ? p.name : null
}

/** The town at a point (Photon reverse), null when none is known or the lookup failed */
export async function reverseTown(lat: number, lng: number, language: string, signal?: AbortSignal): Promise<string | null> {
  await waitForSlot(signal)
  const params = new URLSearchParams({ lat: lat.toFixed(5), lon: lng.toFixed(5), limit: '1' })
  const lang = photonLang(language)
  if (lang) params.set('lang', lang)
  const res = await fetch(`${BASE}/reverse?${params}`, { signal })
  if (!res.ok) return null
  const data = await res.json() as { features?: PhotonFeature[] }
  const f = data.features?.[0]
  return f ? townOf(f) : null
}

/**
 * OSM keys of businesses and buildings: a waypoint is never named after the bar or shop that
 * happens to be nearest ("Swing Folie's"), but after its street or place
 */
const BUSINESS_KEYS = new Set([
  'amenity', 'shop', 'tourism', 'leisure', 'craft', 'office', 'building', 'healthcare',
  'emergency', 'club', 'company', 'man_made', 'railway', 'public_transport', 'aeroway', 'landuse',
])

/**
 * Short name for a waypoint from a reverse lookup: the place itself when it is a place, a
 * road, a pass or a natural feature ("Col de la Forclaz", "Talloires-Montmin"); for a business
 * or a building, its street and town ("Rue Royale, Annecy"), else the town
 */
export function reverseShortName(f: PhotonFeature): string | null {
  const p = f.properties
  if (!p.osm_key || !BUSINESS_KEYS.has(p.osm_key)) return featureShortName(f)
  const town = p.city ?? p.locality ?? p.district
  if (p.street && town && town !== p.street) return `${p.street}, ${town}`
  return p.street ?? town ?? p.county ?? null
}

/** Countries, regions and counties are areas: frame them, don't drop a start in the middle */
export function isArea(f: PhotonFeature): boolean {
  return ['country', 'state', 'county'].includes(f.properties.type ?? '')
}

// ── Reverse: place names for waypoints ───────────────────────────────────────
/** ~11 m cells: a dragged marker gets a new name, a re-render doesn't refetch */
export const placeKey = (lat: number, lng: number) => `${lat.toFixed(4)},${lng.toFixed(4)}`

type NameEntry = string | null
const names = new Map<string, NameEntry>(loadNames())
const pending = new Set<string>()
const listeners = new Set<() => void>()

function loadNames(): [string, NameEntry][] {
  try {
    localStorage.removeItem('rideplanner:placeNames')
    const raw = localStorage.getItem(REVERSE_CACHE_KEY)
    return raw ? (JSON.parse(raw) as [string, NameEntry][]).filter(([, v]) => typeof v === 'string') : []
  } catch {
    return []
  }
}

function persistNames() {
  try {
    const known = [...names].filter(([, v]) => typeof v === 'string').slice(-REVERSE_CACHE_MAX)
    localStorage.setItem(REVERSE_CACHE_KEY, JSON.stringify(known))
  } catch {
    // Storage full or blocked: names stay for this visit only
  }
}

function notify() { listeners.forEach((l) => l()) }

export function subscribePlaceNames(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** undefined: not asked yet or on its way. null: no name (fall back to coordinates) */
export function placeNameAt(lat: number, lng: number): NameEntry | undefined {
  return names.get(placeKey(lat, lng))
}

/** A name we already know (e.g. the search result the rider picked) */
export function seedPlaceName(lat: number, lng: number, name: string) {
  names.set(placeKey(lat, lng), name)
  persistNames()
  notify()
}

export function requestPlaceName(lat: number, lng: number, language: string) {
  const key = placeKey(lat, lng)
  if (names.has(key) || pending.has(key)) return
  pending.add(key)
  void (async () => {
    let name: NameEntry = null
    try {
      await waitForSlot()
      const params = new URLSearchParams({ lat: lat.toFixed(5), lon: lng.toFixed(5), limit: '1' })
      const lang = photonLang(language)
      if (lang) params.set('lang', lang)
      const res = await fetch(`${BASE}/reverse?${params}`)
      if (res.ok) {
        const data = await res.json() as { features?: PhotonFeature[] }
        const f = data.features?.[0]
        name = f ? reverseShortName(f) : null
      }
    } catch {
      // Offline or refused: coordinates stay, no retry this visit
    }
    pending.delete(key)
    names.set(key, name)
    if (name) persistNames()
    notify()
  })()
}
