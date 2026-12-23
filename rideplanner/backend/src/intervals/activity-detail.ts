import { BadRequestException } from '@nestjs/common'
import { rows } from './readiness'

// Bound the response to a phone-sized preview. Compute best power from the
// original one-second samples. Missing readings and gaps break an effort.
export function activityDetail(data: unknown) {
  const streams = new Map(rows(data).map((s) => [s.type, s]))
  const series = (name: string, key = 'data'): unknown[] => {
    const field = streams.get(name)?.[key]
    return Array.isArray(field) ? field : []
  }
  const time = series('time')
  const watts = series('watts')
  const altitude = series('altitude')
  const hr = series('heartrate')
  const lat = series('latlng')
  const lng = series('latlng', 'data2')
  const size = Math.min(604800, Math.max(time.length, watts.length, altitude.length, hr.length, lat.length))
  const num = (x: unknown, min: number, max: number) => (typeof x === 'number' && x >= min && x <= max ? x : null)
  const samples = Array.from({ length: Math.min(420, size) }, (_, n) => {
    const i = Math.round((n * (size - 1)) / Math.max(1, Math.min(420, size) - 1))
    const pair = lat[i]
    const y = num(Array.isArray(pair) ? pair[0] : pair, -90, 90)
    const x = num(Array.isArray(pair) ? pair[1] : lng[i], -180, 180)
    return {
      point: x !== null && y !== null && (x !== 0 || y !== 0) ? [x, y] : null,
      elevation: num(altitude[i], -500, 9000),
      watts: num(watts[i], 0, 4000),
      hr: num(hr[i], 20, 260),
    }
  })
  const best = [1, 5, 60, 300, 1200, 3600].map((seconds) => {
    let count = 0
    let sum = 0
    let max = 0
    let last = -2
    for (let i = 0; i < Math.min(size, watts.length); i++) {
      const t = num(time[i], 0, 604800)
      const w = num(watts[i], 0, 4000)
      if (t === null || t !== last + 1 || w === null) count = sum = 0
      if (w === null || t === null) continue
      last = t
      sum += w
      if (++count > seconds) sum -= Number(watts[i - seconds])
      if (count >= seconds) max = Math.max(max, sum)
    }
    return max ? Math.round(max / seconds) : null
  })
  return { samples, best }
}

export function deviceEvent(body: unknown) {
  const bad = () => new BadRequestException('Invalid workout')
  const { date, name, steps } = rows([body])[0] ?? {}
  if (
    typeof date !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date ||
    Date.parse(date) < Date.now() - 172800000 ||
    Date.parse(date) > Date.now() + 366 * 86400000 ||
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > 120 ||
    !Array.isArray(steps) ||
    steps.length === 0 ||
    steps.length > 200
  )
    throw bad()
  let total = 0
  const description = steps
    .map((step: unknown) => {
      const { seconds, start, end, free } = rows([step])[0] ?? {}
      if (typeof seconds !== 'number' || !Number.isInteger(seconds) || seconds < 1 || (total += seconds) > 43200)
        throw bad()
      if (free === true) return '- ' + seconds + 's freeride'
      if (
        typeof start !== 'number' ||
        typeof end !== 'number' ||
        ![start, end].every((w) => Number.isInteger(w) && w >= 1 && w <= 3000)
      )
        throw bad()
      return '- ' + seconds + 's ' + (start === end ? start : 'ramp ' + start + '-' + end) + 'w'
    })
    .join('\n')
  // An explicit resend replaces only this app's cycling prescription for that day.
  return {
    type: 'Ride',
    category: 'WORKOUT',
    start_date_local: date + 'T00:00:00',
    external_id: 'rideplanner-ride-' + date,
    name: name.trim(),
    description,
  }
}
