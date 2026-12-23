import type { AmbientRider } from './ambient-riders'

/** In a paceline the two stations keep their safe longitudinal gap.
 * Exchange the riders occupying those stations over a six second pass.
 * The rider moving up takes the inside line and then eases back in. */
export class ClubPair {
  private wait = 8
  private phase = 0

  line(live: AmbientRider[], us: number, dt: number, halfAt?: (s: number) => number) {
    const [lead, wheel] = live
    if (!lead?.active || !wheel?.active || !wheel.partner || lead.dir < 0 || wheel.dir < 0) {
      this.phase = 0
      return live
    }
    const gap = lead.s - wheel.s
    if (gap < 4 || gap > 9) {
      this.phase = 0
      return live
    }
    if (!this.phase) {
      this.wait -= dt
      // Check the whole passing corridor before leaving the line, including
      // time to settle on the wheel. Hold single file near the player.
      if (this.wait > 0 || Math.abs(us - lead.s) < 60 || lead.v < 4 || (lead.rise ?? 0) > .05) return live
      if (halfAt) {
        for (let s = wheel.s; s <= lead.s + 100; s += 4) {
          if (halfAt(s) < 2.95) {
            this.wait = 3
            return live
          }
        }
      }
    }
    this.phase = Math.min(1, this.phase + dt / 6)
    if (this.phase >= 1) {
      this.wait = 23 + lead.kit * 1.7
      this.phase = 0
      const kit = lead.kit, crank = lead.crank
      lead.kit = wheel.kit
      lead.crank = wheel.crank
      wheel.kit = kit
      wheel.crank = crank
      return live
    }
    const slide = .5 - .5 * Math.cos(Math.PI * this.phase)
    const offset = Math.sin(Math.PI * this.phase)
    const out = live.slice()
    out[0] = { ...lead, s: lead.s - gap * slide, lane: lead.lane + .16 * offset }
    out[1] = { ...wheel, s: wheel.s + gap * slide, lane: wheel.lane - 1.25 * offset }
    return out
  }
}
