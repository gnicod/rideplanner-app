import { create } from 'zustand'

interface ColDetourStore {
  /** The routed detour legs on show, [lng, lat] (the dashed magenta preview), or null */
  preview: [number, number][] | null
  setPreview: (coords: [number, number][] | null) => void
}

/**
 * Its own tiny store (like the descent highlight): only the col sheet writes it and the map
 * layer reads it, so the route store stays untouched
 */
export const useColDetourPreview = create<ColDetourStore>((set) => ({
  preview: null,
  setPreview: (preview) => set({ preview }),
}))
