// The staff sheet: every feed and meeting note of a Team pack on one page, in stage order,
// with the km and ETA its own stage page prints. Pure: starts, rider and notes are passed in.
//
// Where the notes come from: a pack row is a course file, and its notes are the file's
// course points that name a feed or a meeting point (a RidePlanner FIT writes "Feed …" and
// "Meet …"; organisers write "Ravito …", a GPX <type>Feed</type>, a FIT meeting_spot).
// `packRowNotes` turns them into route notes snapped on the stage's profile, and showRow puts
// the very same list on the map, so the stage page and this sheet read one list.
//
// The same numbers as the stage pages, never recomputed another way:
// - km is the note's distance along the stage profile (the one showRow puts on the map)
// - the ETA is the stage page's: the usable start + the ride-time model's seconds at that
//   distance, in still air. No usable start: null ("—"), never an assumed 08:00

import type { CoursePoint, ElevationPoint, POI } from '../types'
import { distanceToRouteM, snapToRoute } from './route-notes'
import { rideTimes, secondsAtDistance, type Rider } from './ride-time'
import { stageProfile } from './team-pack'

export type StaffKind = 'feed' | 'meeting'
export type StaffFilter = 'all' | StaffKind
export const STAFF_FILTERS: readonly StaffFilter[] = ['all', 'feed', 'meeting']

/** A file point further than this from the stage's line gets no km: it is left off, and counted */
export const PACK_NOTE_MAX_OFF_ROUTE_M = 500

// FIT course_point types: 37 meeting_spot. Food (4) is not enough on its own: route tools
// export cafés as food points, and a café is not a team feed. GPX <type> text is the
// author's own word, so "feed" / "meeting" there is taken as said
const FEED_TYPES = new Set(['feed', 'feed zone', 'feedzone', 'feed_zone'])
const MEETING_TYPES = new Set(['37', 'meeting', 'meeting point', 'meeting_spot', 'meeting spot', 'meet'])
// A name that starts with the word: RidePlanner's own FIT tags, then French and Spanish
const FEED_NAME = /^(feed|ravito|ravitaillement|avituallamiento)(\s|$|[:–-])/i
const MEETING_NAME = /^(meet|meeting|rdv|rendez-vous|punto de encuentro|encuentro)(\s|$|[:–-])/i
// The tag RidePlanner's FIT writer puts in front of a note ("Feed Col du Pré"): not part of it
const OWN_TAG = /^(feed|meet)\s+/i

/** A file's course point as a feed, a meeting point, or neither */
export function coursePointKind(cp: Pick<CoursePoint, 'name' | 'type'>): StaffKind | null {
  const type = (cp.type ?? '').trim().toLowerCase()
  const name = (cp.name ?? '').trim()
  if (FEED_TYPES.has(type) || FEED_NAME.test(name)) return 'feed'
  if (MEETING_TYPES.has(type) || MEETING_NAME.test(name)) return 'meeting'
  return null
}

/** The note text a course point carries: its name, without RidePlanner's own type tag */
export function coursePointText(name: string): string {
  const text = name.replace(/\s+/g, ' ').trim()
  const bare = text.replace(OWN_TAG, '')
  return bare || text
}

export interface PackNotes {
  /** Feed and meeting notes, snapped on the stage profile, in km order */
  notes: POI[]
  /** Feed or meeting points too far from the line to be given a km */
  skipped: number
}

interface NotesSource {
  id: string
  data: { coordinates: [number, number][]; elevationData: ElevationPoint[]; existingCoursePoints?: CoursePoint[] }
}

const notesCache = new WeakMap<object, { id: string; result: PackNotes }>()

/**
 * A pack row's feed and meeting notes: its file's course points of those kinds, at the km of
 * the nearest point of the stage profile (the profile showRow puts on the map). The point
 * keeps its own position (that is where the car goes: the geo link and the QR use it).
 * Cached on the row's data, which a rename or a start edit keep
 */
