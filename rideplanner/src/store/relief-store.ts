import { create } from 'zustand'
import { DEFAULT_RELIEF, parseRelief, RELIEF_KEY, type ReliefFactor } from '../lib/map-camera-state'

function readRelief(): ReliefFactor {
  try {
    return parseRelief(localStorage.getItem(RELIEF_KEY))
  } catch {
    return DEFAULT_RELIEF
  }
}

function writeRelief(factor: ReliefFactor) {
  try {
    // True relief is the default: only an explicit 1.5x or 2x is kept
    if (factor === DEFAULT_RELIEF) localStorage.removeItem(RELIEF_KEY)
    else localStorage.setItem(RELIEF_KEY, String(factor))
  } catch {
    // Private mode: the choice lasts until the tab closes
  }
}

interface ReliefStore {
  /** Terrain exaggeration in 3D and in the flight (Layers > 3D terrain). 1 = true relief. On this device */
  relief: ReliefFactor
  setRelief: (factor: ReliefFactor) => void
}

export const useReliefStore = create<ReliefStore>((set) => ({
  relief: readRelief(),
  setRelief: (factor) => {
    writeRelief(factor)
    set({ relief: factor })
  },
}))
