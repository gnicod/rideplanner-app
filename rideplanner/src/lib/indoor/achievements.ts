import { canSync } from '../access'
import { request } from './coach-request'
import type { TokenGetter } from './ride-sync'
import { bestPower, EFFORTS, PowerWindows } from './power-bests'
import type { RideRecord } from './recorder'
import { recentRideSummaries } from './ride-store'
import { localDate } from './workout'

export const TARGETS = {
  distance: [5, 10, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200, 300],
  minutes: [10, 20, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480],
  ascent: [100, 250, 500, 750, 1000, 1500, 2000, 3000, 5000, 8848],
  totalKm: [25, 50, 100, 250, 500, 1000, 2000, 5000, 10000, 20000, 40000],
  hours: [1, 5, 10, 25, 50, 100, 250, 500, 1000],
  days: [1, 3, 5, 10, 20, 30, 50, 75, 100, 150, 200, 365],
  workouts: [1, 3, 5, 10, 20, 30, 50, 100, 200],
  weeks: [2, 4, 8, 12, 16, 26, 52, 100],
}
export type Category = keyof typeof TARGETS
export const CATEGORIES = Object.keys(TARGETS) as Category[]
export type Award = { category: Category; target: number } | { seconds: number; watts: number }

function weekOf(startedAt: number) {
  const d = new Date(startedAt)
  d.setDate(d.getDate() - (d.getDay() + 6) % 7)
  return localDate(d)
}

export function totals() {
  return {
    distance: 0, minutes: 0, ascent: 0, totalKm: 0, hours: 0, days: 0, workouts: 0, weeks: 0,
  }
}

function effort(ride: RideRecord, ascent: number) {
  const first = ride.samples[0]
  const last = ride.samples.at(-1)!
  return {
    distance: Math.max(0, last.dist - first.dist) / 1000,
    minutes: (last.mt - first.mt) / 60, ascent, startedAt: ride.startedAt,
    completed: !!ride.coach?.workout?.completed,
  }
}

export function gain(samples: RideRecord['samples'], from = 1) {
  let metres = 0
  for (let i = from; i < samples.length; i++) metres += Math.max(0, samples[i].ele - samples[i - 1].ele)
  return metres
}

type Stats = ReturnType<typeof totals>
function add(stats: Stats, ride: ReturnType<typeof effort>, newDay: boolean, newWeek: boolean) {
  const trained = ride.minutes >= 20 || ride.completed
  stats.distance = Math.max(stats.distance, ride.distance)
  stats.minutes = Math.max(stats.minutes, ride.minutes)
  stats.ascent = Math.max(stats.ascent, ride.ascent)
  stats.totalKm += ride.distance
  stats.hours += ride.minutes / 60
  if (ride.completed) stats.workouts++
  if (trained && newDay) stats.days++
  if (trained && newWeek) stats.weeks++
  return trained
}

interface AccountEffort {
  clientId: string
  startedAt: string
  movingS: number
  distanceM: number
  achievements?: { ascent: number; completed: boolean; power: number[] }
}

export async function achievementHistory(owner: string, before: number, getToken?: TokenGetter) {
  const since = before - 28 * 86400000
  const remote = getToken && canSync(owner)
    ? await request<AccountEffort[]>('/rides/achievements', getToken,
      { cache: 'no-store', signal: AbortSignal.timeout(6000) })
    : null
  const account = remote?.ok && Array.isArray(remote.data) && canSync(owner) ? remote.data : []
  const missing = new Set(account.filter(r => !r.achievements).map(r => r.clientId))
  const rows = await recentRideSummaries(owner, 0, ride => ({
    id: ride.id, ...effort(ride, gain(ride.samples)), race: ride.coach?.race, review: ride.coach?.workout,
    power: ride.startedAt >= since || missing.has(ride.id) ? bestPower(ride.samples) : [],
  }), before)
  if (getToken && account.length) {
    const backfill = rows.filter(r => missing.has(r.id)).map(r => ({
      clientId: r.id, ascent: Math.round(r.ascent), completed: r.completed, race: r.race, review: r.review,
      power: r.power.map(w => w ?? 0),
    }))
    for (let i = 0; i < backfill.length && canSync(owner); i += 200) {
      void request('/rides/achievements', getToken, {
        method: 'PUT', body: JSON.stringify({ rides: backfill.slice(i, i + 200) }),
      })
    }
    const known = new Set(rows.map(row => row.id))
    for (const ride of account) {
      const startedAt = Date.parse(ride.startedAt)
      if (!(startedAt < before) || known.has(ride.clientId)) continue
      rows.push({
        id: ride.clientId, race: undefined, review: undefined, startedAt, minutes: ride.movingS / 60, distance: ride.distanceM / 1000,
        ascent: ride.achievements?.ascent ?? 0, completed: !!ride.achievements?.completed,
        power: startedAt >= since ? ride.achievements?.power ?? [] : [],
      })
    }
  }
  const stats = totals()
  const days = new Set<string>()
  const weeks = new Set<string>()
  const power = EFFORTS.map(() => 0)
  for (const row of rows) {
    const day = localDate(new Date(row.startedAt))
    const week = weekOf(row.startedAt)
    if (add(stats, row, !days.has(day), !weeks.has(week))) {
      days.add(day)
      weeks.add(week)
    }
    if (row.startedAt >= since) row.power.forEach((value, i) => { power[i] = Math.max(power[i], value ?? 0) })
  }
  return { stats, power, newDay: !days.has(localDate(new Date(before))), newWeek: !weeks.has(weekOf(before)) }
}

export class RideAwards {
  private windows = new PowerWindows()
  private announced = new Set<number>()
  private cursor = 1
  private ascent = 0
  private previous: Stats
  private history: Awaited<ReturnType<typeof achievementHistory>>

  constructor(history: Awaited<ReturnType<typeof achievementHistory>>) {
    this.history = history
    this.previous = history.stats
  }

  update(ride: RideRecord, completed: boolean): Award[] {
    if (ride.samples.length < 2) return []
    this.ascent += gain(ride.samples, this.cursor)
    this.cursor = ride.samples.length
    const { stats, power, newDay, newWeek } = this.history
    const next = { ...stats }
    add(next, { ...effort(ride, this.ascent), completed }, newDay, newWeek)
    const awards: Award[] = []
    const peaks = this.windows.update(ride.samples)
    EFFORTS.forEach((seconds, i) => {
      const watts = peaks[i]
      if (seconds >= 60 && power[i] > 0 && watts && watts > power[i] && !this.announced.has(seconds)) {
        this.announced.add(seconds)
        awards.push({ seconds, watts })
      }
    })
    for (const category of CATEGORIES) {
      for (const target of TARGETS[category]) {
        if (this.previous[category] < target && next[category] >= target) awards.push({ category, target })
      }
    }
    this.previous = next
    return awards
  }
}