export function packRowNotes(row: NotesSource): PackNotes {
  const cached = notesCache.get(row.data)
  if (cached && cached.id === row.id) return cached.result
  const profile = stageProfile(row.data.coordinates, row.data.elevationData)
  const notes: POI[] = []
  let skipped = 0
  ;(row.data.existingCoursePoints ?? []).forEach((cp, i) => {
    const kind = coursePointKind(cp)
    if (!kind) return
    if (!Number.isFinite(cp.lat) || !Number.isFinite(cp.lng)) { skipped++; return }
    const snap = snapToRoute(profile, cp.lat, cp.lng)
    const off = distanceToRouteM(profile, cp.lat, cp.lng)
    if (!snap || off > PACK_NOTE_MAX_OFF_ROUTE_M) { skipped++; return }
    const text = coursePointText(cp.name || '')
    notes.push({
      // custom-: a hand-placed note to the rest of the app (map pin, roadbook notes table)
      id: `custom-pack-${row.id}-${i}`,
      name: text,
      category: kind,
      lat: cp.lat,
      lng: cp.lng,
      distanceFromRoute: Math.round(off),
      distanceAlongRoute: snap.distanceAlongRoute,
      note: text,
    })
  })
  notes.sort((a, b) => a.distanceAlongRoute - b.distanceAlongRoute)
  const result = { notes, skipped }
  notesCache.set(row.data, { id: row.id, result })
  return result
}

export interface StaffStage {
  name: string
  data: NotesSource['data']
  /** The stage's usable start (ms), or null: "NO START SET" and "—" times */
  start: number | null
  notes: readonly POI[]
}

export interface StaffRow {
  /** 1-based stage, in the pack order */
  stage: number
  stageName: string
  id: string
  kind: StaffKind
  text: string
  /** Metres along the stage, as its page prints it */
  distance: number
  /** ms, the stage page's ETA in still air; null without a usable start */
  eta: number | null
  lat: number
  lng: number
}

/**
 * Every feed and meeting note of the pack, stage by stage in the pack order, km order inside
 * a stage, each with the ETA its stage page prints
 */
export function staffRows(stages: readonly StaffStage[], rider: Rider): StaffRow[] {
  return stages.flatMap((stage, i) => {
    const notes = stage.notes.filter((n) => n.category === 'feed' || n.category === 'meeting')
    if (notes.length === 0) return []
    const etaAt = stageEtaAt(stage, rider)
    return [...notes]
      .sort((a, b) => a.distanceAlongRoute - b.distanceAlongRoute)
      .map((n) => ({
        stage: i + 1,
        stageName: stage.name,
        id: n.id,
        kind: n.category as StaffKind,
        text: n.note || n.name,
        distance: n.distanceAlongRoute,
        eta: etaAt(n.distanceAlongRoute),
        lat: n.lat,
        lng: n.lng,
      }))
  })
}

/**
 * A stage's ETA at a distance along its profile (ms), the stage page's: the usable start + the
 * ride-time model's seconds there, still air. null without a usable start. The model runs once
 * per stage, and only for a stage with a start to time from
 */
export function stageEtaAt(stage: Pick<StaffStage, 'data' | 'start'>, rider: Rider): (distance: number) => number | null {
  const { start } = stage
  if (start === null) return () => null
  const profile = stageProfile(stage.data.coordinates, stage.data.elevationData)
  if (profile.length < 2) return () => null
  const times = rideTimes(profile, rider)
  return (distance) => {
    const seconds = secondsAtDistance(profile, times, distance)
    return seconds !== null ? start + seconds * 1000 : null
  }
}

/**
 * The rows the type filter keeps: All, Feed or Meeting (the note types; no role field). A staff
 * note typed Other shows under All only
 */
export function filterStaffRows<T extends { kind: string }>(rows: readonly T[], filter: StaffFilter): T[] {
  return filter === 'all' ? [...rows] : rows.filter((r) => r.kind === filter)
}

/** A stored or typed filter value, or 'all' */
export function parseStaffFilter(value: unknown): StaffFilter {
  return value === 'feed' || value === 'meeting' ? value : 'all'
}
