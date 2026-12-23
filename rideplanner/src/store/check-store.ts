import { create } from 'zustand'
import type { RouteData } from '../types'
import type { FileStart } from '../lib/fit-parser'
import type { CheckMeasure } from '../lib/check-import'
import { hasCheckResume } from '../lib/check-handoff'

/** The file as parsed, kept for "Measure again" and the login round trip (nothing leaves the browser) */
export interface CheckParsed {
  kind: 'gpx' | 'fit'
  data: RouteData & FileStart
  raw: Uint8Array | null
  /** The file's name and, for a GPX, its text: what survives the login redirect (lib/check-handoff) */
  name?: string
  text?: string
}

/**
 * One Route Check: a dropped file put on the map, or a saved check opened again (a share link,
 * My routes). The card belongs to the line it checked (`coords`, the store's routeCoords at
 * the time, by identity): any other line on the map (an edit, another route) hides it.
 * Nothing is stored anywhere until the rider saves or shares
 */
export interface CheckSession {
  id: number
  coords: [number, number][]
  measure: CheckMeasure
  /** The dropped file; null for a saved check (nothing to measure again) */
  parsed: CheckParsed | null
  /** Someone else's check opened from a link: read only, "Plan your own" instead of "Share" */
  shared: boolean
  /** The automatic water check was started for this session */
  waterAsked: boolean
  /** Our bundled sample ("Try a sample", lib/check-sample): the card says so */
  sample: boolean
}

interface CheckStore {
  session: CheckSession | null
  /** The card is shown (the rider can close it and open it again from the ride card) */
  open: boolean
  /**
   * A check is coming back after the login redirect (lib/check-handoff): the plan draft waits
   * and Save resumes once its line is on the map. Read from this tab's storage at boot
   */
  resuming: boolean
  start: (s: Omit<CheckSession, 'id' | 'waterAsked' | 'shared' | 'parsed' | 'sample'> & Partial<Pick<CheckSession, 'shared' | 'parsed' | 'sample'>>, opts?: { open?: boolean }) => void
  markWaterAsked: (id: number) => void
  setOpen: (open: boolean) => void
  setResuming: (resuming: boolean) => void
}

let nextId = 1

export const useCheckStore = create<CheckStore>((set) => ({
  session: null,
  open: false,
  resuming: hasCheckResume(),
  start: (s, { open = true } = {}) => set({
    session: { parsed: null, shared: false, sample: false, ...s, id: nextId++, waterAsked: false },
    open,
    resuming: false,
  }),
  markWaterAsked: (id) => set((st) => (st.session?.id === id ? { session: { ...st.session, waterAsked: true } } : {})),
  setOpen: (open) => set({ open }),
  setResuming: (resuming) => set({ resuming }),
}))
