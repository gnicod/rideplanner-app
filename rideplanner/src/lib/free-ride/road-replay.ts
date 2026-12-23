import { scopedKey } from '../access'
import { progressChanged } from '../progress-events'
import type { WorldRide } from './world-ride'
import { distanceAfter } from '../indoor/ghosts'

type Device = Pick<Storage, 'getItem' | 'setItem'>
export const ROAD_REPLAY = 'rideplanner:road-replay:v1'
export function replayEnabled(device: Device | null) {
  try {
    return device?.getItem(scopedKey(ROAD_REPLAY)) === 'on'
  } catch {
    return false
  }
}

const LENGTH = 250
const marks = [0, 50, 100, 150, 200, 250]

// Only completed 250 m road splits. Durations are local to the account,
// mode and travel direction. No GPS positions, dates or full routes.
export function roadReplay(nav: WorldRide, device: Device, owner: string, trainer: boolean) {
  const prefix = ROAD_REPLAY + '/' + encodeURIComponent(owner) + '/' + Number(trainer) + '/' + nav.graph.w.def.id + '/'
  const load = (key: string): number[] | null => {
    try {
      const data: unknown = JSON.parse(device.getItem(key) ?? 'null')
      if (
        Array.isArray(data) &&
        data.length === marks.length &&
        data[0] === 0 &&
        data.every((v, i) => Number.isFinite(v) && (!i || v > data[i - 1]))
      )
        return data
    } catch {
      /* Blocked or corrupt storage disables replay for this split. */
    }
    return null
  }
  let last: { m: number; t: number } | undefined
  let run: { key: string; times: number[]; start: number; from: number; previous: number[] | null } | undefined
  let ghost: number | undefined
  return {
    position: () => ghost,
    sample(m: number, t: number, blocked: boolean) {
      const prev = last
      last = blocked ? undefined : { m, t }
      ghost = undefined
      if (blocked || !prev || m < prev.m || m - prev.m > 40 || t <= prev.t || t - prev.t > 3) {
        run = undefined
        return
      }
      if (m === prev.m) return
      const legs = nav.travelled(prev.m, m)
      if (legs.length !== 1) {
        run = undefined
        return
      }
      const { road, s0, s1 } = legs[0]
      const sign = Math.sign(s1 - s0)
      if (!sign) return
      const a = s0 * sign,
        b = s1 * sign
      const timeAt = (s: number) => prev.t + ((s - a) / (b - a)) * (t - prev.t)
      const boundary = Math.ceil(a / LENGTH) * LENGTH
      if (run?.key !== prefix + road + '/' + sign + '/' + Math.floor(a / LENGTH)) run = undefined
      if (run) {
        const next = run.from + marks[run.times.length]
        if (next <= b) run.times.push(timeAt(next) - run.start)
        if (run.times.length === marks.length) {
          try {
            device.setItem(run.key, JSON.stringify(run.times))
            progressChanged()
          } catch {
            /* Keep riding on a full device. */
          }
          run = undefined
        }
      }
      if (boundary <= b && !run) {
        const key = prefix + road + '/' + sign + '/' + boundary / LENGTH
        run = { key, times: [0], start: timeAt(boundary), from: boundary, previous: load(key) }
      }
      if (!run?.previous) return
      const delta = distanceAfter({ d: marks, t: run.previous }, 0, t - run.start)
      if (delta === null) return
      const target = m + run.from + delta - b
      // Never show a rider crossing a different fork after the route changes.
      const path = nav.travelled(Math.min(m, target), Math.max(m, target))
      if (path.every((l) => l.road === road && Math.sign(l.s1 - l.s0) === sign)) ghost = target
    },
  }
}
