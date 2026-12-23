// What each Zwift controller button does in a ride (founder request): one action per physical
// button, per device, kept on this device. Defaults: + harder, − softer, the Ride / Click v2 right
// shifters harder and the left ones softer, and the Click v2 right puck's B softer (its "−").

import type { ButtonId, ControllerVariant } from './zwift-click'

export type ControllerAction = 'none' | 'harder' | 'softer' | 'lookBehind' | 'lookLeft' | 'lookRight' | 'toggleHud' | 'lap' | 'pause' | 'turnLeft' | 'turnRight'

/** In the order the Garage lists them (the free ride's turns only while they are on, ?ff=freeturns) */
export const CONTROLLER_ACTIONS: readonly ControllerAction[] = ['harder', 'softer', 'lookBehind', 'lookLeft', 'lookRight', 'toggleHud', 'lap', 'pause', 'turnLeft', 'turnRight', 'none']
/** The free ride's turns at the next junction (lib/free-ride/turns.ts) */
export const TURN_ACTIONS: ReadonlySet<ControllerAction> = new Set(['turnLeft', 'turnRight'])

export type ControllerMap = Partial<Record<ButtonId, ControllerAction>>

const KEY = (deviceId: string) => `rideplanner:zwift-map:${deviceId}`

export function defaultAction(id: ButtonId, variant: ControllerVariant | null | undefined): ControllerAction {
  // + on a Click, the right shift up / down (bit 12 is a Click v2's +)
  if (id === 'plus' || id === 'bit12' || id === 'bit13') return 'harder'
  // − on a Click, the left shift up / down (bit 8 is a Click v2's −)
  if (id === 'minus' || id === 'bit8' || id === 'bit9') return 'softer'
  // B is the right puck's "−" on a Click v2 (BikeControl's right-side-only mode); a face button elsewhere
  if (id === 'bit5') return variant === 'clickV2' ? 'softer' : 'none'
  return 'none'
}

/** The buttons the Garage lists for a controller before any press: a Click v2 puck's own five */
export function defaultButtons(variant: ControllerVariant | null | undefined, side?: 'left' | 'right' | null): ButtonId[] {
  if (variant === 'clickV2' && side === 'left') return ['bit8', 'bit1', 'bit3', 'bit0', 'bit2']
  if (variant === 'clickV2' && side === 'right') return ['bit12', 'bit5', 'bit4', 'bit6', 'bit7']
  if (variant === 'clickV2') return ['bit12', 'bit5', 'bit8']
  if (variant === 'click' || variant === 'plain') return ['plus', 'minus']
  return ['plus', 'minus']
}

export function actionFor(id: ButtonId, map: ControllerMap, variant: ControllerVariant | null | undefined): ControllerAction {
  return map[id] ?? defaultAction(id, variant)
}

function isAction(v: unknown): v is ControllerAction {
  return typeof v === 'string' && (CONTROLLER_ACTIONS as readonly string[]).includes(v)
}

/** Storage can throw (blocked, private window) or hold junk: an empty map then */
export function readControllerMap(storage: Pick<Storage, 'getItem'> | null, deviceId: string): ControllerMap {
  try {
    const raw = storage?.getItem(KEY(deviceId))
    if (!raw) return {}
    const obj = JSON.parse(raw) as Record<string, unknown>
    const out: ControllerMap = {}
    for (const [k, v] of Object.entries(obj)) if (/^(plus|minus|bit\d{1,2})$/.test(k) && isAction(v)) out[k as ButtonId] = v
    return out
  } catch {
    return {}
  }
}

export function writeControllerMap(storage: Pick<Storage, 'setItem' | 'removeItem'> | null, deviceId: string, map: ControllerMap): void {
  try {
    if (Object.keys(map).length === 0) storage?.removeItem(KEY(deviceId))
    else storage?.setItem(KEY(deviceId), JSON.stringify(map))
  } catch {
    // storage blocked: the mapping lasts for this visit
  }
}

/** One button set to an action; a button set back to its default leaves the map */
export function setAction(map: ControllerMap, id: ButtonId, action: ControllerAction, variant: ControllerVariant | null | undefined): ControllerMap {
  const next = { ...map }
  if (action === defaultAction(id, variant)) delete next[id]
  else next[id] = action
  return next
}

export function mapStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

// --- "Learn buttons": the rider presses each physical button when asked, so the Garage names
// the bits by real buttons (one Click v2 connection can carry both pucks) ---

export type LearnKey = 'rightPlus' | 'rightA' | 'rightB' | 'rightY' | 'rightZ' | 'leftMinus' | 'leftUp' | 'leftDown' | 'leftLeft' | 'leftRight'

/** In the order the Garage asks for them (right puck first: the one that connects today) */
export const LEARN_STEPS: readonly LearnKey[] = ['rightPlus', 'rightA', 'rightB', 'rightY', 'rightZ', 'leftMinus', 'leftUp', 'leftDown', 'leftLeft', 'leftRight']

export type ControllerLabels = Partial<Record<ButtonId, LearnKey>>

const LABEL_KEY = (deviceId: string) => `rideplanner:zwift-labels:${deviceId}`

export function readLabels(storage: Pick<Storage, 'getItem'> | null, deviceId: string): ControllerLabels {
  try {
    const raw = storage?.getItem(LABEL_KEY(deviceId))
    if (!raw) return {}
    const obj = JSON.parse(raw) as Record<string, unknown>
    const out: ControllerLabels = {}
    for (const [k, v] of Object.entries(obj)) if (/^(plus|minus|bit\d{1,2})$/.test(k) && typeof v === 'string' && (LEARN_STEPS as readonly string[]).includes(v)) out[k as ButtonId] = v as LearnKey
    return out
  } catch {
    return {}
  }
}

export function writeLabels(storage: Pick<Storage, 'setItem'> | null, deviceId: string, labels: ControllerLabels): void {
  try {
    storage?.setItem(LABEL_KEY(deviceId), JSON.stringify(labels))
  } catch {
    // storage blocked: the names last for this visit
  }
}

/** A learned + shifts harder and − easier; the other buttons keep what they do */
export function learnedAction(k: LearnKey): ControllerAction | null {
  return k === 'rightPlus' ? 'harder' : k === 'leftMinus' ? 'softer' : null
}

/** One learned button: its name (taken from any button that had it) and, for + / −, its action */
export function learnButton(labels: ControllerLabels, map: ControllerMap, id: ButtonId, key: LearnKey, variant: ControllerVariant | null | undefined): { labels: ControllerLabels; map: ControllerMap } {
  const next: ControllerLabels = {}
  for (const [b, k] of Object.entries(labels) as Array<[ButtonId, LearnKey]>) if (k !== key && b !== id) next[b] = k
  next[id] = key
  const a = learnedAction(key)
  return { labels: next, map: a ? setAction(map, id, a, variant) : map }
}
