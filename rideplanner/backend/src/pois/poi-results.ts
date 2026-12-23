import { POICategoryKey, POI } from '../shared/types'
import { RouteProximity } from './route-proximity'
import { classifyElement, defaultPoiName, extractOpeningHours } from './poi-classifier'

/** An OSM element as Overpass returns it with `out center`. osm_pois rows are mapped to it */
export interface OverpassElement {
  type: string
  id: number
  lat?: number
  lon?: number
  center?: { lat: number; lon: number }
  tags: Record<string, string>
}

/**
 * OSM elements -> POIs along the route, sorted by distance along it. Shared by the Overpass
 * and the local (osm_pois) sources, so both classify, name and filter places the same way:
 * duplicates by location are dropped, then anything farther than `maxDistance` metres
 */
export function elementsToPois(
  elements: OverpassElement[],
  enabledCategories: POICategoryKey[],
  maxDistance: number,
  routeCoords: [number, number][],
): POI[] {
  const pois: POI[] = []
  const seen = new Set<string>()
  if (routeCoords.length === 0) return pois
  const route = new RouteProximity(routeCoords, maxDistance)

  for (const el of elements) {
    let lat: number, lng: number

    if (el.type === 'node' && el.lat != null && el.lon != null) {
      lat = el.lat
      lng = el.lon
    } else if (el.center) {
      lat = el.center.lat
      lng = el.center.lon
    } else {
      continue
    }

    // Deduplicate by location
    const key = `${lat.toFixed(5)},${lng.toFixed(5)}`
    if (seen.has(key)) continue
    seen.add(key)

    // Categorize first: it's cheaper than the route distance
    const classification = classifyElement(el.tags || {}, enabledCategories)
    if (!classification) continue

    // Check distance from route
    const near = route.measure([lng, lat])
    if (!near || near.from > maxDistance) continue

    const openingHours = extractOpeningHours(el.tags || {})
    pois.push({
      id: `${el.type}-${el.id}`,
      name: el.tags?.name || el.tags?.description || defaultPoiName(classification),
      category: classification.category,
      kind: classification.kind,
      ...(openingHours ? { openingHours } : {}),
      lat,
      lng,
      distanceFromRoute: Math.round(near.from),
      distanceAlongRoute: near.along,
    })
  }

  return pois.sort((a, b) => a.distanceAlongRoute - b.distanceAlongRoute)
}
