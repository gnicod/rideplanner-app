import { sequence } from '../../packages/terrae-worlds/src/shared-scene/tour-sequence'
import { approachPlan, sightStation } from '../../packages/terrae-worlds/src/shared-scene/stage-approaches'
import { localProjection } from '@terrae/engine/routes'
import passages from '../../tools/grand-tour-review/passages.json'
import giro from '../../tools/grand-tour-review/giro.json'
import regions from '../../tools/grand-tour-review/regions.json'
import { tourSites } from '../../packages/terrae-worlds/src/shared-scene/tour-sites'
import { describe, expect, it } from 'vitest'
import { riderFrom } from '../lib/ride-time'
import { createStageRace } from '../lib/race/stage'
import { nextStageRef, profilePairs, routeChanged } from '../lib/race/stage-race'
import { GRAND_TOURS, grandStages } from './grand-tours'
import { scenicRoute } from './scenic-routes'
import { tourCourse } from './scenic-tours'
import { STAGE_RACE_DURATIONS, stageMinutes } from './world-stage-races'
import { hrefFor, parseHash } from './use-hash-route'

describe('2027 Grand Tours', () => {
  it('has 42 distinct profiles and keeps the individual time trials in sequence', () => {
    expect(GRAND_TOURS.map(tour => tour.id)).toEqual(['giro-2027', 'regions-2027'])
    const days = GRAND_TOURS.flatMap(tour => tour.stages)
    expect(new Set(days.map(day => day.grades.join(','))).size).toBe(42)
    expect(GRAND_TOURS.map(tour => tour.stages.flatMap((day, i) => day.format === 'itt' ? [i + 1] : [])))
      .toEqual([[7, 15], [7, 16]])
  })

  it('uses the researched placement and roadside colours of each of the 42 stages', () => {
    const notes = [...giro, ...regions]
    const keys = GRAND_TOURS.flatMap(tour => tour.stages.map(stage => stage.style.landmark))
    expect(notes.map(note => note.landmark)).toEqual(keys)
    expect(passages.map(p => p.key)).toEqual(keys)
    for (const p of passages) {
      expect(Math.abs(Math.hypot(...p.offset) - p.gap), p.key).toBeLessThan(1.5)
      expect(p.road.some(([x,z]) => !x && !z), p.key).toBe(true)
    }
    expect(Object.keys(tourSites).sort()).toEqual([...keys].sort())
    for (const { landmark, fraction, motif, flags, source } of notes) {
      expect(tourSites[landmark as keyof typeof tourSites]).toEqual({ fraction, motif, flags })
      expect(fraction).toBeGreaterThan(0)
      expect(fraction).toBeLessThan(1)
      expect(flags).toHaveLength(3)
      expect(source).toMatch(/^https?:\/\//)
    }
    expect(tourSites['gt-sacre-coeur'].fraction).toBeCloseTo(14/24)
  })
  it.each(STAGE_RACE_DURATIONS)('keeps the Chambord lawn and turn at the GPX station at %i min', minutes => {
    const stage = grandStages(GRAND_TOURS[1], minutes, riderFrom(null, { effort: 'race' }))[6]
    const { totalDistance } = scenicRoute(stage)
    const station = sightStation('gt-chambord', totalDistance)
    expect(totalDistance - station).toBeCloseTo(passages[27].remaining)
    expect(approachPlan('gt-chambord')?.bankM).toEqual(passages[27].gap)
  })

  it.each(STAGE_RACE_DURATIONS)('keeps the right jerseys in road races and time trials at %i min', minutes => {
    const rider = riderFrom(null, { effort: 'race' })
    for (const tour of GRAND_TOURS) {
      const stages = grandStages(tour, minutes, rider).map(s => ({
        routeId: s.id, name: s.name, distanceM: Math.round(s.km * 1000), format: s.format,
      }))
      const state = createStageRace({
        size: 20, difficulty: 'amateur', mix: 'balanced', teammates: 0,
        user: { ftpW: 245, weightKg: 70, cda: .32, name: 'You' },
      }, stages.length, 42)
      for (let done = 0; done < stages.length; done++) {
        const ref = nextStageRef({ stages, state: { ...state, done } })!
        expect(ref.config.jerseyPalette ?? 'tour').toBe(tour.id === 'giro-2027' ? 'giro' : 'tour')
        if (done === 0) expect(ref.config.jerseys).toBeUndefined()
        else expect(Object.values(ref.config.jerseys!)).toContain('yellow')
      }
    }
  })

  it('assigns a different landmark to every stage', () => {
    const models = GRAND_TOURS.flatMap(tour => tour.stages.map(stage => stage.style.landmark))
    expect(new Set(models).size).toBe(42)
  })

  it('descends to the Vis, climbs out and keeps the original Mende save', () => {
    const mende = grandStages(GRAND_TOURS[1], 20, riderFrom(null, { effort: 'race' }))[13]
    expect(mende.id).toMatch(/-navacelles$/)
    expect(mende.heights[4]).toBeLessThan(mende.heights[3])
    expect(mende.heights[4]).toBeLessThan(mende.heights[5])
    const old = tourCourse('tour-regions-2027-14-500')!
    expect(old.heights[4] - old.heights[3]).toBe(15)
    expect(tourCourse('tour-regions-2027-13-500-navacelles')).toBeUndefined()
  })

  it.each(STAGE_RACE_DURATIONS)('crests at the Tourmalet statue and descends before Portet in %i minutes', minutes => {
    for (const ftpW of [100, 245, 400]) {
      const rider = riderFrom({ ftpW, weightKg: 75 }, { effort: 'race' })
      const stage = grandStages(GRAND_TOURS[1], minutes, rider)[17]
      expect(stage.id).toMatch(/-tourmalet$/)
      const route = scenicRoute(stage)
      const pass = sequence('gt-portet', route.totalDistance).find(p => p.name === 'Col du Tourmalet')!
      const samples = route.elevationData.filter(p => Math.abs(p.distance - pass.station) <= 150)
      const crest = samples.findIndex(p => Math.abs(p.distance - pass.station) < 0.001)
      expect(crest).toBeGreaterThan(1)
      expect(samples[crest].elevation).toBeCloseTo(2115)
      // Stage 18 GPX in metres, aligned on the nearest point to the
      // pass (42.908401, 0.145321), +X along the -5 to +25 m chord.
      // Compare the ridden coordinates, including sector resampling.
      const proj = localProjection(stage.lng, stage.lat)
      const [x0, z0] = proj.toLocal(samples[crest].lng, samples[crest].lat)
      for (const [u, x, z] of [[-95, -59, 65], [-50, -36, 28], [-25, -24, 7], [45, 45, 3], [90, 67, 40], [120, 70, 69]]) {
        const sample = samples.reduce((best, point) =>
          Math.abs(point.distance - pass.station - u) < Math.abs(best.distance - pass.station - u) ? point : best)
        const [px, pz] = proj.toLocal(sample.lng, sample.lat)
        expect(Math.hypot(px - x0 - x, pz - z0 - z), `${stage.id} at ${u} m`).toBeLessThan(6)
      }
      expect(samples.at(-1)!.elevation).toBeLessThan(2103)
      for (let i = 1; i < samples.length; i++) {
        const rise = samples[i].elevation - samples[i - 1].elevation
        expect(i <= crest ? rise : -rise).toBeGreaterThan(0)
      }
      const offsets: number[] = []
      pass.build!({
        prop() {},
        box(u, _d, _y, _w, _h, _l, _c, _lean, _turn, shape) {
          if (shape === 'alloy') offsets.push(u)
        },
      })
      expect(offsets.length).toBeGreaterThan(50)
      expect(Math.max(...offsets.map(Math.abs))).toBeLessThan(0.5)
      expect(route.elevationData.at(-1)!.elevation).toBeGreaterThan(2115)
      expect(Math.abs(stageMinutes(route.elevationData, rider) - minutes)).toBeLessThan(0.26)
    }
  })

  it('restores the original stage 18 profile and rejects the Tourmalet suffix on other stages', () => {
    const saved = tourCourse('tour-regions-2027-18-376')!
    expect(saved.heights).toHaveLength(14)
    expect(saved.heights[0]).toBe(1640)
    expect(saved.heights[8] - saved.heights[7]).toBeCloseTo(376 * 0.07)
    expect(tourCourse('tour-regions-2027-19-376-tourmalet')).toBeUndefined()
    expect(tourCourse('tour-giro-2027-18-376-tourmalet')).toBeUndefined()
  })

  it('climbs Montmartre before a level run-in and preserves the original Paris save', () => {
    const rider = riderFrom(null, { effort: 'race' })
    const paris = grandStages(GRAND_TOURS[1], 30, rider)[20]
    expect(paris.id).toMatch(/-montmartre$/)
    expect(paris.heights[14] - paris.heights[12]).toBeGreaterThan(50)
    expect(paris.heights.at(-1)).toBeCloseTo(paris.heights[0])
    expect(tourCourse('tour-regions-2027-21-500')?.km).toBe(6)
    expect(tourCourse('tour-giro-2027-21-500-montmartre')).toBeUndefined()
  })

  it.each(STAGE_RACE_DURATIONS)('lines up the French street approaches at %i min', minutes => {
    const days = grandStages(GRAND_TOURS[1], minutes, riderFrom(null, { effort: 'race' }))
    function approach(day: number) {
      const stage = days[day - 1]
      const { elevationData, totalDistance } = scenicRoute(stage)
      const proj = localProjection(stage.lng, stage.lat)
      if (typeof stage.style !== 'object') throw new Error(stage.name)
      const site = sightStation(stage.style.landmark, totalDistance)
      return (offset: number) => {
        const p = elevationData.find(p => p.distance >= site + offset)!
        return proj.toLocal(p.lng, p.lat)
      }
    }
    const foch = approach(13)
    const [gateX, gateZ] = foch(0)
    expect(foch(-185)[1]).toBeCloseTo(gateZ, 2)
    expect(foch(15)[1]).toBeCloseTo(gateZ, 2)
    // Stay outside the 33 m wide raised garden as the road turns.
    for (let s = 45; s < 240; s += 4) {
      const [x, z] = foch(s)
      if (x > gateX + 72) expect(z - gateZ).toBeGreaterThan(21)
    }
    const climb = approach(21)
    expect(climb(-486)[1]).toBeGreaterThan(climb(-403)[1])
    expect(climb(-352)[1]).toBeLessThan(climb(-258)[1])
    expect(climb(-105)[1] - climb(-45)[1]).toBeGreaterThan(50)
    expect(climb(30)[1]).toBeCloseTo(climb(0)[1], 2)
  })

  it.each(STAGE_RACE_DURATIONS)('keeps all 40 roadside sights in the rider’s forward field at %i min', minutes => {
    const rider = riderFrom(null, { effort: 'race' })
    for (const tour of GRAND_TOURS) {
      for (const stage of grandStages(tour, minutes, rider)) {
        if (typeof stage.style !== 'object') throw new Error(stage.name)
        const plan = approachPlan(stage.style.landmark)
        if (!plan) continue
        const { elevationData, totalDistance } = scenicRoute(stage)
        const proj = localProjection(stage.lng, stage.lat)
        const site = sightStation(plan.site, totalDistance)
        const at = (u: number) => {
          const point = elevationData.find(p => p.distance >= site + u)!
          return proj.toLocal(point.lng, point.lat)
        }
        const [x,z] = at(-plan.previewM)
        const [x1,z1] = at(-plan.previewM + 5)
        const [targetX,targetZ] = at(0)
        const dz = targetZ-z + plan.bankM*(stage.style.region === 'garraf' ? -1 : 1)
        const angle = Math.atan2(dz,targetX-x)-Math.atan2(z1-z,x1-x)
        expect(Math.abs(angle),stage.name).toBeLessThan(.57)
        expect(targetX-x,stage.name).toBeGreaterThan(30)
      }
    }
  })

  for (const tour of GRAND_TOURS) {
    it.each(STAGE_RACE_DURATIONS)(tour.name + ' · %i min, including solo links and saved profiles', minutes => {
      const link = { name: 'raceNew', tour: tour.id, minutes } as const
      expect(parseHash(hrefFor(link))).toEqual(link)
      for (const ftpW of [100, 400]) {
        const rider = riderFrom({ ftpW, weightKg: 75 }, { effort: 'race' })
        const stages = grandStages(tour, minutes, rider)
        expect(stages).toHaveLength(21)
        for (const stage of stages) {
          const points = scenicRoute(stage).elevationData
          expect(Math.abs(stageMinutes(points, rider) - minutes), stage.name).toBeLessThan(0.26)
          const solo = { name: 'route', id: stage.id } as const
          expect(parseHash(hrefFor(solo))).toEqual(solo)
          const restored = tourCourse(stage.id)!
          expect(restored).toEqual(stage)
          expect(routeChanged(profilePairs(points), profilePairs(scenicRoute(restored).elevationData))).toBe(false)
        }
      }
    })
  }
})
