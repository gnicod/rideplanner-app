import { expect, test } from 'vitest'
import { buildHistoryDays } from '../lib/indoor/training-history'
import { powerCurve, trend, zoneTotals } from './mcp-history'

test('reports measured zones and power records without filling gaps with zero', () => {
  const ride = { clientId: 'ride', startedAt: '2026-12-28T12:00:00', movingS: 1800, distanceM: 12000 }
  const rides = [{ ...ride, best: [350, 280], remote: { ...ride, id: 'external', load: 20, powerZones: [100, 50] } },
    { ...ride, clientId: 'second', best: [290, 285] }]
  expect(powerCurve(rides).map(p => p.watts)).toEqual([350, 285, null, null, null, null])
  expect(zoneTotals(rides, 'powerZones')).toEqual({ measuredRides: 1, secondsFromZone1: [100, 50] })
  expect(zoneTotals(rides, 'hrZones').measuredRides).toBe(0)
  const days = buildHistoryDays(['2026-12-27','2026-12-28'], [
    { date: '2026-12-27', ctl: 35, atl: 33, form: 2, score: null },
  ], rides)
  expect(trend(days)[0]).toMatchObject({ minutes: 60, meanFitness: 35, meanReadiness: null })
})
