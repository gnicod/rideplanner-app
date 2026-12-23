// The minimap's pure parts: the remembered show/hide choice (localStorage, never throwing:
// private mode and blocked storage just keep the default), and the north-up projection.

export const MINIMAP_KEY = 'rideplanner:world3d-minimap'

/**
 * The rider's remembered choice, else `fallback`: shown on a TV or laptop, hidden on a phone
 * (the compact HUD keeps the world clear; Controls > Show map brings it back)
 */
export function readMinimapShown(storage: Pick<Storage, 'getItem'> | null | undefined, fallback = true): boolean {
  try {
    const v = storage?.getItem(MINIMAP_KEY)
    return v === 'shown' ? true : v === 'hidden' ? false : fallback
  } catch {
    return fallback
  }
}

export function writeMinimapShown(storage: Pick<Storage, 'setItem'> | null | undefined, shown: boolean): void {
  try {
    storage?.setItem(MINIMAP_KEY, shown ? 'shown' : 'hidden')
  } catch {
    // Storage blocked: the choice lasts for this view only
  }
}

/** Local metres (x east, z south) to minimap pixels, north up, centred on the rider */
export function toMinimap(x: number, z: number, cx: number, cz: number, metresPerPx: number, size: number): [number, number] {
  return [size / 2 + (x - cx) / metresPerPx, size / 2 + (z - cz) / metresPerPx]
}
