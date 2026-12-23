// Free look axis inversion (founder request): one setting per axis, kept on this device.
// Applied to the look input (drag, touch, arrow keys); the zoom (wheel, pinch) is unchanged.

export interface LookInvert {
  /** Horizontal: a drag right turns the view left */
  h: boolean
  /** Vertical: a drag up looks from lower */
  v: boolean
}

export const LOOK_INVERT_H_KEY = 'rideplanner:look-invert-h'
export const LOOK_INVERT_V_KEY = 'rideplanner:look-invert-v'

/** Storage can throw (blocked, private window): off by default */
export function readLookInvert(storage: Pick<Storage, 'getItem'> | null): LookInvert {
  try {
    return { h: storage?.getItem(LOOK_INVERT_H_KEY) === '1', v: storage?.getItem(LOOK_INVERT_V_KEY) === '1' }
  } catch {
    return { h: false, v: false }
  }
}

export function writeLookInvert(storage: Pick<Storage, 'setItem' | 'removeItem'> | null, inv: LookInvert): void {
  try {
    if (inv.h) storage?.setItem(LOOK_INVERT_H_KEY, '1')
    else storage?.removeItem(LOOK_INVERT_H_KEY)
    if (inv.v) storage?.setItem(LOOK_INVERT_V_KEY, '1')
    else storage?.removeItem(LOOK_INVERT_V_KEY)
  } catch {
    // storage blocked: the setting lasts for this visit
  }
}

/** The look movement with the rider's inversion applied */
export function invertLook(dx: number, dy: number, inv: LookInvert): [number, number] {
  return [inv.h ? -dx : dx, inv.v ? -dy : dy]
}

/** localStorage, or null where touching it throws */
export function lookStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}
