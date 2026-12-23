import type { WorkoutReview } from './adaptive-coach'
import { gain } from './achievements'
import { bestPower } from './power-bests'
import { canSync } from '../access'
// Account save for indoor rides (spec C4, C5, E1): POST /v1/rides with the compact track,
// a retry queue for offline or failed uploads (flushed the next time RidePlanner opens with
// the flag), delete on the account, and the heart-rate opt-in. Heart rate leaves the device
// only when the opt-in is on (the server strips it too). Network calls go through `fetch` with
// a token getter, so the lazy indoor chunk needs no change to the shared API client.

import { legacyRecorder } from '../../../backend/src/shared/legacy-recording'
import type { RideRecord } from './recorder'
import { queuedRides, saveRide } from './ride-store'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/v1'

export type TokenGetter = () => Promise<string | null>

/** What the done screen says (UX §5): saved, savedLocal, saveQueued or loginKeep */
export type SaveStatus = 'saved' | 'savedLocal' | 'saveQueued' | 'loginKeep'

export interface RideUpload {
  achievements?: { activityTitle?: string; ascent: number; completed: boolean; power: number[]; race?: boolean; review?: WorkoutReview }
  clientId: string
  finishedTrainer?: boolean
  routeKey: string
  routeId?: string
  startedAt: string
  difficulty: number
  erg: boolean
  startDist: number
  track: { t: number[]; ts: number[]; d: number[]; speed: number[]; w: number[]; rpm: number[]; bpm?: number[] }
}

const r1 = (x: number) => Math.round(x * 10) / 10

// The original trainer flag means sensor mode, including standalone power meters.
// Older queued records predate that flag. Never promote restored or explicitly simulated rides.
export function sensorRecording(ride: RideRecord) {
  return ride.status === 'done' && canSync(ride.owner) && (ride.trainer === true ||
    (ride.trainer === undefined && ride.samples.length >= 2 &&
      legacyRecorder(ride.id, ride.routeKey, ride.startedAt, ride.updatedAt) &&
      ride.samples[0].ts >= ride.startedAt && ride.samples.at(-1)?.ts === ride.updatedAt &&
      ride.samples[ride.samples.length - 1].mt > 0)) &&
    ride.samples.some(sample => (sample.w ?? 0) > 0)
}

/** The compact track: parallel 1 Hz arrays, -1 = no reading (a gap, never a made-up 0) */
export function toUpload(ride: RideRecord, withHr: boolean): RideUpload {
  const s = ride.samples
  const t0 = s[0]?.ts ?? ride.startedAt
  const up: RideUpload = {
    clientId: ride.id.slice(0, 64),
    routeKey: ride.routeKey.slice(0, 64),
    startedAt: new Date(ride.startedAt).toISOString(),
    difficulty: ride.difficulty,
    erg: ride.erg,
    startDist: Math.max(0, r1(s[0]?.dist ?? 0)),
    track: {
      t: s.map((x) => r1(x.mt)),
      ts: s.map((x) => r1((x.ts - t0) / 1000)),
      d: s.map((x) => r1(x.dist)),
      speed: s.map((x) => Math.round(x.speed * 100) / 100),
      w: s.map((x) => x.w ?? -1),
      rpm: s.map((x) => x.rpm ?? -1),
    },
  }
  if (sensorRecording(ride)) {
    up.finishedTrainer = true
  }
  if (canSync(ride.owner)) {
    up.achievements = {
      ...(up.finishedTrainer && ride.activityTitle && { activityTitle: ride.activityTitle }),
      ascent: Math.round(gain(s)), completed: !!ride.coach?.workout?.completed,
      power: bestPower(s).map(value => value ?? 0),
      race: ride.coach?.race, review: ride.coach?.workout,
    }
  }
  if (ride.routeId) up.routeId = ride.routeId
  if (withHr && s.some((x) => x.bpm !== undefined)) up.track.bpm = s.map((x) => x.bpm ?? -1)
  return up
}

