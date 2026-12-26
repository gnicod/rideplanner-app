import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SPEED_RIDER,
  MAX_RIDE_SPEED_MS,
  aeroTuckFactor,
  buildCornerTable,
  cornerCapAt,
  stepSpeed,
} from '../../../packages/terrae-cycling/riding'

describe('corners and riding physics re-exports', () => {
  it('re-exports corner table helpers and stepSpeed cleanly', () => {
    const curv = [0, 0, 0, 0.05, 0.05, 0, 0]
    const table = buildCornerTable(120, curv, MAX_RIDE_SPEED_MS)
    expect(table).not.toBeNull()
    const c0 = cornerCapAt(table, 40, false, 1, MAX_RIDE_SPEED_MS)
    const cMid = cornerCapAt(table, 50, false, 1, MAX_RIDE_SPEED_MS)
    const c1 = cornerCapAt(table, 60, false, 1, MAX_RIDE_SPEED_MS)
    expect(cMid).toBeCloseTo((c0 + c1) / 2, 4)

    expect(aeroTuckFactor(16, -0.07, 0)).toBeLessThan(aeroTuckFactor(16, -0.07, 200))
    const v = stepSpeed(10, 0, -0.07, 1, DEFAULT_SPEED_RIDER)
    expect(v).toBeGreaterThan(10)
  })
})
