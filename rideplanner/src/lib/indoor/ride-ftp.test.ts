import { describe, expect, it } from 'vitest'
import { rideFtp } from './ride-ftp'
import { estimateFtpFromPower } from '../race/adaptive-ftp'

const effort = (seconds: number, w: number, start = 0) =>
  Array.from({ length: seconds }, (_, i) => ({ ts: (start + i) * 1000, w }))

describe('post-ride FTP', () => {
  const ride = effort(1200, 250)

  it('offers 95% rounded to whole watts only for a first estimate or an increase', () => {
    expect(rideFtp(ride, null)).toBe(238)
    expect(rideFtp(ride, 237)).toBe(238)
    expect(rideFtp(ride, 238)).toBeNull()
    expect(rideFtp(ride, 239)).toBeNull()
  })

  it('uses the best rolling 20 minutes and rounds only after scaling', () => {
    const samples = [...effort(73, 100), ...effort(720, 250, 73), ...effort(480, 249, 793), ...effort(60, 0, 1273)]
    expect(rideFtp(samples, null)).toBe(237) // 249.6 W × 0.95
  })

  it('keeps three-minute estimates separate from profile suggestions', () => {
    const short = effort(180, 400)
    expect(estimateFtpFromPower(short.map(s => s.w))).toBeGreaterThan(0)
    expect(rideFtp(short, null)).toBeNull()
    expect(rideFtp(effort(1199, 400), null)).toBeNull()
  })

  it('includes coasting in the average', () => {
    expect(rideFtp([...effort(800, 300), ...effort(400, 0, 800)], null)).toBe(190)
  })

  it('does not combine stretches separated by pauses or signal loss', () => {
    const first = effort(600, 300)
    const second = effort(600, 300, 601)
    expect(rideFtp([...first, ...second], null)).toBeNull()
    expect(rideFtp([...first, { ts: 600000 }, ...second], null)).toBeNull()
    expect(rideFtp([...first, ...effort(1200, 200, 601)], null)).toBe(190)
  })
})
