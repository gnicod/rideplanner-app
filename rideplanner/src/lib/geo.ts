/** Haversine distance between two [lng, lat] coordinates in meters */
export function haversineDistance(c1: [number, number], c2: [number, number]): number {
  const R = 6371000
  const dLat = ((c2[1] - c1[1]) * Math.PI) / 180
  const dLon = ((c2[0] - c1[0]) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((c1[1] * Math.PI) / 180) *
      Math.cos((c2[1] * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/** Distance along route coords up to an index. Used by the e2e mock backend */
export function calculateCumulativeDistance(routeCoords: [number, number][], idx: number): number {
  let d = 0
  for (let i = 0; i < idx; i++) d += haversineDistance(routeCoords[i], routeCoords[i + 1])
  return d
}

/**
 * Drop points closer than `minMeters` to the previous kept point (first and last are
 * always kept). Bounds request payloads for long routes without changing their shape.
 */
export function thinCoordinates(coords: [number, number][], minMeters: number): [number, number][] {
  if (coords.length <= 2) return coords
  const out: [number, number][] = [coords[0]]
  for (let i = 1; i < coords.length - 1; i++) {
    if (haversineDistance(out[out.length - 1], coords[i]) >= minMeters) out.push(coords[i])
  }
  out.push(coords[coords.length - 1])
  return out
}
