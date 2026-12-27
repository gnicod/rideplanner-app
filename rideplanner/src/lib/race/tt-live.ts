import { steadySpeed } from '../../../packages/terrae-cycling/riding'
import { CRR } from '../ride-time'
import { CELL_M, type Course } from './course'
import { FINISH_BONUS_S } from './points'
import type { Race, TTState } from './race'

export interface TTLiveRider {
  id: number
  name: string
  user: boolean
  colour: string
  elapsedS: number
  kmToGo: number
  finished: boolean
  watts: number | null
  wKg: number | null
  splits: (number | null)[]
  stage: { place: number; timeS: number; gapS: number } | null
  gc: { place: number; gapS: number } | null
}

// Compare riders at different points by the share of a reference ride completed.
// Cache the reference clock so a HUD refresh only interpolates one cell per rider.
const clocks = new WeakMap<Course, Float64Array>()
function referenceClock(course: Course) {
  const cached = clocks.get(course)
  if (cached) return cached
  const times = new Float64Array(Math.ceil(course.length / CELL_M) + 1)
  const bike = { weightKg: 70, cda: 0.32, crr: CRR }
  for (let i = 1; i < times.length; i++) {
    const metres = Math.min(CELL_M, course.length - (i - 1) * CELL_M)
    times[i] = times[i - 1] + metres / Math.max(1, steadySpeed(250, course.grade[i - 1], bike))
  }
  clocks.set(course, times)
  return times
}

export function ttLive(race: Race, tt: TTState, colour: (id: number) => string): TTLiveRider[] {
  const { data, course } = race
  const clock = referenceClock(course)
  const checks = data.lines.filter(l => l.kind === 'checkpoint').map(l =>
    new Map(l.crossed.map(c => [c.id, c.t - tt.startT[c.id]])))
  const rows: TTLiveRider[] = []
  for (const r of data.riders) {
    const { id, finished } = r
    const elapsedS = (finished ? r.finishT : data.t) - tt.startT[id]
    if (elapsedS <= 0) continue
    const p = data.field.riders[id]
    const d = Math.min(course.length, Math.max(0, r.d))
    const i = Math.min(Math.floor(d / CELL_M), clock.length - 2)
    const fraction = (d - i * CELL_M) / Math.min(CELL_M, course.length - i * CELL_M)
    const progress = (clock[i] + fraction * (clock[i + 1] - clock[i])) / clock[clock.length - 1]
    // Give the rider time to get up to speed before projecting a finish.
    const timeS = finished ? elapsedS : elapsedS >= 15 && progress > 0 ? elapsedS / progress : null
    rows.push({
      id, name: p.name, user: id === data.userId, colour: colour(id), elapsedS, finished,
      kmToGo: (course.length - d) / 1000,
      watts: finished ? null : Math.round(r.power),
      wKg: finished ? null : r.power / p.weightKg,
      splits: checks.map(check => check.get(id) ?? null),
      stage: timeS === null ? null : { place: 0, timeS, gapS: 0 }, gc: null,
    })
  }
  const timed = rows.filter(r => r.stage).sort((a, b) => a.stage!.timeS - b.stage!.timeS || a.id - b.id)
  const standing = data.config.standing
  timed.forEach((row, i) => {
    const stage = row.stage!
    stage.place = i + 1
    stage.gapS = stage.timeS - timed[0].stage!.timeS
    if (standing) {
      const bonus = data.config.ttBonuses ? FINISH_BONUS_S[i] ?? 0 : 0
      row.gc = { place: 0, gapS: standing.gcGapS[row.id] + stage.timeS - bonus }
    }
  })
  if (standing && timed.length) {
    const placings = (row: TTLiveRider) => (standing.placeSum?.[row.id] ?? 0) + row.stage!.place
    timed.sort((a, b) => a.gc!.gapS - b.gc!.gapS || placings(a) - placings(b) || a.id - b.id)
    const best = timed[0].gc!.gapS
    timed.forEach((row, i) => {
      row.gc!.place = i + 1
      row.gc!.gapS -= best
    })
  }
  return rows
}
