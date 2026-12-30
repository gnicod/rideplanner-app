import { describe, expect, it } from 'vitest'
import { banks, crowdBanks } from '../../packages/terrae-worlds/src/shared-scene/tour-banks'
import { runAlong } from '../../packages/terrae-worlds/src/shared-scene/tour-runners'
import { riderFrom } from '../lib/ride-time'
import { GRAND_TOURS, grandStages } from './grand-tours'
import { STAGE_RACE_DURATIONS } from './world-stage-races'

describe('Grand Tour roadside', () => {
  it.each(STAGE_RACE_DURATIONS)('keeps crowds in their stage and clear of the finish at %i minutes', (minutes) => {
    const rider = riderFrom(null, { effort: 'race' })
    const seen = new Set()
    for (const tour of GRAND_TOURS)
      for (const stage of grandStages(tour, minutes, rider)) {
        if (typeof stage.style !== 'object') throw Error(stage.name)
        const key = stage.style.landmark,
          total = stage.km * 1000
        seen.add(key)
        expect(banks[key][1]).toBe(tour.id === 'giro-2027' ? 'pink' : 'yellow')
        const sites = crowdBanks(key, total)
        expect(sites.length).toBeGreaterThanOrEqual(2)
        let end = 100
        for (const { from, centre, to } of sites) {
          expect(from).toBeGreaterThanOrEqual(end)
          expect(from).toBeLessThan(centre)
          expect(to).toBeGreaterThan(centre)
          expect(to).toBeLessThanOrEqual(total - 160)
          end = to
        }
      }
    expect(seen.size).toBe(42)
  })
  it('accelerates, stays outside the racing line and comes to rest on the verge', () => {
    for (const pace of [3, 4.1]) {
      let m = 0
      for (let i = 0; i <= 240; i++) {
        const { advance, effort, lane } = runAlong(i / 24, pace)
        expect(advance).toBeGreaterThanOrEqual(m)
        expect(advance - m).toBeLessThanOrEqual(pace / 24 + 1e-8)
        expect(lane).toBeGreaterThan(2.6)
        expect(lane).toBeLessThan(3.35)
        if (i >= 168) expect(effort).toBe(0)
        m = advance
      }
      expect(m).toBeLessThan(24)
      expect(runAlong(8, pace).lane).toBe(runAlong(0, pace).lane)
    }
  })
})
