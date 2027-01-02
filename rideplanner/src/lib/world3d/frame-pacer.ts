export type RideFrameRate = '30' | 'uncapped'

const key = 'rideplanner:ride-frame-rate'
const period = 1000 / 30

export function readRideFrameRate(storage: Pick<Storage, 'getItem'> | null, override?: string | null): RideFrameRate {
  if (override === '30' || override === 'uncapped') return override
  try {
    if (storage?.getItem(key) === 'uncapped') return 'uncapped'
  } catch { /* Private browsing can block storage. */ }
  return '30'
}

export function writeRideFrameRate(storage: Pick<Storage, 'setItem'> | null, rate: RideFrameRate) {
  try {
    storage?.setItem(key, rate)
  } catch { /* The live choice still works for this ride. */ }
}

// Admit only browser refreshes. Drawing between callbacks can queue two
// complete frames before the compositor gets a chance to present either.
// All times in ms. Allow a slightly early refresh to avoid waiting a
// full extra tick. Bound catch-up to keep two draws from bunching up.
const earlyWindow = 4
const minSpacing = 22
const maxDebt = 14

export class RideFramePacer {
  private deadline = 0
  private last = 0
  private skipped = false
  private waited = false
  private gpuMs?: number
  private readonly rate: () => RideFrameRate

  constructor(rate: () => RideFrameRate) {
    this.rate = rate
  }

  due(now: number, riding: boolean) {
    if (!riding || this.rate() !== '30') {
      this.reset()
      return true
    }
    const gap = now - this.last
    // At 60 Hz a callback arriving just before the deadline can cost
    // another whole refresh. Give it more room as the gap approaches
    // one frame, from 4 ms at 23 ms spacing to 16 ms at 29 ms. Keep
    // the rolling deadline so an early draw never starts a new period.
    const allowance = earlyWindow + Math.min(12, Math.max(0, gap - 23) * 2)
    if (this.deadline && (gap < minSpacing || now + allowance < this.deadline)) {
      this.skipped = true
      return false
    }
    // Carry fractional milliseconds across refreshes. Limit the debt
    // after a miss and restart cleanly after a stall or a background tab.
    const delta = now - this.deadline
    this.deadline = delta > period || !this.deadline ? now : Math.max(now - maxDebt, this.deadline)
    this.deadline += period
    this.last = now
    this.waited = this.skipped
    this.skipped = false
    return true
  }

  get nextFrame() { return this.deadline }
  get limited() { return this.deadline !== 0 }

  reset() {
    this.deadline = 0
    this.skipped = this.waited = false
    this.gpuMs = undefined
  }

  noteGpu(ms?: number) {
    if (ms !== undefined && this.deadline) this.gpuMs = ms
  }

  // Stats and motion still use real elapsed time. Auto quality uses
  // measured work when we deliberately skipped a refresh, including on
  // 75 Hz panels where three refresh periods take a full 40 ms.
  pressure(interval: number, cpuMs: number) {
    if (!this.deadline || interval <= 0 || interval > (this.waited ? 50 : period + 3)) return interval
    return Math.max(cpuMs, this.gpuMs ?? 26)
  }
}
