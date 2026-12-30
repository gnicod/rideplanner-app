import { currentOwner, canSync, DEVICE } from '../access'
import { accountFinishes, finishKey } from './championship-schedule'
// Account sync for races (ride-app-plan.md A2), on the pattern of lib/indoor/ride-sync.ts: the
// device keeps every race (race-local.ts) and the account follows. A create or a stage result
// that can't reach the account (offline or server error) waits in a retry queue,
// flushed the next time the ride app opens. The simulation runs here: a stage result is applied
// on the device at once, and the server re-applies the same result to its copy (backend races
// module, race-state.ts). Network calls go through `fetch` with a token getter, like ride-sync.

import { raceDifficulty, type RaceDifficulty } from './difficulty'
import type { RaceResults } from './race'
import { applyStageResults, type StageRaceState } from './stage'
import {
  deleteLocalRace,
  getLocalRace,
  queuedRaces,
  saveLocalRace,
  type LocalRace,
  type RaceKind,
  type RaceStageRef,
  type StageResultsWire,
} from './race-local'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/v1'

export type TokenGetter = () => Promise<string | null>

/** saved: on the account; saveQueued: waits for the network; loginKeep: waits for a login; savedLocal: the account refused it */
export type RaceSaveStatus = 'saved' | 'saveQueued' | 'loginKeep' | 'savedLocal'

export type Jersey = 'yellow' | 'green' | 'polka' | 'white'

/** The race list's line for the user (backend RaceSummary) */
export interface RaceSummary {
  stages: number
  done: number
  nextStage: number | null
  gcPlace: number | null
  gcGapS: number | null
  jerseys: Jersey[]
  riders: number
}

/** GET /v1/races: one line per race */
export interface AccountRace {
  id: string
  clientId: string
  name: string
  kind: RaceKind
  status: 'active' | 'finished'
  /** Absent on a server that predates difficulties: Normal */
  difficulty?: RaceDifficulty
  stages: Array<Omit<RaceStageRef, 'profile'>>
  summary: RaceSummary
  createdAt: string
  updatedAt: string
}

/** GET /v1/races/:id: the whole race */
export interface AccountRaceDetail extends Omit<AccountRace, 'stages'> {
  config: Record<string, unknown>
  stages: RaceStageRef[]
  state: StageRaceState
  results: Array<{ stage: number; rideId: string | null; results: StageResultsWire; at: string }>
}

export interface NewRace {
  clientId: string
  name: string
  kind: RaceKind
  config: Record<string, unknown>
  stages: RaceStageRef[]
  /** The state before stage 1 (createStageRace) */
  state: StageRaceState
}

const finite = (x: number | undefined) => typeof x === 'number' && Number.isFinite(x)

/**
 * A stage's results as the account takes them: rows, points, KOM and bonuses only. A rider who
 * did not finish has no time (NaN in the simulation, null in JSON): sent as 0, which the GC
 * maths never reads (a DNF gets the last finisher's time plus the penalty)
 */
export function toWire(res: Pick<RaceResults, 'rows' | 'points' | 'kom' | 'bonusS'>): StageResultsWire {
  return {
    rows: res.rows.map((r) => ({
      id: r.id,
      position: r.position,
      time: r.finished && finite(r.time) ? r.time : 0,
      ...(r.finished && finite(r.rawTime) ? { rawTime: r.rawTime } : {}),
      ...(r.finished && finite(r.gap) ? { gap: r.gap } : {}),
      finished: r.finished,
      ...(finite(r.d) ? { d: r.d } : {}),
    })),
    points: { ...res.points },
    kom: { ...res.kom },
    bonusS: { ...res.bonusS },
  }
}

