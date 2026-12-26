// Tactical Race ERG ("Effort Modes"): 5 FTP-anchored presets stepped like gears,
// with ±5 W fine trim and a one-tap escape to free SIM mode. Pure, no React or BLE.

export type RaceErgPresetId = 'recover' | 'endurance' | 'tempo' | 'threshold' | 'attack'

export interface RaceErgPreset {
  id: RaceErgPresetId
  /** Share of base FTP (e.g., 0.80 = 80%) */
  pct: number
  /** Accent dot colour for the preset chip */
  color: string
}

export const RACE_ERG_PRESETS: readonly RaceErgPreset[] = [
  { id: 'recover', pct: 0.65, color: '#38bdf8' },
  { id: 'endurance', pct: 0.80, color: '#3ccf6e' },
  { id: 'tempo', pct: 0.95, color: '#f3c623' },
  { id: 'threshold', pct: 1.06, color: '#fb923c' },
  { id: 'attack', pct: 1.26, color: '#ef4444' },
]

export const RACE_ERG_STEP_W = 5
export const RACE_ERG_MIN_W = 50
export const RACE_ERG_MAX_W = 1200

export interface RaceErgState {
  active: boolean
  ftpW: number
  presetIndex: number
  trimW: number
}

export interface RaceErgSnapshot {
  available: boolean
  active: boolean
  preset: RaceErgPresetId
  index: number
  total: number
  watts: number
  pct: number
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

function clampIndex(index: number): number {
  return clamp(Math.round(index), 0, RACE_ERG_PRESETS.length - 1)
}

/** Preset wattage rounded to nearest 5 W and clamped to safe bounds */
export function presetWatts(ftpW: number, index: number): number {
  const preset = RACE_ERG_PRESETS[clampIndex(index)]
  const raw = Math.round((ftpW * preset.pct) / RACE_ERG_STEP_W) * RACE_ERG_STEP_W
  return clamp(raw, RACE_ERG_MIN_W, RACE_ERG_MAX_W)
}

/** Current target wattage including fine ±5 W trim */
export function targetWatts(state: RaceErgState): number {
  return clamp(presetWatts(state.ftpW, state.presetIndex) + state.trimW, RACE_ERG_MIN_W, RACE_ERG_MAX_W)
}

/** Starting Race ERG state: Endurance for road races, Tempo for ITT */
export function createRaceErg(ftpW: number, active: boolean, format: 'road' | 'itt' = 'road'): RaceErgState {
  return {
    active,
    ftpW: Math.max(RACE_ERG_MIN_W, Math.round(ftpW)),
    presetIndex: format === 'itt' ? 2 : 1,
    trimW: 0,
  }
}

/** Jump directly to a preset, activating ERG and clearing any previous trim */
export function selectPreset(state: RaceErgState, index: number): RaceErgState {
  return {
    ...state,
    active: true,
    presetIndex: clampIndex(index),
    trimW: 0,
  }
}

/** Step up or down by `delta` presets, clamped to 0..4, activating ERG and clearing trim */
export function stepPreset(state: RaceErgState, delta: number): RaceErgState {
  return selectPreset(state, state.presetIndex + delta)
}

/** Adjust active target by `deltaW` watts (e.g., ±5 W), clamped to bounds */
export function nudgeWatts(state: RaceErgState, deltaW: number): RaceErgState {
  if (!state.active) return state
  const nextW = clamp(targetWatts(state) + deltaW, RACE_ERG_MIN_W, RACE_ERG_MAX_W)
  return {
    ...state,
    trimW: nextW - presetWatts(state.ftpW, state.presetIndex),
  }
}

/** Toggle active flag while preserving the last selected preset and trim */
export function setRaceErgActive(state: RaceErgState, active: boolean): RaceErgState {
  return state.active === active ? state : { ...state, active }
}

/** Effective target as rounded percent of base FTP */
export function presetPct(state: RaceErgState): number {
  return Math.round((targetWatts(state) / Math.max(1, state.ftpW)) * 100)
}

/** Compact serializable snapshot for HUD and Companion */
export function raceErgSnapshot(state: RaceErgState, available: boolean): RaceErgSnapshot {
  const index = clampIndex(state.presetIndex)
  return {
    available,
    active: available && state.active,
    preset: RACE_ERG_PRESETS[index].id,
    index,
    total: RACE_ERG_PRESETS.length,
    watts: targetWatts(state),
    pct: presetPct(state),
  }
}
