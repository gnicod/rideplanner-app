import type { IndoorWorkout, WorkoutStep } from './workout'

// Keep warm-up and cool-down intact. Use cumulative boundaries so rounding
// repeated intervals never changes the total duration by a few seconds.
export function fitWorkout<T extends { totalSeconds: number; steps: Pick<WorkoutStep, 'kind' | 'durationSec'>[]; tss?: IndoorWorkout['tss'] }>(plan: T, minutes: number): T {
  const totalSeconds = minutes * 60
  if (totalSeconds === plan.totalSeconds || !Number.isSafeInteger(totalSeconds) || minutes < 1) return plan
  const fixed = (kind: string) => kind === 'warmup' || kind === 'cooldown'
  const fixedSeconds = plan.steps.reduce((n, step) => n + (fixed(step.kind) ? step.durationSec : 0), 0)
  const target = totalSeconds - fixedSeconds
  if (target <= 0 || plan.totalSeconds <= fixedSeconds) return plan
  let original = 0
  let elapsed = 0
  const steps = plan.steps.map(step => {
    if (fixed(step.kind)) return step
    original += step.durationSec
    const end = Math.round(original * target / (plan.totalSeconds - fixedSeconds))
    const durationSec = end - elapsed
    elapsed = end
    return { ...step, durationSec }
  })
  if (elapsed !== target || steps.some(step => step.durationSec < 1)) return plan
  return { ...plan, totalSeconds, steps, tss: null }
}
