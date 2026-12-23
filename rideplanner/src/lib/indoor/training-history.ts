import { DEVICE } from '../access'
import { request } from './coach-request'
import { summarizeRide, trainingHistory, type TrainingRide } from './daily-coach'
import type { OutdoorRide, TrainingLoad } from './intervals'
import { recentRideSummaries } from './ride-store'
import { accountSummaries, type TokenGetter } from './ride-sync'
import { bestPower } from './power-bests'
export { bestPower } from './power-bests'
import { localDate } from './workout'

export const PERIOD = 28
export type Metric = keyof TrainingLoad | 'score'
export interface HistoryDay extends TrainingLoad {
  date: string
  score: number | null
  hrv?: number
  sleep?: number
  restingHR?: number
  rides: TrainingRide[]
}

interface Response {
  connected: boolean
  enabled: boolean
  date: string
  days: Omit<HistoryDay, 'rides'>[]
  rides: OutdoorRide[]
  activitiesAvailable: boolean
  wellnessAvailable: boolean
}

export function periodEnding(end: string, count = PERIOD) {
  const midnight = new Date(end + 'T00:00:00')
  const offset = (days: number) => {
    const d = new Date(midnight)
    d.setDate(d.getDate() + days)
    return d
  }
  const dates = Array.from({ length: count }, (_, i) => localDate(offset(i - count + 1)))
  return {
    dates, since: offset(1 - count).getTime(), before: offset(1).getTime(),
    previous: localDate(offset(-count)), next: localDate(offset(count)),
  }
}

export function buildHistoryDays(dates: string[], metrics: Response['days'], rides: TrainingRide[]): HistoryDay[] {
  const indexed = new Map(metrics.map(row => [row.date, row]))
  return dates.map(date => {
    const row = indexed.get(date)
    return {
      ...row, date, ctl: row?.ctl ?? null, atl: row?.atl ?? null, form: row?.form ?? null, score: row?.score ?? null,
      rides: rides.filter(ride => localDate(new Date(ride.startedAt)) === date),
    }
  })
}

export { EFFORTS } from './power-bests'

export async function fetchHistory(owner: string, getToken: TokenGetter, end: string, count = PERIOD) {
  const period = periodEnding(end, count)
  const [device, account, result] = await Promise.all([
    recentRideSummaries(owner, period.since, ride => {
      // Bound the preview independently of recording duration and retain both endpoints.
      const last = ride.samples.length - 1
      const steps = Math.min(last, 1000)
      const points = Array.from({ length: steps + 1 }, (_, i) => {
        const { lon, lat } = ride.samples[Math.round(i * last / steps)]
        return [lon, lat]
      })
      return { ...summarizeRide(ride), best: bestPower(ride.samples),
        localTrack: { worldId: ride.worldId, journey: ride.routeKey === 'around-world-v1', points },
      }
    }, period.before, true),
    accountSummaries(getToken, period.before, count),
    request<Response>('/intervals/history?date=' + encodeURIComponent(end) + (count === PERIOD ? '' : '&days=' + count), getToken, {
      cache: 'no-store', signal: typeof AbortSignal !== 'undefined' ? AbortSignal.timeout?.(10000) : undefined,
    }),
  ])
  const data = result.ok && result.data.connected && result.data.date === end ? result.data : null
  const rides = trainingHistory(device, account, Math.min(period.before - 1, Date.now()), data?.rides ?? [], period.since)
  const days = buildHistoryDays(period.dates, data?.days ?? [], rides)
  const notice = !result.ok ? result.status === 409 ? 'reconnect' : 'offline'
    : !data ? result.data.enabled ? 'unlinked' : null
    : !data.activitiesAvailable || !data.wellnessAvailable ? 'partial' : null
  // Device summaries can replace cloud rows for display, never for export eligibility.
  const savedTrainers = new Map(account?.map(ride => [ride.clientId,
    ride.stravaExported ? 'exported' : ride.finishedTrainer === true ? 'measured' : ride.legacyPower ?? 'unverified']))
  return { guest: owner === DEVICE, savedTrainers, days, rides, notice, localOnly: account === null, connected: !!data }
}
