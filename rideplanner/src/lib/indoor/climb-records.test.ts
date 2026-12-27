import { expect, it } from 'vitest'
import { ClimbRecords } from './climb-records'

it('shows the previous best and improvement for six seconds after the summit', () => {
  const records = new ClimbRecords(null, 'practice')
  const climbs = [{ key: 'test', startS: 0, endS: 100, gain: 5, avgGrad: 5, name: null, ele: null }]
  const tick = (m: number, now: number) => records.sample(climbs, { m, now, enabled: true, paused: false })
  for (let i = 0; i <= 10; i++) tick(i * 10, i * 1200)
  for (let i = 0; i <= 10; i++) tick(i * 10, 15000 + i * 1000)
  expect(tick(110, 28000)).toMatchObject({ finish: true, record: true, time: 10, best: expect.closeTo(12), delta: expect.closeTo(-2) })
  expect(tick(120, 31000)).toBeNull()
})
