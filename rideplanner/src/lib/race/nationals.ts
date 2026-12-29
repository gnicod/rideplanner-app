import { championships, championshipOf, type Discipline, type WorldTitle } from './championships'
import { accountFinishes, readSchedule } from './championship-schedule'
import { readNation } from './nationality'
import { NATIONALITIES, seasonRoster, riderSeasonalForm, USER_ROSTER_ID, type NationalityCode } from './season-roster'
import type { LocalRace } from './race-local'
import { makeRng, next } from './rng'

export const nations = Object.keys(NATIONALITIES) as NationalityCode[]

// The same country, edition and discipline always produce the same result
// across reloads and devices. A new edition changes terrain, form and luck.
export function simulateNation(nation: NationalityCode, discipline: Discipline, edition: number, year: number): WorldTitle {
  const rng = makeRng(edition * 7919 + nations.indexOf(nation) * 131 + (discipline === 'itt' ? 71 : 13))
  const hills = next(rng)
  const date = Date.UTC(year, 0, 1 + Math.floor(next(rng) * 365))
  const field = seasonRoster(year).riders.filter(r => r.nationality === nation)
  const ranked = field.map(r => {
    const a = r.ratings
    const strength = discipline === 'itt'
      ? .6 * a.flat + .4 * a.endurance
      : .35 * a.overall + .15 * a.punch + .5 * (hills * a.climb + (1 - hills) * a.sprint)
    return { rider: r, score: strength + 4 * riderSeasonalForm(r, date).score + next(rng) * 12 }
  }).sort((a,b) => b.score - a.score)
  const winner = ranked[0].rider
  return { nation, discipline, edition, year, winner: winner.rosterId, name: winner.name,
    raceId: `national-${nation}-${edition}-${discipline}`, ordinaryCount: 0, simulated: true }
}

export function nationalChampionships(races: readonly LocalRace[], country = readNation(), now = Date.now(),
  schedule = readSchedule(true), account = accountFinishes()) {
  const series = championships(races, schedule, now, account, true)
  // Keep the host country for both events if the rider edits their profile mid-edition.
  const home = (series.active && championshipOf(series.active)?.nation)
    ?? (series.next.discipline === 'road' ? series.itt?.nation : undefined) ?? country
  const titles: WorldTitle[] = []
  for (const discipline of ['road', 'itt'] as const) {
    const results = series.titles.filter(t => t.discipline === discipline)
    // Other countries already have champions when a new rider joins the season.
    if (!results.length) {
      for (const nation of nations) if (nation !== home)
        titles.push(simulateNation(nation, discipline, 1, new Date(now).getFullYear()))
    }
    for (const result of results) {
      titles.push(result)
      for (const nation of nations) if (nation !== result.nation)
        titles.push(simulateNation(nation, discipline, result.edition, result.year))
    }
  }
  const paint = [series.road, series.itt].find(t => t?.winner === USER_ROSTER_ID)?.nation
  return { ...series, home, paint, allTitles: titles, next: { ...series.next, nation: home } }
}
