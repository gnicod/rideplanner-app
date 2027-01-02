import { batteryShare } from './battery'
import { gradeAhead } from './course'
import type { Race, RaceEvent, RiderState } from './race'

import type { Command } from './team-commands'

type Role = 'captain' | 'sprinter' | 'helper' | 'lieutenant' | 'free' | 'breakaway'
type Call = Role | 'wait' | 'wheel' | 'pull' | 'ease' | 'cover' | 'sit' | 'sent' | 'decline' | 'train' | 'tempo' | 'recover' | 'gc'
export interface Hierarchy { trust: number; captain?: string }
interface Plan {
  team: number
  ids: number[]
  leader: number
  gc: boolean
  changeAt: number
  struggling: number
  attackAt: number
  satellite?: number
  paceUntil: number
  lastPull?: number
  chase?: boolean
  sprint?: boolean
}
export interface Director {
  plans: Plan[]
  home: Plan
  role: Role
  call: Call
  name: string
  radioAt: number
  serial: number
  wheel?: number
  trust: number
  pull: number
  shelter: number
  covered: number
  lastCover: number
  breakSeconds: number
  workUntil: number
  restUntil: number
  commandAt: number
}

function announce(race: Race, call: Call, id: number, urgent = false) {
  const { director: ds, t, field } = race.data
  if (!ds || (!urgent && (ds.radioAt > t || (ds.call === call && ds.name === field.riders[id].name)))) return
  ds.call = call
  ds.name = field.riders[id].name
  ds.radioAt = t + 20
  ds.serial++
}

function appoint(race: Race, plan: Plan, id: number) {
  const { field, director: ds, userId, t } = race.data
  const team = field.teams.find(x => x.id === plan.team)!
  const old = field.riders[team.leaderId]
  for (const mate of plan.ids) {
    const r = race.data.riders[mate]
    if (r.intent === 'escort' && r.target !== id) r.intent = 'sit'
  }
  if (old) old.role = 'domestique'
  team.leaderId = plan.leader = id
  field.riders[id].role = 'leader'
  plan.changeAt = t + 90
  plan.struggling = 0
  if (ds && plan.team === ds.home.team) {
    ds.wheel = undefined
    ds.workUntil = 0
    ds.restUntil = t + 20
    plan.paceUntil = 0
    plan.sprint = false
    ds.role = id === userId ? race.day === 'flat' ? 'sprinter' : 'captain'
      : race.day === 'summit' ? 'lieutenant' : 'helper'
    announce(race, ds.role, id, true)
  }
}

export function brief(race: Race) {
  const { data, day } = race
  const { userId, field, config } = data
  if (data.tt || userId < 0) return
  const homeTeam = field.riders[userId].team
  const members = (team: number) => field.riders.filter(p => p.team === team).map(p => p.id)
  if (members(homeTeam).length < 2) return
  const trust = config.hierarchy?.trust ?? 50
  const plans: Plan[] = []
  for (const team of field.teams) {
    const ids = members(team.id)
    if (ids.length < 2) continue
    const st = config.standing
    const gap = (id: number) => st?.gcGapS[id] ?? Infinity
    const best = ids.reduce((a,b) => gap(a) <= gap(b) ? a : b)
    const gc = !!st && (ids.includes(st.yellow) || (gap(best) <= 45 && day !== 'flat'))
    const score = (id: number) => {
      const p = field.riders[id]
      const strength = day === 'flat' ? p.sprintW : day === 'summit' ? p.ftpWkg : p.cp / Math.sqrt(p.weightKg)
      const seniority = p.isUser ? (trust - 50) / 250 : 0
      const incumbent = (p.isUser || p.rosterId) && (p.isUser ? 'user' : p.rosterId) === config.hierarchy?.captain ? .04 : 0
      return strength * (1 + p.form + seniority + incumbent)
    }
    const leader = gc ? ids.includes(st!.yellow) ? st!.yellow : best
      : ids.reduce((a,b) => score(a) >= score(b) ? a : b)
    const plan: Plan = { team: team.id, ids, leader, gc, changeAt: 0, struggling: 0,
      attackAt: 75 + (team.id * 53 + Math.abs(data.seed)) % 240, paceUntil: 0 }
    plans.push(plan)
    appoint(race, plan, leader)
  }
  const home = plans.find(p => p.team === homeTeam)!
  data.director = { plans, home, trust, role: 'helper', call: 'helper', name: '', serial: 0,
    radioAt: 0, pull: 0, shelter: 0, covered: 0, lastCover: -100, breakSeconds: 0,
    workUntil: 0, restUntil: 0, commandAt: 0 }
  appoint(race, home, home.leader)
  const ds = data.director
  if (home.gc) announce(race, 'gc', home.leader, true)
  else if (home.leader !== userId && day === 'hilly') {
    ds.role = config.tour && !config.tour.wins ? 'breakaway' : 'free'
    announce(race, ds.role, home.leader, true)
  }
}

