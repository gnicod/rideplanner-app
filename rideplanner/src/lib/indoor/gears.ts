// Virtual gears (Zwift Cog style): one fixed cog on the trainer, 24 gears in software. Pure.
//
// The ratios run evenly (geometric steps) from 34x34 (1.00) to 53x11 (4.82). The default gear
// is the "neutral" one: there the trainer gets exactly the road grade we sent before gears
// existed, so a rider who never shifts feels no change.
//
// Physics. In gear R the rider at cadence c rolls at v = c x R x wheel. On the trainer the
// flywheel turns with the cadence through the trainer's own fixed ratio R0 (taken as the
// default gear), so the trainer reads vt = c x R0 x wheel. For the pedals to feel the road in
// gear R, the torque must match: F_trainer x R0 = F_road(v) x R, so with k = R / R0
//   F_trainer(vt) = k x F_road(k x vt)
// The trainer's simulation force is m g (grade + Crr) + Cw vt², and the road's is the same in
// v. Both hold for every cadence when we send
//   grade' = k (grade + Crr) - Crr      and      Cw' = Cw x k³
// (the rider mass the trainer assumes cancels out). The power at the pedals is then
// F_road(v) x v: the rider's real watts, and the world's speed model (steadySpeed on those
// watts) lands on c x R x wheel at a steady cadence. Speed keeps coming from real power, so
// nothing simulated is ever recorded, and it matches the gear speed.

export const GEAR_COUNT = 24
/** 34x34 */
export const LOWEST_RATIO = 34 / 34
/** 53x11 */
export const HIGHEST_RATIO = 53 / 11
/** 1-based; gear 12 of 24 is the neutral gear (trainer sees the road grade) */
export const DEFAULT_GEAR = 12
/** 700x25c, metres */
export const WHEEL_CIRCUMFERENCE_M = 2.105

/** GEARS[0] is gear 1 (easiest) */
export const GEARS: readonly number[] = Array.from({ length: GEAR_COUNT }, (_, i) =>
  Math.round(LOWEST_RATIO * Math.pow(HIGHEST_RATIO / LOWEST_RATIO, i / (GEAR_COUNT - 1)) * 1000) / 1000)

export function clampGear(g: number): number {
  return Math.max(1, Math.min(GEAR_COUNT, Math.round(g)))
}

/** The gear after `delta` shifts (+1 harder, -1 easier), held at 1 and GEAR_COUNT */
export function shiftGear(gear: number, delta: number): number {
  return clampGear(gear + delta)
}

export function gearRatio(gear: number): number {
  return GEARS[clampGear(gear) - 1]
}

/** k = R / R0: 1 in the default gear, above 1 in harder gears */
export function gearFactor(gear: number): number {
  return gearRatio(gear) / gearRatio(DEFAULT_GEAR)
}

/** The grade (percent) the trainer gets for `gradePct` in a gear of factor k */
export function gearedGrade(gradePct: number, k: number, crr: number): number {
  if (k === 1) return gradePct
  return (k * (gradePct / 100 + crr) - crr) * 100
}

/** The drag area to send so the trainer's air term follows the gear (Cw x k³) */
export function gearedCda(cda: number, k: number): number {
  return k === 1 ? cda : cda * k * k * k
}

/** Speed (m/s) at `cadenceRpm` in `gear` on the standard wheel */
export function gearSpeedMs(cadenceRpm: number, gear: number, wheelM = WHEEL_CIRCUMFERENCE_M): number {
  if (!(cadenceRpm > 0)) return 0
  return (cadenceRpm / 60) * gearRatio(gear) * wheelM
}
