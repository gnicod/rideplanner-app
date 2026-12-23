import type { Ride } from '../rides/entities/ride.entity'
import { trainerFit } from './strava.service'

// Decode emitted little-endian FIT definitions rather than sharing the writer's field tables.
function decode(file: Buffer) {
  const definitions = new Map<number, { global: number; fields: number[][] }>()
  const rows: { global: number; values: Record<number, number> }[] = []
  let i = file[0]
  const end = i + file.readUInt32LE(4)
  while (i < end) {
    const header = file[i++]
    const key = header & 15
    if (header & 64) {
      const global = file.readUInt16LE(i + 2)
      const count = file[i + 4]
      i += 5
      const fields = Array.from({ length: count }, () => {
        const field = [file[i], file[i + 1]]
        i += 3
        return field
      })
      definitions.set(key, { global, fields })
    } else {
      const { global, fields } = definitions.get(key)!
      const values: Record<number, number> = {}
      for (const [field, size] of fields) {
        if (size > 6) expect(file.toString('utf8', i, i + size)).toBe('RidePlanner\0')
        else values[field] = file.readUIntLE(i, size)
        i += size
      }
      rows.push({ global, values })
    }
  }
  expect(i).toBe(end)
  return (id: number) => rows.filter(row => row.global === id).map(row => row.values)
}

it.each([[0, false], [1, false], [1200, false], [1200, true]] as const)(
  'preserves 30 minutes of timer time with %s seconds paused and checkpoint resume %s',
  (pause, resume) => {
    const startedAt = new Date('2023-04-21T14:00:00Z')
    const start = +startedAt / 1000 - 631065600
    const t = Array.from({ length: 1801 }, (_, i) => i)
    if (resume) t.splice(901, 0, 900)
    const ts = t.map((s, i) => s + (i > 900 ? pause : 0))
    const track = { t, ts, d: t.map(s => Math.min(s, 1795) * 6), speed: t.map(s => s > 1795 ? 0 : 6),
      w: t.map(s => s < 300 ? -1 : 184), rpm: t.map(() => -1) }
    const messages = decode(trainerFit({ track, startedAt } as Ride))
    expect(messages(0)[0][1]).toBe(255)
    expect(messages(23)[0]).toMatchObject({ 0: 0, 2: 255, 4: 1, 253: start })
    const records = messages(20)
    expect(records.map(r => r[253])).toEqual(ts.map(s => s + start))
    expect(records[299][7]).toBe(65535)
    expect(records[300][7]).toBe(184)
    const events = messages(21)
    expect(events.map(e => e[1])).toEqual(pause ? [0, 4, 0, 4] : [0, 4])
    expect(events.reduce((s, e) => s + (e[1] === 4 ? 1 : -1) * e[253], 0)).toBe(1800)
    for (const [summary] of [messages(18), messages(19)]) {
      expect(summary[2]).toBe(start)
      expect(summary[253]).toBe(start + 1800 + pause)
      expect(summary[7]).toBe((1800 + pause) * 1000)
      expect(summary[8]).toBe(1800000)
    }
    expect(messages(34)[0][0]).toBe(1800000)
  },
)
