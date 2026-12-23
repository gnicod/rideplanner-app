export type WorkoutStepKind = 'warmup' | 'steady' | 'on' | 'off' | 'ramp' | 'cooldown' | 'freeride'

export interface WorkoutStep {
  index: number
  kind: WorkoutStepKind
  durationSec: number
  powerStart: number
  powerEnd: number
  wattsStart: number
  wattsEnd: number
  cadence?: { low: number; high: number }
  rep?: { n: number; of: number }
}

export interface IndoorWorkout {
  id: string
  date: string
  name: string
  description: string | null
  ftp: number
  totalSeconds: number
  tss: number | null
  source: 'intervals-doc'
  steps: WorkoutStep[]
}
