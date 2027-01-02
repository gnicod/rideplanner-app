import { gradeAt } from './course'
import { timeGapToFront, type GroupLabel, type Race } from './race'
import { JERSEYS, type Jersey } from './jerseys'

export interface BroadcastGroup {
  id: number
  label: GroupLabel
  riderName?: string
  /** Smoothed simulation gradient at the front of this group, in percent. */
  gradePct?: number
  size: number
  /** Seconds behind the front group. */
  gapToLeadS: number
  /** Seconds behind the player's group; negative when this group is ahead of the player. */
  gapToPlayerS: number
  isPlayer: boolean
  /** Jerseys worn by riders actually in this group, in broadcast order. */
  jerseys: Jersey[]
  /** True when this group holds more team leaders (the race favourites) than any other. */
  favorites: boolean
}

export interface RaceBroadcast {
  groups: BroadcastGroup[]
  /** 0..1, the leader's progress through the course. */
  leaderProgress: number
  /** 0..1, the player's progress through the course. */
  playerProgress: number
  /** Kilometres left for the leader. */
  kmToGo: number
}

/** Front group first: the biggest group is the peloton, groups behind it are gruppettos. */
export function groupLabels(groups: readonly { size: number }[]): GroupLabel[] {
  if (!groups.length) return []
  let peloton = 0
  groups.forEach((g, i) => { if (g.size > groups[peloton].size) peloton = i })
  return groups.map((_, i) => {
    if (i === peloton) return 'peloton'
    if (i > peloton) return 'gruppetto'
    return i === 0 ? 'break' : 'chase'
  })
}

export interface BroadcastLine {
  kind: 'sprint' | 'kom'
  category?: string
  /** Kilometres from the player to the line. */
  km: number
}

/** Upcoming lines get a temporary TV graphic: the last 3 km before a sprint, 5 km before a KOM. */
export function broadcastLineAlert(line: BroadcastLine | null): BroadcastLine | null {
  if (!line || line.km <= 0) return null
  const withinKm = line.kind === 'sprint' ? 3 : 5
  return line.km <= withinKm ? line : null
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

/** A soloist is always identifiable. For small groups prefer a jersey, then a GC contender or team leader. */
export function featuredRider(race: Race, ids: number[]): number {
  const { field, config } = race.data
  if (ids.length === 1) return ids[0]
  let best = -1
  let score = Infinity
  for (const id of ids) {
    const jersey = config.jerseys?.[id]
    const rider = field.riders[id]
    const gap = config.standing?.gcGapS[id] ?? Infinity
    let rank = Infinity
    if (jersey === 'yellow') rank = -1
    else if (gap <= 300) rank = gap
    else if (rider?.role === 'leader') rank = 1000 - rider.ftpWkg
    else if (jersey) rank = 2000
    if (rank < score || (rank === score && id < best)) {
      score = rank
      best = id
    }
  }
  return best
}

export function shortName(name: string) {
  return name.trim().replace(/^\S+\s+/, '')
}

/** The live broadcast view, read from the same simulated groups as the race and its moto slate. */
export function raceBroadcast(race: Race, includeNames = true): RaceBroadcast | null {
  const data = race.data
  const user = data.riders[data.userId]
  const views = race.views
  if (data.tt || !user || !views.length) return null
  const lead = views[0]
  const userGroup = views.find((v) => v.riders.includes(user.id))
  const userGapS = userGroup?.gapS ?? timeGapToFront(race, user.d, user.v, lead.headD)
  const labels = groupLabels(views.map((v) => ({ size: v.riders.length })))
  const favoriteIds = data.field.teams.map((team) => team.leaderId).filter((id) => id >= 0 && !!data.riders[id])
  const favoriteCounts = views.map((v) => favoriteIds.filter((id) => v.riders.includes(id)).length)
  const mostFavorites = Math.max(...favoriteCounts)
  const favoriteGroup = mostFavorites > 0 && favoriteCounts.filter((n) => n === mostFavorites).length === 1
    ? views[favoriteCounts.indexOf(mostFavorites)].id
    : undefined
  const finish = data.lines?.at(-1)?.crossed.length
  const names = !includeNames ? [] : views.map((v, i) => {
    if (labels[i] === 'peloton' && v.riders.length > 1) return
    const name = data.field.riders[featuredRider(race, v.riders)]?.name
    return name ? shortName(name) : undefined
  })
  const length = Math.max(1, race.course.length)
  return {
    groups: views.map((v, i) => ({
      id: v.id,
      label: labels[i],
      ...(names[i] ? { riderName: names[i] } : {}),
      size: v.riders.length,
      gradePct: race.course.grade?.length ? Math.round(gradeAt(race.course, v.headD) * 1000) / 10 : undefined,
      gapToLeadS: Math.max(0, v.gapS),
      gapToPlayerS: v.gapS - userGapS,
      isPlayer: v.riders.includes(user.id),
      jerseys: JERSEYS.filter((jersey) => v.riders.some((id) => data.config.jerseys?.[id] === jersey)),
      favorites: favoriteGroup !== undefined && v.id === favoriteGroup,
    })),
    leaderProgress: finish ? 1 : clamp01(lead.headD / length),
    playerProgress: clamp01(user.d / length),
    kmToGo: finish ? 0 : Math.max(0, race.course.length - lead.headD) / 1000,
  }
}
