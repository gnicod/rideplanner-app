import type { IndoorSnapshot } from '../../lib/indoor/device-manager'

/** Only new packets from the selected devices count. A stale nonzero display
 * (or a heart-rate notification) must never launch a race. */
export class RaceStartGate {
  private since = 0
  private last = 0
  private readonly armedAt: number
  constructor(armedAt: number) { this.armedAt = armedAt }

  update(s: IndoorSnapshot) {
    const power = s.powerFrom && s[s.powerFrom]
    const cadence = s.cadenceFrom && s[s.cadenceFrom]
    const at = Math.max(
      power && (power.powerW ?? 0) >= 20 ? power.powerAt ?? 0 : 0,
      cadence && (cadence.cadenceRpm ?? 0) >= 30 ? cadence.cadenceAt ?? 0 : 0,
    )
    if (at <= this.armedAt) {
      this.last = this.since = 0
      return false
    }
    if (!this.last || at - this.last > 1600) this.since = at
    this.last = at
    return at - this.since >= 1000
  }
}

export type FinishPhase = 'coast' | 'place' | 'fade' | 'podium' | 'results'
export function nextFinish(phase: FinishPhase, medal: boolean, still: boolean): [FinishPhase, number] | null {
  switch (phase) {
    case 'coast': return ['place', still ? 0 : 4500]
    case 'place': return [still ? 'podium' : 'fade', 3200]
    case 'fade': return ['podium', 550]
    case 'podium': return ['results', medal && !still ? 6000 : 3000]
    case 'results': return null
  }
}
