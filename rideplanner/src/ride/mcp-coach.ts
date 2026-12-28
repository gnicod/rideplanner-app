import type { RacingRequest } from './mcp-racing'
import type { HistoryRequest } from './mcp-history'
import type { LibraryRequest } from './mcp-library'
import type { DirectorRequest } from './mcp-director'
import { currentOwner, DEVICE } from '../lib/access'
import { dailyPick, trainingWeek, type DailyHistory } from '../lib/indoor/daily-coach'
import { intervalsContext } from '../lib/indoor/intervals'
import { readHistory, readPlan, savePlan } from '../lib/indoor/plan-sync'
import type { TokenGetter } from '../lib/indoor/ride-sync'
import { rideWorkout, INTENSITIES, SESSIONS, type Intensity, type RideSession } from '../lib/indoor/ride-workouts'
import { DURATIONS, GOALS, minutesFor, moveSession, planWeek, type Duration, type TrainingPlan } from '../lib/indoor/weekly-plan'
import { localDate } from '../lib/indoor/workout'
import { localRaces } from '../lib/race/race-local'
import { computeUcrStandings } from '../lib/race/ucr'

const weekdays = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
type Availability = Partial<Record<typeof weekdays[number], Duration | 'off' | 'default'>>

function setAvailability(plan: TrainingPlan, changes: Availability) {
  const days = new Set(plan.days)
  const dayMinutes = plan.dayMinutes?.slice() ?? Array<Duration | 0>(7).fill(0)
  if (!changes || !Object.keys(changes).length) throw Error('Specify at least one weekday.')
  for (const [key, value] of Object.entries(changes)) {
    const day = weekdays.findIndex(d => d === key)
    if (day < 0 || (value !== 'off' && value !== 'default' && !DURATIONS.includes(value))) throw Error('Invalid weekday or duration.')
    if (value === 'off') days.delete(day)
    else days.add(day)
    dayMinutes[day] = typeof value === 'number' ? value : 0
  }
  if (!Number.isInteger(plan.rides) || plan.rides < 1 || plan.rides > 6 || days.size < plan.rides) {
    throw Error('Select enough available weekdays or lower the weekly rides target.')
  }
  return { ...plan, days: [...days].sort(), dayMinutes }
}

type Request =
  | RacingRequest | HistoryRequest | LibraryRequest
  | { name: 'ride_connection' }
  | { name: 'ride_training_block'; args: { weeks: number } }
  | { name: 'ride_set_availability'; args: { availability: Availability; rides?: number; save: boolean } }
  | { name: 'ride_move_workout'; args: { from: string; to: string; save: boolean } }
  | DirectorRequest
  | { name: 'ride_set_event'; args: { date: string | null; save: boolean } }
  | { name: 'ride_coach_today' | 'ride_review_training' }
  | { name: 'ride_get_form' | 'ride_get_classification'; args: Record<string, never> }
  | { name: 'ride_get_week'; args: { date?: string } }
  | { name: 'ride_plan_week'; args: Pick<TrainingPlan, 'goal' | 'minutes' | 'rides' | 'days'> & { save: boolean; availability?: Availability } }
  | { name: 'ride_update_workout'; args: { date: string; intensity: Intensity | 'off' | 'automatic'; save: boolean } }

