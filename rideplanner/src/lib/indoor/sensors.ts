// Cycling Power (0x1818, Measurement 0x2A63) and Cycling Speed and Cadence (0x1816,
// Measurement 0x2A5B) decoders, and cadence from cumulative crank revolutions. Pure.

export const CP_SERVICE = 0x1818
export const CP_MEASUREMENT = 0x2a63
export const CSC_SERVICE = 0x1816
export const CSC_MEASUREMENT = 0x2a5b

export interface CrankData {
  /** Cumulative crank revolutions (uint16, wraps) */
  revs: number
  /** Last crank event time, 1/1024 s (uint16, wraps) */
  time: number
}

export interface CyclingPowerData {
  powerW: number
  crank?: CrankData
}

/** Flag bits of Cycling Power Measurement, the ones that move the crank data's offset */
const CPM = {
  BALANCE: 1 << 0,
  TORQUE: 1 << 2,
  WHEEL: 1 << 4,
  CRANK: 1 << 5,
} as const

export function parseCyclingPower(v: DataView): CyclingPowerData | null {
  if (v.byteLength < 4) return null
  const flags = v.getUint16(0, true)
  const out: CyclingPowerData = { powerW: Math.max(0, v.getInt16(2, true)) }
  let o = 4
  if (flags & CPM.BALANCE) o += 1
  if (flags & CPM.TORQUE) o += 2
  if (flags & CPM.WHEEL) o += 6
  if (flags & CPM.CRANK && o + 4 <= v.byteLength) out.crank = { revs: v.getUint16(o, true), time: v.getUint16(o + 2, true) }
  return out
}

export interface CscData {
  crank?: CrankData
}

export function parseCsc(v: DataView): CscData | null {
  if (v.byteLength < 1) return null
  const flags = v.getUint8(0)
  let o = 1
  if (flags & 1) o += 6 // wheel: uint32 revs + uint16 time
  const out: CscData = {}
  if (flags & 2 && o + 4 <= v.byteLength) out.crank = { revs: v.getUint16(o, true), time: v.getUint16(o + 2, true) }
  return out
}

/** No new crank event for this long: the rider stopped pedalling */
export const CADENCE_STALE_MS = 3000

/** Cadence (rpm) from successive crank events; handles the uint16 wraps */
export class CadenceMeter {
  private last: CrankData | null = null
  private lastEventAt = 0
  private rpm: number | null = null

  push(c: CrankData, now: number): number | null {
    if (this.last) {
      const dRevs = (c.revs - this.last.revs + 0x10000) & 0xffff
      const dTime = (c.time - this.last.time + 0x10000) & 0xffff
      if (dRevs > 0 && dTime > 0) {
        const rpm = (dRevs * 60 * 1024) / dTime
        if (rpm < 250) this.rpm = rpm
        this.lastEventAt = now
      } else if (now - this.lastEventAt > CADENCE_STALE_MS) {
        this.rpm = 0
      }
    } else {
      this.lastEventAt = now
    }
    this.last = c
    return this.rpm
  }

  reset(): void {
    this.last = null
    this.rpm = null
  }
}
