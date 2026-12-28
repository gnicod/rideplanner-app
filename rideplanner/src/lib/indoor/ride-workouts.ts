import { localDate, type IndoorWorkout, type StepKind } from './workout'

// Keep the three one-tap choices on Today, with the full selection in Workouts.
export const RIDE_SESSIONS = ['recovery', 'form', 'progressive'] as const
export const INTENSITIES = ['recovery', 'endurance', 'tempo', 'intervals'] as const
export type Intensity = typeof INTENSITIES[number]

function block(minutes: number, pct: number, kind: StepKind = 'steady', end = pct, rpm?: number) {
  return {
    kind, durationSec: minutes * 60, powerStart: pct / 100, powerEnd: end / 100,
    ...(rpm ? { cadence: { low: rpm - 5, high: rpm + 5 } } : {}),
  }
}

function session(intensity: Intensity, ...blocks: ReturnType<typeof block>[]) {
  const steps = blocks.map((step, index) => ({ ...step, index }))
  const totalSeconds = steps.reduce((sum, step) => sum + step.durationSec, 0)
  const peak = Math.round(100 * Math.max(...steps.map(step => Math.max(step.powerStart, step.powerEnd))))
  return { intensity, steps, totalSeconds, minutes: totalSeconds / 60, peak }
}

const warmup = (minutes: number) => block(minutes, 55, 'warmup')
const cooldown = (minutes: number) => block(minutes, 50, 'cooldown')

function repeats(count: number, work: ReturnType<typeof block>, rest: ReturnType<typeof block>) {
  return Array.from({ length: count * 2 - 1 }, (_, i) => i % 2 === 0 ? work : rest)
}

// IntervalAI web/src/lib/coach/workouts/{recovery,endurance,tempo,sweetspot,threshold}.ts
export const SESSIONS = {
  quickSpin: session('recovery', block(20, 50)),
  quickBase: session('endurance', warmup(4), block(12, 65), cooldown(4)),
  quickTempo: session('tempo', warmup(5), block(11, 80), cooldown(4)),
  quickReps: session('intervals', warmup(5), ...repeats(3, block(2, 95, 'on'), block(2, 55, 'off')), cooldown(5)),
  recovery: session('recovery', block(30, 55)),
  flush: session('recovery', block(45, 52)),
  coffee: session('recovery', block(60, 58)),
  easy: session('endurance', block(30, 65)),
  form: session('endurance', block(10, 60, 'warmup'), block(10, 65, 'steady', 65, 95),
    block(10, 68, 'steady', 68, 85), block(10, 70, 'steady', 70, 90), block(5, 55, 'cooldown')),
  progressive: session('endurance', block(60, 55, 'ramp', 72)),
  steadyTempo: session('tempo', warmup(5), block(20, 82), cooldown(5)),
  risingTempo: session('tempo', warmup(8), block(30, 72, 'ramp', 88), cooldown(7)),
  staircase: session('tempo', warmup(10), block(20, 78), block(15, 82), block(10, 86), cooldown(5)),
  sweetSpot: session('intervals', warmup(5), block(10, 90, 'on'), block(2, 50, 'off'), block(10, 90, 'on'), cooldown(3)),
  ladder: session('intervals', warmup(8), block(6, 90, 'on'), block(2, 50, 'off'), block(8, 90, 'on'),
    block(2, 50, 'off'), block(10, 90, 'on'), block(2, 50, 'off'), cooldown(7)),
  threshold: session('intervals', warmup(10), block(20, 95, 'on'), block(5, 50, 'off'), block(20, 95, 'on'), cooldown(5)),
  // Catalogue order breaks ties when the coach has no recent completions.
  unwind: session('recovery', block(5, 45, 'ramp', 55), block(15, 55), block(10, 55, 'ramp', 40)),
  spinUps: session('endurance', warmup(5),
    ...repeats(5, block(1, 70, 'on', 70, 100), block(3, 62, 'off', 62, 85)), block(3, 62), cooldown(5)),
  endurancePyramid: session('endurance', warmup(5), block(4, 62), block(4, 68), block(4, 74),
    block(4, 68), block(4, 62), cooldown(5)),
  tempoReps: session('tempo', warmup(6), ...repeats(3, block(5, 85, 'on'), block(2, 60, 'off')), cooldown(5)),
  seatedClimbs: session('tempo', warmup(6),
    ...repeats(2, block(8, 80, 'on', 80, 70), block(3, 55, 'off')), cooldown(5)),
  shortThreshold: session('intervals', warmup(7),
    ...repeats(3, block(4, 100, 'on'), block(3, 55, 'off')), cooldown(5)),
  twoMinuteReps: session('intervals', block(7, 50, 'ramp', 75),
    ...repeats(5, block(2, 110, 'on'), block(2, 55, 'off')), cooldown(5)),
  steadyPairs: session('endurance', warmup(5), block(9, 67), block(2, 55, 'off'), block(9, 67), cooldown(5)),
  steadyTriples: session('endurance', warmup(6),
    ...repeats(3, block(10, 68), block(2, 55, 'off')), cooldown(5)),
  steadyDistance: session('endurance', warmup(6),
    ...repeats(3, block(15, 68), block(2, 55, 'off')), cooldown(5)),
  hiitMinute: session('intervals', block(9, 50, 'ramp', 75),
    ...repeats(6, block(1, 115, 'on'), block(2, 50, 'off')), cooldown(5)),
  hiitThree: session('intervals', block(10, 50, 'ramp', 75),
    ...repeats(5, block(3, 108, 'on'), block(3, 50, 'off')), cooldown(8)),
  thirtyThirty: session('intervals', block(8, 50, 'ramp', 75),
    ...repeats(8, block(0.5, 120, 'on'), block(0.5, 55, 'off')), block(3, 50, 'off'),
    ...repeats(8, block(0.5, 120, 'on'), block(0.5, 55, 'off')), cooldown(4)),
}
export type RideSession = keyof typeof SESSIONS

export function matchingSessions(minutes: number, intensity: Intensity | 'all'): RideSession[] {
  return (Object.keys(SESSIONS) as RideSession[]).filter(id => {
    const session = SESSIONS[id]
    return (!minutes || session.minutes === minutes) && (intensity === 'all' || intensity === session.intensity)
  })
}

export function rideWorkout(id: RideSession, name: string, ftp?: number | null, date = localDate()): IndoorWorkout | null {
  if (ftp == null || !Number.isFinite(ftp) || ftp < 50 || ftp > 700) return null
  const { totalSeconds, steps } = SESSIONS[id]
  return {
    id: 'rideplanner:' + id + ':' + date, source: 'rideplanner', name, date, ftp,
    description: null, tss: null, totalSeconds,
    steps: steps.map(step => ({
      ...step, wattsStart: Math.round(ftp * step.powerStart), wattsEnd: Math.round(ftp * step.powerEnd),
    })),
  }
}
