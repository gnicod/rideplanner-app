import type { POI } from '../shared/types'
import { coursePointTypeOf } from '../shared/constants/poi-categories'
import { coordToSemicircles, haversineDistance } from '../shared/geo/geo.utils'
import { totalGain, totalLoss } from '../shared/geo/elevation-gain'
import { coursePointName, encodeFitString } from './course-point-name'

/** [lng, lat] or [lng, lat, elevation in m]: elevation is optional per point */
export type CourseCoord = [number, number] | [number, number, number] | number[]

const UINT16_INVALID = 0xffff
const UINT32_INVALID = 0xffffffff

/** FIT altitude: (m + 500) * 5. Null (no elevation) becomes the FIT invalid value */
function encodeAltitude(ele: number | null, max: number, invalid: number): number {
  if (ele == null) return invalid
  return Math.min(max, Math.max(0, Math.round((ele + 500) * 5)))
}

function elevationOf(c: CourseCoord): number | null {
  const e = c[2]
  return typeof e === 'number' && Number.isFinite(e) ? e : null
}

/**
 * Whether a profile carries heights at all. A file without altitude, or a route whose
 * elevation lookup failed, is stored as a flat placeholder line: that is missing data, not a
 * flat route, so its FIT gets no altitude rather than a 0 m course. Mirrors the frontend's
 * hasGainData (lib/target-check)
 */
export function hasElevationProfile(elevationData: readonly { elevation: number | null }[]): boolean {
  if (elevationData.length < 2) return false
  const first = elevationData[0].elevation
  if (typeof first !== 'number' || !Number.isFinite(first)) return false
  return elevationData.some((p) => p.elevation !== first)
}

/**
 * [lng, lat, elevation] for the writer. The elevation profile wins when it lines up point
 * for point with the coordinates (GPX/FIT imports store [lng, lat] plus a separate
 * profile); otherwise each coordinate's own third value is used. A profile without heights
 * (flat placeholder) gives none, and neither do the coordinates' copies of it
 */
export function withElevation(
  coords: readonly number[][],
  elevationData: readonly { elevation: number | null }[] | null | undefined,
): CourseCoord[] {
  if (elevationData != null && elevationData.length >= 2 && !hasElevationProfile(elevationData)) {
    return coords.map((c) => [c[0], c[1]])
  }
  const aligned = elevationData != null && elevationData.length === coords.length
  return coords.map((c, i) => {
    const fromProfile = aligned ? elevationData[i]?.elevation : undefined
    const ele = typeof fromProfile === 'number' && Number.isFinite(fromProfile) ? fromProfile : c[2]
    return typeof ele === 'number' && Number.isFinite(ele) ? [c[0], c[1], ele] : [c[0], c[1]]
  })
}

/** Index of the value in `distances` (ascending) closest to `d`: binary search, ties go to the earlier record */
export function nearestRecordIndex(distances: readonly number[], d: number): number {
  const n = distances.length
  if (n === 0 || !Number.isFinite(d)) return 0
  let lo = 0
  let hi = n - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (distances[mid] < d) lo = mid + 1
    else hi = mid
  }
  if (lo > 0 && d - distances[lo - 1] <= distances[lo] - d) return lo - 1
  return lo
}

/** Figures the client already shows for this course (a day's D+ from the route's cumulative climbing) */
export interface CourseTotals {
  ascent?: number
}

interface FitMessage {
  definition: Uint8Array
  data: Uint8Array
}

export class FitWriter {
  private writeUint32LE(b: Uint8Array, o: number, v: number): void {
    b[o] = v & 0xff
    b[o + 1] = (v >> 8) & 0xff
    b[o + 2] = (v >> 16) & 0xff
    b[o + 3] = (v >> 24) & 0xff
  }

  private writeUint16LE(b: Uint8Array, o: number, v: number): void {
    b[o] = v & 0xff
    b[o + 1] = (v >> 8) & 0xff
  }

  private writeInt32LE(b: Uint8Array, o: number, v: number): void {
    this.writeUint32LE(b, o, v >>> 0)
  }

