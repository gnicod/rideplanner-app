import { describe, expect, it } from 'vitest'
import { banks, crowdBanks } from '../../packages/terrae-worlds/src/shared-scene/tour-banks'
import * as THREE from 'three'
import { footfall, runAlong, runners } from '../../packages/terrae-worlds/src/shared-scene/tour-runners'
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
  it('plants the sole on the road and lets the heel recover between steps', () => {
    for (const dir of [-1, 1]) {
      const start = dir === 1 ? 0 : 1.11
      for (let i = 0; i < 32; i++) {
        const d = start + 2.22 * i / 100
        const foot = footfall(d, 1, dir)
        expect(foot.x + d).toBeCloseTo(start + 2.22 * .16, 10)
        expect(foot.height).toBe(0)
        expect(Math.abs(foot.pitch)).toBe(0)
      }
      const lift = footfall(start + 2.22 * .6, 1, dir)
      expect(lift.height).toBeGreaterThan(.18)
      expect(footfall(start + 2.22 - 1e-8, 1, dir).x).toBeCloseTo(footfall(start, 1, dir).x, 6)
      const rest = footfall(start + .68, 0, dir)
      expect(Math.abs(rest.x) + Math.abs(rest.pitch) + rest.height).toBe(0)
    }
  })

  it('keeps runners in a single batch and reuses a resting pose until the slot changes', () => {
    const group = new THREE.Group()
    const material = new THREE.MeshLambertMaterial()
    const s = Float64Array.from([0, 100, 200, 300])
    const chase = runners(group, {
      x: s, z: new Float64Array(4), y: s.map(d => d * .12), s, n: 4, baseAlt: 400,
      total: 300, routeTotal: 300, truncated: false,
    }, material)
    const kit = group.children[0] as THREE.InstancedMesh
    chase.add(80, 1, 3.2, '#ffdd10')
    chase.add(110, -1, 3.7, '#c40314')
    chase.add(230, 1, 3.9, '#4466ee')
    chase.update(20, 0)
    const parts = kit.count
    const initial = kit.instanceMatrix.version
    expect(parts).toBeGreaterThan(0)
    chase.update(20, .04)
    expect(kit.instanceMatrix.version).toBe(initial)
    chase.update(80, 0)
    expect(group.children).toEqual([kit])
    expect(kit.count).toBe(parts * 2)
    const moving = kit.instanceMatrix.version
    for (let i = 0; i < 130; i++) {
      chase.update(80 + i * .12, .04)
      expect(kit.count).toBe(parts * 2)
      expect(kit.instanceMatrix.version).toBeGreaterThan(moving)
    }
    const before = kit.instanceMatrix.array.slice(0, parts * 16)
    chase.update(180, 0)
    expect(kit.count).toBe(parts)
    expect(kit.instanceMatrix.array.slice(0, parts * 16)).not.toEqual(before)
    expect(kit.instanceMatrix.array.every(Number.isFinite)).toBe(true)
    expect(kit.instanceColor!.array[5]).toBeGreaterThan(kit.instanceColor!.array[3])
    chase.update(295, 0)
    expect(kit.visible).toBe(false)
    chase.dispose()
    material.dispose()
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
