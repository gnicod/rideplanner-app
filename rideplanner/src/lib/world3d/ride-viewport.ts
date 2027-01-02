import type { DetailLevel } from '@terrae/engine/environment'
import type { PostQuality } from '@terrae/engine/scene'

export type RideSize = 'auto' | '1080p'
const key = 'rideplanner:ride-resolution'

export function readRideSize(storage: Pick<Storage, 'getItem'> | null): RideSize {
  try {
    if (storage?.getItem(key) === '1080p') return '1080p'
  } catch { /* Storage can be blocked. */ }
  return 'auto'
}

export function writeRideSize(storage: Pick<Storage, 'setItem'> | null, size: RideSize) {
  try {
    storage?.setItem(key, size)
  } catch { /* Keep the change for this ride. */ }
}

type Stage = Pick<HTMLElement, 'clientWidth' | 'clientHeight'>
type Quality = PostQuality | 'auto'

// Every renderer reads the tier's pixel ratio at resize time, then takes
// the minimum of this cap and devicePixelRatio. The stage is in CSS pixels.
// Keep the original aspect ratio and support both screen orientations.
export function rideViewport(stage: () => Stage | null, size: () => RideSize) {
  const levels = new WeakMap<DetailLevel, DetailLevel>()
  function detail(level: DetailLevel) {
    // Preserve identity across live updates. Replacing a level in the
    // race renderer also discards its shadow map.
    let view = levels.get(level)
    if (!view) {
      view = {
        ...level,
        get pixelRatio() {
          if (size() === 'auto') return level.pixelRatio
          const host = stage()
          if (!host) return level.pixelRatio
          const w = host.clientWidth, h = host.clientHeight
          if (!w || !h) return level.pixelRatio
          return Math.min(level.pixelRatio, 1920 / Math.max(w, h), 1080 / Math.min(w, h))
        },
      }
      levels.set(level, view)
    }
    return view
  }
  // The same governor controls resolution and effects. A fixed size
  // keeps the selected tier's effects, including full post on Ultra.
  function quality(level: DetailLevel, override?: Quality): Quality {
    if (override && override !== 'auto') return override
    return size() === '1080p' ? level.post : 'auto'
  }
  return {
    detail,
    quality,
    options: (level: DetailLevel, override?: Quality) => ({ detail: detail(level), quality: quality(level, override) }),
  }
}
