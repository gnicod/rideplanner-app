import { hardTime } from './adaptive-coach'
import type { IntervalsData, OutdoorRide } from './intervals'
import type { RideRecord } from './recorder'
import type { RideSummary } from './ride-sync'
import { matchingSessions, SESSIONS, type Intensity, type RideSession } from './ride-workouts'
import type { TrainingPlan } from './weekly-plan'
import { localDate } from './workout'

export const HISTORY_MS = 14 * 86_400_000

export interface ActivityTrack {
  worldId?: string
  journey?: boolean
  points: number[][]
}

export interface TrainingRide extends RideSummary {
  hardSeconds?: number
  remote?: OutdoorRide
  worldId?: string
  localTrack?: ActivityTrack
  outdoorLoad?: number | null
}

export interface DailyHistory {
  asOf: number
  rides: TrainingRide[]
  direct?: IntervalsData
}

export function summarizeRide(ride: RideRecord, ftp?: number | null): TrainingRide {
  const first = ride.samples[0]
  const last = ride.samples[ride.samples.length - 1]
  return {
    worldId: ride.worldId, clientId: ride.id, startedAt: new Date(ride.startedAt).toISOString(),
    movingS: last.mt - first.mt, distanceM: Math.max(0, last.dist - first.dist),
    hardSeconds: ftp && ftp >= 50 && ftp <= 700 ? hardTime(ride, ftp)[0] : undefined,
    review: ride.coach?.workout, race: ride.coach?.race,
  }
}

export function trainingHistory(device: TrainingRide[], account: RideSummary[] | null, now: number, outdoor: OutdoorRide[] = [], since = now - HISTORY_MS): TrainingRide[] {
  const unique = new Map<string, TrainingRide>()
  for (const ride of [...(account ?? []), ...device]) {
    const start = Date.parse(ride.startedAt)
    if (start <= now && start >= since && ride.movingS > 0) unique.set(ride.clientId, ride)
  }
  // Some devices upload trainer sessions as ordinary rides. Compare start and
  // duration against the indoor records before adding a second copy.
  const indoor = [...unique.values()]
  for (const remote of outdoor) {
    const { id, startedAt, movingS, distanceM, load } = remote
    const start = Date.parse(startedAt)
    if (!Number.isFinite(start) || start > now || start < since || movingS <= 0) continue
    const match = indoor.find(r => Math.abs(Date.parse(r.startedAt) - start) < 60_000 && Math.abs(r.movingS - movingS) <= 60)
    if (match) {
      unique.set(match.clientId, { ...match, remote })
      continue
    }
    const clientId = 'icu:' + id
    unique.set(clientId, { clientId, startedAt, movingS, distanceM, remote, outdoorLoad: remote.indoor ? undefined : load })
  }
  return [...unique.values()].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
}

/** Local calendar days, including weeks with a daylight saving transition. */
export function trainingWeek(history: TrainingRide[], now: number) {
  const monday = new Date(now)
  monday.setHours(12, 0, 0, 0)
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7)
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(monday)
    day.setDate(day.getDate() + i)
    return { day, date: localDate(day), movingS: 0 }
  })
  let movingS = 0
  let distanceM = 0
  let count = 0
  for (const ride of history) {
    const start = new Date(ride.startedAt)
    const day = days.find(d => d.date === localDate(start))
    if (!day || start.getTime() > now) continue
    day.movingS += ride.movingS
    movingS += ride.movingS
    distanceM += ride.distanceM
    count++
  }
  return { days, count, movingS, distanceM }
}

// Rank only within the prescribed effort and duration. An easier substitution
// does not count as completing the original workout.
export function chooseSession(minutes: number, intensity: Intensity, rides: TrainingRide[],
  now: number, goal?: TrainingPlan['goal'], upcoming: RideSession[] = []): RideSession {
  const candidates = matchingSessions(minutes, intensity)
  const preferred = goal === 'weightLoss'
    ? candidates.find(id => id === 'steadyPairs' || id === 'steadyTriples' || id === 'steadyDistance')
    : goal === 'climbing' ? 'seatedClimbs' : undefined
  if (preferred && candidates.includes(preferred)) {
    candidates.unshift(...candidates.splice(candidates.indexOf(preferred), 1))
  }
  const last = new Map<RideSession, number>()
  for (const ride of rides) {
    const time = Date.parse(ride.startedAt)
    const review = ride.review
    if (!review?.completed || review.adapted || !(time <= now && time >= now - HISTORY_MS)) continue
    const id = candidates.find(key => review.id.startsWith('rideplanner:' + key + ':'))
    if (id) last.set(id, Math.max(time, last.get(id) ?? 0))
  }
  upcoming.forEach((id, i) => last.set(id, now + i + 1))
  return candidates.sort((a, b) => (last.get(a) ?? 0) - (last.get(b) ?? 0))[0]
}

