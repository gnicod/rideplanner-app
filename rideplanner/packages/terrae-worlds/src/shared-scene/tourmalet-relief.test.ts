import { describe, expect, it } from 'vitest'
import { tourmaletColour, tourmaletGround } from './tourmalet-relief'

const crest = { x: 3500, y: 82, z: -130 }

describe('Tourmalet saddle', () => {
  it('keeps the summit road, café terrace and Géant on the same bench', () => {
    for (const u of [-12, 0, 12]) {
      const road = crest.y - Math.abs(u) * 0.1
      for (const d of [-22, -7, -5, 0, 5, 7, 12, 22]) {
        const point = { x: crest.x + u, z: crest.z + d }
        const y = tourmaletGround(crest, point, u, d, road, road - 0.15)
        expect(y).toBeLessThan(road)
        expect(y).toBeGreaterThan(road - 0.17)
      }
    }
  })

  it('pins the far pasture to the map through both turns, independent of the road grade', () => {
    const point = { x: crest.x + 165, z: crest.z - 750 }
    const y = tourmaletGround(crest, point, -120, -600, 73, 430)
    const tint = tourmaletColour(crest, point, -120, -600)
    expect(y).toBeGreaterThan(crest.y + 20)
    expect(y).toBeLessThan(crest.y + 200)
    expect(tint).toBeDefined()
    for (const u of [-20, 15, 85, 170]) {
      expect(tourmaletGround(crest, point, u, -990, 58, 18)).toBeCloseTo(y)
      expect(tourmaletColour(crest, point, u, -990)).toBe(tint)
    }
  })

  it('limits the rise on the compressed inside of the east turn', () => {
    for (const u of [80, 110, 150]) {
      const road = crest.y - u * 0.1
      for (const d of [12, 22, 44, 85, 150]) {
        const point = { x: crest.x + 57 + 0.16 * (u - 85), z: crest.z + u - 53 + d - 10 }
        const bank = tourmaletGround(crest, point, u, d, road, road + 0.59 * d)
        // Measure grade over the perpendicular distance. At a row offset
        // of 150 m, the bank is only 32 m from the centreline.
        const width = 10 + (d - 10) * Math.cos(1.41)
        expect((bank - road) / width).toBeLessThan(0.65)
        expect(bank - road).toBeGreaterThan(-2)
      }
    }
  })

  it('hands the terrain back to the stage outside the pass', () => {
    for (const d of [-990, -85, 85, 600]) {
      const point = { x: crest.x + 1850, z: crest.z + d }
      expect(tourmaletGround(crest, point, 1950, d, 60, 321)).toBe(321)
      expect(tourmaletColour(crest, point, 1950, d)).toBeUndefined()
    }
  })
})
