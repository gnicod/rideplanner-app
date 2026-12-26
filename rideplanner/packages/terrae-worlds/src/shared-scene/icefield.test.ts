import { expect, it } from 'vitest'
import { compiledWorld } from '../shared/open-world/registry'
import { livingPlan } from '../shared/open-world/living-worlds'
import { trackAt } from '@terrae/engine/simulation'
import { icefield } from './icefield'
import { ICE_MODELS } from './ice-models'
import { planSights } from './sight-plan'

const w = compiledWorld('patagonia')
const sights = planSights(w)
const field = icefield(w, sights, livingPlan(w, 0))!

it('surrounds every Patagonian ice site with bare ground', () => {
  const cold = sights.filter((s) => s.feature === 'ice' || s.feature === 'portal')
  expect(cold.length).toBeGreaterThan(5)
  for (const s of cold) {
    const p = trackAt(w.roads.get(s.road)!.track, s.s)
    expect(field.bare(p.x, p.z)).toBeGreaterThan(0.3)
  }
})

it('never lays ice without bare ground, and leaves the pampas alone', () => {
  let grass = 0
  let ice = 0
  for (let x = -9500; x <= 9500; x += 190)
    for (let z = -11000; z <= 2000; z += 190) {
      const solid = field.ice(x, z)
      if (solid > 0) ice++
      expect(field.bare(x, z)).toBeGreaterThanOrEqual(solid)
      if (field.bare(x, z) === 0) grass++
    }
  expect(ice).toBeGreaterThan(0)
  expect(grass).toBeGreaterThan(5000)
})

it('leaves worlds without glaciers untouched', () => {
  const dales = compiledWorld('dales')
  expect(icefield(dales, planSights(dales), livingPlan(dales, 0))).toBeNull()
})

it('builds small ice blocks', () => {
  for (const build of Object.values(ICE_MODELS)) {
    const g = build()
    expect((g.index?.count ?? g.getAttribute('position').count) / 3).toBeLessThan(400)
  }
})
