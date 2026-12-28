import { finishKey, saveAccountFinishes } from '../lib/race/championship-schedule'
import { currentOwner } from '../lib/access'
import { useEffect, useState } from 'react'
import { apiClient } from '../services/api-client'
import { useRouteStore } from '../store/route-store'
import { riderFrom } from '../lib/ride-time'
import { readGuestFtpW } from '../lib/race/adaptive-ftp'
import { getLocalRace, localRaces, saveLocalRace, type LocalRace } from '../lib/race/race-local'
import { accountChampionshipHistory, accountRace, accountRaces, addStageResult, createRace, type TokenGetter } from '../lib/race/race-sync'
import { adaptedRaceFtp, results, type Race } from '../lib/race/race'
import { raceDifficulty, type RaceDifficulty } from '../lib/race/difficulty'
import type { FieldConfig } from '../lib/race/riders'
import { createStageRace } from '../lib/race/stage'
import { effortHours, profilePairs } from '../lib/race/stage-race'
import type { ElevationSample } from '../lib/climbs'

// The ride app's races (A3): the device's copies (race-local.ts) and the account's
// (/v1/races). A race made on another device shows on Home and is copied here when opened.

export interface RaceUser {
  ftpW: number
  kg: number
  cda: number
  isDefault: boolean
  profileFtpW: number | null
}

/**
 * The rider a new race is built around: the planner profile's FTP and weight (GET /auth/me once
 * logged in), the planner's default rider otherwise
 */
export function useRaceUser(loggedIn: boolean): RaceUser {
  const currentUser = useRouteStore((s) => s.currentUser)
  useEffect(() => {
    if (!loggedIn || currentUser) return
    apiClient.getMe().then((u) => useRouteStore.getState().setCurrentUser(u as Parameters<ReturnType<typeof useRouteStore.getState>['setCurrentUser']>[0])).catch(() => {})
  }, [loggedIn, currentUser])
  const guestFtpW = currentUser ? null : readGuestFtpW()
  const profileFtpW = currentUser
    ? (currentUser.ftpW && currentUser.ftpW > 0 ? Math.round(currentUser.ftpW) : null)
    : guestFtpW
  const r = riderFrom(currentUser ? currentUser : guestFtpW ? { ftpW: guestFtpW } : null)
  return { ftpW: Math.round(r.ftpWkg * r.weightKg), kg: r.weightKg, cda: r.cda, isDefault: profileFtpW === null, profileFtpW }
}

/** A race line for Home: the device's copy, or the account's when it is not here yet */
export type RaceListItem = { where: 'local'; race: LocalRace } | { where: 'account'; clientId: string; name: string; stages: number; done: number; difficulty: RaceDifficulty }

export async function listRaces(getToken: TokenGetter, loggedIn: boolean): Promise<RaceListItem[]> {
  const local = await localRaces()
  const out: RaceListItem[] = local.map((race) => ({ where: 'local', race }))
  if (!loggedIn) return out
  const seen = new Map(local.map(r => [r.clientId, r]))
  for (const a of (await accountRaces(getToken)) ?? []) {
    const cached = seen.get(a.clientId)
    if (cached) {
      if (cached.upload !== 'done' || cached.state.done >= a.summary.done) continue
      out.splice(out.findIndex(item => item.where === 'local' && item.race === cached), 1)
    }
    out.push({ where: 'account', clientId: a.clientId, name: a.name, stages: a.summary.stages, done: a.summary.done, difficulty: raceDifficulty({ config: { difficulty: a.difficulty } }) })
  }
  return out
}

