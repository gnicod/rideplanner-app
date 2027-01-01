import { describe, expect, it } from 'vitest'
import { GRAND_TOURS } from './grand-tours'
import { foothillRange, outlooks } from '../../packages/terrae-worlds/src/shared-scene/stage-range'
import { stageFlora, standColours } from '../../packages/terrae-worlds/src/shared-scene/stage-flora'
import { bankProfile, bankFeature, roadCut } from '../../packages/terrae-worlds/src/shared-scene/stage-outcrop'
import { tourFields } from '../../packages/terrae-worlds/src/shared-scene/tour-fields'
import { tourSites } from '../../packages/terrae-worlds/src/shared-scene/tour-sites'

const sites = Object.keys(tourSites) as (keyof typeof tourSites)[]

describe('Grand Tour landscapes', () => {
  it('uses a distinct stand for each route, retaining autumn and winter colours', () => {
    const palettes = new Set<string>()
    const base = ['grass', 'leaf', 'frost', 'flower']
    for (const key of sites) {
      expect(stageFlora[key]).toBeDefined()
      expect(standColours(key, 'winter', base)).toEqual(base)
      expect(standColours(key, 'autumn', base)).toEqual(base)
      expect(standColours(key, 'spring', base)[2]).toBe('frost')
      palettes.add(standColours(key, 'summer', base).join(' '))
    }
    expect(palettes.size).toBe(42)
  })

  it('keeps the lower ridges distinct and the pass ledges rooted below grade', () => {
    const outlines = new Set<string>()
    for (const key of sites) {
      const range = foothillRange(key, 'summer')
      if (!range) continue
      const { geometry, repaint } = range
      const { position, color } = geometry.attributes
      expect(position.array.every(Number.isFinite)).toBe(true)
      expect(position.count).toBeLessThan(4000)
      const before = color.array.slice()
      outlines.add(position.array.join(','))
      repaint('winter')
      repaint('summer')
      expect(color.array.every((channel, i) => channel === before[i])).toBe(true)
      geometry.dispose()
    }
    expect(outlines.size).toBe(17)
    for (const limestone of [true, false]) {
      const geo = roadCut(limestone)
      geo.computeBoundingBox()
      expect(geo.boundingBox!.min.y).toBeLessThan(-0.25)
      expect(geo.boundingBox!.max.y).toBeGreaterThan(0.7)
      expect(geo.attributes.position.count).toBeLessThan(600)
      const n = geo.attributes.normal
      for (let i = 0; i < n.count; i++) {
        expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeGreaterThan(0.99)
      }
      geo.dispose()
    }
  })

  it('gives each fixed valley or seafront view a grounded, finite mesh', () => {
    const fixed = sites.filter((key) => outlooks[key])
    expect(fixed).toHaveLength(6)
    for (const key of fixed) {
      const view = outlooks[key]!
      expect(view.station).toBeGreaterThan(0)
      expect(view.station).toBeLessThan(1)
      const { geometry, repaint } = foothillRange(key, 'summer')!
      geometry.computeBoundingBox()
      expect(geometry.boundingBox!.min.y).toBeLessThan(-100)
      expect(geometry.boundingBox!.max.y).toBeGreaterThan(150)
      const { normal, color, position } = geometry.attributes
      expect(color.count).toBe(position.count)
      repaint('winter')
      expect(color.array.every(Number.isFinite)).toBe(true)
      let shortest = 1
      for (let i = 0; i < normal.count; i++) {
        shortest = Math.min(shortest, Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)))
      }
      expect(shortest).toBeGreaterThan(0.99)
      geometry.dispose()
    }
  })

  it('breaks field rows at protected corridors and keeps them off the race line', () => {
    const rows = new Set<string>()
    for (const stage of sites) {
      tourFields({
        start: 960,
        end: 1280,
        stage,
        coast: true,
        altitude: 170,
        mountain: false,
        motif: tourSites[stage].motif,
        surface: (s, d) => ({ x: s, y: 0.03 * s + 0.1 * d, z: d }),
        open: (s, d) => s < 1050 || (s > 1100 && d > 0),
        place: (shape, x, y, z, w, h, depth) => {
          if (z > 45) rows.add(stage)
          expect(x < 1050 || x > 1100).toBe(true)
          expect(z).toBeGreaterThan(6)
          expect([x, y, z, w, h, depth].every(Number.isFinite)).toBe(true)
          expect(shape).not.toBe('car')
        },
      })
    }
    expect(rows).toContain('gt-carlisle')
    expect(rows).toContain('gt-veneto')
    expect(rows).toContain('gt-mugello')
  })
})

describe('Hérisson road banks', () => {
  it('reserves the waterfall cliffs for the original ride', () => {
    expect(bankProfile()).toBeUndefined()
    const rides = GRAND_TOURS.flatMap(tour => tour.stages)
    const banks = rides.filter(day => day.style.region === 'herisson').map(day => day.style.landmark)
    expect(banks).toHaveLength(3)
    expect(sites.filter(site => bankProfile(site)).sort()).toEqual(banks.sort())
  })

  it('varies the banks in runs and keeps the lower stages open', () => {
    for (const [site, shape, max] of [
      ['gt-due-santi', 'scree', 5],
      ['gt-plumelec', 'hedge', 1.25],
      ['gt-albi', 'scree', 2.3],
    ] as const) {
      const profile = bankProfile(site)!
      const heights: number[] = []
      for (let s = 0; s < 960; s += 8) {
        const f = bankFeature(profile, s, (s % 88) / 80)
        expect(f.shape).toBe(shape)
        expect(f.height).toBeGreaterThan(f.sink)
        expect(f.depth).toBeLessThan(2.5)
        heights.push(f.height)
      }
      expect(Math.max(...heights)).toBeLessThanOrEqual(max)
      expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(.56)
    }
  })
})
