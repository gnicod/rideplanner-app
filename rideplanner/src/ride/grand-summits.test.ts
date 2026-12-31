import { describe, expect, it } from 'vitest'
import { passProfiles } from '../../packages/terrae-worlds/race-profiles'
import { sightStation, stageApproach } from '../../packages/terrae-worlds/src/shared-scene/stage-approaches'
import { stageProfile } from '../../packages/terrae-worlds/src/shared-scene/stage-stands'
import { sequence } from '../../packages/terrae-worlds/src/shared-scene/tour-sequence'
import { climbPaint } from '../../packages/terrae-worlds/src/shared-scene/tour-paint'
import { crowdBanks } from '../../packages/terrae-worlds/src/shared-scene/tour-banks'
import finishes from '../../packages/terrae-worlds/src/shared-scene/finish-bearings.json'
import passes from '../../packages/terrae-worlds/src/shared-scene/summit-bearings.json'
import { riderFrom } from '../lib/ride-time'
import { GRAND_TOURS, grandCourse, grandStages } from './grand-tours'
import { scenicRoute } from './scenic-routes'
import { STAGE_RACE_DURATIONS } from './world-stage-races'

describe('Timed summit and finish geometry', () => {
  const rider = riderFrom(null, { effort: 'race' })

  it.each(STAGE_RACE_DURATIONS)('rides over every signed crest at %i minutes', minutes => {
    const seen = new Set<string>()
    for (const tour of GRAND_TOURS) {
      for (const day of grandStages(tour, minutes, rider)) {
        if (typeof day.style !== 'object') throw Error(day.name)
        const site = day.style.landmark
        const { totalDistance, elevationData } = scenicRoute(day)
        const banks = crowdBanks(site, totalDistance)
        for (const stop of sequence(site, totalDistance)) {
          if (!Object.hasOwn(passes, stop.name)) continue
          seen.add(stop.name)
          // Serreyrède is a saddle on the ongoing climb to the observatory.
          if (stop.name === 'Col de la Serreyrède') continue
          const i = elevationData.findIndex(p => Math.abs(p.distance - stop.station) < 0.01)
          expect(i, stop.name).toBeGreaterThan(0)
          expect(elevationData[i - 1].elevation, stop.name).toBeLessThan(elevationData[i].elevation)
          expect(elevationData[i + 1].elevation, stop.name).toBeLessThan(elevationData[i].elevation)
          expect(banks.some(b => b.to > stop.station - 90 && b.from < stop.station), stop.name).toBe(true)
        }
      }
    }
    expect(seen).toEqual(new Set(Object.keys(passes)))
  })

  it.each(STAGE_RACE_DURATIONS)('keeps the valley and the reservoir below the crest at %i minutes', minutes => {
    const stages = grandStages(GRAND_TOURS[1], minutes, rider)
    const length = stages[18].km * 1000
    const marie = sequence('gt-laruns', length).find(s => s.name === 'Col de Marie Blanque')!
    expect(sightStation('gt-laruns', length) - marie.station).toBeGreaterThan(260)
    const lac = sequence('gt-saisies', stages[10].km * 1000)
    const pre = lac.find(s => s.name === 'Col du Pré')!
    const dam = lac.find(s => s.crossing === 'roselend')!
    expect(dam.station - pre.station).toBeGreaterThan(200)
    expect(dam.station).toBeLessThan(lac.find(s => s.name === 'Montée de Bisanne')!.station)
  })

  it('prints only the local climb name on each approach without extra atlas tiles', () => {
    for (const tour of GRAND_TOURS) {
      for (const { style } of tour.stages) {
        const { stencil, signs } = climbPaint(style.landmark, 6020)
        expect(signs.length).toBeLessThanOrEqual(6)
        expect(new Set(signs.map(s => s.panel)).size).toBe(signs.length)
        for (const sign of signs) {
          expect(stencil(sign.s - 34, 1)).toBe(sign.panel)
          expect(stencil(sign.s - 10, 4)).toBe(sign.panel)
          expect(stencil(0, sign.panel)).not.toBe(sign.panel)
        }
      }
    }
    const { signs } = climbPaint('gt-aprica', 6020)
    expect(signs.map(s => s.text)).toEqual(['MORTIROLO', 'GAVIA', 'MORTIROLO'])
    expect(signs[0].panel).not.toBe(signs[1].panel)
  })

  it('keeps the original timed sectors on saved links', () => {
    let count = 0
    for (const tour of GRAND_TOURS) {
      const current = grandStages(tour, 20, rider)
      tour.stages.forEach(({ style, grades }, i) => {
        if (!passProfiles[style.landmark]) return
        count++
        const stage = current[i]
        expect(stage.id).toMatch(/-(cols|crests)$/)
        const old = grandCourse(stage.id.replace(/-(cols|crests)$/, ''))!
        expect(old.heights).toHaveLength(grades.length + 1)
        grades.forEach((g, j) => {
          expect(old.heights![j + 1] - old.heights![j]).toBeCloseTo(g * stage.sectorM! / 100)
        })
      })
    }
    expect(count).toBe(10)
    expect(grandCourse('tour-giro-2027-1-200-cols')).toBeUndefined()
  })

  it('preserves the first signed course lengths and limits the new profiles to their own stages', () => {
    for (const [day, sectors] of [[10, 18], [11, 19], [19, 30], [14, 14], [16, 27]]) {
      const giro = day === 14 || day === 16
      const prefix = (giro ? 'tour-giro-2027-' : 'tour-regions-2027-') + day + '-200'
      const original = grandCourse(prefix + '-cols')!
      expect(original.heights).toHaveLength(sectors + 1)
      const current = grandCourse(prefix + '-crests')!
      expect(current.heights).not.toEqual(original.heights)
      expect(grandCourse(prefix.replace(giro ? 'giro' : 'regions', giro ? 'regions' : 'giro') + '-crests')).toBeUndefined()
    }
    expect(grandCourse('tour-regions-2027-9-200-crests')).toBeUndefined()
  })

  it('keeps the final turns distinct and both road edges moving forward', () => {
    expect(Object.keys(finishes)).toHaveLength(40)
    const length = 6020
    for (const key of Object.keys(finishes) as (keyof typeof finishes)[]) {
      const angle = stageApproach(key, length, false)!
      const sweep = angle(length, 0) - angle(length - 110, 0)
      if (['gt-zoncolan', 'gt-colombier', 'gt-portet'].includes(key)) expect(sweep).toBeLessThan(-1.35)
      if (key === 'gt-bobbio') expect(sweep).toBeGreaterThan(1.3)
      if (key === 'gt-due-santi') expect(sweep).toBeGreaterThan(0.65)
      const centres = sequence(key, length).filter(s => Object.hasOwn(passes, s.name)).map(p => p.station)
      for (const at of [...centres, length]) {
        let minimum = Infinity
        for (let s = at - 280; s < Math.min(length, at + 180); s += 5) {
          const a = angle(s, 0), b = angle(s + 5, 0)
          minimum = Math.min(minimum, 5 * Math.cos(a) - 6 * Math.abs(Math.sin(a) - Math.sin(b)))
        }
        expect(minimum, key).toBeGreaterThan(0)
      }
    }
  })

  it('prints the ridden profile without the scenery beyond either line', () => {
    const s = Float64Array.from({ length: 801 }, (_, i) => i * 4)
    const track = {
      x: s, z: s.map(() => 0), s, n: s.length, total: 3200,
      y: s.map(u => (u < 800 || u > 2400) ? 2000 : 160 - 0.075 * Math.abs(1600 - u)),
      routeTotal: 1600, baseAlt: 0, truncated: false,
    }
    const values = stageProfile(track, track.total / 4)
    expect(values[0]).toBeCloseTo(0)
    expect(values[30]).toBeCloseTo(1)
    expect(values[60]).toBeCloseTo(0)
  })
})
