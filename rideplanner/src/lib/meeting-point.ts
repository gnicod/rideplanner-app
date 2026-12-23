// Feed and meeting points on the roadbook: the coordinates a soigneur types into a car's
// navigation, an "Open in Maps" link, and the URL the printed QR code carries

export interface PointCoords {
  lat: number
  lng: number
}

/** The point's coordinates, or null when it has none (missing, not a number, or 0, 0) */
export function pointCoords(poi: { lat?: number | null; lng?: number | null }): PointCoords | null {
  const { lat, lng } = poi
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) return null
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
  // Null Island: a point that was never placed
  if (lat === 0 && lng === 0) return null
  return { lat, lng }
}

/** "45.89912, 6.12901": 5 decimals (about 1 m), the order every maps app reads */
export function coordsText(p: PointCoords): string {
  return `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`
}

export type MapsPlatform = 'android' | 'ios' | 'desktop'

/**
 * Phones get the OS maps: a geo: URI on Android (any maps app picks it up). iOS Safari
 * ignores geo:, so iPhones get Apple Maps' https link, which opens the app. Computers get
 * Google Maps in a new tab
 */
export function platformFrom(userAgent: string, coarsePointer: boolean, maxTouchPoints = 0): MapsPlatform {
  if (/iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1)) return 'ios'
  if (/Android/i.test(userAgent) || coarsePointer) return 'android'
  return 'desktop'
}

export function mapsHref(p: PointCoords, platform: MapsPlatform): string {
  const ll = `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`
  if (platform === 'android') return `geo:${ll}?q=${ll}`
  if (platform === 'ios') return `https://maps.apple.com/?ll=${ll}&q=${ll}`
  return googleMapsUrl(p)
}

/** The printed QR code's URL: Google Maps' link opens on any phone camera, iPhone included */
export function googleMapsUrl(p: PointCoords): string {
  return `https://www.google.com/maps/search/?api=1&query=${p.lat.toFixed(5)},${p.lng.toFixed(5)}`
}
