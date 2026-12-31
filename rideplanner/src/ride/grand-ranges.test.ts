import { describe, it, expect } from 'vitest'
import { villageSite } from '../../packages/terrae-worlds/src/shared-scene/village-site'
import { stageRange, distantRange, foothillRange } from '../../packages/terrae-worlds/src/shared-scene/stage-range'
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
          expect(position.count).toBeLessThanOrEqual(608 * 3)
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
        expect(position.count).toBeLessThan(6000)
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
    repaint('winter')
    const brighter = color.array.filter((v, i) => v > base[i])
    expect(brighter.length).toBeGreaterThan(900)
    expect(geometry.attributes.color).toBe(color)
    repaint('summer')
    expect(color.array).toEqual(base)
    expect(position.array).toEqual(vertices)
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
