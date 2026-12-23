import type { Race, RaceResults } from './race'
import { gradeAt } from './course'

export type Objective = 'half' | 'bunch' | 'rival' | 'sprint' | 'climb' | 'break' | 'team'
export interface RaceEffort {
  seconds: number
  bunch: number
  climbS: number
  climbW: number
  lateS: number
  lateW: number
  sprintW: number
  breakM: number
  lastM: number
  helped: number[]
  summit?: boolean
}

export function newEffort(): RaceEffort {
  return { seconds: 0, bunch: 0, climbS: 0, climbW: 0, lateS: 0, lateW: 0, sprintW: 0, breakM: 0, lastM: 0, helped: [] }
}

/** Sample at decision ticks, before finished riders leave the road. */
export function trackEffort(race: Race, power: number) {
  const { data, course } = race
  const u = data.riders[data.userId]
  if (!u || u.finished || (data.tt && data.t < data.tt.startT[u.id])) return
  const e = (data.effort ??= newEffort())
  const grade = gradeAt(course, Math.max(0, u.d))
  e.seconds++
  if (grade > 0.035) {
    e.climbS++
    e.climbW += power
  }
  if (u.d > course.length * 0.75 && course.length - u.d > 300 && grade > -0.02) {
    e.lateS++
    e.lateW += power
  }
  if (course.length - u.d < 300) e.sprintW = Math.max(e.sprintW, power)
  if (data.tt) return
  const group = race.groupById.get(u.group)
  const main = data.groups.reduce((a, b) => a.members.length >= b.members.length ? a : b, data.groups[0])
  if (!group || !main) return
  const ahead = group !== main && u.d > data.riders[main.members[0]].d
  if (group === main || ahead) e.bunch++
  if (ahead && group === data.groups[0] && main.members.length >= 3) e.breakM += Math.max(0, u.d - e.lastM)
  e.lastM = Math.max(0, u.d)
  const team = data.field.riders[u.id].team
  for (const id of group.members) {
    const mate = data.riders[id]
    if (id !== u.id && data.field.riders[id].team === team && !e.helped.includes(id) &&
        u.d > mate.d && u.d - mate.d < 8 && Math.abs(u.lat - mate.lat) < 1 && mate.draft < 0.85) e.helped.push(id)
  }
  const climb = course.climbs.find(c => c.category)
  if (climb && e.summit === undefined && u.d >= climb.end - 10) e.summit = group === main || ahead
}

export interface Goal {
  key: Objective
  name?: string
  km?: string
  done: boolean
}

/** Show one standings goal and a course-specific challenge. */
export function raceGoals(race: Race, result?: RaceResults): Goal[] {
  const { data, course } = race
  const id = data.userId
  if (id < 0) return []
  const e = data.effort
  const me = result?.rows.find(r => r.id === id)
  const rival = data.field.riders.find(p => p.rival)
  const other = result?.rows.find(r => r.id === rival?.id)
  const half: Goal = { key: 'half', done: !!me?.finished && me.position <= Math.ceil(data.riders.length / 2) }
  const duel: Goal = { key: 'rival', name: rival?.name, done: !!me?.finished && !!other && me.position < other.position }
  if (data.tt) return rival ? [half, duel] : [half]
  const choices: Goal[] = []
  if (data.lines.some(l => l.kind === 'sprint')) {
    choices.push({ key: 'sprint', done: data.lines.some(l => l.kind === 'sprint' && l.crossed.length > 0 && l.crossed.reduce((a, b) => a.t <= b.t ? a : b).id === id) })
  }
  const climb = course.climbs.find(c => c.category)
  if (climb) choices.push({ key: 'climb', km: (climb.end / 1000).toFixed(1), done: !!e?.summit })
  if (course.length >= 6000) {
    const metres = Math.min(3000, e?.breakM ?? 0)
    choices.push({ key: 'break', km: (Math.floor(metres / 100) / 10).toFixed(1), done: metres >= 3000 })
  }
  const hasTeam = data.field.riders.some(p => p.id !== id && p.team === data.field.riders[id].team)
  if (hasTeam) choices.push({ key: 'team', done: !!result?.rows[0]?.finished && !!e?.helped.includes(result.rows[0].id) })
  const counts = new Map<number, number>()
  for (const row of result?.rows ?? []) if (row.finished) counts.set(row.time, (counts.get(row.time) ?? 0) + 1)
  const bunch: Goal = { key: 'bunch', done: !!me?.finished && (counts.get(me.time) ?? 0) === Math.max(2, ...counts.values()) }
  return [rival && data.seed % 2 ? duel : half, choices[Math.abs(data.seed) % (choices.length + 1)] ?? bunch]
}
