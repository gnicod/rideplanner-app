import { championBase } from './jerseys'
import { worldKit } from './championships'
// The race props for the 3D world (race-mode-plan.md §3–4), the interface agreed with Kenji's
// props module: the moto ardoisier with its slate, the finish arch, the flamme rouge banner,
// the sprint and KOM banners and the podium. Pure: a function of the race state. Distances
// are the world's route metres (race distance + where the race started on the route), lanes
// are metres from the road's centre line, positive to the right of travel (ambient.ts).
// The props module draws; nothing here knows about three.js.

import type { RacerAppearance } from '../world3d/ghost-riders'
import { jerseyColours } from './jerseys'
import type { TTProp as BaseTTProp, MotoProp, LineProp, PodiumStep, TeamCarProp, RaceProps } from '../../../packages/terrae-cycling'
import { motoGroup } from './moto'
import { results, type GroupLabel, type Race, type SlateGroup } from './race'

export type { MotoProp, LineProp, PodiumStep, TeamCarProp, RaceProps } from '../../../packages/terrae-cycling'

/** A slate stays up this long after it was written, seconds of race time */
export const SLATE_SHOW_S = 90
/** The moto rides this far ahead of its group's head, on the left side of the road */
export const MOTO_AHEAD_M = 8
export const MOTO_LANE_M = -1.6
/** Pulling away ahead of the race, the moto is drawn until it is this far ahead of the leaders */
export const MOTO_SIGHT_M = 300

/** The following car rides this far behind the user, this far right of the centre line */
export const TT_CAR_BEHIND_M = 12
export const TT_CAR_LANE_M = 2.4
/** Road-race team cars behind the peloton and breakaway */
export const PELOTON_CAR_BEHIND_M = 18
export const PELOTON_CAR2_BEHIND_M = 31
export const BREAK_CAR_BEHIND_M = 15
export const BREAK_CAR_MIN_GAP_S = 60
export const TEAM_CAR_LANE_M = 1.55

export type TTProp = BaseTTProp & { waitingAppearance?: RacerAppearance[] }

export function racerAppearance(race: Race, id: number): RacerAppearance & { colour: string } {
  const { field, config } = race.data
  const team = field.teams.find(t => t.id === field.riders[id].team)
  const jersey = config.jerseys?.[id]
  const paint = worldKit(config, field.riders[id])
  const colour = jersey ? jerseyColours(race.data.config.jerseyPalette)[jersey] : championBase(paint) ?? team?.kit.primary ?? '#888888'
  const teamJersey = team?.isUser ? config.playerTeam?.kit : undefined
  return { ...(paint ? { worldKit: paint } : {}), teammate: config.worldField ? false : team?.isUser, teamJersey, secondary: team?.kit.secondary, jersey, colour }
}

function colourOf(race: Race, id: number): string {
  const p = race.data.field.riders[id]
  return race.data.field.teams.find((t) => t.id === p.team)?.kit.primary ?? '#888888'
}

/** The slate on show now, if any: written within SLATE_SHOW_S and the race still split */
export function slateNow(race: Race): SlateGroup[] | null {
  const s = race.data.slate
  if (!s || race.data.t - s.t > SLATE_SHOW_S || race.views.length < 2) return null
  return s.groups
}

