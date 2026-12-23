import { request } from './coach-request'
import type { TokenGetter } from './ride-sync'
import { localDate, validSteps, type IndoorWorkout, type CoachContext } from './workout'

export interface Connection {
  enabled: boolean
  connected: boolean
  athleteId?: string
  calendarRead?: boolean
  oauth?: boolean
  oauthOrigin?: string | null
  personal?: boolean
}

export type Readiness = NonNullable<CoachContext['readiness']> & {
  ctl: number | null
  atl: number | null
  signals: { key: 'form' | 'sleep' | 'hrv' | 'restingHR' | 'ramp'; value: number; impact: 'good' | 'neutral' | 'bad' }[]
}

export interface OutdoorRide {
  id: string
  startedAt: string
  movingS: number
  distanceM: number
  load: number | null
  title?: string
  indoor?: boolean
  gain?: number
  watts?: number
  normalized?: number
  maxWatts?: number
  hr?: number
  rpm?: number
  ftp?: number
  compliance?: number
  powerZones?: number[]
  hrZones?: number[]
}

type InputStatus = { key: 'form' | 'sleep' | 'hrv' | 'restingHR' } & (
  | { state: 'ready' }
  | { state: 'missing'; lastDate: string | null }
  | { state: 'baseline'; daysNeeded: number }
)

export interface TrainingLoad {
  ctl: number | null
  atl: number | null
  form: number | null
}

export interface IntervalsData {
  calendarState?: 'ready' | 'offline' | 'reconnect'
  scheduled?: { date: string; name: string; seconds: number | null; workout: IndoorWorkout | null } | null
  load?: TrainingLoad | null
  pendingSignals?: InputStatus[] | null
  state: 'disabled' | 'unlinked' | 'connected' | 'reconnect' | 'offline'
  readiness: Readiness | null
  rides: OutdoorRide[]
  ftp: number | null
  wellnessAvailable: boolean
  activitiesAvailable: boolean
}

type Context = Omit<IntervalsData, 'state'> & Connection & { date: string }

export async function intervalsContext(getToken: TokenGetter, date = localDate(), planned = false): Promise<IntervalsData> {
  const empty = { rides: [], readiness: null, ftp: null, wellnessAvailable: false, activitiesAvailable: false }
  const result = await request<Context>('/intervals/context?date=' + encodeURIComponent(date) + (planned ? '&planned=1' : ''), getToken, {
    signal: typeof AbortSignal !== 'undefined' ? AbortSignal.timeout?.(10000) : undefined, cache: 'no-store',
  })
  if (!result.ok) return { ...empty, state: result.status === 409 ? 'reconnect' : result.status === 404 ? 'disabled' : 'offline' }
  const data = result.data
  if (!data.enabled) return { ...empty, state: 'disabled' }
  if (!data.connected) return { ...empty, state: 'unlinked' }
  if (date !== data.date || !Array.isArray(data.rides)) return { ...empty, state: 'offline' }
  const scheduled = data.scheduled
  if (!planned || scheduled?.date !== date || typeof scheduled.name !== 'string') data.scheduled = null
  else if (scheduled.workout && (scheduled.workout.date !== date || !validSteps(scheduled.workout))) scheduled.workout = null
  const r = data.readiness
  const readiness = r?.date === date && r.score >= 0 && r.score <= 100 && ['go', 'easy', 'rest'].includes(r.verdict)
    && ['medium', 'high'].includes(r.confidence) && Array.isArray(r.signals) ? r : null
  return { ...data, state: 'connected', readiness }
}

const STATE = 'rideplanner:intervals-state'
export type LinkFailure = 'denied' | 'expired' | 'permissions' | 'refused' | 'failed'
let pending: { code: string; state: string } | 'denied' | 'expired' | null = null

// Run before Auth0 and telemetry. Never save the OAuth code in browser storage.
export function captureIntervalsCallback() {
  if (location.pathname !== '/ride/intervals-callback') return
  const params = new URLSearchParams(location.search)
  history.replaceState(null, '', '/ride/#/connections')
  pending = params.get('error') === 'access_denied' ? 'denied' : 'expired'
  try {
    const state = params.get('state')
    const code = params.get('code')
    const expected = sessionStorage.getItem(STATE)
    sessionStorage.removeItem(STATE)
    if (!params.has('error') && code && state && state === expected) pending = { code, state }
  } catch { /* Missing state fails closed. */ }
}

export async function startIntervals(getToken: TokenGetter, calendar = false, read = false) {
  const params = new URLSearchParams()
  if (calendar) params.set('calendar', '1')
  if (read) params.set('read', '1')
  const result = await request<{ url: string }>('/intervals/connect' + (params.size ? '?' + params : ''), getToken, { method: 'POST' })
  if (!result.ok) return false
  try {
    const url = new URL(result.data.url)
    const state = url.searchParams.get('state')
    if (url.origin !== 'https://intervals.icu' || url.pathname !== '/oauth/authorize' || !state) return false
    sessionStorage.setItem(STATE, state)
    location.assign(url.href)
    return true
  } catch {
    return false
  }
}

export async function loadConnection(getToken: TokenGetter): Promise<{ connection: Connection | null; failure: LinkFailure | null }> {
  const callback = pending
  pending = null
  let failure: LinkFailure | null = typeof callback === 'string' ? callback : null
  if (callback && typeof callback !== 'string') {
    const res = await request<Connection>('/intervals/exchange', getToken, {
      method: 'POST', body: JSON.stringify(callback), cache: 'no-store', redirect: 'error',
    })
    if (res.ok && res.data.connected) return { connection: res.data, failure: null }
    if (!res.ok && res.status === 422) failure = 'permissions'
    else if (!res.ok && res.status === 403) failure = 'refused'
    else if (!res.ok && res.status === 400) failure = 'expired'
    else failure = 'failed'
  }
  const res = await request<Connection>('/intervals/status', getToken, { cache: 'no-store' })
  if (!res.ok) return { connection: null, failure: failure ?? 'failed' }
  return { connection: res.data, failure: res.data.connected ? null : failure }
}

export async function linkPersonal(getToken: TokenGetter, athleteId: string, apiKey: string, read = false) {
  const result = await request<Connection>('/intervals/personal' + (read ? '?read=1' : ''), getToken, {
    method: 'POST', body: JSON.stringify({ athleteId, apiKey }),
  })
  return result.ok ? result.data : null
}

export async function disconnectIntervals(getToken: TokenGetter) {
  return (await request('/intervals/connection', getToken, { method: 'DELETE' })).ok
}
