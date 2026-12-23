import type { IndoorWorkout, WorkoutStep } from './workout'
import { CYCLING, rows } from './readiness'

type Row = Record<string, unknown>
const object = (value: unknown) => rows([value])[0] as Row | undefined
const positive = (value: unknown, max: number): value is number =>
  typeof value === 'number' && value > 0 && value <= max

// https://forum.intervals.icu/t/downloading-planned-workouts-from-the-api/93737
// Never substitute guessed targets or drop part of a session to make it rideable.
function structured(doc: Row | undefined, id: string, name: string, date: string): IndoorWorkout | null {
  if (!doc || (doc.target && !['AUTO', 'POWER'].includes(String(doc.target)))) return null
  const ftp = positive(doc.ftp, 1000) ? doc.ftp : 0
  const steps: WorkoutStep[] = []
  let totalSeconds = 0
  function append(input: unknown, rep?: WorkoutStep['rep']): boolean {
    if (!Array.isArray(input) || !input.length || input.length > 500) return false
    for (const raw of input) {
      const s = object(raw)
      if (!s || s.until_lap_press || s.maxeffort || steps.length >= 500) return false
      if (s.steps || s.reps) {
        if (rep || !positive(s.reps, 100) || !Number.isInteger(s.reps)) return false
        for (let n = 1; n <= s.reps; n++) if (!append(s.steps, { n, of: s.reps })) return false
        continue
      }
      if (!positive(s.duration, 86400) || !Number.isInteger(s.duration)) return false
      totalSeconds += s.duration
      if (totalSeconds > 86400) return false
      const power = object(s.power)
      const resolved = object(s._power)
      const watts = (key: string) => {
        if (s.freeride) return 0
        if (resolved) return resolved[key]
        const target = power?.[key]
        if (typeof target !== 'number') return
        if (power?.units === '%ftp' && ftp) return (target * ftp) / 100
        if (power?.units === 'w') return target
      }
      const start = watts(s.ramp ? 'start' : 'value')
      const end = s.ramp ? watts('end') : start
      if (
        typeof start !== 'number' ||
        typeof end !== 'number' ||
        ![start, end].every(w => Number.isFinite(w) && w >= 0 && w <= 4000)
      )
        return false
      const cadence = object(s.cadence)
      const low = cadence?.start ?? cadence?.value
      const high = cadence?.end ?? cadence?.value
      steps.push({
        index: steps.length,
        durationSec: s.duration,
        rep,
        kind: s.freeride
          ? 'freeride'
          : s.warmup
            ? 'warmup'
            : s.cooldown
              ? 'cooldown'
              : s.ramp
                ? 'ramp'
                : s.intensity === 'interval'
                  ? 'on'
                  : ['rest', 'recovery'].includes(String(s.intensity))
                    ? 'off'
                    : 'steady',
        wattsStart: Math.round(start),
        wattsEnd: Math.round(end),
        powerStart: ftp ? start / ftp : 0,
        powerEnd: ftp ? end / ftp : 0,
        ...(positive(low, 250) && positive(high, 250) && { cadence: { low, high } }),
      })
    }
    return true
  }
  if (!append(doc.steps)) return null
  return {
    id,
    name,
    date,
    ftp,
    source: 'intervals-doc',
    description: null,
    tss: null,
    steps,
    totalSeconds,
  }
}

export function scheduledWorkout(input: unknown, date: string, activities: unknown = []) {
  const paired = new Set(rows(activities).map(activity => activity.paired_event_id))
  // start_date_local is already a wall-clock time. Never reinterpret it in the server zone.
  const [event] = rows(input)
    .filter(
      e =>
        e.category === 'WORKOUT' &&
        typeof e.type === 'string' &&
        CYCLING.has(e.type) &&
        typeof e.start_date_local === 'string' &&
        e.start_date_local.startsWith(date + 'T') &&
        Number.isFinite(Date.parse(e.start_date_local)) &&
        !e.paired_activity_id &&
        !paired.has(e.id) &&
        !e.completed &&
        !e.cancelled &&
        !e.deleted &&
        positive(e.id, Number.MAX_SAFE_INTEGER) &&
        Number.isInteger(e.id),
    )
    .sort((a, b) => String(a.start_date_local).localeCompare(String(b.start_date_local)) || Number(a.id) - Number(b.id))
  if (!event) return null
  const name = typeof event.name === 'string' && event.name.trim() ? event.name.trim() : 'Intervals.icu'
  const doc = object(event.workout_doc)
  const workout = structured(doc, 'icu-' + String(event.id), name, date)
  const seconds = doc?.duration ?? event.moving_time
  return {
    date,
    name,
    workout,
    seconds: workout?.totalSeconds ?? (positive(seconds, 86400) ? seconds : null),
  }
}
