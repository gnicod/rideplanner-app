import { describe, expect, it } from 'vitest'
import { buildTrack, localProjection, trackAt } from '@terrae/engine/routes'
import { parisCircuit, parisRoute } from '../../packages/terrae-worlds/src/shared-scene/paris-circuit'
import { sequence } from '../../packages/terrae-worlds/src/shared-scene/tour-sequence'
import { riderFrom } from '../lib/ride-time'
import { GRAND_TOURS, grandCourse, grandStages } from './grand-tours'
import { scenicRoute } from './scenic-routes'
import { STAGE_RACE_DURATIONS } from './world-stage-races'

describe('Paris double circuit', () => {
  for (const ftpW of [100, 245, 400]) {
    it.each(STAGE_RACE_DURATIONS)(ftpW + ' W · %i min keeps both ascents and both laps on the same roads', minutes => {
      const rider = riderFrom({ ftpW, weightKg: 75 }, { effort: 'race' })
      const route = grandStages(GRAND_TOURS[1], minutes, rider)[20]
      expect(route.id).toMatch(/-double-montmartre$/)
      expect(grandCourse(route.id)).toEqual(route)
      const { elevationData, totalDistance } = scenicRoute(route)
      const c = parisCircuit(totalDistance)
      const at = parisRoute(totalDistance)
      const delta = (s: number, t: number) => Math.hypot(at(s).x - at(t).x, at(s).z - at(t).z)
      for (let i=6;i<12;i++) expect(route.heights[i]).toBeCloseTo(route.heights[i+6])
      expect(route.heights[8]).toBeGreaterThan(route.heights[6])
      expect(route.heights.slice(18).every(y => Math.abs(y-route.heights[0]) < .001)).toBe(true)
      for (let s = -c.climb; s <= c.exit; s += 11) {
        expect(delta(c.firstPeak + s, c.peak + s)).toBeLessThan(.001)
      }
      for (let s = c.merge; s <= totalDistance - c.lap; s += 10) {
        expect(delta(s, s + c.lap)).toBeLessThan(.001)
      }
      expect(delta(c.line, totalDistance)).toBeLessThan(.001)
      expect(at(totalDistance).x).toBeGreaterThan(at(totalDistance-10).x)
      expect(at(totalDistance).z).toBeCloseTo(at(totalDistance-10).z)
      const stops = sequence('gt-sacre-coeur', totalDistance, c)
      expect(stops.map(p => p.name)).toEqual(['Versailles','Tour Eiffel','Place de l’Étoile','Place de la Concorde','Place de l’Étoile','Place de la Concorde'])
      for (let i=2;i<stops.length;i++) {
        const p = at(stops[i].station)
        const x = at(c.line).x + (i%2 ? c.concorde : c.arc)
        expect(Math.hypot(p.x-x, p.z-at(c.line).z+c.lane)).toBeCloseTo(c.radius)
      }
      // Check real simulation samples after projection, smoothing and resampling.
      const track = buildTrack(elevationData, localProjection(route.lng, route.lat))!
      const miss = (s: number, t: number) => {
        const p = trackAt(track,s), q = trackAt(track,t)
        return Math.hypot(p.x-q.x, p.y-q.y, p.z-q.z)
      }
      const m = parisCircuit(track.total)
      const worst = Math.max(...Array.from({ length: 60 }, (_,i) => {
        const a = m.line + i*m.lap/60
        return Math.max(miss(a,a+m.lap),miss(m.firstPeak-i*m.climb/60,m.peak-i*m.climb/60))
      }))
      expect(worst).toBeLessThan(2)
      let shortest = 5, longest = 0
      for(let d=5;d<=totalDistance;d+=5) {
        shortest = Math.min(shortest, delta(d-5,d))
        longest = Math.max(longest, delta(d-5,d))
      }
      expect(shortest).toBeGreaterThan(4.7)
      expect(longest).toBeLessThan(5.01)
    })
  }
  it('resumes previous Paris stages without adding laps to a saved ride', () => {
    const old = grandCourse('tour-regions-2027-21-500-montmartre')!
    expect(old.heights[8]).toEqual(old.heights[0])
    expect(old.style).not.toHaveProperty('parisCircuit')
    expect(grandCourse('tour-regions-2027-20-500-double-montmartre')).toBeUndefined()
  })
})
