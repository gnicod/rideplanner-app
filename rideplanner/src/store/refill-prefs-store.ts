import { create } from 'zustand'
import { REFILL_FOOD_CATEGORIES } from '../lib/refill-gaps'
import { useRouteStore } from './route-store'

/** Device setting: "Food stops too" stays as the rider left it, on this device */
export const FOOD_STOPS_KEY = 'rideplanner:refill-food:v1'

function readFoodStops(): boolean {
  try {
    return localStorage.getItem(FOOD_STOPS_KEY) === '1'
  } catch {
    return false
  }
}

function writeFoodStops(on: boolean) {
  try {
    if (on) localStorage.setItem(FOOD_STOPS_KEY, '1')
    else localStorage.removeItem(FOOD_STOPS_KEY)
  } catch {
    // Private mode: the choice lasts until the tab closes
  }
}

/**
 * The refill pins on the map: water always, cafés and shops only with food stops on.
 * The search behind them always covers food (the gaps name a café that would close one); this only decides
 * what is drawn
 */
export function showRefillLayers(food: boolean) {
  const { visibleCategories, toggleCategory } = useRouteStore.getState()
  if (!visibleCategories.includes('water')) toggleCategory('water')
  for (const c of REFILL_FOOD_CATEGORIES) {
    if (visibleCategories.includes(c) !== food) toggleCategory(c)
  }
}

interface RefillPrefsStore {
  /** "Food stops too": café and shop pins on the map, and food course points in the FIT */
  foodStops: boolean
  setFoodStops: (on: boolean) => void
}

export const useRefillPrefs = create<RefillPrefsStore>((set) => ({
  foodStops: readFoodStops(),
  setFoodStops: (on) => {
    writeFoodStops(on)
    set({ foodStops: on })
    showRefillLayers(on)
  },
}))

// Tests read which POI pins the map draws (the canvas can't be inspected): MapView's filter
type PinBridge = Window & { __poiPins?: () => string[] }
if (typeof window !== 'undefined') {
  (window as PinBridge).__poiPins = () => {
    const { pois, visibleCategories } = useRouteStore.getState()
    return pois.filter((p) => visibleCategories.includes(p.category)).map((p) => p.category)
  }
}