  /** Byte-safe: a name with accents or emoji can't overflow the fixed field */
  private stringToBytes(s: string, l: number): Uint8Array {
    return encodeFitString(s, l)
  }

  private calculateCRC(d: Uint8Array): number {
    const t = [
      0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01,
      0x8801, 0x4400,
    ]
    let c = 0
    for (let i = 0; i < d.length; i++) {
      const b = d[i]
      let x = t[c & 0xf]
      c = ((c >> 4) & 0x0fff) ^ x ^ t[b & 0xf]
      x = t[c & 0xf]
      c = ((c >> 4) & 0x0fff) ^ x ^ t[(b >> 4) & 0xf]
    }
    return c
  }

  private createFitHeader(size: number): Uint8Array {
    const h = new Uint8Array(14)
    h[0] = 14
    h[1] = 0x20
    h[2] = 0x08
    h[3] = 0x08
    h[4] = size & 0xff
    h[5] = (size >> 8) & 0xff
    h[6] = (size >> 16) & 0xff
    h[7] = (size >> 24) & 0xff
    h[8] = 0x2e
    h[9] = 0x46
    h[10] = 0x49
    h[11] = 0x54
    const c = this.calculateCRC(h.subarray(0, 12))
    h[12] = c & 0xff
    h[13] = (c >> 8) & 0xff
    return h
  }

  private createFileIdMessage(): FitMessage {
    return {
      definition: new Uint8Array([
        0x40, 0x00, 0x00, 0x00, 0x00, 0x04, 0x00, 0x01, 0x00, 0x01, 0x02, 0x84, 0x02, 0x02, 0x84, 0x03, 0x04, 0x8c,
      ]),
      data: new Uint8Array([0x00, 0x06, 0x01, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0x00]),
    }
  }

  private createCourseMessage(name: string): FitMessage {
    const nb = this.stringToBytes(name, 16)
    const def = new Uint8Array([0x41, 0x00, 0x00, 0x1f, 0x00, 0x02, 0x05, 0x10, 0x07, 0x04, 0x01, 0x00])
    const dat = new Uint8Array(18)
    dat[0] = 0x01
    dat.set(nb, 1)
    dat[17] = 0x02
    return { definition: def, data: dat }
  }

  private createEventMessage(ts: number, type: number): FitMessage {
    const def = new Uint8Array([
      0x42, 0x00, 0x00, 0x15, 0x00, 0x03, 0xfd, 0x04, 0x86, 0x00, 0x01, 0x00, 0x01, 0x01, 0x00,
    ])
    const dat = new Uint8Array(7)
    dat[0] = 0x02
    this.writeUint32LE(dat, 1, ts)
    dat[5] = 0x00
    dat[6] = type
    return { definition: def, data: dat }
  }

  /**
   * lap (global mesg 19): 253=timestamp, 3/4=start lat/long, 5/6=end lat/long,
   * 9=total_distance (1/100 m), 21=total_ascent (m), 22=total_descent (m)
   */
  private createLapMessage(
    ts: number,
    start: CourseCoord,
    end: CourseCoord,
    totalDistance: number,
    ascent: number | null,
    descent: number | null,
  ): FitMessage {
    const def = new Uint8Array([
      0x43, 0x00, 0x00, 0x13, 0x00, 0x08, 0xfd, 0x04, 0x86, 0x03, 0x04, 0x85, 0x04, 0x04, 0x85, 0x05, 0x04, 0x85, 0x06,
      0x04, 0x85, 0x09, 0x04, 0x86, 0x15, 0x02, 0x84, 0x16, 0x02, 0x84,
    ])
    const dat = new Uint8Array(29)
    dat[0] = 0x03
    this.writeUint32LE(dat, 1, ts)
    this.writeInt32LE(dat, 5, coordToSemicircles(start[1]))
    this.writeInt32LE(dat, 9, coordToSemicircles(start[0]))
    this.writeInt32LE(dat, 13, coordToSemicircles(end[1]))
    this.writeInt32LE(dat, 17, coordToSemicircles(end[0]))
    this.writeUint32LE(dat, 21, Math.round(totalDistance * 100))
    this.writeUint16LE(dat, 25, ascent == null ? UINT16_INVALID : Math.min(0xfffe, Math.round(ascent)))
    this.writeUint16LE(dat, 27, descent == null ? UINT16_INVALID : Math.min(0xfffe, Math.round(descent)))
    return { definition: def, data: dat }
  }

