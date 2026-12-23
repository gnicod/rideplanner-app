// Fly speed in the 3D world: the planner's one physics model (lib/ride-time speedAtPower,
// same air density, bike mass and descent cap), at a power the rider picks, with the rider's
// own weight, CdA and Crr (the profile on every power reading, lib/indoor/power-source.ts), so
// the world moves as the trainer's grade physics push back. Still air. A short lag (a few
// seconds) stands for the rider's inertia.

import { BIKE_MASS, CRR, DEFAULT_RIDER, G, MAX_SPEED_MS, powerAt, speedAtPower } from '../engine/bike-physics'

export const DEFAULT_POWER_W = 200
export const MIN_POWER_W = 80
export const MAX_POWER_W = 450
/** Seconds for the speed to close most of the gap to the steady speed */
export const SPEED_LAG_S = 2.5

import type { SpeedRider } from '@terrae/engine/contracts'
export type { SpeedRider } from '@terrae/engine/contracts'

/** The planner's default rider: 70 kg, hoods (CdA 0.32), road tyres */
export const DEFAULT_SPEED_RIDER: SpeedRider = { weightKg: DEFAULT_RIDER.weightKg, cda: DEFAULT_RIDER.cda, crr: CRR }

/** Steady speed (m/s) at `power` watts on `grade` (0.08 = 8%), still air, for a rider profile */
export function steadySpeed(power: number, grade: number, rider: SpeedRider = DEFAULT_SPEED_RIDER): number {
  const m = rider.weightKg + BIKE_MASS
  return Math.min(rider.vmax ?? MAX_SPEED_MS, speedAtPower(power, m * G * (grade + rider.crr), 0, rider.cda))
}

/** Power (W) that holds a steady `speed` (m/s) on `grade`, still air: the inverse of steadySpeed */
export function steadyPower(speed: number, grade: number, rider: SpeedRider = DEFAULT_SPEED_RIDER): number {
  const m = rider.weightKg + BIKE_MASS
  return powerAt(speed, 0, m * G * (grade + rider.crr), rider.cda)
}

/** The speed after `dt` seconds of chasing the steady speed */
export function nextSpeed(v: number, target: number, dt: number, lagS = SPEED_LAG_S): number {
  return v + (target - v) * Math.min(1, dt / lagS)
}
