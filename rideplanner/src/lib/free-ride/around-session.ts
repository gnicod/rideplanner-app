import { queueWorkout, type WorkoutPick } from '../indoor/erg-selection'
import { rideWorkout, SESSIONS, type RideSession } from '../indoor/ride-workouts'
import { localDate } from '../indoor/workout'

/** The key the around-the-world ride reads its queued workout from */
export const AROUND_ROUTE_ID = 'around'
export const AROUND_MINUTES = [20, 30, 45, 60, 90] as const
/** Endurance pace for a time goal, as a share of FTP */
const TIME_PACE = 0.65
/** A gentle pacer when the rider has no FTP yet */
const DEFAULT_WATTS = 150

export type AroundSession = { kind: 'free' } | { kind: 'time'; minutes: number } | { kind: 'workout'; id: RideSession }

export function parseSession(value: string): AroundSession {
  if (value.startsWith('time:')) {
    const minutes = Number(value.slice(5))
    if ((AROUND_MINUTES as readonly number[]).includes(minutes)) return { kind: 'time', minutes }
  }
  if (value.startsWith('workout:') && value.slice(8) in SESSIONS) return { kind: 'workout', id: value.slice(8) as RideSession }
  return { kind: 'free' }
}

export function sessionValue(session: AroundSession): string {
  return session.kind === 'time' ? 'time:' + session.minutes : session.kind === 'workout' ? 'workout:' + session.id : 'free'
}

/** A steady endurance block of the chosen length, followed as a pacer (the rider can switch to ERG in Get ready) */
export function timeGoal(minutes: number, name: string, ftp?: number | null, date = localDate()): WorkoutPick {
  const rider = ftp != null && Number.isFinite(ftp) && ftp >= 50 && ftp <= 700 ? ftp : 0
  const valid = rider > 0
  const watts = valid ? Math.round(rider * TIME_PACE) : DEFAULT_WATTS
  const durationSec = minutes * 60
  return {
    mode: 'pacer',
    workout: {
      id: 'around:time:' + minutes + ':' + date, date, name, description: null, source: 'manual',
      totalSeconds: durationSec, ftp: rider, tss: null,
      steps: [{ index: 0, kind: 'steady', durationSec, powerStart: valid ? TIME_PACE : 1, powerEnd: valid ? TIME_PACE : 1, wattsStart: watts, wattsEnd: watts }],
    },
  }
}

/** The pick for a session, or null for a free ride (or a workout without an FTP) */
export function sessionPick(session: AroundSession, name: string, ftp?: number | null): WorkoutPick | null {
  if (session.kind === 'time') return timeGoal(session.minutes, name, ftp)
  if (session.kind === 'workout') {
    const workout = rideWorkout(session.id, name, ftp)
    return workout ? { workout, mode: 'pacer' } : null
  }
  return null
}

/** Hand the chosen session to the next around-the-world ride (in memory, one minute) */
export function queueAroundSession(session: AroundSession, name: string, ftp?: number | null): void {
  const pick = sessionPick(session, name, ftp)
  if (pick) queueWorkout(AROUND_ROUTE_ID, pick)
}
