import { expect, it } from 'vitest'
import { compiledWorld, legsXZ, routeLegs } from '../../packages/terrae-worlds'
import { PRO_SERIES } from '../lib/race/pro-series'
import { buildSeasonField, seasonRoster } from '../lib/race/season-roster'
import { CALENDAR_TEMPLATES } from '../lib/race/world-calendar'
import { riderFrom, stretchSeconds } from '../lib/ride-time'
import { proStages, worldRaceCourses } from './pro-courses'
import { scenicRoute } from './scenic-routes'
import { tourCourse, WORLD_TOURS } from './scenic-tours'
import { hrefFor, parseHash } from './use-hash-route'
import { STAGE_RACE_DURATIONS } from './world-stage-races'

it('resolves every calendar leg from its host world, with the same finish at every duration', () => {
  const rider = riderFrom(null, { effort: 'race' })
  const slugs = CALENDAR_TEMPLATES.map(t => t.slug)
  expect(new Set(slugs).size).toBe(slugs.length)
  expect(PRO_SERIES).toHaveLength(33)
  const finishes = new Map<string, number>()
  for (const minutes of STAGE_RACE_DURATIONS) {
    const paths = new Set<string>()
    const ids = new Set(WORLD_TOURS.flatMap(tour => worldRaceCourses(WORLD_TOURS, tour.world, minutes).map(c => c.id)))
    expect(ids.size).toBe(99)
    for (const event of PRO_SERIES) {
      expect(slugs).toContain(event.slug)
      const route = { name: 'raceNew', calendar: event.slug, minutes } as const
      expect(parseHash(hrefFor(route))).toEqual(route)
      const stages = proStages(WORLD_TOURS, event, minutes, rider)
      expect(stages).toHaveLength(event.finales.length)
      stages.forEach((stage, i) => {
        expect(ids.delete(stage.id)).toBe(true)
        const f = event.finales[i]
        const saved = tourCourse(stage.id)!
        expect(saved.world).toEqual(stage.world)
        const keyPath = f.world + '/' + saved.world!.route
        expect(paths.has(keyPath)).toBe(false)
        paths.add(keyPath)
        expect(saved.format).toBe(f.terrain === 'tt' ? 'itt' : 'road')
        const w = compiledWorld(f.world, saved.world!.route)
        const legs = routeLegs(w, saved.world!.route)
        const end = legs.at(-1)!
        expect(end.road).toBe(f.road)
        expect(Math.sign(end.s1 - end.s0)).toBe(f.dir)
        const key = event.slug + i
        expect(end.s1).toBe(finishes.get(key) ?? end.s1)
        finishes.set(key, end.s1)
        if (event.slug === 'ronde-bergen') {
          expect(legs.slice(-5).map(l => l.road)).toEqual(['pass', 'north', 'link', 'south', 'spur'])
          expect(legs.at(-3)!.s0).toBeGreaterThan(legs.at(-3)!.s1)
        }
        const points = legsXZ(w, legs)
        expect(points.every(({ m }, j) => !j || m - points[j - 1].m < 9)).toBe(true)
        const profile = scenicRoute(saved).elevationData
        const elapsed = stretchSeconds(profile, 0, profile.length - 1, rider)
        expect(Math.abs(elapsed - minutes * 60)).toBeLessThan(3)
      })
    }
    expect(ids.size).toBe(0)
  }
}, 30000)

it.each([20, 40])('fields every season team in a %i-rider race, including a team with no fresh rider', size => {
  const roster = seasonRoster(2027)
  const previousOpponents = roster.teams[0].riderIds
  const { riders } = buildSeasonField({
    size, difficulty: 'amateur', teammates: 4, fullTeamField: true, previousOpponents,
    user: { ftpW: 250, weightKg: 75 },
  }, 783, 2027)
  expect(new Set(riders.map(r => r.teamCode))).toEqual(new Set(['YOU', ...roster.teams.map(t => t.code)]))
  expect(new Set(riders.map(r => r.rosterId)).size).toBe(size)
  expect(riders.filter(r => previousOpponents.includes(r.rosterId!))).toHaveLength(1)
})
