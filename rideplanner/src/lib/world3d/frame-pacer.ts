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

// Set the next deadline before drawing. The fractional third of a millisecond
// carries over. Do not follow a slow frame with a burst of catch-up renders.
export class RideFramePacer {
  private deadline = 0
  private raf?: number
  private wake?: number
  private gpuMs?: number

  private readonly rate: () => RideFrameRate

  constructor(rate: () => RideFrameRate) {
    this.rate = rate
  }

  schedule(draw: (stamp?: number) => void, now: number, riding: boolean, stamp?: number) {
    this.wake = this.raf = undefined
    if (!riding || this.rate() !== '30') {
      this.reset()
      this.raf = requestAnimationFrame(draw)
      return
    }
    if (!this.deadline) {
      // Start close to the display clock on a 60 Hz panel. The first
      // callback can itself be late. Ignore timestamps from another clock.
      const lag = stamp === undefined ? 0 : now - stamp
      const refresh = period / 2
      const offset = lag >= 0 && lag < period ? lag - Math.round(lag / refresh) * refresh : 0
      this.deadline = now - offset
    } else if (now - this.deadline > 3) {
      this.deadline = now
    }
    this.deadline += period
    this.wake = window.setTimeout(draw, Math.round(this.deadline - now))
  }

  get limited() { return this.deadline !== 0 }

  reset() {
    this.deadline = 0
    this.gpuMs = undefined
  }

  // A 33 ms interval is expected when paced. Only the adaptive graphics
  // controllers use this estimate. Simulation, stats and audio keep real time.
  noteGpu(ms?: number) {
    if (ms !== undefined && this.deadline) this.gpuMs = ms
  }

  pressure(interval: number, cpuMs: number) {
    if (!this.deadline || interval <= 0 || interval > period + 3) return interval
    // Without a GPU query, keep the current quality on an on-time frame.
    return Math.max(cpuMs, this.gpuMs ?? 26)
  }

  cancel() {
    if (this.raf !== undefined) cancelAnimationFrame(this.raf)
    if (this.wake !== undefined) window.clearTimeout(this.wake)
    this.wake = this.raf = undefined
    this.reset()
  }
}
