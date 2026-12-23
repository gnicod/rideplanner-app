// The iconic places manifest (the realism roadmap's Y2): 18 climbs and places, each anchor snapped
// to its OSM element (the stored OSM id is the acceptance key; the hint is only where to look).
// Built by scripts/snap-iconic-places.mjs from scripts/iconic-places-seed.json, checked weekly
// in CI (`--check`: every id still in OSM, within its radius of the hint).

import manifest from './iconic-places.json'

export interface IconicAnchor {
  key: string
  /** "node/123", "way/456", "relation/789"; null while unresolved */
  osm: string | null
  lat: number | null
  lng: number | null
  name: string | null
  /** The search hint [lat, lng] and radius (m) */
  hint: [number, number]
  radius: number
  offsetM: number | null
  match: string
}

export interface IconicPlace {
  id: string
  name: string
  country: string
  /** Numbered hairpins the panels count (hairpins.ts fitCount) */
  numbered?: number
  /** The route's key points [lat, lng] */
  route: Array<[number, number]>
  anchors: IconicAnchor[]
}

export const ICONIC_PLACES = manifest.places as IconicPlace[]

/** A place by id */
export function iconicPlace(id: string): IconicPlace | undefined {
  return ICONIC_PLACES.find((p) => p.id === id)
}

/** The resolved anchor of a place by key (null while unresolved) */
export function iconicAnchor(placeId: string, key: string): IconicAnchor | null {
  const a = iconicPlace(placeId)?.anchors.find((x) => x.key === key)
  return a?.osm ? a : null
}

/** The places whose route passes within `km` of a point (lat, lng) */
export function iconicPlacesNear(lat: number, lng: number, km = 20): IconicPlace[] {
  const r = Math.PI / 180
  const d = (a: [number, number]) => {
    const h = Math.sin(((a[0] - lat) * r) / 2) ** 2 + Math.cos(lat * r) * Math.cos(a[0] * r) * Math.sin(((a[1] - lng) * r) / 2) ** 2
    return 2 * 6371 * Math.asin(Math.sqrt(h))
  }
  return ICONIC_PLACES.filter((p) => p.route.some((pt) => d(pt) <= km))
}
