import { approachPlan } from './stage-approaches'
import { GATE_SCALE } from './french-approaches'
import grand from './grand-models.json'
import { describe, expect, it } from 'vitest'
import { tourSites } from './tour-sites'
import { supporter, pennants } from './tour-roadside'

describe('Tour roadbook', () => {
  it('keeps every roadside facade outside the race lane and in view before the turn', () => {
    const labels = new Set<string>()
    for (const key of Object.keys(tourSites) as (keyof typeof tourSites)[]) {
      const plan = approachPlan(key)
      if (!plan) {
        expect(['gt-sacre-coeur', 'gt-peyrou']).toContain(key)
        continue
      }
      labels.add(plan.label)
      const p = grand[key].p
      if (key === 'gt-aprica') {
        expect([plan.bankM, plan.facade, plan.scale, plan.rise]).toEqual([0, 90, 1, 0])
        expect(Math.max(...p.filter((_, n) => n % 3 === 1))).toBeGreaterThan(7)
      }
      const angle = (plan.facade * Math.PI) / 180
      const mirror = ['gt-miramare', 'gt-cherbourg'].includes(key)
      const sign = Math.sign(plan.bankM) * (mirror ? -1 : 1)
      let nearest = Infinity
      for (let i = 0; i < p.length; i += 3) {
        // Aprica spans the carriageway. Check both piers below the
        // overhead envelope in the same frame used by the renderer.
        if (key === 'gt-canova') {
          nearest = Math.min(nearest, 61 - plan.scale * p[i + 2])
          continue
        }
        if (key === 'gt-aprica') {
          if (p[i + 1] < 5) nearest = Math.min(nearest, Math.abs(p[i]))
          continue
        }
        const offset = Math.abs(plan.bankM) + plan.scale * (sign * Math.sin(angle) * p[i] - Math.cos(angle) * p[i + 2])
        nearest = Math.min(nearest, offset)
      }
      expect(nearest, key).toBeGreaterThan(5)
      if (key === 'gt-chambord') {
        // Curve to the north opens the view over the lawn before the bridge.
        expect([plan.bankM, plan.previewM]).toEqual([211, 146])
        continue
      }
      expect(plan.previewM, key).toBeGreaterThan(Math.abs(plan.bankM) * 1.6)
    }
    expect(labels.size).toBe(40)
  })

  it('keeps the pilasters and stone vault outside the 6.5 m race lane', () => {
    const vertices = grand['gt-peyrou'].p
    let clearance = Infinity
    for (let i = 0; i < vertices.length; i += 3) {
      if (vertices[i + 1] * GATE_SCALE < 4) clearance = Math.min(clearance, Math.abs(vertices[i]) * GATE_SCALE)
    }
    expect(clearance).toBeCloseTo(2.35 * GATE_SCALE)
    expect(clearance).toBeGreaterThan(3.25)
  })

  it('keeps animated fans grounded and the bunting clear of the race', () => {
    const fan = supporter()
    const { position, aPart } = fan.attributes
    expect(aPart.count).toBe(position.count)
    let waving = 0
    for (let i = 0; i < position.count; i++) {
      if (aPart.getX(i) === 0) continue
      expect(position.getY(i)).toBeGreaterThan(1)
      waving++
    }
    expect(waving).toBeGreaterThan(0)
    const flags = pennants(tourSites['gt-miramare'].flags)
    const mesh = flags.attributes.position
    for (let i = 0; i < mesh.count; i++) {
      if (Math.abs(mesh.getZ(i)) < 5) expect(mesh.getY(i)).toBeGreaterThan(5)
    }
    fan.dispose()
    flags.dispose()
  })
})
