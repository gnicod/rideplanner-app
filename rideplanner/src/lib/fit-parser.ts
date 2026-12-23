import type { RouteData } from '../types'
import { haversineDistance } from './geo'
import { NO_ELEVATION_M, resolveHeights, type FileElevation } from './import-elevation'

interface FieldDef {
  n: number
  s: number
  t: number
}

interface MessageDef {
  g: number
  le: boolean
  flds: FieldDef[]
}

const FIELD_NAMES: Record<number, Record<number, string>> = {
  20: {
    253: 'timestamp',
    0: 'position_lat',
    1: 'position_long',
    2: 'altitude',
    78: 'enhanced_altitude',
    5: 'distance',
  },
  31: { 5: 'name' },
  // course_point, FIT SDK profile: 1 timestamp, 2 lat, 3 lon, 4 distance, 5 type, 6 name
  // (same numbering as backend/src/fit-files/fit-writer.service.ts and Garmin/Wahoo files)
  32: { 1: 'timestamp', 2: 'position_lat', 3: 'position_long', 4: 'distance', 5: 'type', 6: 'name' },
}

const UTF8 = new TextDecoder('utf-8')

/** FIT strings are UTF-8, null-terminated inside a fixed-size field ("Église", not "Ã\x89glise") */
function decodeFitString(d: DataView, o: number, size: number): string {
  const bytes = new Uint8Array(d.buffer, d.byteOffset + o, size)
  const end = bytes.indexOf(0)
  return UTF8.decode(end === -1 ? bytes : bytes.subarray(0, end))
}

function readField(d: DataView, o: number, f: FieldDef, le: boolean): number | string | null {
  const t = f.t & 0x1f
  if (t <= 2) return d.getUint8(o)
  if (t === 3) return d.getInt16(o, le)
  if (t === 4) return d.getUint16(o, le)
  if (t === 5) return d.getInt32(o, le)
  if (t === 6) return d.getUint32(o, le)
  if (t === 7) return decodeFitString(d, o, f.s)
  return null
}

/** Seconds from the Unix epoch to the FIT epoch (1989-12-31T00:00:00Z) */
const FIT_EPOCH_S = 631065600

/** An imported file's own start: its first timestamp, in ms since the Unix epoch */
export interface FileStart {
  startTime: number | null
}

export function parseFitFile(arrayBuffer: ArrayBuffer): RouteData & FileStart & FileElevation {
  const d = new DataView(arrayBuffer)
  const records: Record<string, number | string | null>[] = []
  const courses: Record<string, number | string | null>[] = []
  const coursePoints: Record<string, number | string | null>[] = []

  if (d.getUint8(0) < 12) throw new Error('Invalid FIT header')
  if (
    String.fromCharCode(d.getUint8(8), d.getUint8(9), d.getUint8(10), d.getUint8(11)) !== '.FIT'
  )
    throw new Error('Invalid FIT signature')

  let off = d.getUint8(0)
  const sz = arrayBuffer.byteLength - 2
  const defs: Record<number, MessageDef> = {}

  while (off < sz) {
    const h = d.getUint8(off++)
    const isD = (h & 0x40) !== 0
    const l = h & 0x0f

    if (isD) {
      off++ // reserved
      const arch = d.getUint8(off++)
      const le = arch === 0
      const g = le ? d.getUint16(off, true) : d.getUint16(off, false)
      off += 2
      const nf = d.getUint8(off++)
      const flds: FieldDef[] = []
      for (let i = 0; i < nf; i++) {
        flds.push({ n: d.getUint8(off++), s: d.getUint8(off++), t: d.getUint8(off++) })
      }
      defs[l] = { g, le, flds }
    } else {
      const def = defs[l]
      if (!def) continue
      const m: Record<string, number | string | null> = {}
      for (const f of def.flds) {
        const v = readField(d, off, f, def.le)
        off += f.s
        const nameMap = FIELD_NAMES[def.g]
        const fn = nameMap ? nameMap[f.n] : null
        if (fn) m[fn] = v
      }
      if (def.g === 20) records.push(m)
      else if (def.g === 31) courses.push(m)
      else if (def.g === 32) coursePoints.push(m)
    }
  }

  // Convert parsed data to RouteData
  const coordinates: [number, number][] = []
  const points: { distance: number; lat: number; lng: number }[] = []
  const heights: (number | null)[] = []
  let totalDistance = 0
  let cumulativeDistance = 0
  let lastCoord: [number, number] | null = null
  let startTime: number | null = null

  for (const record of records) {
    const ts = record.timestamp
    // 0xFFFFFFFF is FIT "invalid"; 0 is a writer that left it empty
    if (startTime === null && typeof ts === 'number' && ts > 0 && ts !== 0xffffffff) startTime = (ts + FIT_EPOCH_S) * 1000
    if (record.position_lat != null && record.position_long != null) {
      const lat = (record.position_lat as number) * (180 / 2 ** 31)
      const lng = (record.position_long as number) * (180 / 2 ** 31)
      coordinates.push([lng, lat])

      if (lastCoord) cumulativeDistance += haversineDistance(lastCoord, [lng, lat])
      lastCoord = [lng, lat]

      // 0xFFFF / 0xFFFFFFFF are FIT "invalid" (no altitude), not a 12.6 km summit; a record
      // without altitude has a missing height, never 0 m
      let elevation: number | null = null
      if (record.enhanced_altitude != null && record.enhanced_altitude !== 0xffffffff)
        elevation = (record.enhanced_altitude as number) / 5 - 500
      else if (record.altitude != null && record.altitude !== 0xffff) elevation = (record.altitude as number) / 5 - 500

      points.push({ distance: cumulativeDistance, lat, lng })
      heights.push(elevation)
      if (record.distance) totalDistance = record.distance as number
    }
  }

  const existingCoursePoints = coursePoints
    .filter((cp) => cp.position_lat != null && cp.position_long != null)
    .map((cp) => ({
      lat: (cp.position_lat as number) * (180 / 2 ** 31),
      lng: (cp.position_long as number) * (180 / 2 ** 31),
      name: (cp.name as string) || 'Waypoint',
      type: String(cp.type ?? ''),
    }))

  const courseName =
    courses.length > 0 && courses[0].name ? (courses[0].name as string) : 'Unknown Route'

  // The file's heights with short gaps bridged, or a flat placeholder that says why (lib/import-elevation)
  const { elevations, missing } = resolveHeights(points.map((p) => p.distance), heights)
  const elevationData = points.map((p, i) => ({ ...p, elevation: elevations ? elevations[i] : NO_ELEVATION_M }))
  return {
    coordinates,
    elevationData,
    totalDistance,
    courseName,
    existingCoursePoints,
    startTime,
    hasElevation: elevations !== null,
    ...(missing ? { elevationMissing: missing } : {}),
  }
}
