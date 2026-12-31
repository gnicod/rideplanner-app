import { describe, expect, it } from 'vitest'
import { RoadsideSpace, flagPosition, supporterGroup } from './supporter-groups'
import { cafeFront, cafeTable, balconyColours } from './village-frontages'
import { tourSites } from './tour-sites'

describe('Roadside groups', () => {
  it('finds neighbours either side of metre boundaries and forgets the previous sector', () => {
    const space = new RoadsideSpace()
    space.occupy(-0.1, 4.61)
    space.occupy(0.5, -4.23)
    expect(space.separation(0.1, 4.6)).toBeCloseTo(0.0401)
    expect(space.separation(-0.01, -4.23)).toBeCloseTo(0.2601)
    space.begin()
    expect(space.separation(0.1, 4.6)).toBe(1)
  })
  it('keeps accepted spectators if all alternatives are obstructed and respects the edge on both sides', () => {
    for (const dir of [-1, 1]) {
      const space = new RoadsideSpace()
      space.occupy(13.45, 3.8 * dir)
      expect(space.lane(13.4, dir * 3.82, 0.38, 3.72, () => false)).toBe(3.82 * dir)
      const lane = space.lane(13.4, dir * 3.82, 0.38, 3.72, (v) => Math.abs(v) < 4.96)
      expect(lane * dir).toBeGreaterThan(4.35)
      expect(lane * dir).toBeLessThan(4.96)
    }
  })
  it('keeps the original position if only the original flag site is permitted', () => {
    const space = new RoadsideSpace()
    expect(flagPosition(31, 1, 14, 30, 32, space, () => false)).toEqual({ s: 31, d: 4.29 })
  })
  it('keeps flags clear of dense rows and summit signs while varying the spacing', () => {
    const space = new RoadsideSpace()
    for (let i = 0; i < 380; i++) for (const d of [3.77, 4.63, 5.51]) space.occupy(i * 0.84, d)
    const clear = (s: number) => s < 105 || s > 124
    const offsets = []
    for (let station = 3; station < 320; station += 8.25) {
      if (!clear(station)) continue
      const flag = flagPosition(station, 1, 8.25, 0, 320, space, clear)
      expect(clear(flag.s)).toBe(true)
      expect(flag.s).toBeGreaterThanOrEqual(0)
      expect(flag.s).toBeLessThan(320)
      expect(flag.d).toBeGreaterThanOrEqual(3.9)
      expect(Math.abs(flag.s - station)).toBeLessThan(8.25 * 0.4)
      expect(space.separation(flag.s, flag.d)).toBeGreaterThan(0.34 ** 2)
      offsets.push(flag.s - station)
    }
    expect(Math.max(...offsets) - Math.min(...offsets)).toBeGreaterThan(4)
  })
  it('varies groups deterministically within the available verge width', () => {
    for (const dir of [-1, 1]) {
      const sample = Array.from({ length: 64 }, (_, i) => supporterGroup(i * 0.87, dir, 200))
      expect(sample).toEqual(sample.map((_, i) => supporterGroup(i * 0.87, dir, 200)))
      expect(Math.max(...sample.map((g) => g.setback))).toBeGreaterThan(0.65)
      expect(
        sample.every(
          (g) => g.setback >= 0 && g.setback < 1 && Math.abs(g.turn) < 0.24 && Math.abs(1 - g.breadth) < 0.09,
        ),
      ).toBe(true)
    }
  })
})
it('builds compact, coloured shop fittings with mounting points on the facade', () => {
  for (const make of [balconyColours, cafeFront, cafeTable]) {
    const g = make(tourSites['gt-laruns'])
    const { position, color, normal } = g.attributes
    expect(color.count).toBe(position.count)
    expect(position.count / 3).toBeLessThan(520)
    expect(Array.from(color.array).every(Number.isFinite)).toBe(true)
    expect(Array.from(normal.array).every(Number.isFinite)).toBe(true)
    g.computeBoundingBox()
    const box = g.boundingBox!
    expect(box.max.z).toBeGreaterThan(0)
    expect(box.min.z).toBeLessThan(0)
    if (make === cafeTable) expect(box.min.y).toBeLessThan(0)
    else expect(box.min.y).toBeGreaterThan(-1.6)
    g.dispose()
  }
})
