import type { DirectorLevel } from '../audio/sound-settings'
import type { RadioCueKind } from '../audio/ambient-synth'
import { batteryShare } from './battery'
import { placesPaid } from './points'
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

// Keep the last four seconds clear of routine chatter. A new team
// instruction or a warning can still pre-empt the result.
function approachingLine(race: Race) {
  const me = race.data.riders[race.data.userId]
  const line = race.data.lines[me.nextLine]
  return (line?.kind === 'sprint' || line?.kind === 'kom') && line.at - me.d <= me.v * 4
}

// The simulation broadcasts a line once the first few wheels cross. Our
// earpiece follows the player, who may still be climbing or may earn points
// outside that broadcast group. Use the same order and scale as results().
export function riderPoints(race: Race, before: number) {
  const { riders, userId, lines, tt } = race.data
  const rider = riders[userId]
  if (tt || !rider || rider.finished || !rider.nextLine) return null
  const i = rider.nextLine - 1
  const line = lines[i]
  if (line.kind !== 'sprint' && line.kind !== 'kom') return null
  if (rider.d < line.at || before <= race.course.length - line.at) return null
  const position = line.crossed.findIndex(c => c.id === userId)
  if (position === -1) return null
  const paid = placesPaid(line.kind, race.course.lines[i]?.category)
  const count = position < paid ? position + 1 : Math.min(paid, 3)
  return radioFor(race, {
    type: 'line', t: line.crossed[position].t, line: line.id, kind: line.kind,
    top: line.crossed.slice(0, count).map(c => c.id),
  })
}

// The recorded instruction is to take a wheel and prepare to sprint.
// Only offer it to a contender who can actually get onto that wheel.
function sprintWheel(race: Race) {
  const { riders, userId, director: ds } = race.data
  const me = riders[userId]
  if (me.bat.blown || me.v < 4 || batteryShare(me.bat) < .3) return
  if (ds && ds.home.leader !== userId && ds.role !== 'free' && ds.role !== 'breakaway') return
  const line = race.data.lines[me.nextLine]
  if (line?.kind !== 'sprint' && line?.kind !== 'finish') return
  const finish = line.kind === 'finish'
  // On the run-in the existing 180 m launch call needs a clear channel.
  // Time the lead-out from that point, and skip steep uphill finishes.
  const gap = line.at - me.d - (finish ? 180 : 0)
  if (gap < Math.max(90, me.v * 10) || gap > Math.min(350, me.v * 27)) return
  if (finish && (me.v < 8 || gradeAhead(race.course, me.d, gap + 180) > .035)) return
  const paid = placesPaid(line.kind)
  let ahead = 0, nearest = Infinity, wheel = -1
  for (const other of riders) {
    const distance = other.d - me.d
    if (distance <= 0) continue
    if (++ahead >= paid) return
    if (other.group !== me.group || other.finished || other.bat.blown || distance < 1 || distance > 6 ||
        Math.abs(other.lat - me.lat) > 1 || other.v < me.v - 1 || other.v > me.v + 1.5 || distance >= nearest) continue
    nearest = distance
    wheel = other.id
  }
  if (wheel >= 0) return race.data.field.riders[wheel].name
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
  private briefed?: { call: Team['call']; leader: number }
  private last = -Infinity
  private lastKey?: Instruction['key']
  private launchUntil = 0
  private orderUntil = 0
  private nextReminder = 0
  private nextSprintCheck = 0
  private prepared = -1
  private reminded = new Set<Instruction['key']>()
  private topics = new Map<Instruction['key'], number>()

  private send(t: number, call: Instruction) {
    this.last = t
    this.lastKey = call.key
    this.topics.set(call.key, t)
    return call
  }

  order(race: Race, level: DirectorLevel, automatic = false) {
    const { director: ds, t } = race.data
    if (!ds || ds.serial === this.serial) return
    this.serial = ds.serial
    if (level === 'off') return
    // A routine return to the same role can wait for the next order.
    // Always deliver a new assignment or a direct command response.
    if (ds.call === 'gc' || ds.call === ds.role) {
      if (automatic && this.briefed?.call === ds.call && this.briefed.leader === ds.home.leader && approachingLine(race)) return
      this.briefed = { call: ds.call, leader: ds.home.leader }
    }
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
      // A solo rider well clear, or one recovering after blowing up,
      // needs the distance cue without an instruction to sprint.
      const contest = cue !== 'flammeRouge' && !me.bat.blown && me.v >= 3 &&
        riders.some(r => r.id !== userId && !r.finished && r.d >= me.d - Math.max(20, me.v * 5) &&
          field.riders[r.id].team !== field.riders[userId].team)
      if (cue === 'launch') {
        if (!contest) return
        this.launchUntil = t + 2.8
      }
      return this.send(t, { kind: 'urgent', key: contest ? cue : 'flammeRouge', variant: 0 })
    }
    const order = this.order(race, level, true)
    if (order || t < this.orderUntil) return order

    const busy = ds && onDuty(ds)
    const frequent = level === 'frequent'
    const quiet = t - this.last >= (frequent ? 5 : 9)
    const updates = level !== 'essential' && quiet && left > 250 && !approachingLine(race)
    let best: Instruction | undefined
    let priority = 0
    const crossing = riderPoints(race, before)
    if (crossing && (crossing.you ? t - this.last >= 3 : updates)) {
      const { key, variant, params, you } = crossing
      best = { kind: you ? 'urgent' : 'info', key, variant, params }
      priority = you ? 4 : 3
    }
    for (const event of events) {
      // The race leader's kilometre banner and finish can be well ahead of us.
      if (event.type === 'flammeRouge' || event.type === 'finish' || event.type === 'line') continue
      // The simulation still regroups staggered starters for the timing
      // display. Separating from them at the ramp isn't getting dropped.
      if (tt && event.type !== 'ttSplit' && event.type !== 'ttCatch'
        && !(event.type === 'blown' && event.rider === userId)) continue
      if (event.type === 'attack') {
        if (!updates || busy || me.bat.blown || event.group !== me.group || field.riders[event.rider].team === field.riders[userId].team) continue
        const plan = readMove(race, frequent)
        if (plan === 'cover' || plan === 'shelter' || plan === 'helper') continue
      }
      const line = radioFor(race, event)
      if (!line) continue
      const { key, you, variant, params } = line
      const warning = key === 'blownYou' || key === 'droppedYou' || key === 'ttCaught'
      const rank = warning ? 5 : you ? 4 : key === 'attack' ? 2 : 1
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
      const wait = warning || tt ? 12 : frequent ? 24 : 42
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

    if (this.prepared !== me.nextLine && t >= this.nextSprintCheck && t - (this.topics.get('teamtrain') ?? -Infinity) > 45) {
      this.nextSprintCheck = t + .5
      const name = sprintWheel(race)
      if (name) {
        this.prepared = me.nextLine
        return this.send(t, { kind: 'info', key: 'teamtrain', variant: 0, params: { name } })
      }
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
