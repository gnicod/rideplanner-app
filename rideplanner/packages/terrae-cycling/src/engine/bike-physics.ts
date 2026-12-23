// The bike's power model for the world engine (E8d, out of the app's lib/ride-time.ts, which re-exports it): the constants,
// the rider presets and the power / speed balance the ride's bike reads (lib/world3d/ride-speed.ts).
//   P = Crr·m·g·v + m·g·gradient·v + 0.5·ρ·CdA·va·|va|·v, va = v + headwind

export const RHO = 1.2            // kg/m³, air density at ~200 m
export const CRR = 0.004          // road tyre rolling resistance
export const BIKE_MASS = 8        // kg
export const G = 9.81             // m/s²
export const MAX_SPEED_MS = 15    // 54 km/h, downhill safety cap
export const MIN_SPEED_MS = 0.3

export type Effort = 'endurance' | 'tempo' | 'race'
export type Position = 'hoods' | 'drops'

/** Share of FTP held for the whole ride, per effort preset */
export const EFFORT_FTP_FRACTION: Record<Effort, number> = { endurance: 0.65, tempo: 0.75, race: 0.85 }
/** Drag area (m²) per riding position */
export const POSITION_CDA: Record<Position, number> = { hoods: 0.32, drops: 0.28 }
export const EFFORTS: Effort[] = ['endurance', 'tempo', 'race']
export const POSITIONS: Position[] = ['hoods', 'drops']
export const DEFAULT_EFFORT: Effort = 'tempo'
export const DEFAULT_POSITION: Position = 'hoods'

export interface Rider {
  ftpWkg: number
  weightKg: number
  /** Share of FTP held (0.65 endurance, 0.75 tempo, 0.85 race) */
  ftpFraction: number
  /** Drag area, m² (0.32 hoods, 0.28 drops) */
  cda: number
}

export const DEFAULT_RIDER: Rider = {
  ftpWkg: 3.5,
  weightKg: 70,
  ftpFraction: EFFORT_FTP_FRACTION[DEFAULT_EFFORT],
  cda: POSITION_CDA[DEFAULT_POSITION],
}

/** Aero power term, signed: a tailwind faster than the rider pushes */
export function powerAt(v: number, headwind: number, b: number, cda: number): number {
  const va = v + headwind
  return 0.5 * RHO * cda * va * Math.abs(va) * v + b * v
}

/**
 * Speed (m/s) at `power` watts with rolling + gravity coefficient `b` (N) and a headwind
 * component (m/s, negative = tailwind). Bisection: with wind the curve isn't monotonic
 * at very low speed, but it crosses `power` once above it
 */
export function speedAtPower(power: number, b: number, headwind = 0, cda = DEFAULT_RIDER.cda): number {
  if (power <= 0) return MIN_SPEED_MS
  let lo = MIN_SPEED_MS
  let hi = 40
  if (powerAt(lo, headwind, b, cda) >= power) return MIN_SPEED_MS
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (powerAt(mid, headwind, b, cda) < power) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}
