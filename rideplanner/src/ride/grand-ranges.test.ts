import { describe, it, expect } from 'vitest'
import { stageRange } from '../../packages/terrae-worlds/src/shared-scene/stage-range'
import { GRAND_TOURS, grandStages } from './grand-tours'
import { riderFrom } from '../lib/ride-time'

describe('Mountain skylines', () => {
  it('gives each high range its own mesh and keeps other courses on their authored scenery', () => {
    const rider = riderFrom(null, { effort: 'race' })
    const outlines = new Set<string>()
    for (const tour of GRAND_TOURS) {
      for (const stage of grandStages(tour, 20, rider)) {
        if (typeof stage.style !== 'object') throw Error(stage.name)
        const range = stageRange(stage.style.landmark, 'summer')
        expect(!!range).toBe(['gardena', 'galibier'].includes(stage.style.region))
        if (!range) continue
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
