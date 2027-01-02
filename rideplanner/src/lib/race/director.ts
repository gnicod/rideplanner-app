import { batteryShare } from './battery'
import { gradeAhead } from './course'
import { DRAFT_LATERAL_M } from './draft'
import type { Race } from './race'
import { leeShift, windCell } from './wind'

export type Advice = 'clear' | 'cover' | 'split' | 'helper' | 'shelter'

/** One pass over the field at the director's decision rate, independent of frame rate. */
export function readMove(race: Race, frequent = false, held?: Advice): Advice | undefined {
  const { riders, field, userId, tt, t } = race.data
  const me = riders[userId]
  if (tt || !me || me.finished || t < 12 || me.v < 3) return
  const remaining = race.course.length - me.d
  const team = field.riders[userId].team
  // The race computes the wake at our position and speed. Keep advice
  // on the sheltered side when the wind changes direction around a bend.
  const wind = race.wind
  const cell = wind ? windCell(wind, me.d) : 0
  const lee = wind ? leeShift(me.v, wind.head[cell], wind.cross[cell]) : 0
  let nearest = Infinity, behind = Infinity, front = -Infinity, ally = -Infinity
  let helper = false, opening = false, wheel = Infinity, attacking = -Infinity
  for (const other of riders) {
    if (other.id === userId) continue
    const gap = other.d - me.d
    front = Math.max(front, gap)
    if (gap <= 0) behind = Math.min(behind, -gap)
    if (other.finished) continue
    if (gap > 0 && gap < nearest) {
      nearest = gap
      // A teammate going clear is a move to protect. Never ask the
      // rider to close it before the cover instruction becomes eligible.
      opening = field.riders[other.id].team !== team && !other.bat.blown && other.v > me.v + .15
    }
    // A rider disappearing up the road or on the opposite side of the
    // bunch cannot offer shelter. Keep the nearest usable wheel separately.
    const lateral = Math.abs(other.lat + lee - me.lat)
    const reachable = gap >= 1 && gap < 12 && !other.bat.blown && other.group === me.group &&
      lateral < DRAFT_LATERAL_M && other.v >= me.v - 1 && other.v <= me.v + 1.5
    if (reachable && gap < wheel) wheel = gap
    if (field.riders[other.id].team !== team) continue
    if (other.bat.blown) continue
    ally = Math.max(ally, gap)
    if (other.intent === 'attack' && other.v > me.v + .5) attacking = Math.max(attacking, gap)
    if (reachable && gap >= 1.8 && gap <= 5 && lateral < 1 &&
        (other.intent === 'leadout' || other.intent === 'escort' && other.target === userId)) helper = true
  }
  // The wheel has to come back before another 'clear'. Power pulses
  // can move a gap over the initial threshold on every pedal surge.
  if (!me.bat.blown && front < 0 && (held === 'clear' ? behind >= 3 : behind >= 9 && behind < 90)) return 'clear'
  if (remaining <= 250) return
  if (helper) return 'helper'
  const protect = remaining > 1000 && attacking >= 12 && front - attacking < 4
  if (remaining > 1000) {
    // When a teammate is driving the move, don't send the rider after
    // the rival on their wheel. Frequent calls can protect the attack
    // before it settles into a break. Keep the usual hold on regrouping.
    if (frequent && protect) return 'cover'
    if (held === 'cover' ? ally >= 8 && front - ally < 16 : ally >= 20 && front - ally < 8) return 'cover'
  }
  if (remaining > 800 && !me.bat.blown && me.draft > .9 && wheel < 12 && me.power > me.bat.cp * .85) {
    const reserve = batteryShare(me.bat)
    if (reserve < .22) return 'shelter'
    // On Frequent, anticipate depletion during a sustained surge while
    // there is still a wheel nearby. A short power spike must not trigger it.
    if (frequent && wheel < 6 && me.power >= me.bat.cp &&
        (reserve < .45 || me.bat.wbal < (me.power - me.bat.cp) * 15)) return 'shelter'
    // Find shelter on the approach, before hitting the steeper slope.
    if (wheel < 8 && me.power > me.bat.cp * .9 && (me.power > me.bat.cp || reserve < .7) &&
        gradeAhead(race.course, me.d, 45) < .02 && gradeAhead(race.course, me.d, 220) > .035) return 'shelter'
  }
  if (opening && !protect && nearest <= 15 && !me.bat.blown) {
    if (nearest >= 5) return 'split'
    // On a steep ramp the same gap costs more time. Give Frequent riders
    // an earlier warning if the gap persists and they can still respond.
    if (frequent && nearest >= 3.5 && batteryShare(me.bat) >= .35 &&
        gradeAhead(race.course, me.d, 120) >= .05) return 'split'
  }
}

/** Require a sustained move, and remember calls separately to avoid nagging. */
export class Director {
  private next = 0
  private sampled = -Infinity
  private delivered?: Advice
  private changedAt = 0
  private pending?: Advice
  private last = new Map<Advice, number>()

  update(race: Race, quiet: boolean, frequent = false) {
    const t = race.data.t
    if (t < this.next) return
    this.next = t + .5
    const move = readMove(race, frequent, this.delivered)
    // A long spell on team duty or with the radio off invalidates
    // a previous sighting. Require the move to persist on return.
    const stable = move === this.pending && t - this.sampled <= 1.5
    // A long solo effort is one move, even if an intermediate sprint
    // interrupts the radio. Require a real change before repeating it.
    if (move === this.delivered) this.changedAt = t
    else if (t - this.changedAt >= 8) this.delivered = undefined
    this.sampled = t
    this.pending = move
    if (!quiet || !stable || !move || move === this.delivered || t - (this.last.get(move) ?? -Infinity) < (frequent ? 30 : 45)) return
    this.next = t + (frequent ? 5 : 9)
    this.delivered = move
    this.changedAt = t
    this.last.set(move, t)
    return move
  }
}
