import { describe, expect, it } from 'vitest'
import { createStageRace } from '../lib/race/stage'
import { nextStageRef, profilePairs } from '../lib/race/stage-race'
import { scenicRoute } from './scenic-routes'
import { previewStage, tourCourse } from './scenic-tours'
import { hrefFor, parseHash } from './use-hash-route'
import { STAGE_RACE_DURATIONS, stageMinutes, WORLD_STAGE_RACES, worldStageRace } from './world-stage-races'

const CONTINENT_OF: Record<string, string> = {
  alps: 'Europe',
  asturias: 'Europe',
  atlantic: 'Europe',
  catalunya: 'Europe',
  dales: 'Europe',
  dolomites: 'Europe',
  greece: 'Europe',
  iceland: 'Europe',
  jura: 'Europe',
  lapland: 'Europe',
  norway: 'Europe',
  provence: 'Europe',
  pyrenees: 'Europe',
  scotland: 'Europe',
  sweden: 'Europe',
  tuscany: 'Europe',
  bali: 'Asia',
  cappadocia: 'Asia',
  china: 'Asia',
  japan: 'Asia',
  jordan: 'Asia',
  nepal: 'Asia',
  vietnam: 'Asia',
  mexico: 'Americas',
  patagonia: 'Americas',
  peru: 'Americas',
  rio: 'Americas',
  rockies: 'Americas',
  utah: 'Americas',
  canaries: 'Africa',
  cape: 'Africa',
  egypt: 'Africa',
  outback: 'Oceania',
  newzealand: 'Oceania',
}

describe('WORLD_STAGE_RACES', () => {
  it('defines 3 five-day races for each duration tier with unique IDs and valid hash routes', () => {
    expect(WORLD_STAGE_RACES).toHaveLength(9)
    const ids = new Set<string>()
    for (const target of STAGE_RACE_DURATIONS) {
      const tier = WORLD_STAGE_RACES.filter((r) => r.targetMinutes === target)
      expect(tier).toHaveLength(3)
    }
    for (const race of WORLD_STAGE_RACES) {
      expect(ids.has(race.id)).toBe(false)
      ids.add(race.id)
      expect(race.stages).toHaveLength(5)
      expect(race.worlds).toHaveLength(5)
      expect(worldStageRace(race.id)).toBe(race)
      expect(parseHash(hrefFor({ name: 'raceNew', tour: race.id }))).toEqual({
        name: 'raceNew',
        tour: race.id,
      })
    }
    expect(worldStageRace('does-not-exist')).toBeUndefined()
  })

  it('uses 45 unique routes across diverse worlds and continents, with road and ITT stages', () => {
    const seenRoutes = new Set<string>()
    for (const race of WORLD_STAGE_RACES) {
      const worlds = new Set<string>()
      const continents = new Set<string>()
      let roadCount = 0
      let ittCount = 0
      for (const stage of race.stages) {
        expect(seenRoutes.has(stage.id)).toBe(false)
        seenRoutes.add(stage.id)
        expect(stage.world).toBeDefined()
        const worldId = stage.world!.id
        expect(worlds.has(worldId)).toBe(false)
        worlds.add(worldId)
        expect(CONTINENT_OF[worldId]).toBeDefined()
        continents.add(CONTINENT_OF[worldId])
        if (stage.format === 'itt') ittCount++
        else roadCount++
      }
      expect(worlds.size).toBe(5)
      expect(continents.size).toBeGreaterThanOrEqual(3)
      expect(roadCount).toBeGreaterThanOrEqual(1)
      expect(ittCount).toBeGreaterThanOrEqual(1)
    }
    expect(seenRoutes.size).toBe(45)
  })

  it('resolves every stage profile within the target duration bounds and feeds createStageRace', () => {
    for (const race of WORLD_STAGE_RACES) {
      const durations: number[] = []
      const stageRefs = []
      for (const stage of race.stages) {
        expect(tourCourse(stage.id)).toBeDefined()
        const route = scenicRoute(stage)
        expect(route.elevationData.length).toBeGreaterThanOrEqual(2)
        const minutes = stageMinutes(route.elevationData)
        expect(Math.abs(minutes - race.targetMinutes)).toBeLessThanOrEqual(5.5)
        durations.push(minutes)
        const preview = previewStage(stage)
        expect(preview.totalDistance).toBeGreaterThan(0)
        expect(preview.elevationGain).toBeGreaterThan(0)
        expect(preview.durationMin).toBeGreaterThan(0)
        stageRefs.push({
          routeId: stage.id,
          name: stage.name,
          distanceM: preview.totalDistance,
          format: stage.format,
          profile: profilePairs(route.elevationData),
        })
      }
      const avg = durations.reduce((a, b) => a + b, 0) / durations.length
      expect(Math.abs(avg - race.targetMinutes)).toBeLessThanOrEqual(2.5)

      const state = createStageRace(
        {
          size: 20,
          difficulty: 'amateur',
          mix: 'balanced',
          teammates: 0,
          user: { ftpW: 245, weightKg: 70, cda: 0.32, name: 'You' },
        },
        stageRefs.length,
        42,
      )
      for (let i = 0; i < stageRefs.length; i++) {
        const ref = nextStageRef({ stages: stageRefs, state: { ...state, done: i } })
        expect(ref).not.toBeNull()
        expect(ref!.n).toBe(i + 1)
        expect(ref!.routeId).toBe(stageRefs[i].routeId)
        expect(ref!.format).toBe(stageRefs[i].format)
      }
    }
  })
})
