import { describe, expect, it } from 'vitest'
import { lightForSpec } from '@terrae/engine/scene'
import { tourAtmosphere } from './tour-atmosphere'
import { tourFields } from './tour-fields'
import { tourSites } from './tour-sites'

describe('Tour stage scenery', () => {
  it('uses a distinct default sky on every stage and respects explicit light settings', () => {
    const days = new Set<string>()
    for (const key of Object.keys(tourSites) as (keyof typeof tourSites)[]) {
      const air = tourAtmosphere(key)
      const noon = air.light(lightForSpec('midday'), 'midday')
      days.add([noon.az, noon.el, noon.top.getHex(), air.cover].join('/'))
      expect(air.flags).toHaveLength(3)
      expect(air.light(lightForSpec('morning'), 'morning')).toEqual(lightForSpec('morning'))
    }
    expect(days.size).toBe(42)
  })

  it('keeps fences on the slope, leaves protected corridors clear and stops grazing at altitude', () => {
    const draw = (altitude: number) => {
      const props: Parameters<Parameters<typeof tourFields>[0]['place']>[] = []
      tourFields({
        start: 0, end: 320, motif: 'pasture', altitude, coast: false, mountain: true,
        open: s => s < 65 || s > 124,
        surface: (s, d) => ({ x: s, z: d, y: s * .12 }),
        place: (...args) => props.push(args),
      })
      return props
    }
    const valley = draw(530)
    expect(valley).toEqual(draw(530))
    expect(valley.some(([kind]) => kind === 'cow')).toBe(true)
    expect(draw(2310).some(([kind]) => kind === 'cow')).toBe(false)
    const rails = valley.filter(([kind, , , , width]) => kind === 'box' && width > 3)
    expect(rails.length).toBeGreaterThan(0)
    for (const [, x, y, z, width, , , , , angle] of rails) {
      expect(x + width/2 < 66 || x - width/2 > 123).toBe(true)
      expect(Math.abs(z)).toBeGreaterThan(6)
      expect(y - .12 * x).toBeGreaterThan(.4)
      expect(angle).toBeCloseTo(Math.atan(.12), 2)
    }
  })
})
