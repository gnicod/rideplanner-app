// FIT activity file for an indoor ride (spec C3): FileId type=activity, a Record per second,
// timer stop/start events around pauses, a Lap per fully covered climb (the same start and end
// distances as the climb cards, times interpolated there) plus one for the whole ride, a
// Session with sport=cycling and sub_sport=virtual_activity (58), then Activity. Readable by
// Garmin Connect, Strava, TrainingPeaks and intervals.icu. Pure: samples in, bytes out.

import { coveredClimbs, movingTimeAt, type ClimbRange, type RideSample } from './ride-sample'

/** Seconds from the Unix epoch to the FIT epoch (1989-12-31T00:00:00Z) */
const FIT_EPOCH_S = 631065600
const SEMI = 2 ** 31 / 180
export const SPORT_CYCLING = 2
export const SUB_SPORT_VIRTUAL = 58

// FIT string fields include a terminating NUL. Keep the existing development
// manufacturer (255) and product (1) until a real assignment is available.
const creator = new TextEncoder().encode('RidePlanner\0')
type Base = 'creator' | 'enum' | 'u8' | 'u16' | 's32' | 'u32' | 'u32z'
const BASE: Record<Base, { code: number; size: number; invalid: number }> = {
  creator: { code: 0x07, size: creator.length, invalid: 0 },
  enum: { code: 0x00, size: 1, invalid: 0xff },
  u8: { code: 0x02, size: 1, invalid: 0xff },
  u16: { code: 0x84, size: 2, invalid: 0xffff },
  s32: { code: 0x85, size: 4, invalid: 0x7fffffff },
  u32: { code: 0x86, size: 4, invalid: 0xffffffff },
  u32z: { code: 0x8c, size: 4, invalid: 0 },
}

type Field = [num: number, base: Base]

const MESGS = {
  fileId: { global: 0, fields: [[0, 'enum'], [1, 'u16'], [2, 'u16'], [3, 'u32z'], [4, 'u32']] as Field[] },
  namedFile: { global: 0, fields: [[0, 'enum'], [1, 'u16'], [2, 'u16'], [3, 'u32z'], [4, 'u32'], [8, 'creator']] as Field[] },
  deviceInfo: { global: 23, fields: [[253, 'u32'], [0, 'u8'], [2, 'u16'], [3, 'u32z'], [4, 'u16'], [27, 'creator']] as Field[] },
  event: { global: 21, fields: [[253, 'u32'], [0, 'enum'], [1, 'enum']] as Field[] },
  record: { global: 20, fields: [[253, 'u32'], [0, 's32'], [1, 's32'], [5, 'u32'], [2, 'u16'], [6, 'u16'], [7, 'u16'], [4, 'u8'], [3, 'u8']] as Field[] },
  lap: { global: 19, fields: [[254, 'u16'], [253, 'u32'], [2, 'u32'], [3, 's32'], [4, 's32'], [5, 's32'], [6, 's32'], [7, 'u32'], [8, 'u32'], [9, 'u32'], [19, 'u16'], [20, 'u16'], [15, 'u8'], [17, 'u8'], [0, 'enum'], [1, 'enum'], [24, 'enum'], [25, 'enum'], [39, 'enum']] as Field[] },
  session: { global: 18, fields: [[254, 'u16'], [253, 'u32'], [2, 'u32'], [3, 's32'], [4, 's32'], [7, 'u32'], [8, 'u32'], [9, 'u32'], [5, 'enum'], [6, 'enum'], [20, 'u16'], [21, 'u16'], [16, 'u8'], [18, 'u8'], [25, 'u16'], [26, 'u16'], [0, 'enum'], [1, 'enum'], [28, 'enum']] as Field[] },
  activity: { global: 34, fields: [[253, 'u32'], [0, 'u32'], [1, 'u16'], [2, 'enum'], [3, 'enum'], [4, 'enum'], [5, 'u32']] as Field[] },
} as const

type MesgName = keyof typeof MESGS
const LOCAL: Record<MesgName, number> = { fileId: 0, namedFile: 0, deviceInfo: 6, event: 1, record: 2, lap: 3, session: 4, activity: 5 }

const CRC_TABLE = [0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400]

export function fitCrc(bytes: Uint8Array, crc = 0): number {
  for (const b of bytes) {
    let tmp = CRC_TABLE[crc & 0xf]
    crc = (crc >> 4) & 0x0fff
    crc = crc ^ tmp ^ CRC_TABLE[b & 0xf]
    tmp = CRC_TABLE[crc & 0xf]
    crc = (crc >> 4) & 0x0fff
    crc = crc ^ tmp ^ CRC_TABLE[(b >> 4) & 0xf]
  }
  return crc
}

