// The ride's Sound settings (founder request 2026-10-11: ambient sound in the game): a Master
// volume, a mute switch and one volume per layer, kept per device. One small store shared by the
// Light sheet (in the 3D view) and the Garage, so a change in one shows in the other. Pure apart
// from the storage it is given.

export const LAYERS = ['wind', 'tyres', 'freewheel', 'birds', 'insects', 'water', 'village', 'cowbells', 'rain', 'crowd', 'engines', 'peloton', 'radio'] as const
export type LayerId = (typeof LAYERS)[number]

export const DIRECTOR_LEVELS = ['off', 'essential', 'regular', 'frequent'] as const
export type DirectorLevel = (typeof DIRECTOR_LEVELS)[number]

export interface SoundSettings {
  /** Spoken instructions in races. Does not change the team's tactics or the start signal. */
  director: DirectorLevel
  /** 0..1 */
  master: number
  muted: boolean
  /** 0..1 per layer */
  layers: Record<LayerId, number>
}

export const SOUND_KEY = 'rideplanner:sound'
export const RADIO_VOICE_KEY = 'rideplanner:race-radio-voice'

export const DEFAULT_SOUND: SoundSettings = {
  director: 'regular',
  master: 0.7,
  muted: false,
  layers: { wind: 1, tyres: 1, freewheel: 1, birds: 1, insects: 1, water: 1, village: 1, cowbells: 1, rain: 1, crowd: 1, engines: 1, peloton: 1, radio: 1 },
}

const clamp01 = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback)

/** A stored value (or anything) as settings: unknown or broken fields fall back to the defaults */
export function parseSound(raw: unknown): SoundSettings {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const l = (o.layers && typeof o.layers === 'object' ? o.layers : {}) as Record<string, unknown>
  const layers = { ...DEFAULT_SOUND.layers }
  for (const id of LAYERS) layers[id] = clamp01(l[id], DEFAULT_SOUND.layers[id])
  const director = DIRECTOR_LEVELS.find(level => level === o.director) ?? DEFAULT_SOUND.director
  return { director, master: clamp01(o.master, DEFAULT_SOUND.master), muted: o.muted === true, layers }
}

export function readSound(storage: Pick<Storage, 'getItem'> | null): SoundSettings {
  try {
    const v = storage?.getItem(SOUND_KEY)
    return parseSound(v ? JSON.parse(v) : null)
  } catch {
    return parseSound(null)
  }
}

export function writeSound(storage: Pick<Storage, 'setItem'> | null, s: SoundSettings): void {
  try {
    storage?.setItem(SOUND_KEY, JSON.stringify(s))
  } catch {
    // Blocked storage: the setting lasts for this visit
  }
}

// ---------- the shared store ----------

let current: SoundSettings | null = null
let radioVoice: boolean | null = null
const listeners = new Set<() => void>()

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function getSound(): SoundSettings {
  return (current ??= readSound(storage()))
}

/** Change some settings; kept on this device and pushed to every listener */
export function setSound(patch: Partial<Omit<SoundSettings, 'layers'>> & { layers?: Partial<Record<LayerId, number>> }): void {
  const prev = getSound()
  current = parseSound({ ...prev, ...patch, layers: { ...prev.layers, ...patch.layers } })
  writeSound(storage(), current)
  listeners.forEach((f) => f())
}

export function subscribeSound(f: () => void): () => void {
  listeners.add(f)
  return () => { listeners.delete(f) }
}

export function getRadioVoice(): boolean {
  if (radioVoice !== null) return radioVoice
  try {
    radioVoice = storage()?.getItem(RADIO_VOICE_KEY) !== '0'
  } catch {
    radioVoice = true
  }
  return radioVoice
}

export function setRadioVoice(on: boolean): void {
  radioVoice = !!on
  try {
    storage()?.setItem(RADIO_VOICE_KEY, radioVoice ? '1' : '0')
  } catch {
    // Blocked storage: the setting lasts for this visit
  }
  listeners.forEach((f) => f())
}

/** Tests: forget the cached settings so the next read goes to storage again */
export function resetSoundStore(): void {
  current = null
  radioVoice = null
  listeners.clear()
}
