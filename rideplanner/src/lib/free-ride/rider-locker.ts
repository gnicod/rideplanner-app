import { NATIONAL_KITS, type Nation } from '../../../packages/terrae-cycling/jerseys'
import { savePreference } from '../progress-events'
import { scopedKey } from '../access'
import { OPEN_WORLDS, compiledWorld } from '../../../packages/terrae-worlds'
import {
  RIDER_PAINT,
  RIDER_SLOTS,
  RIM_DEPTH_MM,
  ROAD_FRAMES,
  type RiderSlot,
  type RiderEquipment,
  type RiderPiece,
  type RiderTone,
} from '../../../packages/terrae-cycling/riding'
import { explorationKey, readExploration } from './world-exploration'

type Device = Pick<Storage, 'getItem' | 'setItem'> | null
const WORN = 'rideplanner:passport:equipment:v1'

// The index is the model variant in Terrae. Never persist an unlock flag.
export const COLLECTION = {
  frame: ROAD_FRAMES.map(({ name }) => ({ name, km: 0 })),
  rims: RIM_DEPTH_MM.map(depth => ({ name: `${depth} mm`, km: 0 })),
  cockpit: [
    { name: 'integrated', km: 0 },
    { name: 'compact', km: 0 },
    { name: 'flared', km: 0 },
    { name: 'gull', km: 0 },
    { name: 'split', km: 0 },
  ],
  ttFrame: [
    { name: 'dart', km: 0 },
    { name: 'delta', km: 0 },
    { name: 'needle', km: 0 },
  ],
  ttWheels: [
    { name: 'triDisc', km: 0 },
    { name: 'deepDisc', km: 0 },
    { name: 'twinDeep', km: 0 },
  ],
  ttBars: [
    { name: 'ski', km: 0 },
    { name: 'flat', km: 0 },
    { name: 'high', km: 0 },
  ],
  ttHelmet: [
    { name: 'longTail', km: 0 },
    { name: 'shortTail', km: 0 },
    { name: 'halo', km: 0 },
  ],
  helmet: [
    { name: 'Strada', km: 0 },
    { name: 'Ventoux', km: 5 },
    { name: 'Falcon', km: 50 },
  ],
  glasses: [
    { name: 'Vista', km: 0 },
    { name: 'Prism', km: 3 },
    { name: 'Solar', km: 30 },
  ],
  gloves: [
    { name: 'Corsa', km: 0 },
    { name: 'Roubaix', km: 8 },
    { name: 'Circuit', km: 20 },
  ],
  socks: [
    { name: 'Club', km: 0 },
    { name: 'Riviera', km: 1 },
    { name: 'Altitude', km: 12 },
  ],
  shoes: [
    { name: 'Classica', km: 0 },
    { name: 'Tempo', km: 2 },
    { name: 'Pursuit', km: 100 },
  ],
} as const
const LAST_UNLOCK = Math.max(...RIDER_SLOTS.flatMap((slot) => COLLECTION[slot].map((model) => model.km)))

export function exploredMetres(device: Device, untilKm = LAST_UNLOCK) {
  let total = 0
  if (device)
    for (const id of Object.keys(OPEN_WORLDS)) {
      if (total >= untilKm * 1000) break
      for (const { s0, s1 } of readExploration(device, explorationKey(id), () => compiledWorld(id))) total += s1 - s0
    }
  return Math.min(total, untilKm * 1000)
}

function validPiece(slot: RiderSlot, piece: unknown): piece is RiderPiece {
  if (!piece || typeof piece !== 'object' || !('variant' in piece)) return false
  return (
    typeof piece.variant === 'number' && Number.isInteger(piece.variant) &&
    piece.variant >= 0 && piece.variant < COLLECTION[slot].length &&
    (!('national' in piece) || piece.national === undefined || (typeof piece.national === 'string' && Object.hasOwn(NATIONAL_KITS, piece.national))) &&
    (!('rainbow' in piece) || piece.rainbow === undefined || typeof piece.rainbow === 'boolean') &&
    (!('geometry' in piece) || piece.geometry === undefined || piece.geometry === 'level' || piece.geometry === 'compact') &&
    (!('tone' in piece) ||
      piece.tone === undefined ||
      (typeof piece.tone === 'string' && Object.hasOwn(RIDER_PAINT, piece.tone)))
  )
}

export const paintNames = Object.keys(RIDER_PAINT) as RiderTone[]

export function wornEquipment(device: Device, champion = false, nation?: Nation): RiderEquipment {
  const result: RiderEquipment = {}
  try {
    const raw = device?.getItem(scopedKey(WORN))
    if (!raw) return result
    const saved: unknown = JSON.parse(raw)
    if (!saved || typeof saved !== 'object') return result
    let need = 0
    for (const slot of RIDER_SLOTS) {
      const piece = (saved as Record<string, unknown>)[slot]
      if (!validPiece(slot, piece)) continue
      result[slot] = { variant: piece.variant, tone: piece.tone, ...(nation && piece.national === nation ? { national: nation } : {}), ...(champion && piece.rainbow ? { rainbow: true } : {}), ...(slot === 'frame' && piece.geometry ? { geometry: piece.geometry } : {}) }
      need = Math.max(need, COLLECTION[slot][piece.variant].km)
    }
    const progress = exploredMetres(device, need)
    for (const slot of RIDER_SLOTS) {
      const piece = result[slot]
      if (piece && progress < COLLECTION[slot][piece.variant].km * 1000) delete result[slot]
    }
  } catch {
    return {}
  }
  return result
}

export function equipPiece(device: Device, slot: RiderSlot, piece: RiderPiece, champion = false, nation?: Nation) {
  if (!device || !RIDER_SLOTS.includes(slot) || !validPiece(slot, piece) || (piece.rainbow && !champion) || (piece.national && (piece.national !== nation || piece.rainbow))) return false
  const required = COLLECTION[slot][piece.variant].km
  if (exploredMetres(device, required) < required * 1000) return false
  try {
    const worn = wornEquipment(device, champion, nation)
    if (!piece.variant && !piece.tone && !piece.rainbow && !piece.national && !(slot === 'frame' && piece.geometry)) delete worn[slot]
    else worn[slot] = { variant: piece.variant, tone: piece.tone, ...(piece.national ? { national: piece.national } : {}), ...(piece.rainbow ? { rainbow: true } : {}), ...(slot === 'frame' && piece.geometry ? { geometry: piece.geometry } : {}) }
    savePreference(device, scopedKey(WORN), JSON.stringify(worn))
    return true
  } catch {
    return false
  }
}
