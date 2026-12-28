import { describe, expect, it } from 'vitest'
import { OPEN_WORLDS, compiledWorld, routeLegs, routeOrigin } from '../../packages/terrae-worlds'
import { riderFrom } from '../lib/ride-time'
import { regionalStages } from './regional-stages'
import { scenicRoute } from './scenic-routes'
import { WORLD_TOURS, championshipCourse, tourCourse } from './scenic-tours'
import { STAGE_RACE_DURATIONS, stageMinutes } from './world-stage-races'
import { hrefFor, parseHash } from './use-hash-route'

describe('regional stage races', () => {
  it('covers every open world', () => {
    expect(WORLD_TOURS.map(t => t.world).sort()).toEqual(Object.keys(OPEN_WORLDS).sort())
  })

  it('adapts the finish to the rider and keeps saved courses fixed', () => {
    const region = WORLD_TOURS[0]
    const riders = [100, 400].map(ftpW => riderFrom({ ftpW, weightKg: 75 }, { effort: 'race' }))
    const [slow, fast] = riders.map(rider => {
      const stages = regionalStages(region, 45, rider)
      for (const stage of stages) {
        expect(Math.abs(stageMinutes(scenicRoute(stage).elevationData, rider) - 45)).toBeLessThan(0.25)
      }
      return stages
    })
    for (const stage of slow) {
      expect(tourCourse(stage.id)?.km).toBe(stage.km)
      expect(fast.find(other => other.name === stage.name)!.km).toBeGreaterThan(stage.km)
    }
  })

  it.each(WORLD_TOURS)('$world offers three five-day races', region => {
    const rider = riderFrom(null, { effort: 'race' })
    const world = compiledWorld(region.world)
    for (const minutes of STAGE_RACE_DURATIONS) {
      const stages = regionalStages(region, minutes, rider)
      expect(stages.map(s => s.format)).toEqual(['road', 'road', 'itt', 'road', 'road'])
      expect(new Set(stages.map(s => s.name)).size).toBe(5)
      for (const stage of stages) {
        expect(stage.world?.id).toBe(region.world)
        expect(tourCourse(stage.id)).toBe(stage)
        expect(parseHash(hrefFor({ name: 'route', id: stage.id }))).toEqual({ name: 'route', id: stage.id })
        const route = stage.world!.route
        expect(routeLegs(world, route).length).toBeGreaterThan(0)
        expect(Number.isFinite(routeOrigin(world, route).x)).toBe(true)
        const points = scenicRoute(stage).elevationData
        expect(Math.abs(stageMinutes(points, rider) - minutes), stage.id).toBeLessThan(0.25)
      }
    }
  })
})

it.each(STAGE_RACE_DURATIONS)('sets both championship finishes for a %i minute ride', minutes => {
  for (const ftpW of [110, 340]) {
    const rider = riderFrom({ ftpW, weightKg: 75 }, { effort: 'race' })
    for (const discipline of ['itt', 'road'] as const) {
      const course = championshipCourse(1, discipline, minutes, rider)
      expect(course.format).toBe(discipline)
      expect(tourCourse(course.id)).toBe(course)
      expect(Math.abs(stageMinutes(scenicRoute(course).elevationData, rider) - minutes)).toBeLessThan(0.25)
      expect(championshipCourse(2, discipline, minutes, rider).world?.id).not.toBe(course.world?.id)
    }
  }
})
