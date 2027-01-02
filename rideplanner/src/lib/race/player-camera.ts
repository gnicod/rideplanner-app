import type { Race, RaceEvent } from './race'

// A time trial can start with an empty field. Derive the shot from the
// rider and timing gates directly, independently of any rival positions.
export function timeTrialMoment(s: number, speed: number, finish: number, checks?: readonly { atM: number }[]) {
  if (s >= finish) return false
  if (finish - s <= Math.min(180, Math.max(50, speed * 10))) return true
  const approach = Math.min(120, Math.max(25, speed * 7))
  const clear = Math.min(60, Math.max(12, speed * 3))
  return checks?.some(gate => gate.atM - s <= approach && s - gate.atM <= clear) ?? false
}

// Run on the race clock so a pause neither consumes nor restarts a shot.
// Each race provider owns its window. A leader's line results and the
// broadcast card rotation are independent of the player's position.
export class PlayerCamera {
  private until = 0
  private approach = -1
  active = false

  update(race: Race, events: readonly RaceEvent[], beforeToGo: number) {
    const { data, course } = race
    const { userId, t } = data
    const rider = data.riders[userId]
    if (data.tt || !rider || rider.finished) {
      this.active = false
      return
    }

    for (const e of events) {
      if ((e.type === 'attack' || e.type === 'dropped' || e.type === 'blown') && e.rider === userId) {
        this.until = Math.max(this.until, t + 7)
      } else if ((e.type === 'split' || e.type === 'caught') && e.riders.includes(userId)) {
        this.until = Math.max(this.until, t + 5)
      }
    }

    // The points board can be final long before we crest. Stay on
    // the rider for the first four seconds beyond their own crossing.
    const crossed = data.lines[rider.nextLine - 1]
    if ((crossed?.kind === 'sprint' || crossed?.kind === 'kom') && course.length - crossed.at < beforeToGo) {
      this.until = Math.max(this.until, t + 4)
    }
    // A scenic cut can also be playing without the TV overlay. Get
    // back to our own wheel in time to ride the approach, even if the
    // points have gone. A steepening ramp must not cancel the shot.
    const next = data.lines[rider.nextLine]
    if (next?.kind === 'sprint' || next?.kind === 'kom') {
      const remaining = next.at - rider.d
      if (remaining >= 0 && remaining <= Math.min(160, Math.max(30, rider.v * 8))) {
        this.approach = rider.nextLine
      }
    }
    const finishM = Math.min(180, Math.max(50, rider.v * 10))
    this.active = t < this.until || this.approach === rider.nextLine || course.length - rider.d <= finishM
  }
}
