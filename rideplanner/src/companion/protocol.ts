import type { RideSession } from '../lib/indoor/ride-workouts'
import type { WorkoutMode } from '../lib/indoor/erg-selection'

import type { SceneState } from './scene'
import type { LiveNotice } from '../lib/indoor/live-notices'
import type { RaceHud } from '../lib/race/race-view'
import type { RaceErgSnapshot } from '../lib/race/race-erg'
import { stepTarget } from '../lib/indoor/erg-workout'
import type { ErgWorkoutView } from '../components/indoor/use-erg-workout'
import type { JunctionAhead } from '../lib/free-ride/turns'
import type { ControllerAction } from '../lib/indoor/controller-map'
import { GEAR_COUNT } from '../lib/indoor/gears'

export type RaceErgCommand = 'toggle' | 'up5' | 'down5' | number

export interface WorkoutLaunch {
  session: RideSession
  mode: WorkoutMode
}

export interface LaunchMenu {
  phase: 'choose' | 'ready'
  choices: string[]
  devices?: string
  workouts?: 'enabled' | 'needsFtp'
  cards?: { kind: 'race' | 'stage' | 'free' | 'today'; cover: string; detail: string }[]
}

export interface Link {
  launchers?: (LaunchMenu & { id: string; name: string })[]
  rides?: { id: string; name: string }[]
  status: 'idle' | 'authError' | 'connecting' | 'invite' | 'confirm' | 'online' | 'waiting' | 'ended'
  code?: string
  match?: string
}

export interface Frame {
  scene?: SceneState
  notice?: LiveNotice
  race: RaceHud | null
  raceErg?: RaceErgSnapshot | null
  radioVolume?: number
  stamp: number
  name: string
  paused: boolean
  blocked: boolean
  hidden: boolean
  training: boolean
  erg: boolean
  power: number | null
  speedKmh?: number
  rpm?: number
  bpm?: number
  distance: number
  localM: number
  rider: [number, number]
  climb?: { start: number; top: number; grade: number }
  grade: number
  gear: number
  elapsed: number
  turns: boolean
  ahead: JunctionAhead | null
  profile: number[]
  workout: ReturnType<typeof workoutFrame>
  finished: boolean
}

export function workoutFrame(active: ErgWorkoutView | null) {
  if (!active) return null
  const { pos, workout, paused, scale } = active
  const { step, next } = pos
  return {
    name: workout.name.slice(0, 120), paused, ftp: workout.ftp, scale, easedStep: active.eased ? step?.index : undefined,
    elapsed: pos.elapsed, total: pos.total, progress: pos.progress,
    cadence: step?.cadence, held: active.held,
    index: pos.index, kind: step?.kind, rep: step?.rep,
    left: pos.stepRemaining, duration: step?.durationSec, target: pos.targetW,
    next: next && { kind: next.kind, duration: next.durationSec, cadence: next.cadence, watts: stepTarget(next, 0, scale) },
    // Bound payloads even for imported sessions with many intervals.
    steps: workout.steps.length > 200 ? [] : workout.steps.map(({ index, kind, durationSec, powerStart, powerEnd, wattsStart, wattsEnd, cadence }) =>
      ({ index, kind, durationSec, powerStart, powerEnd, wattsStart, wattsEnd, cadence })),
  }
}

export function allowed(f: Frame, action: ControllerAction) {
  if (f.blocked || action === 'none') return false
  if (action === 'harder') return f.raceErg?.active ? f.raceErg.index < f.raceErg.total - 1 : !f.erg && f.gear < GEAR_COUNT
  if (action === 'softer') return f.raceErg?.active ? f.raceErg.index > 0 : !f.erg && f.gear > 1
  if (action === 'lap') return f.training && !f.paused
  if (action === 'turnLeft' || action === 'turnRight') {
    return f.turns && (!f.ahead || (action === 'turnLeft' ? f.ahead.left : f.ahead.right))
  }
  return true
}

export function clock(seconds: number) {
  const time = Math.max(0, Math.ceil(seconds))
  return Math.floor(time / 60) + ':' + String(time % 60).padStart(2, '0')
}