class Writer {
  private out: number[] = []
  private defined = new Set<MesgName>()

  write(name: MesgName, values: Record<number, number | undefined>): void {
    const m = MESGS[name]
    const local = LOCAL[name]
    if (!this.defined.has(name)) {
      this.defined.add(name)
      this.out.push(0x40 | local, 0, 0, m.global & 0xff, m.global >> 8, m.fields.length)
      for (const [num, base] of m.fields) this.out.push(num, BASE[base].size, BASE[base].code)
    }
    this.out.push(local)
    const v = new DataView(new ArrayBuffer(8))
    for (const [num, base] of m.fields) {
      if (base === 'creator') {
        this.out.push(...creator)
        continue
      }
      const b = BASE[base]
      const raw = values[num]
      const x = raw === undefined || !Number.isFinite(raw) ? b.invalid : Math.round(raw)
      if (b.size === 1) this.out.push(x & 0xff)
      else if (b.size === 2) { v.setUint16(0, x & 0xffff, true); this.out.push(v.getUint8(0), v.getUint8(1)) }
      else {
        if (base === 's32') v.setInt32(0, x, true)
        else v.setUint32(0, x >>> 0, true)
        this.out.push(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3))
      }
    }
  }

  bytes(): Uint8Array {
    const body = Uint8Array.from(this.out)
    const header = new Uint8Array(14)
    const hv = new DataView(header.buffer)
    header[0] = 14
    header[1] = 0x20
    hv.setUint16(2, 2132, true)
    hv.setUint32(4, body.length, true)
    header.set([0x2e, 0x46, 0x49, 0x54], 8)
    hv.setUint16(12, fitCrc(header.subarray(0, 12)), true)
    const file = new Uint8Array(14 + body.length + 2)
    file.set(header, 0)
    file.set(body, 14)
    new DataView(file.buffer).setUint16(14 + body.length, fitCrc(file.subarray(0, 14 + body.length)), true)
    return file
  }
}

const fitTime = (ms: number) => Math.round(ms / 1000) - FIT_EPOCH_S

/** Wall clock (ms) at route distance d, interpolated */
function wallAt(samples: readonly RideSample[], d: number): number {
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1]
    const b = samples[i]
    if (b.dist >= d) return b.dist === a.dist ? a.ts : a.ts + ((d - a.dist) / (b.dist - a.dist)) * (b.ts - a.ts)
  }
  return samples[samples.length - 1].ts
}

interface Stats {
  avgW?: number
  maxW?: number
  avgHr?: number
  avgRpm?: number
}

function stats(samples: readonly RideSample[]): Stats {
  const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : undefined)
  const w = samples.flatMap((s) => (s.w === undefined ? [] : [s.w]))
  return {
    avgW: avg(w),
    maxW: w.length ? Math.max(...w) : undefined,
    avgHr: avg(samples.flatMap((s) => (s.bpm === undefined ? [] : [s.bpm]))),
    avgRpm: avg(samples.flatMap((s) => (s.rpm === undefined ? [] : [s.rpm]))),
  }
}

// Wall time and the recorder's moving clock are stored independently to 0.1 s.
// A resumed checkpoint can have zero moving delta. A delayed tick can include
// up to two seconds of riding. Exclude only the uncounted time, never those ticks.
export function timerGaps(wallS: readonly number[], movingS: readonly number[]) {
  const gaps: [number, number][] = []
  for (let i = 1; i < wallS.length; i++) {
    const resume = wallS[i]
    const stop = wallS[i - 1] + Math.max(0, movingS[i] - movingS[i - 1])
    // Allow for rounding of the two clocks, without losing one-second pauses.
    if (resume - stop > 0.25) gaps.push([stop - wallS[0], resume - wallS[0]])
  }
  return gaps
}

export interface ActivityLap {
  startDist: number
  endDist: number
  /** Moving seconds */
  timerS: number
}

/**
 * The laps the file holds: fully covered climbs in ride order, then the rider's manual laps
 * (start to first mark, mark to mark, last mark to the end) when there are any, then the whole ride
 */