function helpers(race: Race, plan: Plan) {
  const { riders, userId, t } = race.data
  const leader = riders[plan.leader]
  const g = race.groupById.get(leader.group)
  return plan.ids.map(id => riders[id]).filter(r => r.id !== userId && r.id !== leader.id &&
    !r.finished && r.group === leader.group && !r.bat.blown && batteryShare(r.bat) > .4 &&
    r.id !== g?.pullerId && (r.intent === 'sit' || r.intent === 'moveUp') && (r.escortUntil ?? 0) <= t)
    .sort((a,b) => batteryShare(b.bat) - batteryShare(a.bat))
}

function assign(race: Race, r: RiderState, intent: 'escort' | 'follow' | 'attack', target: number, duration: number) {
  const t = race.data.t
  Object.assign(r, { intent, target, intentT: t, intentEnd: t + duration })
  if (intent === 'escort') r.escortUntil = t + duration + 45
}

function launch(race: Race, plan: Plan, r: RiderState, events: RaceEvent[]) {
  const { t } = race.data
  const group = race.groupById.get(r.group)!
  assign(race, r, 'attack', -1, 18)
  r.attackW = r.bat.cp * 1.48
  r.cooldownUntil = t + 150
  group.lastAttackT = t
  group.lastAttackerId = r.id
  race.data.attacks++
  plan.satellite = r.id
  plan.attackAt = t + 145
  events.push({ type: 'attack', rider: r.id, t, group: r.group })
}

function ahead(race: Race, plan: Plan) {
  const { riders } = race.data
  const lead = riders[plan.leader]
  return plan.ids.some(id => !riders[id].finished && riders[id].group !== lead.group && riders[id].d > lead.d)
}

