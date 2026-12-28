import { chooseSession, dailyPick, trainingWeek, type DailyHistory } from './daily-coach'
import { SESSIONS, matchingSessions, type Intensity, type RideSession } from './ride-workouts'
import { localDate } from './workout'

export const GOALS = ['endurance', 'climbing', 'ftp', 'weightLoss'] as const
export const DURATIONS = [20, 30, 45, 60] as const
export type Duration = typeof DURATIONS[number]

export interface TrainingPlan {
  goal: typeof GOALS[number]
  rides: number
  minutes: Duration
  /** Monday first. Zero inherits the usual session length. */
  dayMinutes?: (Duration | 0)[]
  /** Monday is zero. Extra available days can absorb missed rides. */
  days: number[]
  startsOn: string
  skipDate?: string
  eventDate?: string
  changes?: { date: string; intensity: Intensity | 'off' }[]
}

export type PlanDay = {
  day: Date
  date: string
  status: 'done' | 'off' | 'missed' | 'skipped' | 'rest' | 'ride'
  session?: RideSession
  movedFrom?: Date
}

export function minutesFor(plan: TrainingPlan, day: Date) {
  return plan.dayMinutes?.[(day.getDay() + 6) % 7] || plan.minutes
}

export function sessionFor(minutes: Duration, intensity: Intensity): RideSession {
  return matchingSessions(minutes, intensity)[0]
}

function trainingDays(history: DailyHistory, at: number) {
  const completed = new Set(history.rides.filter(r => r.review?.completed && Date.parse(r.startedAt) <= history.asOf)
    .map(r => localDate(new Date(r.startedAt))))
  return trainingWeek(history.rides, at).days.map(day => ({
    ...day, trained: completed.has(day.date) || day.movingS >= 1200,
  }))
}

// Compare against the current target. We don't have past versions of the plan.
export function goalWeeks(plan: TrainingPlan, history: DailyHistory, previousWeeks: number) {
  const end = new Date(history.asOf)
  const weeks: number[] = []
  for (let i = 0; i <= previousWeeks; i++) {
    const days = trainingDays(history, end.getTime())
    if (days[6].date < plan.startsOn) break
    weeks.unshift(days.filter(day => day.trained).length)
    end.setTime(days[0].day.getTime())
    end.setDate(end.getDate() - 1)
    end.setHours(23, 59, 59, 999)
  }
  return weeks
}

