// The team pack's copy on this device: a reload (or a crashed tab) must not lose 28 parsed
// course files. Pure helpers here: what goes into the stored record and how a record read
// back is checked. The IndexedDB plumbing is in services/team-pack-db.ts

import type { CoursePoint, ElevationMissing, ElevationPoint, RouteData } from '../types'
import { TEAM_PACK_NAME_MAX } from './team-pack'
import { readCarNote, readStaffNotes, serializeStaff, stageLengthM, type PackRowStaff } from './staff-notes'
import { computeRouteStats } from './route-stats'

/** Bump when the record shape changes: an older record is then dropped, not misread */
export const TEAM_PACK_RECORD_VERSION = 1

/** A rider's share link of a saved row (a named share link of its route) */
export interface PackRowLink {
  id: string
  token: string
  /** Opens counted by the server, as last fetched */
  openCount: number
  /** The label the server has (older records don't know it: filled by the next opens fetch) */
  label?: string
  /** When the link was last copied here (ms): a local mark, the server doesn't know it */
  sentAt?: number
  /**
   * The start the copied link carried (`&t=HH:MM`), '' when it carried none. The row warns
   * when its start has changed since (older records don't know it: no warning)
   */
  sentClock?: string
}

/** A `sentClock` value: '' or HH:MM */
export const isSentClock = (v: unknown): v is string => typeof v === 'string' && /^(([01]\d|2[0-3]):[0-5]\d)?$/.test(v)

/**
 * What "Save pack as routes" left on a row: its route id (a re-save updates it, never
 * duplicates it), the name it was saved with, and the rider's link once made
 */
export interface PackRowSaved {
  routeId?: string | null
  savedName?: string | null
  link?: PackRowLink | null
}

/**
 * The start a manager typed on /team (ms since the Unix epoch), over the file's own time:
 * organiser files often carry their export time, not the race start. Kept on this device
 * with the pack, never sent anywhere
 */
export interface PackRowStart {
  startOverride?: number | null
}

/** One row as stored: the parsed course, not the file (no need to parse it again) */
export interface StoredPackRow extends PackRowSaved, PackRowStart, PackRowStaff {
  id: string
  fileName: string
  name: string
  startTime: number | null
  distance: number
  gain: number
  data: Pick<RouteData, 'coordinates' | 'elevationData' | 'totalDistance' | 'courseName' | 'existingCoursePoints' | 'elevationMissing'>
}

export interface StoredPack {
  v: number
  /** When the pack was last written (ms since the Unix epoch), for "Team pack · 14:02" */
  savedAt: number
  teamName: string
  /** In the pack order */
  rows: StoredPackRow[]
}

interface PackRowLike extends PackRowSaved, PackRowStart, PackRowStaff {
  id: string
  fileName: string
  name: string
  startTime: number | null
  distance: number
  gain: number
  data: RouteData
}

/**
 * The record to store. Keeps only what a file import gives (a file has no road stats,
 * surface or day splits), so a restored row is the row that was imported, plus what
 * "Save pack as routes" left on it
 */
