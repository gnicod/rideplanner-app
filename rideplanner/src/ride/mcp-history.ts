import { EFFORTS, fetchHistory, type HistoryDay } from '../lib/indoor/training-history'
import type { TrainingRide } from '../lib/indoor/daily-coach'
import type { TokenGetter } from '../lib/indoor/ride-sync'
import { localDate } from '../lib/indoor/workout'

export type Page = { limit: number; offset: number }
export function paginate<T>(all: T[], { limit, offset }: Page) {
  return { total: all.length, nextOffset: offset + limit < all.length ? offset + limit : null, items: all.slice(offset, offset + limit) }
}

type Period = { days: 28 | 90; end?: string }
export type HistoryRequest =
  | { name: 'ride_activities'; args: Period & Page }
  | { name: 'ride_activity_details'; args: Period & { activityId: string } }
  | { name: 'ride_power_curve' | 'ride_zone_totals' | 'ride_load_trend'; args: Period }

function summary(r: TrainingRide) {
  return { activityId: r.clientId, startedAt: r.startedAt, movingSeconds: r.movingS,
    distanceM: r.distanceM, world: r.worldId, race: r.race, load: r.remote?.load ?? null }
}

export function zoneTotals(rides: TrainingRide[], key: 'powerZones' | 'hrZones') {
  const values = rides.flatMap(r => r.remote?.[key]?.length ? [r.remote[key]] : [])
  const seconds: number[] = []
  for (const zones of values) zones.forEach((s, i) => { seconds[i] = (seconds[i] ?? 0) + s })
  return { measuredRides: values.length, secondsFromZone1: seconds }
}

export function powerCurve(rides: TrainingRide[]) {
  return EFFORTS.map((seconds, i) => {
    let watts: number | null = null
    let activityId: string | null = null
    for (const r of rides) {
      const w = r.best?.[i]
      if (w != null && (watts === null || w > watts)) { watts = w; activityId = r.clientId }
    }
    return { seconds, watts, activityId }
  })
}

export function trend(days: HistoryDay[]) {
  const periods = []
  for (let end = days.length; end > 0; end -= 7) {
    const group = days.slice(Math.max(0, end - 7), end)
    const rides = group.flatMap(d => d.rides)
    function mean(key: 'ctl' | 'atl' | 'form' | 'score') {
      const measured = group.flatMap(d => d[key] == null ? [] : [d[key]])
      return measured.length ? +(measured.reduce((a,b) => a + b, 0) / measured.length).toFixed(1) : null
    }
    periods.unshift({ from: group[0].date, through: group.at(-1)!.date, rides: rides.length,
      minutes: Math.round(rides.reduce((n,r) => n + r.movingS, 0) / 60),
      meanFitness: mean('ctl'), meanFatigue: mean('atl'), meanForm: mean('form'), meanReadiness: mean('score') })
  }
  return periods
}

export async function historyReport(request: HistoryRequest, owner: string, getToken: TokenGetter) {
  const { end = localDate(), days } = request.args
  if (![28, 90].includes(days) || end > localDate()) throw Error('Use 28 or 90 days ending today or earlier.')
  const data = await fetchHistory(owner, getToken, end, days)
  const { rides, localOnly, connected, notice } = data
  const coverage = { end, days, localOnly, intervalsConnected: connected, notice, rideCount: rides.length }
  switch (request.name) {
    case 'ride_activities': return { coverage, ...paginate(rides.map(summary), request.args) }
    case 'ride_activity_details': {
      const ride = rides.find(r => r.clientId === request.args.activityId)
      if (!ride) throw Error('Activity not found. Use the same days and end date as ride_activities.')
      const r = ride.remote
      return { coverage, ...summary(ride), review: ride.review, averageWatts: r?.watts, normalizedWatts: r?.normalized,
        gainM: r?.gain, averageHR: r?.hr, cadence: r?.rpm, powerCurve: powerCurve([ride]) }
    }
    case 'ride_power_curve': return { coverage, deviceBests: powerCurve(rides) }
    case 'ride_zone_totals': return { coverage, power: zoneTotals(rides, 'powerZones'), heartRate: zoneTotals(rides, 'hrZones') }
    case 'ride_load_trend': return { coverage, periods: trend(data.days) }
  }
}
