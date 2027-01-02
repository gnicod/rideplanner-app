import { describe, it, expect } from 'vitest'
import { villageSite } from '../../packages/terrae-worlds/src/shared-scene/village-site'
import { stageRange, distantRange, foothillRange, glacialRange } from '../../packages/terrae-worlds/src/shared-scene/stage-range'
import { GRAND_TOURS, grandStages } from './grand-tours'
import { riderFrom } from '../lib/ride-time'

describe('Mountain skylines', () => {
  it('gives each high range its own mesh and keeps other courses on their authored scenery', () => {
    const rider = riderFrom(null, { effort: 'race' })
    const outlines = new Set<string>()
    const divides = new Set<string>()
    for (const tour of GRAND_TOURS) {
      for (const stage of grandStages(tour, 20, rider)) {
        if (typeof stage.style !== 'object') throw Error(stage.name)
        const range = stageRange(stage.style.landmark, 'summer')
        expect(!!range).toBe(['gardena', 'galibier'].includes(stage.style.region))
        if (!range) continue
        const key = stage.style.landmark
        const far = distantRange(key, 'summer')
        if (far) {
          expect(foothillRange(key, 'summer')).toBeUndefined()
          const { position, color } = far.geometry.attributes
          expect(far.geometry.index?.count).toBe(576 * 3)
          expect(position.count).toBeLessThan(576 * 1.5)
          expect(far.geometry.index?.array.every(i => i < position.count)).toBe(true)
          divides.add(position.array.join(','))
          const summer = color.array.slice()
          far.repaint('winter')
          expect(color.array).not.toEqual(summer)
          far.repaint('summer')
          expect(color.array).toEqual(summer)
          far.geometry.dispose()
        } else {
          expect(key).toBe('gt-portet')
        }
        const { position, normal, color } = range.geometry.attributes
        expect(range.geometry.index?.count).toBe(1728 * 3)
        expect(position.count).toBeLessThan(1728 * 1.5)
        expect(range.geometry.index?.array.every(i => i < position.count)).toBe(true)
        expect(normal.count).toBe(position.count)
        expect(position.count).toBe(color.count)
        expect(position.array.every(Number.isFinite)).toBe(true)
        const signature = []
        let worst = 1
        for (let i = 0; i < normal.count; i++) {
          worst = Math.min(worst, Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)))
          signature.push(position.getY(i))
        }
        expect(worst).toBeGreaterThan(0.999)
        expect(Math.max(...signature)).toBeGreaterThan(380)
        expect(Math.min(...signature)).toBeLessThan(-200)
        outlines.add(signature.join(','))
        range.geometry.dispose()
      }
    }
    expect(outlines.size).toBe(8)
    expect(divides.size).toBe(7)
  })

  it('changes the snow cover on existing ledges without rebuilding or shifting the mountain', () => {
    const { geometry, repaint } = stageRange('gt-zoncolan', 'summer')!
    const { color, position } = geometry.attributes
    const base = color.array.slice()
    const vertices = position.array.slice()
    const indices = geometry.index!.array.slice()
    repaint('winter')
    const brighter = color.array.filter((v, i) => v > base[i])
    expect(brighter.length).toBeGreaterThan(900)
    expect(geometry.attributes.color).toBe(color)
    repaint('summer')
    expect(color.array).toEqual(base)
    expect(position.array).toEqual(vertices)
    expect(geometry.index!.array).toEqual(indices)
    geometry.dispose()
  })
})

describe('Mountain villages', () => {
  it('keeps a dry shelf in place and detects a cliff under the outer houses', () => {
    const ground = (s: number, d: number) => ({ x: s, z: d, y: 80 + Math.max(0, -d - 210) * 2 })
    expect(villageSite(320, -150, 1000, 2, ground)).toEqual({ s: 320, d: -150 })
    expect(villageSite(320, -200, 1000, 2, ground)).toEqual({ s: 320, d: -140 })
  })

  it('keeps the hamlet on the same bank and clear of flooded ground', () => {
    const ground = (s: number, d: number) => ({ x: s, z: d, y: Math.min(120, Math.max(0, 2 * d - 320)) })
    const site = villageSite(320, 190, 1000, 2, ground)
    expect(site.d).toBeGreaterThanOrEqual(250)
    expect(site.s).toBe(320)
  })
})

describe('Alpine glacier and divide', () => {
  for (const [kind, width, maxHeight, budget] of [
    ['aiguilles', 748, 816, 2752],
    ['snowrange', 640, 781, 608],
  ] as const) {
    it(`keeps the ${kind} footprint and mass while sharing corners along each spur`, () => {
      const { geometry, repaint } = glacialRange(kind, 'summer')
      const { position, color, normal } = geometry.attributes
      const triangles = geometry.index!.count / 3
      expect(triangles).toBeLessThanOrEqual(budget)
      expect(position.count).toBeLessThan(triangles * 1.4)
      geometry.computeBoundingBox()
      const box = geometry.boundingBox!
      expect(box.min.toArray()).toEqual([-width, -40, -420])
      expect(box.max.x).toBe(width)
      expect(box.max.z).toBe(420)
      expect(box.max.y).toBeCloseTo(maxHeight, 0)
      let ice = 0, shortest = 1
      for (let i = 0; i < position.count; i++) {
        const height = position.getY(i)
        if (height > 80 && height < 360 && position.getZ(i) > 0 && color.getZ(i) > .52 && color.getY(i) > 1.2 * color.getX(i)) ice++
        shortest = Math.min(shortest, Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)))
      }
      expect(shortest).toBeGreaterThan(.999)
      if (kind === 'aiguilles') expect(ice).toBeGreaterThan(6)
      const summer = color.array.slice()
      const points = position.array.slice()
      repaint('winter')
      expect(color.array.some((v, i) => v > summer[i])).toBe(true)
      repaint('summer')
      expect(color.array).toEqual(summer)
      expect(position.array).toEqual(points)
      geometry.dispose()
    })
  }
})
