/**
 * What the AI model may return: constraints only. It never routes, never names a road, never
 * gives a coordinate or a number we show as a fact (honesty ruling 10). Anything outside this
 * shape is dropped by sanitizeConstraints, so a confused or injected answer can't reach the
 * router or the rider.
 */

export const RIDE_PROFILES = ['road', 'gravel', 'mtb'] as const
export type RideProfile = (typeof RIDE_PROFILES)[number]

export const AVOID_KEYS = ['main_roads', 'unpaved'] as const
export type AvoidKey = (typeof AVOID_KEYS)[number]

/** "flat" / "hilly" when the rider says so without a climbing figure */
export const TERRAINS = ['flat', 'hilly'] as const
export type Terrain = (typeof TERRAINS)[number]

export const MIN_DISTANCE_KM = 5
export const MAX_DISTANCE_KM = 300
export const MAX_ELEVATION_GAIN_M = 8000
export const MAX_VIA_NAMES = 3
export const MAX_VIA_NAME_LENGTH = 60

export interface RideConstraints {
  /** Target distance; null = the sentence didn't say one (we ask, we don't guess) */
  distanceKm: number | null
  /** Target climbing; null = not said */
  elevationGainM: number | null
  /** "Flat" or "hilly" said in words; null = not said, or a climbing figure was given */
  terrain: Terrain | null
  profile: RideProfile
  /** Back to the start (the only shape the R41 beta builds) */
  loop: boolean
  avoid: AvoidKey[]
  /** Places or cols the rider named, matched later against our own data, never by the model */
  viaNames: string[]
}

export const CONSTRAINTS_TOOL_NAME = 'ride_constraints'

/** The tool the model is forced to call: its input is the only output we read */
export const CONSTRAINTS_TOOL = {
  name: CONSTRAINTS_TOOL_NAME,
  description:
    "Record the constraints of the bike ride the rider asked for. Fill only what the rider said; use null or an empty list for anything they didn't say. Never invent places.",
  input_schema: {
    type: 'object',
    properties: {
      distance_km: {
        type: ['number', 'null'],
        description: `Target ride distance in km (${MIN_DISTANCE_KM}-${MAX_DISTANCE_KM}). Convert miles or hours as said; null if not said.`,
      },
      elevation_gain_m: {
        type: ['number', 'null'],
        description: 'Target total climbing in metres; null if not said.',
      },
      terrain: {
        type: ['string', 'null'],
        enum: [...TERRAINS, null],
        description: 'flat or hilly only when the rider says so in words and gives no climbing figure; otherwise null.',
      },
      profile: {
        type: 'string',
        enum: [...RIDE_PROFILES],
        description: 'road unless the rider says gravel, dirt or trails (gravel) or mountain bike / MTB (mtb).',
      },
      loop: { type: 'boolean', description: 'true unless the rider asks for a one-way ride to somewhere.' },
      avoid: {
        type: 'array',
        items: { type: 'string', enum: [...AVOID_KEYS] },
        description: 'main_roads for "quiet roads / no traffic", unpaved for "no gravel / paved only".',
      },
      via_names: {
        type: 'array',
        items: { type: 'string' },
        maxItems: MAX_VIA_NAMES,
        description: 'Names of places or cols the rider wants to pass, exactly as written.',
      },
    },
    required: ['distance_km', 'elevation_gain_m', 'terrain', 'profile', 'loop', 'avoid', 'via_names'],
  },
} as const

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function cleanName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  // Letters (any script), digits, spaces and the punctuation of place names only
  const name = value
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s'’.,-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!name) return null
  return name.slice(0, MAX_VIA_NAME_LENGTH).trim()
}

/**
 * The model's tool input -> RideConstraints. Out-of-range numbers become null (we'd rather
 * ask than plan a 2,000 km "loop"), unknown keys and values are dropped. Returns null only
 * when the input isn't an object at all
 */
export function sanitizeConstraints(raw: unknown): RideConstraints | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const input = raw as Record<string, unknown>

  const distance = finiteNumber(input.distance_km)
  const gain = finiteNumber(input.elevation_gain_m)
  const profile = RIDE_PROFILES.includes(input.profile as RideProfile) ? (input.profile as RideProfile) : 'road'
  const avoid = Array.isArray(input.avoid) ? AVOID_KEYS.filter((key) => (input.avoid as unknown[]).includes(key)) : []
  const viaNames: string[] = []
  if (Array.isArray(input.via_names)) {
    for (const value of input.via_names) {
      const name = cleanName(value)
      if (name && !viaNames.includes(name)) viaNames.push(name)
      if (viaNames.length === MAX_VIA_NAMES) break
    }
  }

  const elevationGainM = gain !== null && gain >= 0 && gain <= MAX_ELEVATION_GAIN_M ? Math.round(gain) : null
  // A climbing figure says more than a word: "hilly, 1,500 m" is checked against 1,500 m
  const terrain =
    elevationGainM === null && TERRAINS.includes(input.terrain as Terrain) ? (input.terrain as Terrain) : null

  return {
    distanceKm:
      distance !== null && distance >= MIN_DISTANCE_KM && distance <= MAX_DISTANCE_KM ? Math.round(distance) : null,
    elevationGainM,
    terrain,
    profile,
    loop: input.loop !== false,
    avoid,
    viaNames,
  }
}