export function calendar(request: Request, original: TrainingPlan | null, history: DailyHistory) {
  const today = localDate(new Date(history.asOf))
  const date = request.name === 'ride_move_workout' ? request.args.from
    : request.name === 'ride_set_event' || request.name === 'ride_update_workout' || request.name === 'ride_get_week'
    ? request.args.date ?? today : today
  const at = new Date(date + 'T12:00:00')
  if (!Number.isFinite(at.getTime())) throw Error('Invalid date.')
  const monday = trainingWeek([], at.getTime()).days[0]
  if (localDate(at) !== date || monday.date < trainingWeek([], history.asOf).days[0].date ||
      (request.name === 'ride_update_workout' && date < today)) throw Error('Use this week or a future week. Edits must be today or later.')
  let plan = original
  if (request.name === 'ride_plan_week') {
    const { goal, minutes, rides, days } = request.args
    if (!GOALS.includes(goal) || !DURATIONS.includes(minutes) || !Number.isInteger(rides) || rides < 1 || rides > 6 ||
        !Array.isArray(days) || days.some(d => !Number.isInteger(d) || d < 0 || d > 6) ||
        new Set(days).size !== days.length || rides > days.length) throw Error('Choose enough distinct available weekdays for the requested rides.')
    plan = { ...original, goal, minutes, rides, days, startsOn: today }
    if (request.args.availability) plan = setAvailability(plan, request.args.availability)
  } else if (request.name === 'ride_set_availability') {
    if (!plan) throw Error('Create a weekly plan first with ride_plan_week.')
    plan = setAvailability({ ...plan, rides: request.args.rides ?? plan.rides }, request.args.availability)
  } else if (request.name === 'ride_move_workout') {
    if (!plan) throw Error('Create a weekly plan first with ride_plan_week.')
    const before = planWeek(plan, { ...history, asOf: monday.date > today ? monday.day.getTime() : history.asOf })
    const from = before.days.find(d => d.date === request.args.from)
    const to = before.days.find(d => d.date === request.args.to)
    if (!from?.session || !to) throw Error('Choose a planned ride and another day in that same week.')
    const moved = moveSession(plan, from, to, today)
    if (moved === plan) throw Error('Coach cannot move this session. Check protected dates and available overrides.')
    plan = moved
  } else if (request.name === 'ride_set_event') {
    if (!plan) throw Error('Create a weekly plan first with ride_plan_week.')
    if (date < today || (request.args.date !== null && date < plan.startsOn)) throw Error('Choose today or a future date in the plan.')
    plan = { ...plan, eventDate: request.args.date ?? undefined }
  } else if (request.name === 'ride_update_workout') {
    if (!plan) throw Error('Create a weekly plan first with ride_plan_week.')
    const { intensity } = request.args
    if (!request.args.date || ![...INTENSITIES, 'off', 'automatic'].includes(intensity) ||
        date < plan.startsOn || date === plan.eventDate) throw Error('Choose a valid intensity and a non-event date in the plan.')
    const changes = (plan.changes ?? []).filter(c => c.date >= today && c.date !== date)
    if (intensity !== 'automatic') changes.push({ date, intensity })
    if (changes.length > 90) throw Error('Clear a date override first. Ride supports 90 changes.')
    plan = { ...plan, changes }
  } else if (request.name !== 'ride_get_week') throw Error('Unknown Ride tool.')

  // Project future weeks from Monday, so earlier sessions do not appear missed.
  const week = planWeek(plan ?? { goal: 'endurance', minutes: 45, days: [], rides: 0, startsOn: today },
    { ...history, asOf: monday.date > today ? monday.day.getTime() : history.asOf })
  const days = week.days.map(({ date, status, session, day }, index) => ({
    weekday: weekdays[index], availableMinutes: plan?.days.includes(index) ? minutesFor(plan, day) : null,
    date, status, session, intensity: session && SESSIONS[session].intensity, minutes: session && SESSIONS[session].minutes,
  }))
  if (request.name === 'ride_update_workout') {
    const selected = days.find(d => d.date === date)!
    const wanted = request.args.intensity
    if (['done', 'rest', 'skipped'].includes(selected.status) ||
        (wanted !== 'automatic' && (selected.intensity ?? 'off') !== wanted)) {
      throw Error('Coach protects completed rides, skipped days, rest and recovery. Choose another date or intensity.')
    }
  }
  return { plan, days, shortfall: week.shortfall }
}

export function todayBrief(history: DailyHistory, plan: TrainingPlan | null, ftp?: number | null) {
  const { rides, asOf, direct } = history
  const today = localDate(new Date(asOf))
  const readiness = direct?.readiness
  const verdict = readiness?.date === today && readiness.confidence !== 'low' ? readiness.verdict : null
  const pick = dailyPick(rides, plan ? minutesFor(plan, new Date(asOf)) : 45, asOf, verdict === 'easy')
  const current = plan && planWeek(plan, history).current
  const reason = current?.status === 'done' || pick.reason === 'completed' ? 'completed'
    : verdict === 'rest' ? 'rest' : plan?.eventDate === today ? 'event'
      : current && !current.session ? current.status : null
  if (reason) return { today, reason, verdict, session: null, steps: [] }
  const session = current?.session ?? pick.id
  return { today, verdict, source: current ? 'plan' : 'daily', dailyReason: pick.reason, ...workoutBrief(session, ftp) }
}

export function workoutBrief(session: RideSession, ftp?: number | null) {
  const { minutes, intensity, steps } = SESSIONS[session]
  const workout = rideWorkout(session, session, ftp)
  return { session, minutes, intensity, ftpW: workout?.ftp ?? null,
    steps: steps.map((step, i) => ({ seconds: step.durationSec, kind: step.kind, cadence: step.cadence,
      startPct: Math.round(step.powerStart * 100), endPct: Math.round(step.powerEnd * 100),
      startW: workout?.steps[i].wattsStart, endW: workout?.steps[i].wattsEnd })) }
}

export function reviewTraining({ rides, asOf }: DailyHistory) {
  const split = asOf - 7 * 86400000
  function period(from: number, until: number) {
    const sessions = rides.filter(r => Date.parse(r.startedAt) > from && Date.parse(r.startedAt) <= until)
    const reviews = sessions.flatMap(r => r.review ? [r.review] : [])
    return { rides: sessions.length, minutes: Math.round(sessions.reduce((sum, r) => sum + r.movingS, 0) / 60),
      distanceKm: +(sessions.reduce((sum, r) => sum + r.distanceM, 0) / 1000).toFixed(1),
      reviewed: reviews.length, completed: reviews.filter(r => r.completed).length,
      adapted: reviews.filter(r => r.adapted).length, verdicts: reviews.map(r => r.verdict) }
  }
  const last7 = period(split, asOf)
  const prior7 = period(split - 7 * 86400000, split)
  return { last7, prior7, changeMinutes: last7.minutes - prior7.minutes }
}