export function raceProps(race: Race, offsetM: number): RaceProps {
  const data = race.data
  const L = race.course.length
  // The moto itself (moto.ts): null once it is away ahead of the race, out of sight
  const b = data.bike
  let moto: MotoProp | null = null
  if (b && (b.phase !== 'away' || (race.views.length > 0 && b.d - race.views[0].headD < MOTO_SIGHT_M))) {
    moto = { groupId: motoGroup(race), distanceM: b.d + offsetM, lane: b.lane, speedMs: b.v, phase: b.phase, slate: data.slate?.groups ?? [] }
  }
  const lines: LineProp[] = data.lines
    .filter((l) => l.kind === 'sprint' || l.kind === 'kom')
    .map((l) => ({ id: l.id, kind: l.kind as 'sprint' | 'kom', atM: l.at + offsetM, ...(l.category ? { category: l.category } : {}) }))
  let podium: PodiumStep[] | null = null
  if (data.over) {
    podium = results(race).rows.filter((r) => r.finished).slice(0, 3).map((r, i) => ({
      position: (i + 1) as 1 | 2 | 3,
      id: r.id,
      name: data.field.riders[r.id].name,
      colour: colourOf(race, r.id),
      isUser: r.id === data.userId,
    }))
  }
  const cars: TeamCarProp[] = []
  if (!data.tt && !data.over && race.views.length > 0) {
    const tailOf = (ids: readonly number[]) => {
      let minD = Infinity
      for (const id of ids) {
        const r = data.riders[id]
        if (r && !r.finished && r.d < minD) minD = r.d
      }
      return Number.isFinite(minD) ? minD : 0
    }
    const groups = race.views
    let pelotonIndex = 0
    for (let i = 1; i < groups.length; i++) {
      if (groups[i].riders.length > groups[pelotonIndex].riders.length) pelotonIndex = i
    }
    const peloton = groups[pelotonIndex]
    // Times are cumulative from the leader. A convoy must fall behind each
    // adjacent group until both the time gap and the road space permit it.
    const convoySlot = (start: number, clearance: number) => {
      for (let i = start; i < groups.length; i++) {
        const next = groups[i + 1]
        if (!next || (next.gapS - groups[i].gapS > BREAK_CAR_MIN_GAP_S &&
          tailOf(groups[i].riders) - clearance > next.headD + 15)) return i
      }
      return groups.length - 1
    }
    const twoCars = data.riders.length >= 20
    const pelotonSlot = convoySlot(pelotonIndex, twoCars ? PELOTON_CAR2_BEHIND_M : PELOTON_CAR_BEHIND_M)
    const pelTail = tailOf(groups[pelotonSlot].riders)
    const firstId = data.config.standing?.yellow ?? -1
    const teamRider = firstId >= 0 ? firstId : peloton.riders[0]
    // Don't stack vehicles at the start while their positions are still negative.
    if (teamRider !== undefined && pelTail >= PELOTON_CAR_BEHIND_M) {
      cars.push({ id: 'car-peloton-1', role: 'peloton', distanceM: pelTail - PELOTON_CAR_BEHIND_M + offsetM, lane: TEAM_CAR_LANE_M, colour: colourOf(race, teamRider) })
      if (twoCars && pelTail >= PELOTON_CAR2_BEHIND_M) {
        const team1 = data.field.riders[teamRider].team
        const secondId = peloton.riders.find((id) => data.field.riders[id].team !== team1) ?? teamRider
        cars.push({ id: 'car-peloton-2', role: 'peloton', distanceM: pelTail - PELOTON_CAR2_BEHIND_M + offsetM, lane: TEAM_CAR_LANE_M, colour: colourOf(race, secondId) })
      }
    }
    const leader = groups[0].riders[0]
    if (pelotonIndex > 0 && leader !== undefined) {
      const slot = convoySlot(0, BREAK_CAR_BEHIND_M)
      // When both convoys occupy the same gap the break car queues at the back.
      const behind = slot === pelotonSlot
        ? (twoCars ? PELOTON_CAR2_BEHIND_M : PELOTON_CAR_BEHIND_M) + 13
        : BREAK_CAR_BEHIND_M
      const position = tailOf(groups[slot].riders) - behind
      if (position >= 0 && (!groups[slot + 1] || position > groups[slot + 1].headD + 15)) {
        cars.push({ id: 'car-break', role: 'break', distanceM: position + offsetM, lane: TEAM_CAR_LANE_M, colour: colourOf(race, leader) })
      }
    }
  }
  const user = data.field.riders[data.userId]
  return { jerseyPalette: data.config.jerseyPalette, ...(user ? { userWorldKit: worldKit(data.config, user) } : {}),
    ...(data.config.worldField ? {
      worldsStartM: offsetM,
      ...(data.config.worldField.domestic
        ? { championshipNation: data.config.worldField.country }
        : { nationalColour: colourOf(race, data.userId) }),
    } : {}),
    moto, finishM: L + offsetM, flammeRougeM: Math.max(0, L - 1000) + offsetM, lines, podium, userKit: data.config.playerTeam?.kit, userJersey: data.config.jerseys?.[data.userId] ?? null, tt: ttProp(race, offsetM, null), ...(cars.length ? { cars } : {}) }
}

/** The time-trial props of a race (null on a road race); `countdown` from the race hook */
export function ttProp(race: Race, offsetM: number, countdown: number | null): TTProp | null {
  const data = race.data
  const tt = data.tt
  if (!tt) return null
  const u = data.userId >= 0 ? data.riders[data.userId] : null
  const userOff = u && data.t >= (tt.startT[u.id] ?? 0) && !u.finished && countdown === null
  // In start order, the next rider off first (not the user: our own rider is drawn apart)
  const waiting = tt.order.filter((id) => id !== data.userId && data.riders[id] && data.t < (tt.startT[id] ?? 0))
  const waitingAppearance = waiting.map(id => racerAppearance(race, id))
  return {
    rampM: offsetM,
    countdown,
    checkpoints: data.lines.filter((l) => l.kind === 'checkpoint').map((l, i) => ({ n: i + 1, atM: l.at + offsetM })),
    car: u && userOff ? { distanceM: Math.max(0, u.d - TT_CAR_BEHIND_M) + offsetM, lane: TT_CAR_LANE_M } : null,
    waiting,
    waitingAppearance,
    waitingKits: waitingAppearance.map(r => r.colour),
  }
}

/** A gap on the slate: 1'25, 12" under a minute, as written on a real ardoise */
export function slateGap(s: number): string {
  const t = Math.max(0, Math.round(s))
  if (t < 60) return `${t}"`
  return `${Math.floor(t / 60)}'${String(t % 60).padStart(2, '0')}`
}

/**
 * The slate as lines of text, the front group without a gap: "Échappée 3", "Peloton 22 · 1'25".
 * `words` names the groups in the user's language
 */
export function slateText(groups: readonly SlateGroup[], words: Record<GroupLabel, string>): string[] {
  return groups.map((g, i) => `${words[g.label]} ${g.size}${i > 0 ? ` · ${slateGap(g.gapS - groups[0].gapS)}` : ''}`)
}