  /**
   * record (global mesg 20): 253=timestamp, 0/1=lat/long, 5=distance (1/100 m),
   * 2=altitude (uint16) and 78=enhanced_altitude (uint32), both scale 5 offset 500.
   * Garmin's course profile and ClimbPro read the altitude off these records
   */
  private createRecordMessage(c: CourseCoord, ts: number, d: number): FitMessage {
    const def = new Uint8Array([
      0x44, 0x00, 0x00, 0x14, 0x00, 0x06, 0xfd, 0x04, 0x86, 0x00, 0x04, 0x85, 0x01, 0x04, 0x85, 0x05, 0x04, 0x86, 0x02,
      0x02, 0x84, 0x4e, 0x04, 0x86,
    ])
    const ele = elevationOf(c)
    const dat = new Uint8Array(23)
    dat[0] = 0x04
    this.writeUint32LE(dat, 1, ts)
    this.writeInt32LE(dat, 5, coordToSemicircles(c[1]))
    this.writeInt32LE(dat, 9, coordToSemicircles(c[0]))
    this.writeUint32LE(dat, 13, Math.round(d * 100))
    this.writeUint16LE(dat, 17, encodeAltitude(ele, 0xfffe, UINT16_INVALID))
    this.writeUint32LE(dat, 19, encodeAltitude(ele, 0xfffffffe, UINT32_INVALID))
    return { definition: def, data: dat }
  }

  // Garmin FIT sport/sub_sport by routing profile
  private static readonly SPORT_MAP: Record<string, { sport: number; subSport: number }> = {
    cycling: { sport: 2, subSport: 0 },
    road: { sport: 2, subSport: 0 },
    gravel: { sport: 2, subSport: 0 },
    mtb: { sport: 2, subSport: 0 },
    foot: { sport: 17, subSport: 0 }, // hiking
  }

  private createSportMessage(profile: string): FitMessage {
    const { sport, subSport } = FitWriter.SPORT_MAP[profile] ?? { sport: 2, subSport: 0 }
    const def = new Uint8Array([
      0x46,
      0x00,
      0x00,
      0x0c,
      0x00,
      0x02,
      0x00,
      0x01,
      0x00, // field 0 (sport), 1 byte, enum
      0x01,
      0x01,
      0x00, // field 1 (sub_sport), 1 byte, enum
    ])
    const dat = new Uint8Array([0x06, sport, subSport])
    return { definition: def, data: dat }
  }

  private createCoursePointMessage(poi: POI, ts: number): FitMessage {
    const nb = this.stringToBytes(coursePointName(poi), 16)
    // A toilet (legacy "water" ones too) is a generic point, never a water point
    const type = coursePointTypeOf(poi)
    // FIT SDK profile for course_point (global mesg 32):
    // field 1=timestamp, 2=position_lat, 3=position_long, 4=distance, 5=type, 6=name
    const def = new Uint8Array([
      0x45,
      0x00,
      0x00,
      0x20,
      0x00,
      0x06,
      0x01,
      0x04,
      0x86, // timestamp (field 1) uint32
      0x02,
      0x04,
      0x85, // position_lat (field 2) sint32
      0x03,
      0x04,
      0x85, // position_long (field 3) sint32
      0x04,
      0x04,
      0x86, // distance (field 4) uint32 (1/100 m)
      0x05,
      0x01,
      0x00, // type (field 5) enum
      0x06,
      0x10,
      0x07, // name (field 6) string[16]
    ])
    const dat = new Uint8Array(34)
    dat[0] = 0x05
    this.writeUint32LE(dat, 1, ts)
    this.writeInt32LE(dat, 5, coordToSemicircles(poi.lat))
    this.writeInt32LE(dat, 9, coordToSemicircles(poi.lng))
    this.writeUint32LE(dat, 13, Math.round(poi.distanceAlongRoute * 100))
    dat[17] = type
    dat.set(nb, 18)
    return { definition: def, data: dat }
  }