export function requestOrder(race: Race, cmd: Command, events: RaceEvent[] = []) {
  const { director: ds, userId, riders, t } = race.data
  if (!ds || riders[userId].finished) return false
  const p = ds.home
  const u = riders[userId]
  const leader = riders[p.leader]
  const crew = helpers(race, p)
  const toGo = race.course.length - u.d
  const refuse = () => { announce(race, 'decline', p.leader, true); return false }
  if (t < ds.commandAt || toGo < 350) return refuse()
  const replacement = p.ids.map(id => riders[id]).filter(r => r.id !== userId && !r.finished && !r.bat.blown && r.d >= u.d - 35)
    .sort((a,b) => b.d - a.d + 50 * (batteryShare(b.bat) - batteryShare(a.bat)))[0]
  if (cmd === 'weak' || cmd === 'work') {
    if (leader === u) {
      if (!replacement || p.gc) return refuse()
      appoint(race, p, replacement.id)
    }
    ds.role = 'helper'
    ds.restUntil = cmd === 'weak' ? t + 35 : 0
    const captain = riders[p.leader]
    const call = cmd === 'weak' || u.bat.blown ? 'recover'
      : captain.group !== u.group ? u.d > captain.d ? 'free' : 'recover'
      : ahead(race,p) ? 'sit' : 'pull'
    ds.workUntil = call === 'pull' ? t + 45 : 0
    announce(race, call, p.leader, true)
  } else if (cmd === 'strong') {
    if (p.gc || u.bat.blown || batteryShare(u.bat) < .55 || u.d < leader.d - 25) return refuse()
    if (u.d > leader.d + 35 || batteryShare(u.bat) > batteryShare(leader.bat) + .2) appoint(race, p, userId)
    else { ds.workUntil = 0; ds.role = 'free'; announce(race, 'free', p.leader, true) }
  } else {
    if (leader !== u || !crew.length || ahead(race,p)) return refuse()
    const mate = crew[0]
    if (cmd === 'protect') {
      if (toGo <= 800) return refuse()
      if (p.ids.some(id => riders[id].intent === 'escort')) return refuse()
      assign(race, mate, 'escort', userId, 55)
      announce(race, 'wheel', mate.id, true)
    } else if (cmd === 'send') {
      const attacker = crew.find(r => t >= r.cooldownUntil)
      if (!attacker || crew.length < 2 || toGo < 1500 || p.gc) return refuse()
      launch(race, p, attacker, events)
      announce(race, 'sent', attacker.id, true)
    } else if (cmd === 'sprint') {
      if (race.groupById.get(u.group)?.mode === 'gruppetto' || toGo > 4000 || (race.groupById.get(u.group)?.members.length ?? 0) < 8) return refuse()
      p.paceUntil = 0
      p.sprint = true
      announce(race, 'train', mate.id, true)
    } else {
      if (cmd === 'chase' && race.data.groups[0].id === u.group) return refuse()
      p.chase = cmd === 'chase'
      p.lastPull = undefined
      p.paceUntil = t + (cmd === 'chase' ? 65 : 35)
      announce(race, 'tempo', mate.id, true)
    }
  }
  ds.commandAt = t + 10
  return true
}

/** Once a second. Only the rider's actual position and draft earn credit. */
// A new split can invalidate a pull before the next routine radio
// slot. Cancel the captain's draft assignment and correct the order
// once. Allow time to sit back in if the groups immediately rejoin.
function releaseTurn(race: Race, ds: Director, call: 'sit' | 'recover' | 'free') {
  const pulling = ds.workUntil > 0 || ds.call === 'pull'
  if (pulling) {
    ds.workUntil = 0
    ds.restUntil = Math.max(ds.restUntil, race.data.t + 20)
  }
  announce(race, call, ds.home.leader, pulling)
}

function support(race: Race, ds: Director) {
  const { riders, userId, t, groups, field } = race.data
  const p = ds.home
  const u = riders[userId]
  const l = riders[p.leader]
  if (u.finished) return
  const g = race.groupById.get(u.group)
  if (!g) return
  const bunch = groups.reduce((a,b) => a.members.length >= b.members.length ? a : b)
  if (g !== bunch && g === groups[0] && bunch.members.length >= 4) ds.breakSeconds++
  const helper = p.ids.map(id => riders[id]).find(r => !r.finished && r.target === userId && r.intent === 'escort')
  const train = p.ids.map(id => riders[id]).filter(r => !r.finished && r.group === u.group && ['leadout','train'].includes(r.intent))
  const wheel = helper ?? train.find(r => !train.some(other => other.intent === 'train' && other.target === r.id))
  ds.wheel = l === u ? wheel?.id : undefined
  if (l === u) {
    if (wheel) announce(race, helper ? helper.group === u.group ? 'wheel' : 'wait' : 'train', wheel.id)
    else if (ahead(race,p) && g === bunch) announce(race, 'sit', l.id)
    else if (p.lastPull === g.pullerId && p.paceUntil > t) announce(race, 'tempo', g.pullerId)
    return
  }
  if (l.finished || race.course.length - u.d <= 350) {
    ds.workUntil = 0
    if (ds.call === 'pull' || ds.call === 'recover') announce(race,'free',l.id,true)
    return
  }
  if (l.group !== u.group && u.d > l.d && !u.bat.blown) {
    releaseTurn(race, ds, 'free')
    return
  }
  if (l.group !== u.group || u.bat.blown) {
    releaseTurn(race, ds, 'recover')
    return
  }
  if (l.draftSource === userId && l.draft < .85) ds.shelter++
  if (g.members.length > 1 && g.members[0] === userId && u.power > u.bat.cp * .65 && !ahead(race,p)) ds.pull++
  const attacker = riders[g.lastAttackerId]
  if (attacker && g.lastAttackT > ds.lastCover && t - g.lastAttackT < 15 && field.riders[attacker.id].team !== p.team &&
      u.d > l.d && Math.abs(u.d - attacker.d) < 6 && u.power > u.bat.cp) {
    ds.lastCover = g.lastAttackT
    ds.covered++
  }
  if (ahead(race,p)) { releaseTurn(race, ds, 'sit'); return }
  if (ds.restUntil > t || ds.role === 'free' || ds.role === 'breakaway') return
  if (ds.workUntil && t >= ds.workUntil) {
    ds.workUntil = 0
    ds.restUntil = t + 65
    announce(race, 'ease', l.id, true)
  } else if (ds.workUntil > t) {
    if (u.d > l.d && u.d - l.d < 15 && u.v >= l.v - 1 && !l.bat.blown && ['sit','moveUp'].includes(l.intent))
      assign(race, l, 'follow', userId, 6)
  } else if (t > 35 && batteryShare(u.bat) > .35 && (g !== groups[0] || g.echelon || gradeAhead(race.course,u.d,400) > .03 || race.course.length - u.d < 3000)) {
    ds.workUntil = t + 40
    announce(race, 'pull', l.id, true)
  }
}

