// Fly speed in the 3D world: the planner's one physics model (bike-physics:
// same air density, bike mass and rolling resistance), at a power the rider picks, with the
// rider's own weight, CdA and Crr (the profile on every power reading, lib/indoor/power-source.ts),
// so the world moves as real gravity, rolling resistance, aerodynamic drag and rotational inertia
// push back. Still air.

import { BIKE_MASS, CRR, DEFAULT_RIDER, G, MIN_SPEED_MS, RHO, powerAt, speedAtPower } from '../engine/bike-physics'

export const DEFAULT_POWER_W = 200
export const MIN_POWER_W = 80
export const MAX_POWER_W = 450
/** Seconds for the legacy exponential lag helper (nextSpeed) */
export const SPEED_LAG_S = 2.5
/** Physical safety ceiling against DEM spikes (~100.8 km/h); real aero and corners govern speed */
export const MAX_RIDE_SPEED_MS = 28
/** Wheel rotational inertia factor (~2% effective mass) */
export const WHEEL_INERTIA_FACTOR = 1.02
/** Max automatic corner/limit braking deceleration, m/s² (covers 3.4 m/s² envelope on -12% descents) */
export const CORNER_BRAKE_MS2 = 4.2
/** Max pedaling thrust cap in g (avoids infinite P/v launch acceleration near 0 m/s) */
export const MAX_DRIVE_ACCEL_G = 0.45

import type { SpeedRider } from '@terrae/engine/contracts'
export type { SpeedRider } from '@terrae/engine/contracts'

/** The planner's default rider: 70 kg, hoods (CdA 0.32), road tyres */
export const DEFAULT_SPEED_RIDER: SpeedRider = { weightKg: DEFAULT_RIDER.weightKg, cda: DEFAULT_RIDER.cda, crr: CRR }

/**
 * Downhill aero tuck CdA multiplier: 1 on flats/climbs or slow speeds, up to -12% in the drops
 * while pedaling fast downhill, and up to -22% in a full tuck while coasting.
 */
export function aeroTuckFactor(v: number, grade: number, power: number): number {
  if (grade >= -0.015 || v <= 8) return 1
  const gradeK = Math.min(1, Math.max(0, (-grade - 0.015) / 0.045))
  const speedK = Math.min(1, Math.max(0, (v - 8) / 7))
  const coastBlend = Math.min(1, Math.max(0, (40 - power) / 30))
  const maxDrop = 0.12 + 0.10 * coastBlend
  return 1 - gradeK * speedK * maxDrop
}

/** Steady speed (m/s) at `power` watts on `grade` (0.08 = 8%), still air, for a rider profile */
export function steadySpeed(power: number, grade: number, rider: SpeedRider = DEFAULT_SPEED_RIDER): number {
  const m = rider.weightKg + BIKE_MASS
  const b = m * G * (grade + rider.crr)
  const v0 = speedAtPower(power, b, 0, rider.cda)
  const v = grade < -0.015
    ? speedAtPower(power, b, 0, rider.cda * aeroTuckFactor(v0, grade, power))
    : v0
  return Math.min(rider.vmax ?? MAX_RIDE_SPEED_MS, v)
}

/** Power (W) that holds a steady `speed` (m/s) on `grade`, still air: the inverse of steadySpeed */
export function steadyPower(speed: number, grade: number, rider: SpeedRider = DEFAULT_SPEED_RIDER): number {
  const m = rider.weightKg + BIKE_MASS
  const cdaEff = grade < -0.015 ? rider.cda * aeroTuckFactor(speed, grade, 100) : rider.cda
  return powerAt(speed, 0, m * G * (grade + rider.crr), cdaEff)
}

/** Advance speed by `dt` seconds under Newtonian force balance (drive - gravity - rolling - aero) */
export function stepSpeed(v: number, power: number, grade: number, dt: number, rider: SpeedRider = DEFAULT_SPEED_RIDER): number {
  if (!(dt > 0)) return v
  const maxStep = v < 2 && power > 0 ? 0.1 : 0.25
  const steps = dt <= maxStep ? 1 : Math.ceil(dt / maxStep)
  const h = dt / steps
  const m = rider.weightKg + BIKE_MASS
  const mEff = m * WHEEL_INERTIA_FACTOR
  const vmax = rider.vmax
  const fGrav = m * G * grade
  const fRoll = m * G * rider.crr
  const maxDrive = m * G * MAX_DRIVE_ACCEL_G
  const halfRhoCda = 0.5 * RHO * rider.cda
  const downhill = grade < -0.015
  let curV = v
  for (let i = 0; i < steps; i++) {
    const fAero = (downhill ? halfRhoCda * aeroTuckFactor(curV, grade, power) : halfRhoCda) * curV * curV
    const brakingForLimit = vmax !== undefined && curV > vmax + 0.15
    const fDrive = brakingForLimit || power <= 0 ? 0 : Math.min(power / Math.max(curV, MIN_SPEED_MS), maxDrive)
    const net = fDrive - fGrav - fRoll - fAero
    const a = curV <= 0 && fDrive - fGrav <= fRoll ? 0 : net / mEff
    const vNat = Math.max(0, curV + a * h)
    if (vmax !== undefined && vNat > vmax) {
      const brakeDecel = Math.min(CORNER_BRAKE_MS2, Math.max(1.2, (vNat - vmax) * 2.5))
      curV = Math.max(vmax, vNat - brakeDecel * h)
    } else {
      curV = vNat
    }
    curV = Math.min(MAX_RIDE_SPEED_MS, curV)
  }
  return curV
}

/** The speed after `dt` seconds of chasing the steady speed (legacy helper) */
export function nextSpeed(v: number, target: number, dt: number, lagS = SPEED_LAG_S): number {
  return v + (target - v) * Math.min(1, dt / lagS)
}
