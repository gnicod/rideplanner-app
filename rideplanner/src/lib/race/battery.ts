// The battery: W′ balance, Skiba 2 (differential) model.
//   above CP: W′bal falls by (P − CP)·dt
//   below CP: W′bal refills exponentially, dW′/dt = (W′ − W′bal)·(CP − P)/W′
// The refill is solved exactly over dt, so the result does not depend on the frame rate.
// An empty battery blows the rider up: they can only hold BLOWN_CP_SHARE of CP until it
// has refilled to RECOVER_SHARE. AI riders and the user share this model.

/** W′bal share at or under which the rider blows up */
export const BLOW_SHARE = 0.02
/** W′bal share the battery must refill to before a blown rider can surge again */
export const RECOVER_SHARE = 0.3
/** Share of CP a blown rider can hold */
export const BLOWN_CP_SHARE = 0.85

export interface Battery {
  /** Critical power, W */
  cp: number
  /** Full battery, J */
  wPrimeJ: number
  /** Battery left, J */
  wbal: number
  blown: boolean
  /** Refill speed multiplier (1 = Skiba 2; a baroudeur refills faster) */
  refill: number
}

export function makeBattery(cp: number, wPrimeJ: number, refill = 1): Battery {
  return { cp, wPrimeJ, wbal: wPrimeJ, blown: false, refill }
}

/** Battery left, 0–1 */
export function batteryShare(b: Pick<Battery, 'wbal' | 'wPrimeJ'>): number {
  return b.wPrimeJ > 0 ? b.wbal / b.wPrimeJ : 0
}

/**
 * Ride `powerW` for `dt` seconds. Returns 'blown' on the step the battery empties,
 * 'recovered' on the step a blown rider can surge again, otherwise null.
 */
export function drainBattery(b: Battery, powerW: number, dt: number): 'blown' | 'recovered' | null {
  if (powerW > b.cp) {
    b.wbal -= (powerW - b.cp) * dt
  } else {
    b.wbal = b.wPrimeJ - (b.wPrimeJ - b.wbal) * Math.exp((-(b.cp - powerW) * b.refill * dt) / b.wPrimeJ)
  }
  if (b.wbal < 0) b.wbal = 0
  if (b.wbal > b.wPrimeJ) b.wbal = b.wPrimeJ
  const share = b.wbal / b.wPrimeJ
  if (!b.blown && share <= BLOW_SHARE) {
    b.blown = true
    return 'blown'
  }
  if (b.blown && share >= RECOVER_SHARE) {
    b.blown = false
    return 'recovered'
  }
  return null
}

/** The most the rider can push right now: a blown rider is capped under CP */
export function powerCap(b: Battery, burstW: number): number {
  return b.blown ? b.cp * BLOWN_CP_SHARE : Math.max(b.cp, burstW)
}

/** Seconds a steady effort above CP lasts on the battery left (Infinity at or under CP) */
export function timeToEmpty(b: Pick<Battery, 'wbal' | 'cp'>, powerW: number): number {
  return powerW > b.cp ? b.wbal / (powerW - b.cp) : Infinity
}
