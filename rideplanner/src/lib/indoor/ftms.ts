// FTMS (Fitness Machine Service 0x1826) decoders. Pure: a DataView in, numbers out.
// Indoor Bike Data (0x2AD2) is a flags word followed by the fields the flags announce,
// in a fixed order. Bit 0 is inverted: "More Data" = 0 means Instantaneous Speed IS
// present. Trainers split one reading over several notifications (Tacx, Elite), each with
// its own flags, so the caller merges packets (mergeBikeData) rather than reading one alone.

/** GATT numbers for the services and characteristics B1 reads */
export const FTMS_SERVICE = 0x1826
export const INDOOR_BIKE_DATA = 0x2ad2
export const HR_SERVICE = 0x180d
export const HR_MEASUREMENT = 0x2a37

export interface IndoorBikeData {
  /** Bit 0 set: this packet continues in the next one (and carries no instantaneous speed) */
  moreData: boolean
  speedKmh?: number
  avgSpeedKmh?: number
  cadenceRpm?: number
  avgCadenceRpm?: number
  distanceM?: number
  resistance?: number
  powerW?: number
  avgPowerW?: number
  energyKcal?: number
  energyPerHourKcal?: number
  energyPerMinuteKcal?: number
  heartRate?: number
  met?: number
  elapsedS?: number
  remainingS?: number
}

/** Flag bits of Indoor Bike Data (Bluetooth SIG FTMS 1.0, §4.9.1) */
export const IBD = {
  MORE_DATA: 1 << 0,
  AVG_SPEED: 1 << 1,
  CADENCE: 1 << 2,
  AVG_CADENCE: 1 << 3,
  DISTANCE: 1 << 4,
  RESISTANCE: 1 << 5,
  POWER: 1 << 6,
  AVG_POWER: 1 << 7,
  ENERGY: 1 << 8,
  HEART_RATE: 1 << 9,
  MET: 1 << 10,
  ELAPSED: 1 << 11,
  REMAINING: 1 << 12,
} as const

/**
 * Decode one Indoor Bike Data notification. A packet shorter than its flags announce stops
 * at the last whole field (seen on some firmware): the fields before it are kept
 */
export function parseIndoorBikeData(view: DataView): IndoorBikeData {
  if (view.byteLength < 2) return { moreData: false }
  const flags = view.getUint16(0, true)
  const out: IndoorBikeData = { moreData: (flags & IBD.MORE_DATA) !== 0 }
  let o = 2
  const has = (n: number) => o + n <= view.byteLength
  const u8 = () => view.getUint8(o++)
  const u16 = () => { const v = view.getUint16(o, true); o += 2; return v }
  const s16 = () => { const v = view.getInt16(o, true); o += 2; return v }
  const u24 = () => { const v = view.getUint16(o, true) + (view.getUint8(o + 2) << 16); o += 3; return v }

  if (!(flags & IBD.MORE_DATA)) { if (!has(2)) return out; out.speedKmh = u16() / 100 }
  if (flags & IBD.AVG_SPEED) { if (!has(2)) return out; out.avgSpeedKmh = u16() / 100 }
  if (flags & IBD.CADENCE) { if (!has(2)) return out; out.cadenceRpm = u16() / 2 }
  if (flags & IBD.AVG_CADENCE) { if (!has(2)) return out; out.avgCadenceRpm = u16() / 2 }
  if (flags & IBD.DISTANCE) { if (!has(3)) return out; out.distanceM = u24() }
  if (flags & IBD.RESISTANCE) { if (!has(2)) return out; out.resistance = s16() }
  if (flags & IBD.POWER) { if (!has(2)) return out; out.powerW = s16() }
  if (flags & IBD.AVG_POWER) { if (!has(2)) return out; out.avgPowerW = s16() }
  if (flags & IBD.ENERGY) {
    if (!has(5)) return out
    out.energyKcal = u16()
    out.energyPerHourKcal = u16()
    out.energyPerMinuteKcal = u8()
  }
  if (flags & IBD.HEART_RATE) { if (!has(1)) return out; out.heartRate = u8() }
  if (flags & IBD.MET) { if (!has(1)) return out; out.met = u8() / 10 }
  if (flags & IBD.ELAPSED) { if (!has(2)) return out; out.elapsedS = u16() }
  if (flags & IBD.REMAINING) { if (!has(2)) return out; out.remainingS = u16() }
  return out
}

/** The latest value of every field seen so far: later packets overwrite, absent fields keep */
export function mergeBikeData(prev: IndoorBikeData | null, next: IndoorBikeData): IndoorBikeData {
  const merged: IndoorBikeData = { ...(prev ?? {}), moreData: next.moreData }
  for (const [k, v] of Object.entries(next)) if (v !== undefined && k !== 'moreData') (merged as unknown as Record<string, unknown>)[k] = v
  return merged
}

/** Power a trainer reports, never negative (some send small negatives when coasting) */
export function cleanPower(w: number | undefined): number | undefined {
  if (w === undefined || !Number.isFinite(w)) return undefined
  return Math.max(0, Math.min(3000, w))
}