export function serializePack(rows: readonly PackRowLike[], teamName: string, savedAt: number): StoredPack {
  return {
    v: TEAM_PACK_RECORD_VERSION,
    savedAt,
    teamName,
    rows: rows.map((r) => ({
      id: r.id,
      fileName: r.fileName,
      name: r.name,
      startTime: r.startTime,
      distance: r.distance,
      gain: r.gain,
      ...(typeof r.startOverride === 'number' ? { startOverride: r.startOverride } : {}),
      ...(r.routeId ? { routeId: r.routeId, savedName: r.savedName ?? null, link: r.link ?? null } : {}),
      // The car note and the staff notes: optional, so an older record reads the same
      ...serializeStaff(r),
      data: {
        coordinates: r.data.coordinates,
        elevationData: r.data.elevationData,
        totalDistance: r.data.totalDistance,
        courseName: r.data.courseName,
        existingCoursePoints: r.data.existingCoursePoints,
        // Why a file has no elevation ("This file has no elevation"), only when it has none
        ...(r.data.elevationMissing ? { elevationMissing: r.data.elevationMissing } : {}),
      },
    })),
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isStr = (v: unknown): v is string => typeof v === 'string'

function isLngLat(v: unknown): v is [number, number] {
  return Array.isArray(v) && v.length >= 2 && isNum(v[0]) && isNum(v[1])
}

function isElevationPoint(v: unknown): v is ElevationPoint {
  return isObject(v) && isNum(v.distance) && isNum(v.elevation) && isNum(v.lat) && isNum(v.lng)
}

function isCoursePoint(v: unknown): boolean {
  return isObject(v) && isNum(v.lat) && isNum(v.lng) && isStr(v.name) && isStr(v.type)
}

function readLink(v: unknown): PackRowLink | null {
  if (!isObject(v) || !isStr(v.id) || !isStr(v.token)) return null
  return {
    id: v.id,
    token: v.token,
    openCount: isNum(v.openCount) ? v.openCount : 0,
    ...(isStr(v.label) ? { label: v.label } : {}),
    ...(isNum(v.sentAt) ? { sentAt: v.sentAt } : {}),
    ...(isSentClock(v.sentClock) ? { sentClock: v.sentClock } : {}),
  }
}

/** The saved-route part of a stored row: kept only when its route id checks out */
function readSaved(v: Record<string, unknown>): PackRowSaved {
  if (!isStr(v.routeId) || v.routeId === '') return {}
  return { routeId: v.routeId, savedName: isStr(v.savedName) ? v.savedName : null, link: readLink(v.link) }
}

/** The car note and staff notes of a stored row: each kept only when it checks out */
function readStaff(v: Record<string, unknown>, coordinates: [number, number][], elevationData: ElevationPoint[], totalDistance: number): PackRowStaff {
  const carNote = readCarNote(v.carNote)
  const staffNotes = v.staffNotes === undefined ? undefined : readStaffNotes(v.staffNotes, stageLengthM({ coordinates, elevationData, totalDistance }))
  return { ...(carNote ? { carNote } : {}), ...(staffNotes ? { staffNotes } : {}) }
}

function readRow(v: unknown): StoredPackRow | null {
  if (!isObject(v) || !isObject(v.data)) return null
  const { id, fileName, name, startTime, distance, gain, data } = v
  if (!isStr(id) || !isStr(fileName) || !isStr(name) || !isNum(distance) || !isNum(gain)) return null
  if (startTime !== null && !isNum(startTime)) return null
  const { coordinates, elevationData, totalDistance, courseName, existingCoursePoints } = data
  if (!Array.isArray(coordinates) || coordinates.length < 2 || !coordinates.every(isLngLat)) return null
  if (!Array.isArray(elevationData) || !elevationData.every(isElevationPoint)) return null
  const points = Array.isArray(existingCoursePoints) ? existingCoursePoints.filter(isCoursePoint) as CoursePoint[] : []
  return {
    id,
    fileName,
    name: name.slice(0, TEAM_PACK_NAME_MAX),
    startTime,
    distance,
    // Recomputed from the profile: a pack stored before the 5 m dead band kept the old D+
    gain: elevationData.length > 1 ? computeRouteStats(elevationData).gain : gain,
    ...(isNum(v.startOverride) ? { startOverride: v.startOverride } : {}),
    ...readSaved(v),
    ...readStaff(v, coordinates, elevationData, isNum(totalDistance) ? totalDistance : distance),
    data: {
      coordinates,
      elevationData,
      totalDistance: isNum(totalDistance) ? totalDistance : distance,
      courseName: isStr(courseName) ? courseName : name,
      existingCoursePoints: points,
      ...(isElevationMissing(data.elevationMissing) ? { elevationMissing: data.elevationMissing } : {}),
    },
  }
}

function isElevationMissing(v: unknown): v is ElevationMissing {
  return v === 'file' || v === 'partial' || v === 'lookup'
}

/**
 * A record read back from storage, checked. null when it is not a pack this version can
 * open (older shape, damaged, or no good row left). A row that doesn't check out is
 * dropped, the others are kept
 */
export function deserializePack(raw: unknown): StoredPack | null {
  if (!isObject(raw) || raw.v !== TEAM_PACK_RECORD_VERSION || !isNum(raw.savedAt) || !Array.isArray(raw.rows)) return null
  const rows = raw.rows.map(readRow).filter((r): r is StoredPackRow => r !== null)
  if (rows.length === 0) return null
  return { v: TEAM_PACK_RECORD_VERSION, savedAt: raw.savedAt, teamName: isStr(raw.teamName) ? raw.teamName : '', rows }
}

/** The row back as the store keeps it */
export function rowFromStored(row: StoredPackRow): PackRowLike {
  return { ...row, data: { ...row.data } }
}

/**
 * Another tab stored a newer pack than the newest this tab has seen (`base`): writing now
 * would replace it. Times are ms since the Unix epoch; 0 = nothing stored
 */
export function isNewerPack(storedAt: number, base: number): boolean {
  return storedAt > base
}
