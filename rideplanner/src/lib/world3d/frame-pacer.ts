// Use the display clock only for scheduling. Keep simulation time on performance.now().
const period = 1000 / 30
export class RaceFramePacer {
  private next = 0

  due(stamp: number) {
    // Allow a millisecond of jitter at the boundary on 60/120 Hz displays.
    if (stamp + 1 < this.next) return false
    // Keep fractional time across refreshes, but discard debt after a stall.
    if (!this.next || stamp - this.next >= period) this.next = stamp
    this.next += period
    return true
  }
}
