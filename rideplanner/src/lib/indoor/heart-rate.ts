// Heart Rate Measurement (0x2A37) decoder. Pure. Flags byte, then the heart rate (8 or 16
// bit), the energy expended (uint16 kJ) when announced, then any number of RR intervals
// (uint16, 1/1024 s) to the end of the packet.

export interface HeartRateData {
  bpm: number
  /** null when the strap doesn't report skin contact */
  contact: boolean | null
  energyKj?: number
  /** RR intervals in milliseconds, oldest first */
  rrMs: number[]
}

export const HRM = {
  UINT16: 1 << 0,
  CONTACT_DETECTED: 1 << 1,
  CONTACT_SUPPORTED: 1 << 2,
  ENERGY: 1 << 3,
  RR: 1 << 4,
} as const

export function parseHeartRate(view: DataView): HeartRateData | null {
  if (view.byteLength < 2) return null
  const flags = view.getUint8(0)
  let o = 1
  let bpm: number
  if (flags & HRM.UINT16) {
    if (view.byteLength < 3) return null
    bpm = view.getUint16(o, true)
    o += 2
  } else {
    bpm = view.getUint8(o)
    o += 1
  }
  const out: HeartRateData = {
    bpm,
    contact: flags & HRM.CONTACT_SUPPORTED ? (flags & HRM.CONTACT_DETECTED) !== 0 : null,
    rrMs: [],
  }
  if (flags & HRM.ENERGY && o + 2 <= view.byteLength) {
    out.energyKj = view.getUint16(o, true)
    o += 2
  }
  if (flags & HRM.RR) {
    while (o + 2 <= view.byteLength) {
      out.rrMs.push(Math.round((view.getUint16(o, true) * 1000) / 1024))
      o += 2
    }
  }
  return out
}
