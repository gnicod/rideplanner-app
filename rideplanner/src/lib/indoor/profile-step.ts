import { cadenceLabel, validCadence } from './cadence-target'
import type { WorkoutStep } from './workout'

export type ProfileStep = Pick<WorkoutStep, 'index' | 'kind' | 'durationSec' | 'powerStart' | 'powerEnd' | 'cadence'>
  & Partial<Pick<WorkoutStep, 'wattsStart' | 'wattsEnd'>>

export function profileTargets(step: ProfileStep, ftp?: number | null, scale = 1) {
  const watts = ftp && ftp > 0 ? ftp : null
  const start = step.wattsStart ?? (watts && Math.round(watts * step.powerStart))
  const end = step.wattsEnd ?? (watts && Math.round(watts * step.powerEnd))
  const range = (a: number, b: number, unit: string) => a === b ? a + unit : a + ' → ' + b + unit
  const power = step.kind === 'freeride' ? null
    : start != null && end != null ? range(Math.round(start * scale), Math.round(end * scale), ' W')
      : range(Math.round(step.powerStart * 100), Math.round(step.powerEnd * 100), '% FTP')
  const seconds = Math.round(step.durationSec)
  const duration = [seconds >= 60 && Math.floor(seconds / 60) + ' min', seconds % 60 && seconds % 60 + ' s']
    .filter(Boolean).join(' ')
  return { power, cadence: validCadence(step.cadence) ? cadenceLabel(step.cadence) : null, duration }
}
