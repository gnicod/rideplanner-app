import { broadcastLineAlert, featuredRider, shortName, type RaceBroadcast } from './broadcast'
import { elevAt, gradeAhead } from './course'
import type { Jersey } from './jerseys'
import { KOM_POINTS, SPRINT_BONUS_S, SPRINT_POINTS } from './points'
import { results, type Race, type RaceEvent } from './race'
import { clockText } from './race-view'
import { standings, type StageRaceState, type Standing } from './stage'
import { windCell } from './wind'

export interface TvCard {
  title: string
  jersey?: Jersey
  rows?: { name: string; value: string; jersey?: Jersey }[]
  detail?: string
  headline?: string
  chart?: number[]
  lengthM?: number
  remainingM?: number
  progress?: number
  approach?: { metres: number; grade: number }
  peloton?: { progress: number; gapS: number }
  markers?: { at: number; sprint: boolean }[]
  countdown?: 'kom' | 'sprint'
  focus?: number
  duel?: [number, number]
}

// Until the first finish, only intermediate sprints can change time bonuses.
// Check the leader with one reusable buffer. Construct and sort standings
// only when a new leader actually needs a graphic.
function projectedGc(race: Race, gc: Standing[], previous: number | undefined, gaps: Float64Array) {
  gaps.fill(0)
  for (const group of race.views) for (const id of group.riders) gaps[id] = group.gapS
  for (const line of race.data.lines) {
    if (line.kind !== 'sprint') continue
    const paid = Math.min(line.crossed.length, SPRINT_BONUS_S.length)
    for (let i = 0; i < paid; i++) gaps[line.crossed[i].id] -= SPRINT_BONUS_S[i]
  }
  let best = Infinity, leader = previous
  for (const row of gc) {
    const value = row.value + gaps[row.id]
    if (value < best) {
      best = value
      leader = row.id
    }
  }
  if (leader === previous) return
  return gc.map(({ id, value }) => {
    const time = value + gaps[id]
    return { id, value: time, gap: time - best }
  }).sort((a, b) => a.value - b.value)
}

function profile(r: Race, start = 0, end = r.course.length) {
  return Array.from({ length: 81 }, (_, i) => elevAt(r.course, start + ((end - start) * i) / 80))
}

type Sample = { d: number; gap: number; t: number; bunch: number }

/** One director per ride. Hold graphics in viewing time even when the simulation is accelerated.
 * Standings and course graphics are read-only snapshots, never inputs to rider decisions. */