export function activityLaps(samples: readonly RideSample[], climbs: readonly ClimbRange[], marks: readonly number[] = []): ActivityLap[] {
  if (samples.length < 2) return []
  const first = samples[0]
  const last = samples[samples.length - 1]
  const laps: ActivityLap[] = coveredClimbs(samples, climbs)
    .slice()
    .sort((a, b) => a.startDist - b.startDist)
    .map((c) => ({ startDist: c.startDist, endDist: c.endDist, timerS: (movingTimeAt(samples, c.endDist) ?? 0) - (movingTimeAt(samples, c.startDist) ?? 0) }))
  const cuts = marks.filter((m) => m > first.dist && m < last.dist)
  if (cuts.length) {
    const edges = [first.dist, ...cuts, last.dist]
    for (let i = 1; i < edges.length; i++) {
      laps.push({ startDist: edges[i - 1], endDist: edges[i], timerS: (movingTimeAt(samples, edges[i]) ?? last.mt) - (movingTimeAt(samples, edges[i - 1]) ?? first.mt) })
    }
  }
  laps.push({ startDist: first.dist, endDist: last.dist, timerS: last.mt - first.mt })
  return laps
}

export function writeActivityFit(samples: readonly RideSample[], climbs: readonly ClimbRange[], marks: readonly number[] = [], identifyCreator = false): Uint8Array {
  const w = new Writer()
  if (samples.length === 0) return w.bytes()
  const first = samples[0]
  const last = samples[samples.length - 1]
  const d0 = first.dist
  w.write(identifyCreator ? 'namedFile' : 'fileId', { 0: 4, 1: 255, 2: 1, 3: 1, 4: fitTime(first.ts) })
  if (identifyCreator) w.write('deviceInfo', { 253: fitTime(first.ts), 0: 0, 2: 255, 3: 1, 4: 1 })
  w.write('event', { 253: fitTime(first.ts), 0: 0, 1: 0 })
  const gaps = timerGaps(samples.map(s => (s.ts - first.ts) / 1000), samples.map(s => s.mt))
  let next = 0
  for (const s of samples) {
    while (next < gaps.length && gaps[next][1] <= (s.ts - first.ts) / 1000) {
      const [stop, resume] = gaps[next++].map(offset => fitTime(first.ts + offset * 1000))
      if (resume > stop) {
        w.write('event', { 253: stop, 0: 0, 1: 4 })
        w.write('event', { 253: resume, 0: 0, 1: 0 })
      }
    }
    w.write('record', {
      253: fitTime(s.ts),
      0: s.lat * SEMI,
      1: s.lon * SEMI,
      5: (s.dist - d0) * 100,
      2: (s.ele + 500) * 5,
      6: s.speed * 1000,
      7: s.w,
      4: s.rpm,
      3: s.bpm,
    })
  }
  w.write('event', { 253: fitTime(last.ts), 0: 0, 1: 4 })

  const laps = activityLaps(samples, climbs, marks)
  laps.forEach((lap, idx) => {
    const inLap = samples.filter((s) => s.dist >= lap.startDist && s.dist <= lap.endDist)
    const st = stats(inLap)
    // Distance can stay constant at either end of a ride.
    const whole = idx === laps.length - 1
    const t0 = whole ? first.ts : wallAt(samples, lap.startDist)
    const t1 = whole ? last.ts : wallAt(samples, lap.endDist)
    const a = inLap[0] ?? first
    const b = inLap[inLap.length - 1] ?? last
    w.write('lap', {
      254: idx,
      253: fitTime(t1),
      2: fitTime(t0),
      3: a.lat * SEMI,
      4: a.lon * SEMI,
      5: b.lat * SEMI,
      6: b.lon * SEMI,
      7: (t1 - t0),
      8: lap.timerS * 1000,
      9: (lap.endDist - lap.startDist) * 100,
      19: st.avgW,
      20: st.maxW,
      15: st.avgHr,
      17: st.avgRpm,
      0: 9,
      1: 1,
      24: whole ? 7 : 0,
      25: SPORT_CYCLING,
      39: SUB_SPORT_VIRTUAL,
    })
  })

  const all = stats(samples)
  const elapsedMs = last.ts - first.ts
  const timerMs = (last.mt - first.mt) * 1000
  w.write('session', {
    254: 0,
    253: fitTime(last.ts),
    2: fitTime(first.ts),
    3: first.lat * SEMI,
    4: first.lon * SEMI,
    7: elapsedMs,
    8: timerMs,
    9: (last.dist - d0) * 100,
    5: SPORT_CYCLING,
    6: SUB_SPORT_VIRTUAL,
    20: all.avgW,
    21: all.maxW,
    16: all.avgHr,
    18: all.avgRpm,
    25: 0,
    26: laps.length,
    0: 8,
    1: 1,
    28: 0,
  })
  const tz = -new Date(last.ts).getTimezoneOffset() * 60
  w.write('activity', { 253: fitTime(last.ts), 0: timerMs, 1: 1, 2: 0, 3: 26, 4: 1, 5: fitTime(last.ts) + tz })
  return w.bytes()
}
