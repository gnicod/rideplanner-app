import { expect, it } from 'vitest'
import { hrefFor, menuPages, parseHash } from './use-hash-route'

it('round trips the menu pages and existing bookmarks', () => {
  for (const page of [...menuPages, 'worlds', 'routes', 'races', 'raceTours', 'raceCalendar', 'rivals', 'ucr', 'ucrTeams', 'palmares', 'coach', 'workouts', 'progress', 'activities', 'training', 'recovery', 'performance'] as const) {
    const route = { name: 'home', page } as const
    expect(parseHash(hrefFor(route))).toEqual(route)
  }
  expect(parseHash('#/garage')).toEqual({ name: 'garage' })
  expect(parseHash('#/setup')).toEqual({ name: 'garage' })
  expect(parseHash('#/history')).toEqual({ name: 'home', page: 'progress' })
  expect(parseHash('#/around/alps')).toEqual({ name: 'around', start: 'alps' })
  expect(parseHash('#/race/abc/stage/2')).toEqual({ name: 'stage', id: 'abc', n: 2 })
  expect(parseHash('#/ucr')).toEqual({ name: 'home', page: 'ucr' })
  expect(hrefFor({ name: 'home', page: 'ucr' })).toBe('#/ucr')
  expect(parseHash('#/races/calendar')).toEqual({ name: 'home', page: 'raceCalendar' })
  expect(hrefFor({ name: 'home', page: 'raceCalendar' })).toBe('#/races/calendar')
  expect(parseHash('#/races/rivals')).toEqual({ name: 'home', page: 'rivals' })
  expect(hrefFor({ name: 'home', page: 'rivals' })).toBe('#/races/rivals')
  expect(parseHash('#/races/ucr')).toEqual({ name: 'home', page: 'ucr' })
  expect(parseHash('#/race/new?calendar=strade-rosse&year=2026')).toEqual({ name: 'raceNew', calendar: 'strade-rosse', calendarYear: 2026 })
  expect(hrefFor({ name: 'raceNew', calendar: 'strade-rosse', calendarYear: 2026 })).toBe('#/race/new?calendar=strade-rosse&year=2026')
  expect(parseHash('#/ucr/rider/ucr-2026-01')).toEqual({ name: 'ucrRider', id: 'ucr-2026-01' })
  expect(hrefFor({ name: 'ucrRider', id: 'ucr-2026-01' })).toBe('#/ucr/rider/ucr-2026-01')
})

it('keeps the selected regional stage duration in the setup link', () => {
  const race = { name: 'raceNew', tour: 'world-ardennes', minutes: 20 } as const
  expect(parseHash(hrefFor(race))).toEqual(race)
  expect(parseHash('#/tour/world-ardennes?minutes=0')).toEqual({ name: 'raceNew', tour: race.tour })
})

it('opens a scenic race without changing ordinary scenic bookmarks', () => {
  const race = { name: 'scenic', id: 'costa-brava-ghibli', race: true } as const
  expect(parseHash(hrefFor(race))).toEqual(race)
  expect(parseHash('#/scenic/costa-brava-ghibli')).toEqual({ name: 'scenic', id: race.id })
})