export async function coachRequest(request: Request, owner: string, getToken: TokenGetter,
  ftp: number | null | undefined, maySave: boolean, active: () => boolean) {
  switch (request.name) {
    case 'ride_connection': {
      const [direct, races] = await Promise.all([intervalsContext(getToken), localRaces()])
      return { origin: location.origin, profile: owner === DEVICE ? 'device' : 'account', maySave, today: localDate(),
        intervals: direct.state, ftpW: ftp ?? direct.ftp ?? null, deviceRaces: races.length, standingsSource: 'paired browser' }
    }
    case 'ride_activities': case 'ride_activity_details': case 'ride_power_curve': case 'ride_zone_totals': case 'ride_load_trend':
      return (await import('./mcp-history')).historyReport(request, owner, getToken)
    case 'ride_worlds': case 'ride_passport': case 'ride_find_routes': case 'ride_list_workouts':
    case 'ride_workout_details': case 'ride_journey': case 'ride_ftp_review':
      return (await import('./mcp-library')).library(request, owner, ftp)
    case 'ride_race_list': case 'ride_race_debrief': case 'ride_stage_results': case 'ride_team_standings':
    case 'ride_leaderboard': case 'ride_rider_profile': case 'ride_championships':
      return (await import('./mcp-racing')).racing(request, owner, getToken)
  }
  if (request.name === 'ride_scout_rivals' || request.name === 'ride_find_races' ||
      request.name === 'ride_race_brief') {
    const { director } = await import('./mcp-director')
    return director(request)
  }
  if (request.name === 'ride_get_classification') {
    const { seasonYear, user, riders, teams } = computeUcrStandings(await localRaces())
    if (!user?.races) return { seasonYear, standing: null, rank: null, races: 0, reason: 'No qualifying race on this device. Check ride_race_list for account results.' }
    const { rank, points, races, wins, podiums, recentPlaces, teamId, teamName, form } = user
    const team = teams.find(t => t.teamId === teamId)
    return { seasonYear, rank, field: riders.length, points, races, wins, podiums, recentPlaces, raceForm: form,
      team: { name: teamName, rank: team?.rank, points: team?.points } }
  }
  const direct = await intervalsContext(getToken)
  const history = await readHistory(owner, getToken, ftp, direct)
  const today = localDate(new Date(history.asOf))
  if (request.name === 'ride_get_form') {
    const { count, movingS, distanceM } = trainingWeek(history.rides, history.asOf)
    const r = direct.readiness
    return { today, ftpW: ftp ?? direct.ftp ?? null, intervals: direct.state, load: direct.load ?? null,
      readiness: r && { date: r.date, verdict: r.verdict, confidence: r.confidence, score: r.score },
      week: { count, movingS, distanceM }, localOnly: history.localOnly }
  }
  if (request.name === 'ride_review_training') return { today, localOnly: history.localOnly, ...reviewTraining(history) }
  const stored = await readPlan(owner, getToken, ftp, direct, history)
  if (!stored) throw Error('Cannot read the current plan. Check your Ride connection.')
  if (request.name === 'ride_coach_today') return { ...todayBrief(history, stored.plan, ftp ?? direct.ftp), localOnly: history.localOnly }
  if (request.name === 'ride_training_block') {
    if (!stored.plan) throw Error('Create a plan first with ride_plan_week.')
    const start = trainingWeek([], history.asOf).days[0].day
    const weeks = Array.from({ length: Math.min(8, request.args.weeks) }, () => {
      const date = localDate(start)
      start.setDate(start.getDate() + 7)
      const { days, shortfall } = calendar({ name: 'ride_get_week', args: { date } }, stored.plan, history)
      const scheduled = days.filter(d => d.session)
      return { monday: date, shortfall, scheduled, plannedMinutes: scheduled.reduce((m,d) => m + (d.minutes ?? 0), 0) }
    })
    return { today, weeks, localOnly: history.localOnly }
  }
  const result = calendar(request, stored.plan, history)
  const save = (request.name === 'ride_set_availability' || request.name === 'ride_move_workout' || request.name === 'ride_set_event' || request.name === 'ride_plan_week' || request.name === 'ride_update_workout') && request.args.save === true
  if (save) {
    if (!maySave) throw Error('Read-only pairing. Reconnect with plan editing enabled.')
    if (!active() || currentOwner() !== owner || (owner !== DEVICE && history.localOnly)) throw Error('Check the current Ride account and reconnect.')
    if (!result.plan || !await savePlan(getToken, result.plan)) throw Error('Save failed. Read the week before retrying.')
  }
  return { today, ...result, saved: save, localOnly: history.localOnly }
}