async function call(path: string, token: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${API_URL}${path}`, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } })
}

export async function getSaveHr(getToken: TokenGetter): Promise<boolean> {
  const token = await getToken()
  if (!token) return false
  try {
    const res = await call('/rides/settings', token)
    return res.ok ? !!((await res.json()) as { saveHr?: boolean }).saveHr : false
  } catch {
    return false
  }
}

/** Turning it off deletes the heart rate already stored on the account (server side) */
export async function setSaveHr(getToken: TokenGetter, saveHr: boolean): Promise<boolean> {
  const token = await getToken()
  if (!token) return false
  try {
    const res = await call('/rides/settings', token, { method: 'PUT', body: JSON.stringify({ saveHr }) })
    return res.ok
  } catch {
    return false
  }
}

/**
 * Upload one finished ride. Guest and legacy records stay local. Offline or a server
 * error: queued for the next open (saveQueued). A rejected ride stays on the device (savedLocal)
 */
export async function uploadRide(ride: RideRecord, getToken: TokenGetter): Promise<SaveStatus> {
  if (ride.upload === 'done') return 'saved'
  if (!canSync(ride.owner)) return 'savedLocal'
  const token = await getToken()
  if (!canSync(ride.owner)) return 'savedLocal'
  if (!token) {
    ride.upload = 'queued'
    await saveRide(ride)
    return 'saveQueued'
  }
  let status: SaveStatus
  try {
    const withHr = await getSaveHr(async () => token)
    if (!canSync(ride.owner)) return 'savedLocal'
    const res = await call('/rides', token, { method: 'POST', body: JSON.stringify(toUpload(ride, withHr)) })
    if (res.ok) {
      const body = (await res.json()) as { id?: string }
      ride.upload = 'done'
      if (body.id) ride.accountId = body.id
      status = 'saved'
    } else if (res.status >= 500 || res.status === 429 || res.status === 401) {
      ride.upload = 'queued'
      status = 'saveQueued'
    } else {
      ride.upload = undefined
      status = 'savedLocal'
    }
  } catch {
    ride.upload = 'queued'
    status = 'saveQueued'
  }
  await saveRide(ride)
  return status
}

/** Retry every queued upload (the next open); returns how many went through */
export async function flushQueue(getToken: TokenGetter): Promise<number> {
  const rides = await queuedRides()
  let ok = 0
  for (const r of rides) if ((await uploadRide(r, getToken)) === 'saved') ok++
  return ok
}

export type DeleteResult = 'ok' | 'offline' | 'failed'

/** Delete the account copy (C5): ok when it is gone (or was never there), else why not */
export async function deleteRemote(ride: RideRecord, getToken: TokenGetter): Promise<DeleteResult> {
  if (!ride.accountId) return 'ok'
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline'
  const token = await getToken()
  if (!token) return 'failed'
  try {
    const res = await call(`/rides/${ride.accountId}`, token, { method: 'DELETE' })
    return res.ok || res.status === 404 ? 'ok' : 'failed'
  } catch {
    return 'offline'
  }
}

export interface AccountRide {
  id: string
  clientId: string
  startedAt: string
  difficulty: number
  track: { t: number[]; d: number[] }
}

/** My account rides on this route (ghost candidates), [] when logged out or offline */
export async function accountRides(routeKey: string, getToken: TokenGetter): Promise<AccountRide[]> {
  const token = await getToken()
  if (!token) return []
  try {
    const res = await call(`/rides?routeKey=${encodeURIComponent(routeKey)}`, token)
    return res.ok ? ((await res.json()) as AccountRide[]) : []
  } catch {
    return []
  }
}

export interface RideSummary {
  stravaExported?: boolean
  legacyPower?: 'measured' | 'missing' | 'unverified'
  race?: boolean
  review?: WorkoutReview
  best?: (number | null)[]
  finishedTrainer?: boolean
  clientId: string
  startedAt: string
  movingS: number
  distanceM: number
}

/** null distinguishes a device-only view from an empty training week. */
export async function accountSummaries(getToken: TokenGetter, before?: number, period = 28): Promise<RideSummary[] | null> {
  try {
    const token = await getToken()
    if (!token) return null
    const signal = typeof AbortSignal !== 'undefined' ? AbortSignal.timeout?.(6000) : undefined
    const query = before === undefined ? '' : '?before=' + encodeURIComponent(new Date(before).toISOString()) + (period === 28 ? '' : '&days=' + period)
    const res = await call('/rides/recent' + query, token, { signal })
    if (!res.ok) return null
    const data: unknown = await res.json()
    return Array.isArray(data) ? data.filter(row => typeof row?.clientId === 'string'
      && typeof row.startedAt === 'string' && Number.isFinite(Date.parse(row.startedAt))
      && Number.isFinite(row.movingS) && row.movingS > 0
      && Number.isFinite(row.distanceM) && row.distanceM >= 0) : null
  } catch {
    return null
  }
}