export type DailyReason = 'base' | 'hard' | 'recent' | 'completed' | 'race' | 'progress' | 'rotate' | 'variety' | 'tired' | 'outdoor'
export interface DailyPick { id: RideSession; reason: DailyReason }

// The selector uses time, the previous hard day, recent outcomes by category
// and a two-week repeat penalty. Only use signals we actually have in RidePlanner.
export function dailyPick(history: TrainingRide[], minutes: 20 | 30 | 45 | 60, now: number, tired = false): DailyPick {
  const today = localDate(new Date(now))
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  const recent = history.filter(r => now - Date.parse(r.startedAt) <= 2 * 86_400_000)
  const recovery = chooseSession(minutes, 'recovery', history, now)
  const endurance = chooseSession(minutes, 'endurance', history, now)
  const tempo = chooseSession(minutes, 'tempo', history, now)
  const done = recent.find(r => r.review?.completed && localDate(new Date(r.startedAt)) === today)
  if (done) return { id: recovery, reason: 'completed' }
  if (tired) return { id: recovery, reason: 'tired' }
  const lastDay = localDate(yesterday)
  if (recent.some(r => r.race && r.movingS >= 600 && localDate(new Date(r.startedAt)) >= lastDay)) {
    return { id: recovery, reason: 'race' }
  }
  const outdoorLoad = recent.reduce((sum, ride) =>
    localDate(new Date(ride.startedAt)) >= lastDay ? sum + (ride.outdoorLoad ?? 0) : sum, 0)
  if (outdoorLoad >= 100) return { id: recovery, reason: 'outdoor' }
  const hard = recent.filter(r => localDate(new Date(r.startedAt)) >= lastDay)
    .reduce((sum, r) => sum + (r.hardSeconds ?? 0), 0)
  const imported = recent.reduce((sum, ride) =>
    localDate(new Date(ride.startedAt)) >= lastDay && ride.outdoorLoad === undefined ? sum + (ride.remote?.load ?? 0) : sum, 0)
  if (hard >= 600 || imported + outdoorLoad >= 100) return { id: recovery, reason: 'hard' }
  if (recent.some(r => r.review?.verdict === 'low' || r.review?.verdict === 'partial')) {
    return { id: recovery, reason: 'recent' }
  }
  const enduranceIds = matchingSessions(0, 'endurance')
  const enduranceReviews = history.flatMap(r => {
    const review = r.review
    if (!review) return []
    const id = enduranceIds.find(key => review.id.startsWith('rideplanner:' + key + ':'))
    return id ? [{ id, review }] : []
  })
  const trend = enduranceReviews.slice(0, 3).reduce((sum, { review }) => {
    if (review.verdict === 'partial') return sum - 2
    if (review.verdict === 'low') return sum - 1
    return sum + (review.completed && !review.adapted && review.verdict === 'steady' ? 1 : 0)
  }, 0)
  const tempoIds = matchingSessions(0, 'tempo')
  const lastTempo = history.findIndex(r => tempoIds.some(key => r.review?.id.startsWith('rideplanner:' + key + ':')))
  const latestEndurance = history.findIndex(r => r.review && r.review === enduranceReviews[0]?.review)
  if (trend >= 2 && (lastTempo < 0 || lastTempo > latestEndurance) &&
    !history.some(r => r.review?.id.startsWith('rideplanner:' + tempo + ':'))) {
    return { id: tempo, reason: 'progress' }
  }
  if (minutes === 30 && enduranceReviews.some(r => r.review.completed && !r.review.adapted && SESSIONS[r.id].minutes === 30)) {
    return { id: endurance, reason: 'rotate' }
  }
  if (enduranceReviews.some(r => r.id === endurance) && minutes > 30) {
    const shorter = minutes === 60 ? 'form' : 'easy'
    if (!enduranceReviews.some(r => r.id === shorter)) {
      return { id: chooseSession(SESSIONS[shorter].minutes, 'endurance', history, now), reason: 'variety' }
    }
  }
  return { id: endurance, reason: 'base' }
}
