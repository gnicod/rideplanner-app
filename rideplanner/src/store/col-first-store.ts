import { create } from 'zustand'
import type { PlannerWaypoint } from '../types'

/**
 * The last "Ride it and back": the waypoint list it made (by identity) and its col. The col
 * sheet reads the routing call for exactly that list (hooks/use-col-first); any other edit
 * makes a new list, and the status line goes away with it
 */
export interface ColFirstPending {
  points: PlannerWaypoint[]
  colId: string
  /** A listed side (foot + summit), or the summit alone on a col without listed sides */
  listed: boolean
}

interface ColFirstStore {
  pending: ColFirstPending | null
  setPending: (p: ColFirstPending | null) => void
}

export const useColFirstStore = create<ColFirstStore>((set) => ({
  pending: null,
  setPending: (pending) => set({ pending }),
}))
