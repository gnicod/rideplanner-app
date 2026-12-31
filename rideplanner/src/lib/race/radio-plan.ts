import type { DirectorLevel } from '../audio/sound-settings'
import type { RadioCueKind } from '../audio/ambient-synth'
import { gradeAhead } from './course'
import { Director, readMove, type Advice } from './director'
import { finaleCall } from './finale-call'
import type { Race, RaceEvent } from './race'
import { radioFor, type RadioKey } from './race-view'
import type { Director as Team } from './team-director'

export interface Instruction {
  kind: RadioCueKind
  key: RadioKey | `team${Team['call']}` | Advice | 'fight' | 'launch'
  variant: number
  params?: Record<string, string | number>
}

// A rival jumping should not sound like an invitation to chase a teammate
// or leave a captain unprotected during an assigned turn.
function onDuty(team: Team) {
  switch (team.call) {
    case 'pull': case 'ease': case 'recover': case 'wait': case 'cover':
    case 'sit': case 'sent': case 'tempo': case 'train': case 'wheel': return true
    default: return false
  }
}

// A reminder only makes sense if the assignment is still current, and
// the road or the position of the protected rider calls for it now.
function reminder(race: Race, team: Team) {
  const { riders, userId } = race.data
  const rider = riders[userId]
  const leader = riders[team.home.leader]
  const left = race.course.length - rider.d
  if (rider.v < 3 || rider.bat.blown || leader.finished || leader.group !== rider.group || left < 1100) return
  if ((team.call === 'sprinter' || team.call === 'gc' && team.role === 'sprinter') && left < 2400) return 'teamsprinter'
  if (team.call === 'helper' && leader.draft > .9 && Math.abs(leader.d - rider.d) < 15) return 'teamhelper'
  if (gradeAhead(race.course, rider.d, 230) < .035) return
  if (team.call === 'gc' && leader !== rider) return 'teamgc'
  if (team.call === 'lieutenant') return 'teamlieutenant'
  if (team.call === 'captain' || team.call === 'gc' && leader === rider) return 'teamcaptain'
}

/** One channel per race, timed in simulation seconds. No queue of stale
 * moves after a pause and no changes to the AI or the saved race. */
export class RadioPlan {
  private adviser = new Director()
  private serial = 0
  private last = -Infinity
  private lastKey?: Instruction['key']
  private launchUntil = 0
  private orderUntil = 0
  private nextReminder = 0
  private reminded = new Set<Instruction['key']>()
  private topics = new Map<Instruction['key'], number>()

  private send(t: number, call: Instruction) {
    this.last = t
    this.lastKey = call.key
    this.topics.set(call.key, t)
    return call
  }

  order(race: Race, level: DirectorLevel) {
    const { director: ds, t } = race.data
    if (!ds || ds.serial === this.serial) return
    this.serial = ds.serial
    if (level === 'off') return
    this.orderUntil = t + 4
    return this.send(t, { kind: 'urgent', key: `team${ds.call}`, variant: 0, params: { name: ds.name } })
  }

  update(race: Race, events: readonly RaceEvent[], before: number, level: DirectorLevel): Instruction | undefined {
    const { t, riders, field, userId, director: ds, tt } = race.data
    const me = riders[userId]
    if (level === 'off' || me.finished || t < this.launchUntil) {
      this.serial = ds?.serial ?? 0
      return
    }
    const left = race.course.length - me.d
    const cue = finaleCall(before, left, me.d, riders, !!tt)
    if (cue) {
      if (cue === 'launch') this.launchUntil = t + 2.8
      return this.send(t, { kind: 'urgent', key: cue, variant: 0 })
    }
    const order = this.order(race, level)
    if (order || t < this.orderUntil) return order

    const busy = ds && onDuty(ds)
    const frequent = level === 'frequent'
    const quiet = t - this.last >= (frequent ? 5 : 9)
    const updates = level !== 'essential' && quiet && left > 250
    let best: Instruction | undefined
    let priority = 0
    for (const event of events) {
      // The race leader's kilometre banner and finish can be well ahead of us.
      if (event.type === 'flammeRouge' || event.type === 'finish') continue
      // The simulation still regroups staggered starters for the timing
      // display. Separating from them at the ramp isn't getting dropped.
      if (tt && event.type !== 'ttSplit' && event.type !== 'ttCatch'
        && !(event.type === 'blown' && event.rider === userId)) continue
      if (event.type === 'attack') {
        if (!updates || busy || event.group !== me.group || field.riders[event.rider].team === field.riders[userId].team) continue
        const plan = readMove(race, frequent)
        if (plan === 'cover' || plan === 'shelter' || plan === 'helper') continue
      }
      const line = radioFor(race, event)
      if (!line) continue
      const { key, you, variant, params } = line
      const warning = key === 'blownYou' || key === 'droppedYou' || key === 'ttCaught'
      const points = event.type === 'line'
      const rank = warning ? 5 : you ? 4 : points ? 3 : key === 'attack' ? 2 : 1
      if (rank <= priority || (!you && !updates)) continue
      if (key === 'mark' && !updates) continue
      // Only a teammate or a marked rival leaving the group warrants
      // a regular update. Keep the rest of the bunch on Frequent.
      if (!frequent && !you) {
        const relevant = (id: number) => field.riders[id].team === field.riders[userId].team || field.riders[id].rival
        if (event.type === 'dropped' && !relevant(event.rider)) continue
        if (event.type === 'caught' && !event.riders.some(relevant)) continue
        if (event.type === 'blown' && !relevant(event.rider)) continue
      }
      if (!warning && you && t - this.last < 3) continue
      const wait = warning || points || tt ? 12 : frequent ? 24 : 42
      if (t - (this.topics.get(key) ?? -Infinity) < wait) continue
      priority = rank
      best = { kind: warning ? 'warn' : you ? 'urgent' : 'info', key, variant, params }
    }
    if (best) return this.send(t, best)
    if (!updates || tt || busy) return
    const advice = this.adviser.update(race, true, frequent)
    if (advice && (advice !== this.lastKey || (advice !== 'clear' && advice !== 'cover'))) {
      return this.send(t, { kind: 'info', key: advice, variant: 0 })
    }

    if (frequent && ds && t >= this.nextReminder && t - this.last >= 28) {
      this.nextReminder = t + 2
      const key = reminder(race, ds)
      if (key && !this.reminded.has(key) && t - (this.topics.get(key) ?? 0) > 75) {
        this.reminded.add(key)
        return this.send(t, { kind: 'info', key, variant: 0, params: { name: ds.name } })
      }
    }
  }
}