export function createTvDirector(r: Race, state?: StageRaceState) {
  const { data, course } = r
  const { riders, teams } = data.field
  const gc = state?.done ? standings(state) : null
  const gaps = new Float64Array(data.riders.length)
  // The trace is fixed for the life of this stage. Only its marker and
  // the gradient ahead of the leader move on each broadcast update.
  const traces = new Map<string, number[]>()
  function approachProfile(id: string, start: number, end: number) {
    let chart = traces.get(id)
    if (!chart) {
      chart = profile(r, start, end)
      traces.set(id, chart)
    }
    return chart
  }
  const name = (id: number) => shortName(riders[id].name)
  const team = (id: number) => teams.find((t) => t.id === riders[id].team)?.name ?? ''
  const row = (id: number, value: string) => ({ name: name(id), value, jersey: data.config.jerseys?.[id] })
  const times = (title: string, jersey: Jersey, list: Standing[]): TvCard => ({
    title,
    jersey,
    rows: list.slice(0, 5).map((s, i) => row(s.id, i ? '+' + clockText(s.gap) : clockText(s.value))),
  })
  const points = (kom: boolean): TvCard | null => {
    const key = kom ? 'kom' : 'points'
    const earned = results(r)[key]
    const ids = gc?.gc.map((x) => x.id) ?? riders.map((p) => p.id)
    const total = (id: number) => (state?.[key][id] ?? 0) + (earned[id] ?? 0)
    const top = ids
      .filter((id) => total(id) > 0)
      .sort((a, b) => total(b) - total(a))
      .slice(0, 5)
    return top.length ? { title: key, jersey: kom ? 'polka' : 'green', rows: top.map((id) => row(id, total(id) + ' pts')) } : null
  }

  let active: TvCard | null = null
  let priority = 0
  let until = 0
  let next = 0
  let rotation = 0
  let lastAttack = -Infinity
  let lastLeader = gc?.jerseys.yellow
  let breakId: number | undefined
  let pending: RaceEvent[] = []
  let update: { at: number; kom: boolean } | null = null
  const shown = new Set<string>()
  const samples: Sample[] = []
  let pair = ''
  let lastTime = -1
  let lastWall = 0
  let now = 0

  function frame(b: RaceBroadcast, wallSeconds: number): TvCard | null {
    if (data.t !== lastTime && lastTime >= 0) now += Math.max(0, wallSeconds - lastWall)
    lastTime = data.t
    lastWall = wallSeconds
    const events = pending
    pending = []
    const front = r.views[0]
    const bunch = r.views[b.groups.findIndex((g) => g.label === 'peloton')]
    const left = b.kmToGo
    if (now >= until) {
      active = null
      priority = 0
    }
    const show = (card: TvCard | null, level: number, seconds = 10) => {
      if (!card || priority >= level) return false
      active = card
      priority = level
      until = now + seconds
      next = until + 32
      return true
    }
    const finish = data.lines.find((l) => l.kind === 'finish')
    if (finish?.crossed.length) {
      const top = results(r)
        .rows.filter((x) => x.finished)
        .slice(0, 3)
      if (!shown.has('finish')) {
        shown.add('finish')
        show(
          { title: 'winner', headline: riders[top[0].id].name, detail: team(top[0].id) + ' · ' + clockText(top[0].time) },
          10,
          7,
        )
      }
      return (
        active ?? {
          title: 'results',
          rows: top.map((s) => row(s.id, s.position === 1 ? clockText(s.time) : '+' + clockText(s.gap))),
        }
      )
    }
    if (!front || !bunch) return null
    const key = front.id + '/' + bunch.id
    if (key !== pair) {
      samples.length = 0
      pair = key
    }
    if (front !== bunch && (!samples.length || front.headD - samples[samples.length - 1].d >= 100)) {
      samples.push({ d: front.headD, t: data.t, gap: bunch.gapS, bunch: bunch.headD })
      if (samples.length > 101) samples.shift()
    }
    for (const event of events) {
      if (event.type === 'line' && (event.kind === 'kom' || event.kind === 'sprint')) {
        const kom = event.kind === 'kom'
        const line = course.lines.find((l) => l.id === event.line)
        const scale = kom ? KOM_POINTS[line?.category ?? '4'] : SPRINT_POINTS
        show(
          {
            title: kom ? 'summitResults' : 'sprintResults',
            jersey: kom ? 'polka' : 'green',
            rows: event.top.slice(0, scale.length).map((id, i) => row(id, '+' + scale[i] + ' pts')),
          },
          8,
          8,
        )
        update = { at: now + 8, kom }
      }
      if (event.type === 'attack' && now - lastAttack > 15 && left > 1) {
        const id = event.rider
        if (
          show(
            {
              title: 'attack',
              headline: riders[id].name,
              detail: team(id),
              focus: data.riders[id].group,
              jersey: data.config.jerseys?.[id],
            },
            5,
            6,
          )
        )
          lastAttack = now
      }
      if (event.type === 'dropped' && event.rider === gc?.jerseys.yellow && left > 1) {
        const ahead = r.views.find((g) => g.id === event.from)
        const rival = ahead && (gc?.gc.find((s) => ahead.riders.includes(s.id))?.id ?? ahead.riders[0])
        show(
          {
            title: 'dropped',
            headline: riders[event.rider].name,
            jersey: 'yellow',
            focus: data.riders[event.rider].group,
            duel: rival == null ? undefined : [rival, event.rider],
          },
          6,
          8,
        )
      }
    }
    if (
      breakId !== undefined &&
      bunch === front &&
      left > 1 &&
      events.some((e) => e.type === 'caught' && (e.group === breakId || e.by === breakId))
    ) {
      show({ title: 'caught', focus: front.id }, 5, 5)
    }
    breakId = front !== bunch ? front.id : undefined
    if (left <= 1) return priority >= 8 ? active : null
    if (update && now >= update.at && priority < 4) {
      show(points(update.kom), 4)
      update = null
    }
    if (gc && priority < 6) {
      const live = projectedGc(r, gc.gc, lastLeader, gaps)
      if (live) {
        lastLeader = live[0].id
        show({ ...times('virtual', 'yellow', live), headline: name(lastLeader), focus: data.riders[lastLeader].group }, 6)
      }
    }
    const line = course.lines.find((l) => l.at > front.headD && (l.kind === 'kom' || l.kind === 'sprint'))
    if (line && (line.kind === 'kom' || line.kind === 'sprint')) {
      const km = (line.at - front.headD) / 1000
      const kom = line.kind === 'kom'
      const climb = course.climbs.find((c) => c.id === line.climbId)
      const foot = climb ? climb.start - front.headD : Infinity
      if (climb && foot < 500 && foot > -500 && !shown.has('foot' + line.id)) {
        if (
          show(
            {
              title: 'climb',
              lengthM: climb.length,
              jersey: 'polka',
              chart: approachProfile(line.id, climb.start, line.at),
              detail: [
                line.category,
                (climb.length / 1000).toFixed(1) + ' km',
                climb.avgGrad.toFixed(1) + '%',
                Math.round(elevAt(course, line.at)) + ' m',
              ].join(' · '),
            },
            3,
          )
        )
          shown.add('foot' + line.id)
      }
      if ((km <= (kom ? 6 : 4) || foot < 1500) && !shown.has(line.id) && km > 0.6) {
        if (show(points(kom), 2)) shown.add(line.id)
      }
      if (broadcastLineAlert({ kind: line.kind, km }) && (priority < 2 || (km <= 0.5 && priority < 8))) {
        // Before the foot of a short climb the grade still describes
        // the run-in. Keep it on the chart until we switch to the climb.
        const beforeFoot = climb && front.headD < climb.start
        const start = climb && !beforeFoot ? climb.start : Math.max(0, line.at - (kom ? 5000 : 3000))
        const ahead = Math.min(250, line.at - front.headD)
        // The break may be on the climb while the peloton is still
        // below the foot. A clamped point would put it on the wrong road.
        const peloton = bunch !== front && bunch.headD >= start && bunch.headD < front.headD && bunch.gapS >= 1
          ? { progress: (bunch.headD - start) / (line.at - start), gapS: bunch.gapS }
          : undefined
        return {
          title: kom ? 'summit' : 'sprint',
          countdown: line.kind,
          jersey: kom ? 'polka' : 'green',
          headline: km < 1 ? Math.ceil(km * 1000) + ' m' : km.toFixed(1) + ' km',
          detail: kom
            ? line.category + ' · ' + Math.round(elevAt(course, line.at)) + ' m'
            : SPRINT_POINTS.slice(0, 3).join(' / ') + ' pts',
          progress: Math.max(0, (front.headD - start) / (line.at - start)),
          lengthM: line.at - start,
          remainingM: line.at - front.headD,
          peloton,
          approach: { metres: Math.ceil(ahead), grade: gradeAhead(course, front.headD, ahead) * 100 },
          chart: approachProfile(beforeFoot ? 'run-in:' + line.id : line.id, start, line.at),
        }
      }
    }
    const pulling = front.riders.find((id) => ['train', 'leadout'].includes(data.riders[id].intent))
    if (left <= 5 && pulling !== undefined && !shown.has('pace')) {
      if (
        show(
          {
            title: 'pace',
            headline: team(pulling),
            detail: (data.riders[pulling].v * 3.6).toFixed(1) + ' km/h',
            focus: front.id,
          },
          3,
        )
      )
        shown.add('pace')
    }
    if (active?.duel) {
      const [a, z] = active.duel
      const first = r.views.find((g) => g.riders.includes(a))
      const second = r.views.find((g) => g.riders.includes(z))
      if (first && second && first.gapS < second.gapS) {
        return { ...active, headline: name(a) + '   +' + clockText(second.gapS - first.gapS) + '   ' + name(z) }
      }
      active = null
      priority = 0
    }
    if (active?.title === 'profile') return { ...active, progress: b.leaderProgress }
    if (active || now < next) return active
    const options: (() => TvCard | null)[] = [
      () => gc && times('gc', 'yellow', gc.gc),
      () => ({
        title: 'profile',
        lengthM: course.length,
        chart: profile(r),
        progress: b.leaderProgress,
        markers: course.lines
          .filter((l) => l.kind === 'kom' || l.kind === 'sprint')
          .map((l) => ({ at: l.at / course.length, sprint: l.kind === 'sprint' })),
      }),
      () => {
        const id = featuredRider(r, front.riders)
        if (id < 0) return null
        const place = gc?.gc.findIndex((x) => x.id === id) ?? -1
        return {
          title: 'rider',
          headline: riders[id].name,
          jersey: data.config.jerseys?.[id],
          focus: front.id,
          detail: team(id) + (gc && place >= 0 ? ' · GC ' + (place + 1) + '  +' + clockText(gc.gc[place].gap) : ''),
        }
      },
      () => {
        const prev = samples
          .slice()
          .reverse()
          .find((s) => s.d <= front.headD - 5000)
        if (!prev || prev.t >= data.t) return null
        const v = (front.headD - prev.d) / (data.t - prev.t)
        const w = (bunch.headD - prev.bunch) / (data.t - prev.t)
        const catchKm = w > v ? (v * (front.headD - bunch.headD)) / (w - v) / 1000 : Infinity
        return {
          title: 'chase',
          rows: [
            { name: 'break', value: (v * 3.6).toFixed(1) + ' km/h' },
            { name: 'peloton', value: (w * 3.6).toFixed(1) + ' km/h' },
          ],
          detail: catchKm < left ? '≈ ' + catchKm.toFixed(1) + ' km' : undefined,
        }
      },
      () => (gc?.young.length ? times('young', 'white', gc.young) : null),
      () =>
        samples.length >= 10
          ? { title: 'gap', chart: samples.map((s) => s.gap), detail: clockText(samples[0].gap) + ' → ' + clockText(bunch.gapS) }
          : null,
      () => {
        if (!r.wind) return null
        const cross = r.wind.cross[windCell(r.wind, front.headD)] * 3.6
        return Math.abs(cross) < 10
          ? null
          : { title: 'wind', headline: (cross > 0 ? '← ' : '→ ') + Math.round(Math.abs(cross)) + ' km/h' }
      },
      () => {
        if (!gc) return null
        const totals = teams
          .map((t) => ({ name: t.name, times: gc.gc.filter((s) => riders[s.id].team === t.id).slice(0, 3) }))
          .filter((t) => t.times.length === 3)
          .map((t) => ({ name: t.name, value: t.times.reduce((sum, s) => sum + s.value, 0) }))
          .sort((a, b) => a.value - b.value)
        return totals.length < 2
          ? null
          : {
              title: 'teams',
              rows: totals
                .slice(0, 4)
                .map((s, i) => ({ name: s.name, value: i ? '+' + clockText(s.value - totals[0].value) : clockText(s.value) })),
            }
      },
      () => points(false),
      () => points(true),
    ]
    for (let i = 0; i < options.length; i++) if (show(options[rotation++ % options.length](), 1)) break
    return active
  }
  return {
    frame,
    push(events: RaceEvent[]) {
      pending.push(...events)
    },
  }
}
