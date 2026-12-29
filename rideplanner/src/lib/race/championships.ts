import { isNation } from './nationality'
import type { ChampionKit } from './jerseys'
import type { LocalRace } from './race-local'
import { normalizeRosterId, USER_ROSTER_ID, type NationalityCode } from './season-roster'
import type { RiderProfile } from './riders'
import type { RaceConfig } from './race'

import { DEFAULT_SCHEDULE, finishKey, nextOpening } from './championship-schedule'

export const WORLD_POINTS = 2
export type Discipline = 'road' | 'itt'
export interface Championship {
  edition: number
  discipline: Discipline
  ordinaryCount: number
  nation?: NationalityCode
}
export interface WorldTitle extends Championship {
  winner: string
  name: string
  raceId: string
  year: number
  completedAt?: number
  simulated?: boolean
}

export function championshipOf(r: LocalRace): Championship | undefined {
  const c = r.config?.championship as Championship | undefined
  if (c && (c.nation === undefined || isNation(c.nation)) && Number.isSafeInteger(c.edition) && c.edition > 0 && Number.isSafeInteger(c.ordinaryCount)
    && c.ordinaryCount >= 0 && r.kind === 'one-day' && r.stages.length === 1
    && c.discipline === (r.stages[0].format ?? 'road')) return c
}

export function worldTitle(r: LocalRace): WorldTitle | undefined {
  const c = championshipOf(r)
  if (!c || r.state.done !== 1) return
  const first = r.stageResults?.[0]?.rows.find(row => row.finished && row.position === 1)
  const p = first && r.state.field.riders.find(p => p.id === first.id)
  if (!p?.rosterId && !p?.isUser) return
  return { ...c, winner: p.isUser ? USER_ROSTER_ID : normalizeRosterId(p.rosterId!), name: p.name,
    raceId: r.clientId, completedAt: r.completedAt,
    year: new Date(r.completedAt || Number(r.config.raceDateMs) || r.updatedAt).getFullYear() }
}

// Editions, not mutable sync timestamps, determine succession. Keep one result
// per title even when two devices independently rode the same edition offline.
export function championships(races: readonly LocalRace[], schedule = DEFAULT_SCHEDULE, now = Date.now(), account: ReadonlyMap<string, number> = new Map(), national = false) {
  const history: WorldTitle[] = []
  const finishes = new Map(account)
  for (const r of races) {
    if (!championshipOf(r)) {
      // A stage earns credit immediately, even in an unfinished tour.
      // Merge the same result from the account and device by stage number.
      for (let i = 0; i < Math.min(r.state.done, r.stages.length); i++) {
        const key = finishKey(r.clientId, i)
        const last = i === r.stages.length - 1
        const local = r.stageFinishedAt?.[i] ?? (last ? r.completedAt : undefined)
        finishes.set(key, local ?? account.get(key) ?? r.completedAt ?? r.updatedAt)
      }
      continue
    }
    const title = worldTitle(r)
    if (title && !!title.nation === national) history.push(title)
  }
  history.sort((a,b) => b.edition - a.edition || a.raceId.localeCompare(b.raceId))
  const titles = history.filter((t,i) => history.findIndex(w => w.discipline === t.discipline && w.edition === t.edition) === i)
  const road = titles.find(t => t.discipline === 'road')
  const itt = titles.find(t => t.discipline === 'itt')
  const edition = (road?.edition ?? 0) + 1
  const discipline = itt && itt.edition >= edition ? 'road' : 'itt'
  // New devices may have fewer ordinary races than the device that hosted
  // the last edition. A completion date survives resyncs and resumed tours.
  const ordinary = finishes.size
  const cutoff = road?.completedAt
  const sinceRoad = cutoff != null
    ? [...finishes.values()].filter(at => at > cutoff).length
    : Math.max(0, ordinary - (road?.ordinaryCount ?? 0))
  const next: Championship = { edition, discipline, ordinaryCount: ordinary }
  const active = races.find(r => {
    const c = championshipOf(r)
    return !!c?.nation === national && c?.edition === edition && c.discipline === discipline && !r.state.done
  })
  // The TT and road race form a single edition. A schedule change must
  // never interrupt an existing entry or delay the second race.
  const waiting = !active && discipline === 'itt'
  const remaining = waiting && schedule.mode === 'races' ? Math.max(0, schedule.races - sinceRoad) : 0
  let opensAt: Date | undefined
  if (waiting && road && schedule.mode !== 'races') {
    const finished = road.completedAt ?? races.find(r => r.clientId === road.raceId)?.updatedAt
    if (finished != null) {
      const opening = nextOpening(schedule, finished)
      if (opening.getTime() > now) opensAt = opening
    }
  }
  const eligible = !active && !remaining && !opensAt
  return { titles, road, itt, remaining, next, active, opensAt, eligible, schedule }
}

export function hasRainbowPaint(state?: Pick<ReturnType<typeof championships>, 'road' | 'itt'>) {
  return state?.road?.winner === USER_ROSTER_ID || state?.itt?.winner === USER_ROSTER_ID
}

export function worldKit(config: RaceConfig, p: RiderProfile) {
  if (config.jerseys?.[p.id] || config.worldField) return
  const id = p.isUser ? USER_ROSTER_ID : p.rosterId && normalizeRosterId(p.rosterId)
  if (!id) return
  return config.worldKits?.[id]
}

export function stageKits(titles: WorldTitle[], discipline: Discipline, national: WorldTitle[] = []) {
  const kits: Record<string, ChampionKit> = {}
  const seen = new Set<NationalityCode>()
  for (const t of national) {
    if (t.discipline !== discipline || !t.nation) continue
    if (!seen.has(t.nation)) kits[t.winner] = `national-${t.nation}`
    else kits[t.winner] ??= `cuffs-${t.nation}`
    seen.add(t.nation)
  }
  const wins = titles.filter(t => t.discipline === discipline)
  for (const t of wins) if (!kits[t.winner]?.startsWith('national-')) kits[t.winner] = 'cuffs'
  if (wins.length) kits[wins[0].winner] = 'rainbow'
  return kits
}

export interface NationalField {
  country: NationalityCode
  discipline: Discipline
  domestic?: boolean
  defender?: string
}
