import { describe, expect, it } from 'vitest'
import { riderFrom } from '../lib/ride-time'
import { buildCourse, gradeAt } from '../lib/race/course'
import { grandSprintPlan } from '../lib/race/grand-sprints'
import { syntheticProfile } from '../lib/race/profiles'
import { createRace, results, step } from '../lib/race/race'
import { raceHud } from '../lib/race/race-view'
import { raceProps } from '../lib/race/props'
import { createStageRace } from '../lib/race/stage'
import { nextStageRef } from '../lib/race/stage-race'
import { GRAND_TOURS, grandStages } from './grand-tours'
import { scenicRoute } from './scenic-routes'
import { STAGE_RACE_DURATIONS } from './world-stage-races'

describe('Grand Tour intermediate lines', () => {
  it.each(STAGE_RACE_DURATIONS)('sets the same on-road and scoring line for every %i minute stage', (minutes) => {
    let count = 0
    const rider = riderFrom(null, { effort: 'race' })
    for (const tour of GRAND_TOURS) {
      const rides = grandStages(tour, minutes, rider)
      const stages = rides.map((s) => ({
        routeId: s.id,
        name: s.name,
        distanceM: Math.round(s.km * 1000),
        format: s.format,
      }))
      const state = createStageRace(
        {
          size: 20,
          difficulty: 'amateur',
          mix: 'balanced',
          teammates: 0,
          user: { ftpW: 245, weightKg: 70, cda: 0.32, name: 'You' },
        },
        stages.length,
        42,
      )
      for (const [done, ride] of rides.entries()) {
        const { config } = nextStageRef({ stages, state: { ...state, done } })!
        const points = scenicRoute(ride).elevationData
        const plan = grandSprintPlan(
          typeof ride.style === 'object' ? ride.style.landmark : undefined,
          points.at(-1)!.distance,
        )
        expect(plan, ride.name).toBeDefined()
        expect(config.course?.sprintsAt, ride.name).toEqual(plan?.sprintsAt)
        const course = buildCourse(points, { ...config.course, timeTrial: config.format === 'itt' })
        const lines = course.lines.filter((l) => l.kind === 'sprint')
        if (ride.format === 'itt') {
          expect(lines).toHaveLength(0)
          expect(course.lines.some((l) => l.kind === 'checkpoint')).toBe(true)
          continue
        }
        expect(lines.length, ride.name).toBeGreaterThan(0)
        expect(lines.map((l) => l.at)).toEqual(plan?.sprintsAt)
        let previous = 0
        for (const line of lines) {
          count++
          expect(line.at - previous, ride.name).toBeGreaterThanOrEqual(previous ? 1600 : 350)
          expect(course.length - line.at, ride.name).toBeGreaterThanOrEqual(1249)
          const gap = Math.min(...course.lines.filter((l) => l.kind === 'kom').map((l) => Math.abs(l.at - line.at)))
          const grade = Math.abs(gradeAt(course, line.at))
          expect(gap, ride.name).toBeGreaterThanOrEqual(500)
          expect(grade, ride.name).toBeLessThanOrEqual(0.0301)
          previous = line.at
        }
      }
    }
    expect(count).toBe(44)
  })

  it('only carries forward sprints with room for an approach, without moving them', () => {
    expect(grandSprintPlan('gt-misano', 10000, 3000)?.sprintsAt).toEqual([4170])
    expect(grandSprintPlan('gt-misano', 10000, 7000)?.sprintsAt).toEqual([])
    expect(grandSprintPlan('ordinary', 10000)).toBeUndefined()
  })

  it('pays and announces a tight sprint in crossing order and shows the rider their own result', () => {
    const race = createRace(
      {
        size: 10,
        difficulty: 'amateur',
        user: { ftpW: 250, weightKg: 70 },
        jerseyPalette: 'giro',
        course: { sprintsAt: [2000] },
      },
      syntheticProfile('flat', 10, 10),
      42,
    )
    const { riders, userId } = race.data
    const user = riders[userId]
    const [third, first] = riders.filter((r) => r.id !== userId)
    expect(raceHud(race)?.sprint).toBeUndefined()
    user.d = 1724
    expect(raceHud(race)?.sprint).toMatchObject({ metres: 276, points: 20, bonus: 3, palette: 'giro' })
    expect(raceProps(race, 100).lines[0]).toMatchObject({ kind: 'sprint', atM: 2100 })
    for (const [r, remaining] of [
      [third, 0.83],
      [first, 0.11],
      [user, 0.46],
    ] as const) {
      r.v = 10
      r.d = 2000 - remaining
    }
    const frame = step(race, 0.1, 250, 2000.54)
    expect(frame.events.find((e) => e.type === 'line')).toMatchObject({ top: [first.id, userId, third.id] })
    expect(raceHud(race)?.sprint).toMatchObject({ metres: 0, place: 2, points: 17, bonus: 2 })
    expect(results(race).points[userId]).toBe(17)
    expect(results(race).bonusS[userId]).toBe(2)
    race.data.t += 9
    expect(raceHud(race)?.sprint).toBeUndefined()
  })
})
