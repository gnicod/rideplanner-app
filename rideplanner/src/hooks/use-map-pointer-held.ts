import { useEffect, useState } from 'react'

/**
 * True while a mouse button or a finger is held down on the map: a waypoint or the route
 * line may be mid-drag. Automatic work that follows route edits waits for the release,
 * because the drag's end is itself an edit.
 *
 * Listens on the window (capture), so a release outside the map canvas still counts,
 * and needs no change inside MapView
 */
export function useMapPointerHeld(enabled = true): boolean {
  const [held, setHeld] = useState(false)

  useEffect(() => {
    if (!enabled) return
    const down = (e: PointerEvent) => {
      const target = e.target as Element | null
      if (target?.closest?.('.maplibregl-map')) setHeld(true)
    }
    const up = () => setHeld(false)
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('pointerup', up, true)
    window.addEventListener('pointercancel', up, true)
    window.addEventListener('blur', up)
    return () => {
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('pointerup', up, true)
      window.removeEventListener('pointercancel', up, true)
      window.removeEventListener('blur', up)
    }
  }, [enabled])

  return enabled && held
}
