import type { IndoorWorkout } from './workout'

// The numbers behind a coach pick, in the rider's terms: what the workout asks of the body,
// and how today's form compares with the bands the coach reads.

/** Coggan power zones, as shares of FTP (upper bound of each zone) */
export const ZONES = [
  { key: 'z1', upTo: 0.55 },
  { key: 'z2', upTo: 0.75 },
  { key: 'z3', upTo: 0.9 },
  { key: 'z4', upTo: 1.05 },
  { key: 'z5', upTo: Infinity },
] as const
export type ZoneKey = typeof ZONES[number]['key']

export interface WorkoutStats {
  minutes: number
  /** Average and highest target, % FTP */
  avgPct: number
  peakPct: number
  /** Intensity factor (normalised power / FTP) and estimated training stress */
  intensity: number
  tss: number
  /** Minutes in each zone */
  zones: Record<ZoneKey, number>
  /** Where most of the time is spent: what the session trains */
  focus: ZoneKey
}

const zoneOf = (pct: number): ZoneKey => ZONES.find(z => pct <= z.upTo)!.key

/** Targets sampled each 10 s along the steps (ramps included); free-ride steps count as easy riding */
export function workoutStats(workout: IndoorWorkout): WorkoutStats | null {
  const ftp = workout.ftp
  if (!(ftp > 0) || !workout.steps.length) return null
  const zones: Record<ZoneKey, number> = { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 }
  let seconds = 0, sum = 0, fourth = 0, peak = 0
  for (const step of workout.steps) {
    const n = Math.max(1, Math.round(step.durationSec / 10))
    const dt = step.durationSec / n
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n
      const watts = step.kind === 'freeride' ? ftp * 0.6 : step.wattsStart + (step.wattsEnd - step.wattsStart) * f
      const pct = watts / ftp
      zones[zoneOf(pct)] += dt / 60
      seconds += dt
      sum += pct * dt
      fourth += pct ** 4 * dt
      peak = Math.max(peak, pct)
    }
  }
  if (!seconds) return null
  const intensity = (fourth / seconds) ** 0.25
  const focus = (Object.keys(zones) as ZoneKey[]).reduce((a, b) => {
    // The hard zones train the body even when they are a small share of the time
    const weight = (k: ZoneKey) => zones[k] * (k === 'z5' ? 4 : k === 'z4' ? 2 : k === 'z1' ? 0.5 : 1)
    return weight(b) > weight(a) ? b : a
  })
  return {
    minutes: Math.round(seconds / 60),
    avgPct: Math.round((100 * sum) / seconds),
    peakPct: Math.round(100 * peak),
    intensity: Math.round(intensity * 100) / 100,
    tss: Math.round((seconds / 3600) * intensity * intensity * 100),
    zones,
    focus,
  }
}

export type FormBand = 'fresh' | 'neutral' | 'training' | 'overload'

/** Form = fitness − fatigue (TSB). The usual bands: fresh above +5, productive between −10 and −30 */
export function formBand(form: number): FormBand {
  return form > 5 ? 'fresh' : form >= -10 ? 'neutral' : form >= -30 ? 'training' : 'overload'
}

export function formOf(ctl: number | null | undefined, atl: number | null | undefined, form?: number | null): number | null {
  if (form != null && Number.isFinite(form)) return form
  return ctl != null && atl != null && Number.isFinite(ctl) && Number.isFinite(atl) ? Math.round(ctl - atl) : null
}
