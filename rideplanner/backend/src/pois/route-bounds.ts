export interface Bounds {
  south: number
  west: number
  north: number
  east: number
}

const METRES_PER_DEG_LAT = 111000

/**
 * Route bounding box grown by `bufferMeters` on every side. A degree of longitude
 * shrinks with latitude, so the east/west buffer is scaled by the cosine of the
 * latitude furthest from the equator: at 45° a 500 m buffer is ~0.0064° of longitude,
 * not the ~0.0045° a flat conversion gives (which only covers ~320 m)
 */
export function calculateRouteBounds(routeCoords: [number, number][], bufferMeters: number): Bounds {
  let south = Infinity,
    north = -Infinity,
    west = Infinity,
    east = -Infinity
  for (const [lng, lat] of routeCoords) {
    if (lat < south) south = lat
    if (lat > north) north = lat
    if (lng < west) west = lng
    if (lng > east) east = lng
  }
  const latBuffer = bufferMeters / METRES_PER_DEG_LAT
  const maxAbsLat = Math.min(89, Math.max(Math.abs(south), Math.abs(north)) + latBuffer)
  const lngBuffer = bufferMeters / (METRES_PER_DEG_LAT * Math.cos((maxAbsLat * Math.PI) / 180))

  return {
    south: south - latBuffer,
    west: west - lngBuffer,
    north: north + latBuffer,
    east: east + lngBuffer,
  }
}
