import type { RaceResults } from '../lib/race/race'
import type { UserSetup } from '../lib/race/riders'
import { gauss, makeRng } from '../lib/race/rng'
import { riderSeasonalForm, seasonRoster, SEASON_TEAM_DEFS, USER_TEAM_ID } from '../lib/race/season-roster'
import { applyStageResults, createStageRace, nextStageSeed, standings, type StageRaceState } from '../lib/race/stage'
import { stageGcMultiplier, UCR_ONEDAY_POINTS, UCR_STAGE_POINTS } from '../lib/race/ucr-points'
import { terrainRating } from '../lib/race/world-calendar'
import { seasonFixtures, rounds, type Fixture } from './season-calendar'
import type { StageRaceDuration } from './world-stage-races'

export const squadIds = [USER_TEAM_ID, ...SEASON_TEAM_DEFS.map(t => t.id)]

interface StageScore {
  key: string
  points: number[]
  played: boolean
  place: number
  teamPlace: number
  winner: string
  gc?: number
}

export interface Season {
  version: 2
  compactThrough?: number
  seed: number
  number: number
  minutes: StageRaceDuration
  scores: StageScore[]
  active: Record<string, StageRaceState>
  review: boolean
  ride?: string
  reserved?: { date: number, ids: string[] }
}

export function newSeason(seed: number, number = 1): Season {
  return { version: 2, seed, number, minutes: 30, scores: [], active: {}, review: false }
}

export function fixtureKey(f: Fixture) {
  return f.slug + '/' + f.stage
}

export function teamTable(scores: StageScore[]) {
  return squadIds.map((id, i) => ({
    id, points: scores.reduce((sum, s) => sum + s.points[i], 0),
    team: SEASON_TEAM_DEFS[i - 1],
  })).sort((a, b) => b.points - a.points)
}

export function canRide(s: Season) {
  const fixtures = seasonFixtures(s)
  const i = s.scores.length
  return !!fixtures[i] && !s.review && !s.ride && !(i && fixtures[i - 1].date === fixtures[i].date && s.scores[i - 1].played)
}

// Roster slot zero carries the captain's GC, form and jerseys when the player
// takes over. On a delegated day this same slot uses the reserve rider's ratings.
function start(s: Season, f: Fixture, user: UserSetup, learned: boolean) {
  const concurrent = rounds.filter(r => r[0].slug !== f.slug &&
    r[0].date <= rounds[f.round].at(-1)!.date && r.at(-1)!.date >= f.date)
  const other = concurrent.map(r => s.active[r[0].slug]).find(Boolean)
  const previous = other?.field.riders.filter(p => p.team !== 0).map(p => p.rosterId!) ??
    (s.reserved?.date === f.date ? s.reserved.ids : undefined)
  const helpers = concurrent.length ? 1 : 3
  const race = createStageRace({
    user, adaptive: true, learned, difficulty: 'amateur', tier: 'normal',
    mix: f.terrain === 'mountain' ? 'climbers' : f.terrain === 'flat' ? 'sprinters' : 'balanced',
    seasonYear: 2027, raceDateMs: f.date, fullTeamField: true,
    size: 37 + helpers, teammates: helpers, teammateOffset: previous ? 2 : 0,
    previousOpponents: previous,
  }, f.total, (s.seed + 7919 * f.round) & 0x7fffffff)
  const captain = seasonRoster(2027).userMates[(previous ? 2 : 0) + helpers]
  race.field.riders[0].rosterId = captain.rosterId
  return race
}

export function enter(s: Season, course: string, user: UserSetup, learned: boolean): Season {
  if (!canRide(s)) throw Error('Season start unavailable')
  const f = seasonFixtures(s)[s.scores.length]
  const race = s.active[f.slug] ?? start(s, f, user, learned)
  return { ...s, active: { ...s.active, [f.slug]: race }, ride: course }
}

