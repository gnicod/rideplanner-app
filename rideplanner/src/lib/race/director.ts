import { batteryShare } from './battery'
import type { Race } from './race'

export type Advice = 'clear' | 'cover' | 'split' | 'helper' | 'shelter'

/** One pass over the field at the director's decision rate, independent of frame rate. */
export function readMove(race: Race, frequent = false, held?: Advice): Advice | undefined {
  const { riders, field, userId, tt, t } = race.data
  const me = riders[userId]
  if (tt || !me || me.finished || t < 12 || me.v < 3) return
  const remaining = race.course.length - me.d
  const team = field.riders[userId].team
  let nearest = Infinity, behind = Infinity, front = -Infinity, ally = -Infinity
  let helper = false, opening = false
  for (const other of riders) {
    if (other.id === userId) continue
    const gap = other.d - me.d
    front = Math.max(front, gap)
    if (gap <= 0) behind = Math.min(behind, -gap)
    if (other.finished) continue
    if (gap > 0 && gap < nearest) {
      nearest = gap
      opening = other.v > me.v + .15
    }
    if (field.riders[other.id].team !== team) continue
    ally = Math.max(ally, gap)
    if (gap >= 1.8 && gap <= 5 && Math.abs(other.lat - me.lat) < 1 &&
        (other.intent === 'leadout' || other.intent === 'escort' && other.target === userId)) helper = true
  }
  // The wheel has to come back before another 'clear'. Power pulses
  // can move a gap over the initial threshold on every pedal surge.
  if (front < 0 && (held === 'clear' ? behind >= 3 : behind >= 9 && behind < 90)) return 'clear'
  if (remaining <= 250) return
  if (helper) return 'helper'
  if (remaining > 1000 && (held === 'cover' ? ally >= 8 && front - ally < 16 : ally >= 20 && front - ally < 8)) return 'cover'
  // More proactive guidance when losing the draft at high effort.
  const exposed = me.draft > .9 && me.power >= me.bat.cp && nearest < 6
  if (remaining > 800 && nearest < 12 && me.power > me.bat.cp * .85 &&
      batteryShare(me.bat) < (frequent && exposed ? .45 : .22)) return 'shelter'
  if (opening && nearest >= 5 && nearest <= 15 && !me.bat.blown) return 'split'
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
