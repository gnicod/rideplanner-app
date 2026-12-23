// Synthetic elevation profiles for the balance harness and the tests: flat, rolling and
// mountain courses, seeded, sampled every 50 m like a DEM profile.

import type { ElevationSample } from '../climbs'
import { makeRng, range } from './rng'

/** 'hillclimb': uphill all the way (a short hill-climb race) */
export type ProfileKind = 'flat' | 'rolling' | 'mountain' | 'hillclimb'

export const PROFILE_KM: Record<ProfileKind, number> = { flat: 70, rolling: 70, mountain: 60, hillclimb: 8 }

/** Under this a course is short: its climbs are scaled to it (the long profiles are untouched) */
const SHORT_KM = 30

/** A smooth bump: rises over [a, b] by `gain` (cosine shape), then holds */
function ramp(x: number, a: number, b: number, gain: number): number {
  if (x <= a) return 0
  if (x >= b) return gain
  return (gain * (1 - Math.cos((Math.PI * (x - a)) / (b - a)))) / 2
}

/** A climb from `a` to `top` (m), `gain` metres, and its descent of the same length after */
function hill(x: number, a: number, top: number, gain: number, descent = top - a): number {
  return ramp(x, a, top, gain) - ramp(x, top, top + descent, gain)
}

export function syntheticProfile(kind: ProfileKind, seed = 1, km = PROFILE_KM[kind]): ElevationSample[] {
  const r = makeRng(seed * 31 + kind.length)
  const L = km * 1000
  const step = 50
  const hills: Array<{ a: number; top: number; gain: number; descent: number }> = []
  if (kind === 'flat') {
    // A couple of 20 m drags
    for (let i = 0; i < 2; i++) {
      const a = range(r, 0.15, 0.75) * L
      hills.push({ a, top: a + 800, gain: range(r, 12, 25), descent: 800 })
    }
  } else if (kind === 'hillclimb') {
    // One climb from the line to the top, 5.5–8 %
    hills.push({ a: 0, top: L, gain: L * range(r, 0.055, 0.08), descent: 1 })
  } else if (kind === 'rolling' && km < SHORT_KM) {
    // A short hilly circuit: punchy climbs of 400 m–1.5 km at 4–8 %, the last one 1.5–3 km out
    const n = Math.max(2, Math.round(km / 5))
    for (let i = 0; i < n; i++) {
      const len = Math.min(L * 0.12, range(r, 400, 1500))
      const a = i === n - 1 ? L - range(r, 1500, 3000) - len : ((i + 0.6) / (n + 0.4)) * L * 0.8
      hills.push({ a: Math.max(200, a), top: Math.max(200, a) + len, gain: (len * range(r, 4, 8)) / 100, descent: len * 1.2 })
    }
  } else if (kind === 'mountain' && km < SHORT_KM) {
    // A short summit finish: a flat run-in, then a climb of up to 6 km (half the course at most) to the line
    const lenF = Math.min(6000, L * 0.5)
    hills.push({ a: L - lenF, top: L, gain: lenF * range(r, 0.06, 0.08), descent: 1 })
  } else if (kind === 'rolling') {
    // Short punchy climbs, 1–3 km at 4–7 %, the last one 8–12 km from the finish
    const n = 5
    for (let i = 0; i < n; i++) {
      const len = range(r, 1000, 3000)
      const a = i === n - 1 ? L - range(r, 8000, 12000) - len : (0.1 + 0.15 * i + range(r, 0, 0.06)) * L
      hills.push({ a, top: a + len, gain: (len * range(r, 4, 7)) / 100, descent: len * 1.2 })
    }
  } else {
    // Two long climbs and a summit finish
    const c1 = 0.25 * L
    hills.push({ a: c1, top: c1 + 8000, gain: 8000 * range(r, 0.055, 0.07), descent: 8000 })
    const c2 = 0.55 * L
    hills.push({ a: c2, top: c2 + 6000, gain: 6000 * range(r, 0.06, 0.075), descent: 6000 })
    const lenF = 8000
    hills.push({ a: L - lenF, top: L, gain: lenF * range(r, 0.065, 0.08), descent: 1 })
  }
  const out: ElevationSample[] = []
  for (let x = 0; x <= L; x += step) {
    let e = 200 + 3 * Math.sin(x / 1700)
    for (const h of hills) e += hill(x, h.a, h.top, h.gain, h.descent)
    out.push({ distance: x, elevation: e })
  }
  return out
}
