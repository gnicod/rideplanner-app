// Where the map opens before the rider has a route: the device's country, guessed from
// its time zone (where the device is) and then its locale (what it speaks). No network,
// no permission prompt. Europe when nothing matches

export interface MapView {
  longitude: number
  latitude: number
  zoom: number
}

type View = [lng: number, lat: number, zoom: number]

const EUROPE: View = [8, 48, 3.6]

/** Country views, keyed by ISO 3166 code */
const COUNTRY: Record<string, View> = {
  FR: [2.4, 46.6, 5.2], BE: [4.6, 50.6, 7], NL: [5.4, 52.2, 7], LU: [6.1, 49.75, 8.6],
  DE: [10.4, 51.1, 5.2], CH: [8.2, 46.8, 7], AT: [13.3, 47.6, 6.4], IT: [12.5, 42.5, 5.1],
  ES: [-3.7, 40.2, 5.2], PT: [-8.2, 39.6, 6], GB: [-2.5, 53.5, 5], IE: [-7.9, 53.4, 6.2],
  DK: [10, 56, 6], NO: [10, 62, 4.2], SE: [16, 62, 4.2], FI: [26, 63, 4.4],
  PL: [19.4, 52, 5.5], CZ: [15.4, 49.8, 6.4], SK: [19.5, 48.7, 6.7], HU: [19.4, 47.2, 6.4],
  SI: [14.8, 46.1, 7.4], HR: [16.4, 45.1, 6.3], GR: [22.9, 39, 5.8], RO: [25, 45.9, 5.9],
  BG: [25.3, 42.7, 6.4], MC: [7.42, 43.74, 11], AD: [1.55, 42.55, 9.5], IS: [-18.6, 64.9, 5.4],
  US: [-98, 39, 3.4], CA: [-96, 56, 2.8], MX: [-102, 23.5, 4.3], BR: [-51, -14, 3.5],
  AR: [-64, -36, 3.5], CO: [-74, 4.6, 5], CL: [-71, -33.5, 5], AU: [134, -26, 3.4],
  NZ: [172.5, -41.5, 4.6], JP: [138, 36.5, 4.6], ZA: [24.5, -29, 4.8],
}

/** Time zones that name one country (or its cycling heartland) */
const ZONE: Record<string, string | View> = {
  'Europe/Paris': 'FR', 'Europe/Brussels': 'BE', 'Europe/Amsterdam': 'NL', 'Europe/Luxembourg': 'LU',
  'Europe/Berlin': 'DE', 'Europe/Zurich': 'CH', 'Europe/Vienna': 'AT', 'Europe/Rome': 'IT',
  'Europe/Madrid': 'ES', 'Atlantic/Canary': [-15.6, 28.3, 7], 'Europe/Lisbon': 'PT',
  'Europe/London': 'GB', 'Europe/Dublin': 'IE', 'Europe/Copenhagen': 'DK', 'Europe/Oslo': 'NO',
  'Europe/Stockholm': 'SE', 'Europe/Helsinki': 'FI', 'Europe/Warsaw': 'PL', 'Europe/Prague': 'CZ',
  'Europe/Bratislava': 'SK', 'Europe/Budapest': 'HU', 'Europe/Ljubljana': 'SI', 'Europe/Zagreb': 'HR',
  'Europe/Athens': 'GR', 'Europe/Bucharest': 'RO', 'Europe/Sofia': 'BG', 'Europe/Monaco': 'MC',
  'Europe/Andorra': 'AD', 'Atlantic/Reykjavik': 'IS',
  'America/New_York': [-77, 40.5, 5], 'America/Chicago': [-90, 40, 4.6], 'America/Denver': [-106, 40, 4.6],
  'America/Phoenix': [-111.9, 33.5, 6], 'America/Los_Angeles': [-120, 37, 4.8],
  'America/Toronto': [-79.4, 43.9, 6], 'America/Vancouver': [-123.1, 49.4, 6.5], 'America/Montreal': [-73.6, 45.6, 6.5],
  'America/Mexico_City': 'MX', 'America/Bogota': 'CO', 'America/Sao_Paulo': [-46.6, -23.5, 6],
  'America/Argentina/Buenos_Aires': 'AR', 'America/Santiago': 'CL',
  'Australia/Sydney': [151, -33.8, 6.2], 'Australia/Melbourne': [145, -37.8, 6.2], 'Australia/Brisbane': [153, -27.5, 6.2],
  'Australia/Perth': [115.9, -31.9, 6.5], 'Pacific/Auckland': 'NZ', 'Asia/Tokyo': 'JP', 'Africa/Johannesburg': 'ZA',
}

function toView([longitude, latitude, zoom]: View): MapView {
  return { longitude, latitude, zoom }
}

export function deviceRegionView(): MapView {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    const hit = ZONE[zone]
    if (hit) return toView(typeof hit === 'string' ? COUNTRY[hit] : hit)
  } catch {
    // No Intl time zone: try the locale
  }
  for (const lang of navigator.languages ?? [navigator.language]) {
    const region = lang.split('-')[1]?.toUpperCase()
    if (region && COUNTRY[region]) return toView(COUNTRY[region])
  }
  return toView(EUROPE)
}
