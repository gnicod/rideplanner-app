import { create } from 'zustand'

/** A descent block picked on the climb card: the map outlines it in slate */
export interface DescentHighlight {
  /** Metres from the route start */
  startM: number
  endM: number
  /** "−8% · km 45.0–46.0": the pill at its middle */
  label: string
}

interface DescentHighlightStore {
  highlight: DescentHighlight | null
  setHighlight: (h: DescentHighlight | null) => void
}

/**
 * Its own tiny store (like the wind hover store): only the card and the map layer read it,
 * and the route store stays untouched
 */
export const useDescentHighlight = create<DescentHighlightStore>((set) => ({
  highlight: null,
  setHighlight: (highlight) => set({ highlight }),
}))
