import { create } from 'zustand'
import type { RouteData } from '../types'
import { moveRow, TEAM_PACK_NAME_MAX } from '../lib/team-pack'
import { rowFromStored, type PackRowSaved, type PackRowStart, type StoredPack } from '../lib/team-pack-persist'
import type { StaffFilter } from '../lib/staff-sheet'
import { cleanCarNote, withStaffNote, type PackRowStaff, type StaffNote } from '../lib/staff-notes'

// The team pack (several course files imported at once) lives in its own small store:
// it never touches the route on the map until the rider opens a row, and keeping it out
// of route-store keeps that file's hot paths (routing, POIs) free of this feature.
// Its copy on this device (IndexedDB) is written by hooks/use-team-pack-persistence.ts

export interface TeamPackRow extends PackRowSaved, PackRowStart, PackRowStaff {
  id: string
  fileName: string
  /** Shown in the list, the zip entry and the roadbook title; renamable */
  name: string
  startTime: number | null
  data: RouteData
  distance: number
  gain: number
}

/**
 * Where the open pack is kept: 'pending' until the first write settles, 'idb' once it is
 * on this device (a reload offers it back), 'memory' when IndexedDB refused it (private
 * mode, quota) or another tab's newer pack is in the way: a reload would lose it, so
 * leaving the page asks first
 */
export type TeamPackSaved = 'pending' | 'idb' | 'memory'

/** The pack's own pages in the roadbook: the stage list (cover) and the staff sheet */
export type PackSheet = 'cover' | 'staff'

/** A pack found on this device at start, offered back (never reopened silently) */
export interface PendingRestore {
  pack: StoredPack
}

interface TeamPackStore {
  /** null: no pack open (the Routes panel shows the library) */
  rows: TeamPackRow[] | null
  saved: TeamPackSaved
  /** When this tab last stored the open pack (ms), for "Saved to account · 14:02" / "On this device only · 14:02" */
  savedAt: number | null
  /**
   * The newest stored pack this tab knows of (ms, 0 = none): the one it loaded or wrote.
   * A stored pack newer than this was written by another tab, and is not overwritten
   * without asking
   */
  baseSavedAt: number
  /** A write was held back: another tab stored a pack at this time (ms). null: none */
  conflict: number | null
  /** Bumped when something stored with the pack but outside `rows` changes (team name) */
  rev: number
  /**
   * Bumped with every route id or link recorded on a row: written at once, not after the
   * edit pause. Lost, a re-save would create the routes a second time
   */
  savedRev: number
  /**
   * The row last put on the map, with the coordinates it was given: the roadbook reads
   * "Stage N of M" only while the map still shows exactly that line
   */
  shown: { id: string; coordinates: [number, number][] } | null
  pendingRestore: PendingRestore | null
  /**
   * A whole-pack page is on screen in the roadbook instead of a stage sheet: Print all's
   * cover (the stage list) or the staff sheet (every feed and meeting note). null: a stage
   */
  packSheet: PackSheet | null
  setPackSheet: (sheet: PackSheet | null) => void
  /** The staff sheet's type filter, on screen and on paper (this tab only) */
  staffFilter: StaffFilter
  setStaffFilter: (filter: StaffFilter) => void
  openPack: (rows: TeamPackRow[]) => void
  closePack: () => void
  renameRow: (id: string, name: string) => void
  moveRow: (from: number, to: number) => void
  removeRow: (id: string) => void
  /** Record what a save or a link left on a row (route id, saved name, link) */
  patchRow: (id: string, patch: PackRowSaved) => void
  /** The start typed for a row (ms), or null to go back to the file's time */
  setStartOverride: (id: string, at: number | null) => void
  /** A stage's car note (where the car goes), '' to remove it. Kept with the pack, this device only */
  setCarNote: (id: string, text: string) => void
  /** An "Added by staff" note on a stage: a km checked by the caller, a type, a text */
  addStaffNote: (id: string, note: Omit<StaffNote, 'id'> & { id?: string }) => void
  removeStaffNote: (id: string, noteId: string) => void
  /** Several rows at once (link counts fetched when the pack opens): one write */
  patchRows: (patches: Record<string, PackRowSaved>) => void
  setShown: (row: TeamPackRow) => void
  setSaved: (saved: TeamPackSaved) => void
  /** The open pack is on this device, written at `savedAt` */
  setStored: (savedAt: number) => void
  setBaseSavedAt: (savedAt: number) => void
  setConflict: (storedAt: number | null) => void
  /** Replace the other tab's newer pack with this one: write again, past the check */
  acceptConflict: () => void
  touch: () => void
  setPendingRestore: (pending: PendingRestore | null) => void
  /** Reopen the pack found on this device */
  restorePack: () => void
  /** Swap the open pack for the newer one another tab stored (instead of replacing it) */
  adoptPack: (pack: StoredPack) => void
}

