/** Haversine distance between two [lng, lat] coordinates in meters */
export function haversineDistance(c1: [number, number], c2: [number, number]): number {
  const R = 6371000
  const dLat = ((c2[1] - c1[1]) * Math.PI) / 180
  const dLon = ((c2[0] - c1[0]) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((c1[1] * Math.PI) / 180) * Math.cos((c2[1] * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/** Distance from a point to a line segment in meters */
export function pointToLineDistance(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  if (dx === 0 && dy === 0) return haversineDistance(p, a)
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)
  t = Math.max(0, Math.min(1, t))
  return haversineDistance(p, [a[0] + t * dx, a[1] + t * dy])
}

/** Minimum distance from a point to any segment of the route */
export function getDistanceFromRoute(point: [number, number], routeCoords: [number, number][]): number {
  let min = Infinity
  for (let i = 0; i < routeCoords.length - 1; i++) {
    const d = pointToLineDistance(point, routeCoords[i], routeCoords[i + 1])
    if (d < min) min = d
  }
  return min
}

/** Cumulative distance along route to the nearest point */
export function getDistanceAlongRoute(point: [number, number], routeCoords: [number, number][]): number {
  let min = Infinity
  let idx = 0
  for (let i = 0; i < routeCoords.length; i++) {
    const d = haversineDistance(point, routeCoords[i])
    if (d < min) {
      min = d
      idx = i
    }
  }
  let dist = 0
  for (let i = 0; i < idx; i++) {
    dist += haversineDistance(routeCoords[i], routeCoords[i + 1])
  }
  return dist
}

/** Convert degrees to FIT semicircles */
export function coordToSemicircles(deg: number): number {
  return Math.round(deg * (2 ** 31 / 180))
}

/** Decode Valhalla/OSRM Polyline (default precision 6 for Valhalla, 5 for OSRM) */
export function decodePolyline(str: string, precision = 6): [number, number][] {
  let index = 0,
    lat = 0,
    lng = 0,
    coordinates: [number, number][] = [],
    shift = 0,
    result = 0,
    byte: number = 0,
    latitude_change,
    longitude_change,
    factor = Math.pow(10, precision)

  while (index < str.length) {
    byte = 0
    shift = 0
    result = 0

    do {
      byte = str.charCodeAt(index++) - 63
      result |= (byte & 0x1f) << shift
      shift += 5
    } while (byte >= 0x20)

    latitude_change = result & 1 ? ~(result >> 1) : result >> 1
    shift = result = 0

    do {
      byte = str.charCodeAt(index++) - 63
      result |= (byte & 0x1f) << shift
      shift += 5
    } while (byte >= 0x20)

    longitude_change = result & 1 ? ~(result >> 1) : result >> 1

    lat += latitude_change
    lng += longitude_change

    // Polyline stores (lat, lng), we want [lng, lat]
    coordinates.push([lng / factor, lat / factor])
  }

  return coordinates
}

/** Calculate cumulative distance at an index along route coords */
export function calculateCumulativeDistance(routeCoords: [number, number][], idx: number): number {
  let d = 0
  for (let i = 0; i < idx; i++) {
    d += haversineDistance(routeCoords[i], routeCoords[i + 1])
  }
  return d
}
