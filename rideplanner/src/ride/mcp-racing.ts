import { DEVICE } from '../lib/access'
import type { TokenGetter } from '../lib/indoor/ride-sync'
import { readSchedule, accountFinishes } from '../lib/race/championship-schedule'
import { championships } from '../lib/race/championships'
import { localRaces, type LocalRace } from '../lib/race/race-local'
import { accountRace, accountRaces, type AccountRace } from '../lib/race/race-sync'
import { buildRiderFiche, computeUcrStandings } from '../lib/race/ucr'
import { debrief } from './mcp-director'
import { paginate, type Page } from './mcp-history'

export type RacingRequest =
  | { name: 'ride_team_standings' }
  | { name: 'ride_championships' }
  | { name: 'ride_leaderboard'; args: Page & { search?: string } }
  | { name: 'ride_rider_profile'; args: { rosterId: string } }
  | { name: 'ride_race_list'; args: Page & { activeOnly: boolean } }
  | { name: 'ride_stage_results'; args: Page & { raceId: string; stage: number } }
  | { name: 'ride_race_debrief'; args: { raceId?: string } }

export function raceIndex(local: LocalRace[], account: AccountRace[]) {
  const index = new Map(account.map(r => [r.clientId, { raceId: r.clientId, name: r.name,
    stages: r.summary.stages, done: r.summary.done, updatedAt: Date.parse(r.updatedAt), source: 'account' }]))
  for (const r of local) {
    const remote = index.get(r.clientId)
    if (remote && remote.done > r.state.done && !r.pending.length) continue
    index.set(r.clientId, { raceId: r.clientId, name: r.name, stages: r.stages.length, done: r.state.done,
      updatedAt: r.updatedAt, source: 'device' })
  }
  return [...index.values()].sort((a,b) => b.updatedAt - a.updatedAt)
}

export async function racing(request: RacingRequest, owner: string, getToken: TokenGetter) {
  const races = await localRaces()
  if (request.name === 'ride_championships') {
    const { road, itt, remaining, next, active, opensAt, eligible, schedule } = championships(races, readSchedule(), Date.now(), accountFinishes())
    return { road, itt, remaining, next, activeRaceId: active?.clientId, opensAt, eligible, schedule }
  }
  if (request.name === 'ride_rider_profile') {
    const rider = buildRiderFiche(request.args.rosterId, races)
    if (!rider) throw Error('Use a rosterId from ride_leaderboard.')
    const { name, rank, teamName, personality, points, form, h2h, ratings, history } = rider
    return { name, rank: rider.races ? rank : null, teamName, personality, points, form, h2h, ratings, recent: history.slice(0,10) }
  }
  if (request.name === 'ride_leaderboard' || request.name === 'ride_team_standings') {
    const { seasonYear, riders, teams } = computeUcrStandings(races)
    if (request.name === 'ride_team_standings') return { seasonYear, teams: teams.map(({ name, rank, points, wins, topRiderName }) =>
      ({ name, rank, points, wins, topRiderName })) }
    const query = request.args.search?.toLowerCase()
    const rows = riders.filter(r => !query || r.name.toLowerCase().includes(query)).map(({ name, rosterId, rank, points, races, teamName, isUser }) =>
      ({ name, rosterId, rank: races ? rank : null, points, races, teamName, isUser }))
    return { seasonYear, ...paginate(rows, request.args) }
  }
  const account = owner === DEVICE ? null : await accountRaces(getToken)
  const index = raceIndex(races, account ?? [])
  const localOnly = account === null
  if (request.name === 'ride_race_list') {
    return { localOnly, ...paginate(index.filter(r => !request.args.activeOnly || r.done < r.stages), request.args) }
  }
  const recent = index.filter(r => r.done > 0)
  const target = request.args.raceId ? recent.find(r => r.raceId === request.args.raceId) : recent[0]
  if (!target && !request.args.raceId) return { report: null, recent: [], localOnly }
  if (!target) throw Error('Choose a ridden race from ride_race_list.')
  let race = races.find(r => r.clientId === target.raceId)
  if (target.source === 'account') {
    const line = account?.find(r => r.clientId === target.raceId)
    const detail = line && await accountRace(line.id, getToken)
    if (!detail) throw Error('Account race unavailable. Check the Ride connection.')
    race = { clientId: detail.clientId, name: detail.name, kind: detail.kind, config: detail.config, stages: detail.stages,
      state: detail.state, initialState: detail.state, updatedAt: target.updatedAt, pending: [],
      stageResults: detail.results.sort((a,b) => a.stage - b.stage).map(s => s.results) }
  }
  if (!race) throw Error('Race unavailable.')
  if (request.name === 'ride_race_debrief') return { report: debrief(race), recent: recent.slice(0,10), localOnly }
  const stage = request.args.stage - 1
  const result = race.stageResults?.[stage]
  if (!result) throw Error('Choose an already completed stage with recorded results.')
  const field = race.state.field.riders
  const rows = result.rows.map(r => {
    const rider = field.find(p => p.id === r.id)
    return { name: rider?.name, isUser: rider?.isUser, place: r.finished ? r.position : null, finished: r.finished,
      timeS: r.finished ? r.time : null, gapS: r.finished ? r.gap : null, points: result.points[r.id], kom: result.kom[r.id] }
  })
  return { stage: race.stages[stage]?.name, rider: rows.find(r => r.isUser), ...paginate(rows, request.args) }
}