export const useTeamPackStore = create<TeamPackStore>((set, get) => ({
  rows: null,
  saved: 'pending',
  savedAt: null,
  baseSavedAt: 0,
  conflict: null,
  rev: 0,
  savedRev: 0,
  shown: null,
  pendingRestore: null,
  packSheet: null,
  setPackSheet: (packSheet) => set({ packSheet }),
  staffFilter: 'all',
  setStaffFilter: (staffFilter) => set({ staffFilter }),
  // A new pack replaces the one on offer: it is the one stored from now on
  openPack: (rows) => set({ rows, saved: 'pending', savedAt: null, conflict: null, shown: null, pendingRestore: null }),
  closePack: () => set({ rows: null, saved: 'pending', savedAt: null, conflict: null, shown: null }),
  renameRow: (id, name) =>
    set((s) => ({
      rows: s.rows?.map((r) => (r.id === id ? { ...r, name: name.slice(0, TEAM_PACK_NAME_MAX) } : r)) ?? null,
    })),
  moveRow: (from, to) => set((s) => ({ rows: s.rows ? moveRow(s.rows, from, to) : null })),
  removeRow: (id) =>
    set((s) => {
      const rows = s.rows?.filter((r) => r.id !== id) ?? null
      return { rows: rows && rows.length > 0 ? rows : null }
    }),
  patchRow: (id, patch) =>
    set((s) => ({ rows: s.rows?.map((r) => (r.id === id ? { ...r, ...patch } : r)) ?? null, savedRev: s.savedRev + 1 })),
  setStartOverride: (id, at) =>
    set((s) => ({
      rows: s.rows?.map((r) => {
        if (r.id !== id) return r
        const next = { ...r }
        if (at === null) delete next.startOverride
        else next.startOverride = at
        return next
      }) ?? null,
    })),
  setCarNote: (id, text) =>
    set((s) => ({
      rows: s.rows?.map((r) => {
        if (r.id !== id) return r
        const next = { ...r }
        const note = cleanCarNote(text)
        if (note.trim() === '') delete next.carNote
        else next.carNote = note
        return next
      }) ?? null,
    })),
  addStaffNote: (id, note) =>
    set((s) => ({
      rows: s.rows?.map((r) => (r.id === id
        // A note brought back by Undo keeps its id; never twice on a row
        ? r.staffNotes?.some((n) => n.id === note.id)
          ? r
          : { ...r, staffNotes: withStaffNote(r.staffNotes, { ...note, id: note.id ?? `staff-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}` }) }
        : r)) ?? null,
    })),
  removeStaffNote: (id, noteId) =>
    set((s) => ({
      rows: s.rows?.map((r) => {
        if (r.id !== id) return r
        const staffNotes = (r.staffNotes ?? []).filter((n) => n.id !== noteId)
        const next: TeamPackRow = { ...r, staffNotes }
        if (staffNotes.length === 0) delete next.staffNotes
        return next
      }) ?? null,
    })),
  patchRows: (patches) =>
    set((s) => (Object.keys(patches).length === 0 ? {} : { rows: s.rows?.map((r) => (patches[r.id] ? { ...r, ...patches[r.id] } : r)) ?? null, savedRev: s.savedRev + 1 })),
  setShown: (row) => set({ shown: { id: row.id, coordinates: row.data.coordinates } }),
  setSaved: (saved) => set({ saved }),
  setStored: (savedAt) => set({ saved: 'idb', savedAt, baseSavedAt: savedAt, conflict: null }),
  setBaseSavedAt: (baseSavedAt) => set({ baseSavedAt }),
  setConflict: (conflict) => set(conflict === null ? { conflict } : { conflict, saved: 'memory' }),
  acceptConflict: () =>
    set((s) => (s.conflict === null ? {} : { baseSavedAt: Math.max(s.baseSavedAt, s.conflict), conflict: null, rev: s.rev + 1 })),
  touch: () => set((s) => ({ rev: s.rev + 1 })),
  setPendingRestore: (pendingRestore) => set({ pendingRestore }),
  restorePack: () => {
    const pending = get().pendingRestore
    if (!pending) return
    get().openPack(pending.pack.rows.map(rowFromStored))
  },
  adoptPack: (pack) =>
    set((s) => ({
      rows: pack.rows.map(rowFromStored),
      saved: 'idb',
      savedAt: pack.savedAt,
      baseSavedAt: Math.max(s.baseSavedAt, pack.savedAt),
      conflict: null,
      shown: null,
      pendingRestore: null,
    })),
}))

/**
 * "Stage N of M" for the route on the map, when it is a row of the open pack and still
 * the line that row put there (not edited, not replaced). Follows the pack order
 */
export function packStageOf(
  state: Pick<TeamPackStore, 'rows' | 'shown'>,
  routeCoords: readonly unknown[],
): { n: number; total: number } | null {
  const { rows, shown } = state
  if (!rows || rows.length < 2 || !shown || shown.coordinates !== routeCoords) return null
  const index = rows.findIndex((r) => r.id === shown.id)
  return index < 0 ? null : { n: index + 1, total: rows.length }
}
