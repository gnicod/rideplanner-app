import { expect, it } from 'vitest'
import { stageWindow } from './stage-window'

it('matches a full scan on climbs, returns, distant seeks and changes of season', () => {
  const rows = Array.from({ length: 720 }, (_, i) => ({
    mid: Math.floor(i / 6) * 320 - 1280 + .25,
    reach: [275, 280, 320, 480, 560, 1600][i % 6],
    bloom: i % 6 === 2, visible: true,
  }))
  const nearby = stageWindow(rows, row => row.reach, row => { row.visible = false })
  let winter = false, revision = 0
  for (const s of [0, .25, 159.99, 160, 160.25, 160.251, 1280.25, 1279, 1120, 1119, 30234, 3, 5, 5, 12]) {
    if (s === 5 || s === 12) {
      revision++
      if (s !== 12) winter = !winter
      for (const row of rows) if (row.bloom) row.visible = !winter
    }
    const active = nearby(s, revision)
    expect(active.length).toBeLessThan(45)
    for (const row of active) {
      row.visible = Math.abs(row.mid - s) < row.reach && (!winter || !row.bloom)
    }
    expect(rows.map(row => row.visible)).toEqual(rows.map(row =>
      Math.abs(row.mid - s) < row.reach && (!winter || !row.bloom)))
  }
})