export function direct(race: Race, events: RaceEvent[]) {
  const { director: ds, riders, field, t, userId, groups } = race.data
  if (!ds || !groups.length) return
  for (const p of ds.plans) {
    let l = riders[p.leader]
    if (l.finished) continue
    const home = p.team === ds.home.team
    const left = race.course.length - l.d
    const next = p.ids.map(id => riders[id]).filter(r => !r.finished && !r.bat.blown && r.id !== l.id && batteryShare(r.bat) > .35)
      .sort((a,b) => b.d - a.d + 30 * (batteryShare(b.bat) - batteryShare(a.bat)))[0]
    const weak = next && (next.id !== p.satellite && next.d > l.d + 70 && next.group !== l.group || next.d >= l.d - 15 && (l.bat.blown || batteryShare(l.bat) < .18))
    p.struggling = weak ? p.struggling + 1 : 0
    if (next && !p.gc && t >= p.changeAt && p.struggling >= 25 && left > 500) {
      appoint(race,p,next.id)
      l = next
    }
    const g = race.groupById.get(l.group)
    if (!g || left < 500) continue
    const sat = p.satellite === undefined ? undefined : riders[p.satellite]
    if (sat && (sat.finished || sat === l || (sat.intent !== 'attack' && sat.group === l.group && sat.d <= l.d + 12))) p.satellite = undefined
    if (sat && sat !== l && !sat.finished && sat.d > l.d + 12 && sat.d < l.d + 130 &&
        (l.intent === 'attack' || l.surgeS >= 3 || l.bat.blown || gradeAhead(race.course,l.d,300) > .045) && sat.intent !== 'escort' && batteryShare(sat.bat) > .3) {
      assign(race,sat,'escort',l.id,55)
      p.satellite = undefined
    }
    if (ahead(race,p)) {
      p.paceUntil = 0
      continue
    }
    if (p.chase && g === groups[0]) p.paceUntil = 0
    if (p.paceUntil > t && p.lastPull !== undefined && riders[p.lastPull].group !== l.group) p.paceUntil = 0
    const crew = helpers(race,p)
    const mate = crew[0]
    const threat = riders[g.lastAttackerId]
    // Chase a dangerous split with short turns. Don't send the last helper
    // unless defending GC or running out of road. Leave room for rival teams.
    if (mate && g.mode === 'peloton' && g !== groups[0] && left > 800 && p.paceUntil + 45 < t &&
        (p.gc || left < 5000 || crew.length > 1) &&
        (p.gc || race.day === 'flat' || groups[0].members.some(id => field.riders[id].role === 'leader')) &&
        !ds.plans.some(other => other.paceUntil > t && riders[other.leader].group === l.group)) {
      p.chase = true
      p.lastPull = undefined
      p.paceUntil = t + 35
    }
    if (p.paceUntil <= t && mate && threat && !threat.finished && t - g.lastAttackT <= 2 && field.riders[threat.id].team !== p.team &&
        !p.ids.some(id => riders[id].intent === 'follow' && riders[id].target === threat.id) &&
        (field.riders[threat.id].role === 'leader' || field.riders[threat.id].rival)) {
      assign(race,mate,'follow',threat.id,28)
      if (home) announce(race,'cover',mate.id)
    } else if (p.paceUntil <= t && mate && crew.length >= 2 && !p.gc && left > 2500 && t >= p.attackAt && t >= mate.cooldownUntil &&
        g === groups[0] && t - g.lastAttackT > 25 && race.day !== 'flat') {
      launch(race,p,mate,events)
      if (home) announce(race,'sent',mate.id)
    } else if (p.paceUntil <= t && mate && left > 1000 && t > 15 && !p.ids.some(id => riders[id].intent === 'escort') &&
        (g.echelon || l.bat.blown || gradeAhead(race.course,l.d,400) > .035 || (home && l.id === userId && t < 30))) {
      assign(race,mate,'escort',l.id,50)
    }
    if (p.paceUntil > t && (left > 3000 || !p.sprint)) {
      const old = riders[g.pullerId]
      if (mate && (!old || (old.id !== userId && (old.id !== p.lastPull || old.intent !== 'pull' || t >= g.pullUntil)))) {
        if (old?.intent === 'pull') old.intent = 'swing'
        g.pullerId = mate.id
        g.pullUntil = t + 20
        mate.intent = 'pull'
        mate.intentT = t
        p.lastPull = mate.id
      }
      if (g.pullerId === p.lastPull) g.pace = Math.max(g.pace,1.08)
    }
  }
  support(race,ds)
  if (t >= ds.radioAt && ((['sit','sent'].includes(ds.call) && !ahead(race,ds.home)) || ds.call === 'decline' || ds.call === 'cover' ||
      (ds.call === 'tempo' && ds.home.paceUntil <= t) ||
      (['train','wheel','wait'].includes(ds.call) && ds.wheel === undefined) ||
      (ds.call === 'ease' && ds.restUntil <= t) ||
      (ds.call === 'recover' && ds.restUntil <= t && riders[userId].group === riders[ds.home.leader].group && !riders[userId].bat.blown))) {
    announce(race,ds.home.gc ? 'gc' : ds.role,ds.home.leader)
  }
}

