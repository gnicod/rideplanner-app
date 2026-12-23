// What staff add to a Team pack stage on /team, beside the stage file: a car note (free text,
// where the car goes) and "Added by staff" notes (a km on the stage, a type, a text).
//
// Kept on the pack row, a list of its own: never in route-store `selectedPois`, so they never
// export as a POI or count as a refill, and showRow (which replaces `selectedPois` with the
// file's notes) can't wipe them when the next stage is shown. Pure: no store, no React.
//
// The rules: staff type the km, nothing is placed for them (no snapping to a café, no guessed
// spot), no names attached to anyone. The ETA is the stage page's (usable start + the ride-time
// model, still air), or null ("—") with no usable start. No car route is computed: the paper
// prints the car note alone ("Car: …") and never draws a line or a time for it

import type { ElevationPoint } from '../types'
import type { Rider } from './ride-time'
import { stageEtaAt } from './staff-sheet'
import { interpolatePoint } from './stages'
import { stageProfile } from './team-pack'

export type StaffNoteKind = 'feed' | 'meeting' | 'other'
export const STAFF_NOTE_KINDS: readonly StaffNoteKind[] = ['feed', 'meeting', 'other']

/** Longest car note, in characters: a line or two on paper */
export const CAR_NOTE_MAX = 200
/** Longest staff note text, in characters */
export const STAFF_NOTE_TEXT_MAX = 120
/** Staff notes kept per stage: more than a stage page or a car can use */
export const STAFF_NOTES_MAX = 40

/** A note staff typed on a stage: where (metres along the stage), what kind, what */
export interface StaffNote {
  id: string
  /** Metres along the stage profile (the km the stage page prints) */
  distance: number
  kind: StaffNoteKind
  text: string
}

/** What staff added to a pack row. Both optional: older packs have neither */
export interface PackRowStaff {
  carNote?: string
  staffNotes?: StaffNote[]
}

interface StageData {
  coordinates: [number, number][]
  elevationData: ElevationPoint[]
  totalDistance?: number
}

/** A stage's length in metres, as its page measures it: the end of the stage profile */
export function stageLengthM(data: StageData): number {
  const profile = stageProfile(data.coordinates, data.elevationData)
  if (profile.length >= 2) return profile[profile.length - 1].distance
  return Number.isFinite(data.totalDistance) ? Math.max(0, data.totalDistance ?? 0) : 0
}

export type KmCheck =
  | { ok: true; distance: number }
  | { ok: false; reason: 'empty' | 'number' | 'range'; maxKm: number }

/**
 * A km typed by staff ("45", "45.2", "45,2"), checked against the stage: 0 to its length. The
 * length is compared as the sheet prints it (one decimal), so the last km shown is accepted
 */
export function parseStaffKm(input: string, lengthM: number): KmCheck {
  const maxKm = Math.floor(lengthM / 100) / 10
  const text = input.trim().replace(',', '.')
  if (text === '') return { ok: false, reason: 'empty', maxKm }
  if (!/^\d+(\.\d+)?$/.test(text)) return { ok: false, reason: 'number', maxKm }
  const km = Number(text)
  if (!Number.isFinite(km) || km < 0 || km > maxKm) return { ok: false, reason: 'range', maxKm }
  return { ok: true, distance: Math.min(Math.round(km * 1000), Math.round(lengthM)) }
}

/** The car note to keep: spaces tidied, cut to the limit; '' = none */
export function cleanCarNote(text: string): string {
  return text.replace(/\s+/g, ' ').trimStart().slice(0, CAR_NOTE_MAX)
}

/** A staff note's text to keep: one line, cut to the limit */
export function cleanStaffText(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, STAFF_NOTE_TEXT_MAX)
}

/** The row's staff notes with one more, in km order (same km: in the order typed) */
export function withStaffNote(notes: readonly StaffNote[] | undefined, note: StaffNote): StaffNote[] {
  return [...(notes ?? []), note]
    .sort((a, b) => a.distance - b.distance)
    .slice(0, STAFF_NOTES_MAX)
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

/** A stored car note, or undefined (none, or not text) */
export function readCarNote(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  const note = cleanCarNote(v).trim()
  return note === '' ? undefined : note
}

/**
 * Stored staff notes, checked: each needs an id, a text and a km within the stage (`lengthM`,
 * 1 m of play); a bad one is dropped, the others kept. An unknown kind reads as Other.
 * undefined when none is left
 */
export function readStaffNotes(v: unknown, lengthM: number): StaffNote[] | undefined {
  if (!Array.isArray(v)) return undefined
  const notes: StaffNote[] = []
  for (const n of v) {
    if (!isObject(n) || typeof n.id !== 'string' || n.id === '' || typeof n.text !== 'string') continue
    const text = cleanStaffText(n.text)
    const { distance } = n
    if (text === '' || typeof distance !== 'number' || !Number.isFinite(distance) || distance < 0 || distance > lengthM + 1) continue
    const kind = STAFF_NOTE_KINDS.includes(n.kind as StaffNoteKind) ? n.kind as StaffNoteKind : 'other'
    notes.push({ id: n.id, distance, kind, text })
  }
  if (notes.length === 0) return undefined
  return notes.sort((a, b) => a.distance - b.distance).slice(0, STAFF_NOTES_MAX)
}

/** The staff part of a row as stored: only what is set */
export function serializeStaff(row: PackRowStaff): PackRowStaff {
  const carNote = readCarNote(row.carNote)
  return {
    ...(carNote ? { carNote } : {}),
    ...(row.staffNotes && row.staffNotes.length > 0 ? { staffNotes: row.staffNotes.map((n) => ({ ...n })) } : {}),
  }
}

export interface StaffAddedStage {
  name: string
  data: StageData
  /** The stage's usable start (ms), or null: "—" times */
  start: number | null
  staffNotes?: readonly StaffNote[]
}

export interface StaffAddedRow {
  /** 1-based stage, in the pack order */
  stage: number
  stageName: string
  id: string
  kind: StaffNoteKind
  text: string
  /** Metres along the stage, as typed */
  distance: number
  /** ms, the stage page's ETA in still air; null without a usable start */
  eta: number | null
  /** The point of the stage's line at that km (where the km is on the course, nothing guessed) */
  lat: number
  lng: number
}

/**
 * Every "Added by staff" note of the pack, stage by stage in the pack order, km order inside
 * a stage, each with the ETA its stage page would print at that km
 */
export function staffAddedRows(stages: readonly StaffAddedStage[], rider: Rider): StaffAddedRow[] {
  return stages.flatMap((stage, i) => {
    const notes = stage.staffNotes ?? []
    if (notes.length === 0) return []
    const profile = stageProfile(stage.data.coordinates, stage.data.elevationData)
    if (profile.length === 0) return []
    const etaAt = stageEtaAt({ data: stage.data, start: stage.start }, rider)
    return [...notes]
      .sort((a, b) => a.distance - b.distance)
      .map((n) => {
        const at = interpolatePoint(profile, n.distance)
        return {
          stage: i + 1,
          stageName: stage.name,
          id: n.id,
          kind: n.kind,
          text: n.text,
          distance: n.distance,
          eta: etaAt(n.distance),
          lat: at.lat,
          lng: at.lng,
        }
      })
  })
}

/** Car notes of the pack, in stage order: only stages that have one */
export function carNoteRows(stages: readonly { name: string; carNote?: string }[]): { stage: number; stageName: string; note: string }[] {
  return stages.flatMap((s, i) => {
    const note = readCarNote(s.carNote)
    return note ? [{ stage: i + 1, stageName: s.name, note }] : []
  })
}