async function call(path: string, token: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${API_URL}${path}`, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } })
}

/** A response that is worth retrying later (the server or the session, not the race) */
const retryable = (status: number) => status >= 500 || status === 429 || status === 401

/**
 * Bring one race's account copy up to date: create it there if needed, then post the waiting
 * stage results in order. A 409 on a result means the account already moved on (the stage was
 * ridden on another device): the account's state wins and the waiting results are dropped
 */
export async function syncRace(race: LocalRace, getToken: TokenGetter): Promise<RaceSaveStatus> {
  if (race.owner !== currentOwner()) return 'savedLocal'
  if (race.owner === DEVICE) {
    race.upload = undefined
    race.pending = []
    await saveLocalRace(race)
    return 'savedLocal'
  }
  // Earlier versions discarded the upload queue for built-in stages.
  if (!race.accountId && race.stageResults?.length && race.pending.length < race.stageResults.length) {
    const pending = race.pending
    race.pending = race.stageResults.map((results, i) =>
      pending.find(p => p.stage === i + 1) ?? { stage: i + 1, results })
  }
  const token = await getToken()
  if (!canSync(race.owner)) return 'savedLocal'
  if (!token) {
    race.upload = 'queued'
    await saveLocalRace(race)
    return 'saveQueued'
  }
  let status: RaceSaveStatus = 'saved'
  try {
    if (!race.accountId) {
      const res = await call('/races', token, {
        method: 'POST',
        body: JSON.stringify({ clientId: race.clientId, name: race.name, kind: race.kind, difficulty: raceDifficulty({ config: race.config, state: race.initialState }), config: race.config,
          stages: race.stages.map(stage => {
            const { profile } = stage
            if (profile.length <= 2000) return stage
            // Long stages still keep both ends and fit the server's profile limit.
            return { ...stage, profile: Array.from({ length: 2000 }, (_, i) => profile[Math.round(i * (profile.length - 1) / 1999)]) }
          }), state: race.initialState }),
      })
      if (res.ok) {
        race.accountId = ((await res.json()) as { id: string }).id
      } else {
        status = retryable(res.status) ? 'saveQueued' : 'savedLocal'
      }
    }
    while (status === 'saved' && race.accountId && race.pending.length) {
      const p = race.pending[0]
      const res = await call(`/races/${race.accountId}/stages/${p.stage}/result`, token, {
        method: 'POST',
        body: JSON.stringify({ ...(p.rideId ? { rideId: p.rideId } : {}), results: p.results, ...(p.effortH ? { effortH: p.effortH } : {}) }),
      })
      if (res.ok) {
        // The device's state already holds this stage (and maybe later ones still waiting): kept
        race.pending.shift()
      } else if (res.status === 409) {
        const got = await call(`/races/${race.accountId}`, token)
        if (!got.ok) {
          status = retryable(got.status) ? 'saveQueued' : 'savedLocal'
          break
        }
        const remote = (await got.json()) as AccountRaceDetail
        race.state = remote.state
        if (remote.results) {
          const stages = remote.results.sort((a,b) => a.stage - b.stage)
          race.stageResults = stages.map(r => r.results)
          race.stageFinishedAt = stages.map(r => Date.parse(r.at))
          race.completedAt = remote.status === 'finished' ? race.stageFinishedAt.at(-1) : undefined
        }
        race.pending = []
      } else {
        status = retryable(res.status) ? 'saveQueued' : 'savedLocal'
      }
    }
  } catch {
    status = 'saveQueued'
  }
  race.upload = status === 'saved' ? 'done' : status === 'saveQueued' ? 'queued' : undefined
  await saveLocalRace(race)
  return status
}

/** A new race: kept on the device at once, then sent to the account */
export async function createRace(input: NewRace, getToken: TokenGetter): Promise<{ race: LocalRace; status: RaceSaveStatus }> {
  const race: LocalRace = {
    owner: currentOwner(),
    clientId: input.clientId.slice(0, 64),
    name: input.name,
    kind: input.kind,
    config: input.config,
    stages: input.stages,
    initialState: input.state,
    state: input.state,
    pending: [],
    stageResults: [],
    upload: canSync(currentOwner()) ? 'queued' : undefined,
    updatedAt: Date.now(),
  }
  await saveLocalRace(race)
  return { race, status: await syncRace(race, getToken) }
}

/**
 * A ridden stage: applied to the device's state at once (the standings show right away), then
 * sent to the account. Null when the race is not on this device or the stage is not the next one
 */
export async function addStageResult(
  clientId: string,
  res: Pick<RaceResults, 'rows' | 'points' | 'kom' | 'bonusS'>,
  opts: { rideId?: string; effortH?: Record<number, number> },
  getToken: TokenGetter,
): Promise<{ race: LocalRace; status: RaceSaveStatus } | null> {
  const race = await getLocalRace(clientId)
  if (!race || race.state.done >= race.state.stages) return null
  applyFinish(race, res, opts)
  await saveLocalRace(race)
  return { race, status: await syncRace(race, getToken) }
}

/** A stage can outlive its IndexedDB entry. Keep the starting snapshot intact for
 * retries, and only dismiss the results once at least one copy is durable. */
export async function saveStageFinish(
  start: LocalRace, n: number, res: RaceResults, effortH: Record<number, number>,
  getToken: TokenGetter,
): Promise<boolean> {
  if (start.owner !== currentOwner() || start.state.done !== n - 1 || n > start.state.stages) return false
  const local = await getLocalRace(start.clientId)
  if (start.owner !== currentOwner() || (local && local.owner !== start.owner)) return false
  if (local && local.state.done >= n) return true
  const base = local?.state.done === n - 1 ? local : start
  const race = { ...base, pending: [...base.pending], stageFinishedAt: base.stageFinishedAt?.slice() }
  applyFinish(race, res, { effortH })
  const committed = await saveLocalRace(race)
  if (race.owner !== currentOwner()) return false
  if (race.owner === DEVICE) return committed
  const upload = syncRace(race, getToken).catch(() => 'saveQueued' as const)
  return committed || (await upload === 'saved' && race.state.done >= n)
}

function applyFinish(
  race: LocalRace,
  res: Pick<RaceResults, 'rows' | 'points' | 'kom' | 'bonusS'>,
  opts: { rideId?: string; effortH?: Record<number, number> },
) {
  const stage = race.state.done + 1
  race.state = applyStageResults(race.state, res as RaceResults, opts.effortH)
  const at = Date.now()
  if (!race.stageFinishedAt) {
    const synced = accountFinishes()
    race.stageFinishedAt = Array.from({ length: stage - 1 }, (_, i) => synced.get(finishKey(race.clientId, i)) ?? race.updatedAt)
  }
  race.stageFinishedAt[stage - 1] = at
  if (race.state.done === race.stages.length) race.completedAt = at
  const wire = toWire(res)
  race.pending.push({ stage, results: wire, ...(opts.rideId ? { rideId: opts.rideId } : {}), ...(opts.effortH ? { effortH: opts.effortH } : {}) })
  race.stageResults = [...(race.stageResults ?? []).slice(0, stage - 1), wire]
  race.upload = canSync(race.owner) ? 'queued' : undefined
}

/** Retry every queued race (the next open); returns how many are now in step with the account */
export async function flushRaceQueue(getToken: TokenGetter): Promise<number> {
  let ok = 0
  for (const r of await queuedRaces()) if ((await syncRace(r, getToken)) === 'saved') ok++
  return ok
}

/** My races on the account with their summary line; null when logged out, offline or refused */
export async function accountRaces(getToken: TokenGetter): Promise<AccountRace[] | null> {
  const token = await getToken()
  if (!token) return null
  try {
    const res = await call('/races', token)
    return res.ok ? ((await res.json()) as AccountRace[]) : null
  } catch {
    return null
  }
}

type HistoryRow = Pick<AccountRace, 'id' | 'clientId' | 'status' | 'updatedAt'> & { championship: boolean; stageDates?: string[] }

export async function accountChampionshipHistory(getToken: TokenGetter): Promise<HistoryRow[] | null> {
  const token = await getToken()
  if (!token) return null
  try {
    const res = await call('/races/championship-history', token)
    if (res.ok) return await res.json()
    // Older servers match this path as an invalid race UUID.
    if (res.status === 400 || res.status === 404) {
      const races = await accountRaces(getToken)
      return races?.map(r => ({ ...r, championship: /^(worlds|nationals)-/.test(r.clientId) || ('championship' in r && r.championship === true) })) ?? null
    }
  } catch { /* Offline devices retain the last successful history. */ }
  return null
}

/** One race from the account; null when it can't be read */
export async function accountRace(accountId: string, getToken: TokenGetter): Promise<AccountRaceDetail | null> {
  const token = await getToken()
  if (!token) return null
  try {
    const res = await call(`/races/${accountId}`, token)
    return res.ok ? ((await res.json()) as AccountRaceDetail) : null
  } catch {
    return null
  }
}

export type RaceDeleteResult = 'ok' | 'offline' | 'failed'

/** Delete a race from the account (when it is there) and then from the device */
export async function deleteRace(race: LocalRace, getToken: TokenGetter): Promise<RaceDeleteResult> {
  if (race.accountId) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline'
    const token = await getToken()
    if (!token) return 'failed'
    try {
      const res = await call(`/races/${race.accountId}`, token, { method: 'DELETE' })
      if (!res.ok && res.status !== 404) return 'failed'
    } catch {
      return 'offline'
    }
  }
  await deleteLocalRace(race.clientId)
  return 'ok'
}