export function teamView(race: Race) {
  const { director: ds, userId, config } = race.data
  if (!ds) return
  return {
    serial: ds.serial, call: ds.call, name: ds.name, captain: ds.home.leader === userId,
    gc: ds.home.gc, tour: config.tour,
  }
}

export function debrief(race: Race, order: number[]) {
  const { director: ds, field, userId, config } = race.data
  if (!ds) return
  const best = order.find(id => ds.home.ids.includes(id))
  if (best === undefined) return
  const position = order.indexOf(best) + 1
  const work = Math.min(1, (ds.pull + ds.shelter + 30 * ds.covered + ds.breakSeconds / 2) /
    Math.min(120, Math.max(15, race.course.length / 120)))
  const placing = order.indexOf(userId)
  const personal = placing < 0 ? 0 : Math.max(0, 1 - placing / (field.riders.length / 2))
  const rating = Math.round(2 + 7 * Math.max(work, personal) + (position === 1 ? 1 : 0))
  const trust = Math.min(100, Math.max(0, ds.trust + rating - 5))
  const selection = position <= 3 ? best : ds.home.leader
  const captain = selection === userId ? 'user' : field.riders[selection].rosterId
  return { rating, position, name: field.riders[best].name, pull: ds.pull, shelter: ds.shelter,
    covered: ds.covered, breakSeconds: ds.breakSeconds, previous: ds.trust, hierarchy: { trust, captain },
    wins: config.tour ? config.tour.wins + Number(position === 1) : undefined }
}