  private combineMessages(msgs: FitMessage[]): Uint8Array {
    const seen = new Set<number>()
    const parts: Uint8Array[] = []
    for (const m of msgs) {
      const l = m.definition[0] & 0x0f
      if (!seen.has(l)) {
        parts.push(m.definition)
        seen.add(l)
      }
      parts.push(m.data)
    }
    const total = parts.reduce((s, p) => s + p.length, 0)
    const res = new Uint8Array(total)
    let off = 0
    for (const p of parts) {
      res.set(p, off)
      off += p.length
    }
    return res
  }

  /**
   * D+ / D- with the app's headline rule (the 5 m dead band, shared/geo/elevation-gain), over
   * points that have an elevation: the device's "total ascent" matches the D+ on screen
   */
  private ascentDescent(coords: CourseCoord[]): { ascent: number | null; descent: number | null } {
    const elevations = coords.map((c) => elevationOf(c))
    if (!elevations.some((e) => e != null)) return { ascent: null, descent: null }
    return { ascent: totalGain(elevations), descent: totalLoss(elevations) }
  }

  createFitFileWithCoursePoints(
    routeCoords: CourseCoord[],
    selectedPois: POI[],
    courseName: string,
    profile = 'cycling',
    totals?: CourseTotals,
  ): Uint8Array {
    const ts = Math.floor(Date.now() / 1000) - 631065600
    const start = routeCoords[0]
    const end = routeCoords[routeCoords.length - 1]

    // Running total: one haversine per point, not a re-sum from the start for every record
    const distances: number[] = [0]
    for (let i = 1; i < routeCoords.length; i++) {
      const a = routeCoords[i - 1]
      const b = routeCoords[i]
      distances.push(distances[i - 1] + haversineDistance([a[0], a[1]], [b[0], b[1]]))
    }
    const own = this.ascentDescent(routeCoords)
    // The client's figure wins: a day file recomputed on its own slice restarts the dead band
    // and can land a few metres off the D+ printed for that day
    const given = totals?.ascent
    const ascent = typeof given === 'number' && Number.isFinite(given) && given >= 0 ? given : own.ascent
    const descent = own.descent

    const msgs: FitMessage[] = [
      this.createFileIdMessage(),
      this.createCourseMessage(courseName || 'Route'),
      this.createSportMessage(profile),
      this.createEventMessage(0, 0),
      this.createLapMessage(ts, start, end, distances[distances.length - 1], ascent, descent),
    ]

    routeCoords.forEach((c, i) => {
      msgs.push(this.createRecordMessage(c, ts + i, distances[i]))
    })

    // One time axis: record i is at ts + i, and a course point takes the timestamp of the
    // record nearest to it by distance, so a device that orders or places by time agrees
    const sorted = [...selectedPois].sort((a, b) => a.distanceAlongRoute - b.distanceAlongRoute)
    for (const p of sorted) {
      msgs.push(this.createCoursePointMessage(p, ts + nearestRecordIndex(distances, p.distanceAlongRoute)))
    }

    msgs.push(this.createEventMessage(ts + routeCoords.length, 1))

    const data = this.combineMessages(msgs)
    const header = this.createFitHeader(data.length)
    const full = new Uint8Array(header.length + data.length + 2)
    full.set(header, 0)
    full.set(data, header.length)
    const crc = this.calculateCRC(full.subarray(0, full.length - 2))
    full[full.length - 2] = crc & 0xff
    full[full.length - 1] = (crc >> 8) & 0xff

    return full
  }
}
