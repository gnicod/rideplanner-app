import type { RideSample } from './recorder'

export const EFFORTS = [1, 5, 60, 300, 1200, 3600]

// Both Progress and the ride HUD consume the same append-only 1 Hz samples.
// Keep only sums and offsets here. The recorder already owns the samples.
export class PowerWindows {
  private cursor = 0
  private count = 0
  private sums = EFFORTS.map(() => 0)
  private peaks = EFFORTS.map(() => 0)

  /** Unrounded mean for calculations that round only their final result. */
  peakWatts(seconds: number) {
    return this.peaks[EFFORTS.indexOf(seconds)] ?? 0
  }

  update(samples: readonly Pick<RideSample, 'ts' | 'w'>[]) {
    for (; this.cursor < samples.length; this.cursor++) {
      const i = this.cursor
      const { ts, w } = samples[i]
      const delta = i ? ts - samples[i - 1].ts : 1000
      if (w == null || !Number.isFinite(w) || delta > 1500 || delta < 500) {
        this.count = 0
        this.sums.fill(0)
      }
      if (w == null || !Number.isFinite(w)) continue
      this.count++
      for (let j = 0; j < EFFORTS.length; j++) {
        const seconds = EFFORTS[j]
        this.sums[j] += w
        if (this.count > seconds) this.sums[j] -= samples[i - seconds].w!
        if (this.count >= seconds) this.peaks[j] = Math.max(this.peaks[j], this.sums[j] / seconds)
      }
    }
    return this.peaks.map(w => w ? Math.round(w) : null)
  }
}

export function bestPower(samples: readonly RideSample[]) {
  return new PowerWindows().update(samples)
}