// A saved plan is a recurring goal. Derive dates from actual rides each time
// instead of writing new calendar events when a rider opens another device.
export function planWeek(plan: TrainingPlan, history: DailyHistory) {
  const { rides, asOf } = history
  const today = localDate(new Date(asOf))
  const readiness = history.direct?.readiness
  const verdict = readiness?.date === today && readiness.confidence !== 'low' ? readiness.verdict : null
  const days: PlanDay[] = trainingDays(history, asOf).map(({ day, date, trained }) => ({
    day, date, status: trained ? 'done'
      : plan.skipDate === date ? 'skipped' : date === today && verdict === 'rest' ? 'rest' : 'off',
  }))
  const current = days.find(d => d.date === today)!
  const done = days.filter(d => d.status === 'done').length
  const available = days.filter((d, index) => plan.days.includes(index) && d.date >= plan.startsOn)
  const count = Math.min(plan.rides, available.length)
  // Anchor the first and last sessions, spreading the others across spare days.
  const preferred = Array.from({ length: count }, (_, i) =>
    available[Math.round(i * (available.length - 1) / Math.max(1, count - 1))])
  const exceptions = new Map(plan.changes?.map(c => [c.date, c.intensity]))
  const reserved = days.filter(d => d.date >= today && d.status === 'off' &&
    exceptions.has(d.date) && exceptions.get(d.date) !== 'off').length
  const open = available.filter(d => d.date >= today && d.status === 'off' &&
    !exceptions.has(d.date) && d.date !== plan.eventDate)
  const remaining = Math.min(open.length, Math.max(0, plan.rides - done - reserved))
  const daily = dailyPick(rides, minutesFor(plan, current.day), asOf, verdict === 'easy')
  const light = ['race', 'hard', 'outdoor', 'recent', 'tired'].includes(daily.reason)
  let previous = -2
  let assigned = 0
  let deferred: RideSession | undefined
  for (const [index, day] of open.entries()) {
    if (assigned >= remaining) break
    const slot = assigned + done
    const target = preferred[slot] ?? preferred.at(-1)!
    if (day.date < target.date && open.length - index > remaining - assigned) continue
    const weekday = days.indexOf(day)
    // Adapt day roles to the local catalogue. The first work
    // session fits the goal. Consecutive training days get lighter work.
    const adjacent = previous === weekday - 1 || days[weekday - 1]?.status === 'done'
    const quality = (plan.goal === 'ftp' || plan.goal === 'climbing') &&
      (slot === 0 || (plan.rides >= 4 && slot === 2))
    let intensity: Intensity = 'endurance'
    if (day === current && light && quality) {
      deferred = sessionFor(minutesFor(plan, day.day), plan.goal === 'ftp' && slot === 0 ? 'intervals' : 'tempo')
    }
    if (adjacent || (day === current && light)) intensity = 'recovery'
    else if (quality) intensity = plan.goal === 'ftp' && slot === 0 ? 'intervals' : 'tempo'
    day.status = 'ride'
    day.session = sessionFor(minutesFor(plan, day.day), intensity)
    if (target.date < day.date && target.status !== 'done') {
      day.movedFrom = target.day
    }
    previous = weekday
    assigned++
  }
  for (const day of preferred) {
    if (day.date < today && day.status === 'off') day.status = 'missed'
  }
  // Apply confirmed exceptions after assigning the recurring week. A swap
  // cannot displace an actual ride, a skip, or today's recovery guard.
  for (const day of days) {
    if (day.date < today || ['done', 'skipped', 'rest'].includes(day.status)) continue
    const override = exceptions.get(day.date)
    const until = plan.eventDate ? (Date.parse(plan.eventDate) - Date.parse(day.date)) / 86400000 : null
    if (override || until === 0) {
      day.movedFrom = undefined
      if (!override || override === 'off' || until === 0) {
        day.session = undefined
        day.status = 'off'
      } else {
        day.status = 'ride'
        day.session = sessionFor(minutesFor(plan, day.day), override)
      }
    }
    if (day.session && (day === current && light || until !== null && until >= 1 && until <= 2)) {
      day.session = sessionFor(minutesFor(plan, day.day), 'recovery')
    }
  }
  // Rotate after applying swaps, rest days and the pre-event taper.
  const upcoming: RideSession[] = []
  for (const day of days) {
    if (!day.session) continue
    day.session = chooseSession(minutesFor(plan, day.day), SESSIONS[day.session].intensity, rides, asOf, plan.goal, upcoming)
    upcoming.push(day.session)
  }
  assigned = days.filter(d => d.session).length
  const moved = days.filter(d => d.movedFrom).length
  const spare = deferred && available.find(d => d.date > today && d.status === 'off' && !exceptions.has(d.date)
    && (!plan.eventDate || Date.parse(plan.eventDate) - Date.parse(d.date) > 2 * 86400000))
  if (deferred && spare) deferred = chooseSession(minutesFor(plan, spare.day), SESSIONS[deferred].intensity, rides, asOf, plan.goal)
  const proposal = spare && deferred && moveSession(plan, { ...current, session: deferred }, spare, today)
  return {
    suggestion: proposal && spare && deferred && proposal !== plan ? { plan: proposal, day: spare.day, session: deferred } : null,
    days, current, done, moved, remaining: assigned,
    shortfall: Math.max(0, plan.rides - done - assigned),
    next: days.find(d => d.date > today && d.session),
  }
}

export type TrainingWeek = ReturnType<typeof planWeek>

export function moveSession(plan: TrainingPlan, from: PlanDay, to: PlanDay, today: string): TrainingPlan {
  if (!from.session || from.date === to.date || from.date < today || to.date < today ||
    to.date < plan.startsOn || ['done', 'skipped', 'rest'].includes(to.status) || to.date === plan.eventDate) return plan
  const changes = (plan.changes ?? []).filter(c => c.date >= today && c.date !== from.date && c.date !== to.date)
  if (changes.length > 88) return plan
  changes.push({ date: from.date, intensity: to.session ? SESSIONS[to.session].intensity : 'off' },
    { date: to.date, intensity: SESSIONS[from.session].intensity })
  return { ...plan, changes }
}
