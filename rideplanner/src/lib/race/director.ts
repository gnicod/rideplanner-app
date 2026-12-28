import { batteryShare } from './battery'
import type { Race } from './race'

export type Advice = 'clear' | 'cover' | 'split' | 'helper' | 'shelter'

/** One pass over the field at the director's decision rate, independent of frame rate. */
export function readMove(race: Race): Advice | undefined {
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
  if (front < 0 && behind >= 9 && behind < 90) return 'clear'
  if (remaining <= 250) return
  if (helper) return 'helper'
  if (ally >= 20 && front - ally < 8 && remaining > 1000) return 'cover'
  if (remaining > 800 && nearest < 12 && me.power > me.bat.cp * .85 && batteryShare(me.bat) < .22) return 'shelter'
  if (opening && nearest >= 5 && nearest <= 15 && !me.bat.blown) return 'split'
}

/** Require a sustained move, and remember calls separately to avoid nagging. */
export class Director {
  private next = 0
  private pending?: Advice
  private last = new Map<Advice, number>()

  update(race: Race, quiet: boolean) {
    const t = race.data.t
    if (t < this.next) return
    this.next = t + .5
    const move = readMove(race)
    const stable = move === this.pending
    this.pending = move
    if (!quiet || !stable || !move || t - (this.last.get(move) ?? -Infinity) < 45) return
    this.next = t + 9
    this.last.set(move, t)
    return move
  }
}