// Fast team simulation uses the same terrain ratings and seasonal form as
// parallel races. Small gaps on the flat, larger ones on climbs and in TTs.
function simulate(state: StageRaceState, f: Fixture, minutes: number): RaceResults {
  const rng = makeRng(nextStageSeed(state))
  const roster = seasonRoster(2027)
  // A helper promoted to captain has the whole team riding for them.
  // Match the strength of the leaders actually present on this terrain
  // (also works when a split squad is led by a less experienced rider).
  const captains = state.field.teams.filter(t => !t.isUser).map(t => {
    const leader = state.field.riders[t.leaderId]
    return terrainRating(roster.byId.get(leader.rosterId!)!, f.terrain)
  })
  const typicalLeader = captains.reduce((sum, value) => sum + value, 0) / captains.length
  const order = state.field.riders.map(p => {
    const rider = roster.byId.get(p.rosterId!)!
    const form = riderSeasonalForm(rider, f.date).score
    const ability = p.isUser ? typicalLeader : terrainRating(rider, f.terrain)
    return { id: p.id, score: ability + 3.5 * form + 5 * gauss(rng) }
  }).sort((a, b) => b.score - a.score)
  const factor = { flat: .18, hilly: .88, mountain: 2.8, tt: 1.65 }[f.terrain]
  const points: Record<number, number> = {}
  const kom: Record<number, number> = {}
  const bonusS: Record<number, number> = {}
  const rows = order.map(({ id, score }, i) => {
    const gap = Math.round((order[0].score - score) * factor * minutes / 30)
    const time = minutes * 60 + gap
    if (f.terrain !== 'tt') {
      bonusS[id] = [10, 6, 4][i] ?? 0
      points[id] = Math.max(0, 10 - i) * (f.terrain === 'flat' ? 2 : 1)
      if (f.terrain !== 'flat') kom[id] = Math.max(0, 8 - i) * (f.terrain === 'mountain' ? 3 : 1)
    }
    return { id, position: i + 1, time, rawTime: time, gap, finished: true, d: 0 }
  })
  return { rows, lines: [], points, kom, bonusS }
}

function score(s: Season, race: StageRaceState, res: RaceResults, effort?: Record<number, number>): Season {
  const f = seasonFixtures(s)[s.scores.length]
  if (race.done + 1 !== f.stage || res.rows.length !== race.field.riders.length) throw Error('Invalid season finish')
  const state = applyStageResults(race, res, effort)
  const roster = seasonRoster(2027)
  const riders = state.field.riders.map(p => roster.byId.get(p.rosterId!)!)
  const points = squadIds.map(() => 0)
  function award(rows: { id: number }[], scale: readonly number[], mult = 1) {
    const seen = new Set<number>()
    for (const [i, row] of rows.entries()) {
      const idx = squadIds.indexOf(riders[row.id].teamId)
      if (!seen.has(idx)) points[idx] += Math.round((scale[i] ?? 0) * mult)
      seen.add(idx)
    }
  }
  const finish = res.rows.filter(row => row.finished)
  award(finish, f.total > 1 ? UCR_STAGE_POINTS : UCR_ONEDAY_POINTS)
  const active = { ...s.active }
  const gc = f.total > 1 ? standings(state).gc : undefined
  if (f.stage === f.total) {
    if (gc) award(gc, UCR_ONEDAY_POINTS, stageGcMultiplier(f.total))
    delete active[f.slug]
  } else active[f.slug] = state
  const result: StageScore = {
    key: fixtureKey(f), points, played: !!s.ride,
    place: finish.find(row => row.id === 0)?.position ?? 0,
    teamPlace: finish.find(row => riders[row.id].isUserMate)?.position ?? 0,
    winner: finish.length ? riders[finish[0].id].name : '',
    gc: gc && gc.findIndex(row => row.id === 0) + 1,
  }
  const reserved = seasonFixtures(s)[s.scores.length + 1]?.date === f.date
    ? { date: f.date, ids: riders.filter(r => !r.isUserMate).map(r => r.rosterId) } : undefined
  return { ...s, reserved, scores: [...s.scores, result], active, ride: undefined, review: true }
}

export function finishRide(s: Season, res: RaceResults, effort: Record<number, number>) {
  if (!s.ride || s.review) throw Error('No season ride')
  return score(s, s.active[seasonFixtures(s)[s.scores.length].slug], res, effort)
}

// No activity, FTP, UCR history or training writes for a delegated day.
export function sendTeam(s: Season, stop: number, user: UserSetup, learned: boolean) {
  const fixtures = seasonFixtures(s)
  if (s.ride || s.review || !Number.isInteger(stop) || stop <= s.scores.length || stop > fixtures.length) throw Error('Invalid advance')
  let next = s
  for (const f of fixtures.slice(s.scores.length, stop)) {
    const state = next.active[f.slug] ?? start(next, f, user, learned)
    next = score(next, state, simulate(state, f, s.minutes))
  }
  return next
}