/** The race to show: the device's copy, else the account's, copied to the device */
export async function loadRace(clientId: string, getToken: TokenGetter, remoteId?: string): Promise<LocalRace | null> {
  const local = await getLocalRace(clientId)
  const owner = currentOwner()
  if (local && (local.upload !== 'done' || !local.accountId)) return local
  const id = local?.accountId ?? remoteId ?? (await accountRaces(getToken))?.find(a => a.clientId === clientId)?.id
  if (!id || owner !== currentOwner()) return null
  const detail = await accountRace(id, getToken)
  if (owner !== currentOwner()) return null
  if (!detail || (local && local.state.done >= detail.state.done)) return local
  const race: LocalRace = {
    clientId: detail.clientId,
    owner: currentOwner(),
    accountId: detail.id,
    name: detail.name,
    kind: detail.kind,
    config: detail.config,
    stages: detail.stages,
    initialState: detail.state,
    state: detail.state,
    pending: [],
    stageResults: detail.results.sort((a, b) => a.stage - b.stage).map((r) => r.results),
    upload: 'done',
    stageFinishedAt: detail.results.map(r => Date.parse(r.at)),
    completedAt: detail.status === 'finished' ? Date.parse(detail.results.at(-1)?.at ?? detail.updatedAt) : undefined,
    updatedAt: Date.now(),
  }
  await saveLocalRace(race)
  return race
}

/**
 * A one-day race ridden from the Route screen goes to the Races list too: a one-stage race made
 * from the same field config and seed (so the same riders), with its result applied
 */
export async function saveOneDayRace(
  race: Race,
  config: FieldConfig,
  seed: number,
  route: { id: string; name: string; points: readonly ElevationSample[] },
  getToken: TokenGetter,
): Promise<void> {
  const profile = profilePairs(route.points)
  const clientId = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `race-${seed}-${Math.random().toString(36).slice(2)}`
  const adaptedFtp = config.adaptive ? adaptedRaceFtp(race) : null
  const finalConfig: FieldConfig = adaptedFtp && config.user
    ? { ...config, adaptive: false, user: { ...config.user, ftpW: adaptedFtp } }
    : config
  const state = createStageRace(finalConfig, 1, seed)
  await createRace({
    clientId,
    name: route.name,
    kind: 'one-day',
    config: {
      size: finalConfig.size,
      difficulty: raceDifficulty({ state: { config: finalConfig } }),
      mix: finalConfig.mix ?? 'balanced',
      teammates: finalConfig.teammates ?? 0,
      seed,
      ...(finalConfig.seasonYear ? { seasonYear: finalConfig.seasonYear } : {}),
      ...(finalConfig.raceDateMs ? { raceDateMs: finalConfig.raceDateMs } : {}),
    },
    stages: [{ routeId: route.id, name: route.name, distanceM: profile.at(-1)?.[0] ?? 0, profile, ...((finalConfig as { format?: string }).format === 'itt' ? { format: 'itt' as const } : {}) }],
    state,
  }, getToken)
  await addStageResult(clientId, results(race), { effortH: effortHours(race) }, getToken)
}

export type Loaded<T> ={ kind: 'loading' } | { kind: 'missing' } | { kind: 'ready'; value: T }

/** A race by clientId, reloaded when `version` changes */
export function useStoredRace(clientId: string, getToken: TokenGetter, version = 0): Loaded<LocalRace> {
  const [state, setState] = useState<Loaded<LocalRace>>({ kind: 'loading' })
  useEffect(() => {
    let live = true
    void loadRace(clientId, getToken).then((r) => {
      if (live) setState(r ? { kind: 'ready', value: r } : { kind: 'missing' })
    })
    return () => { live = false }
  }, [clientId, getToken, version])
  return state
}

// A title won on another device must apply even before opening its race page.
export async function restoreChampionships(getToken: TokenGetter) {
  const owner = currentOwner()
  const list = await accountChampionshipHistory(getToken)
  if (!list || owner !== currentOwner()) return
  const finishes = new Map<string, number>()
  for (const line of list) {
    if (!line.championship) {
      const dates = line.stageDates?.length ? line.stageDates : line.status === 'finished' ? [line.updatedAt] : []
      dates.forEach((date, index) => {
        const at = Date.parse(date)
        if (Number.isFinite(at)) finishes.set(finishKey(line.clientId, index), at)
      })
      continue
    }
    const local = await getLocalRace(line.clientId)
    if (owner !== currentOwner()) return
    if (local && (local.state.done || line.status === 'active')) continue
    await loadRace(line.clientId, getToken, line.id)
    if (owner !== currentOwner()) return
  }
  saveAccountFinishes(finishes)
  window.dispatchEvent(new Event('championship-restored'))
}
