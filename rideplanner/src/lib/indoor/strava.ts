import { flagOn } from '../../config/flags'
import { canSync, currentOwner } from '../access'
import { request } from './coach-request'
import type { TokenGetter } from './ride-sync'

export interface StravaStatus { enabled: boolean; connected: boolean }
export interface StravaJob {
  rideId: string
  title?: string
  description?: string
  startedAt: string
  movingS: number
  elapsedS?: number
  distanceM?: number
  gaps?: [number, number][]
  phase: 'ready' | 'sending' | 'processing' | 'done' | 'duplicate' | 'failed' | 'unknown'
  activityId: string | null
}

const PENDING = 'rideplanner:strava-link'
export const RIDE_ID = /^ride-\d{10,16}-[a-z0-9]{1,10}$/
type Callback = { rideId: string | null; code: string; state: string; scope: string }
let callback: Callback | 'denied' | null = null

// Run before Auth0 or analytics. Only a same-tab challenge can select a ride.
// The code never goes into storage, a route, or a request URL.
export function captureStravaCallback() {
  if (location.pathname !== '/ride/strava-callback') return
  const params = new URLSearchParams(location.search)
  history.replaceState(null, '', '/ride/#/strava')
  callback = 'denied'
  try {
    const saved = sessionStorage.getItem(PENDING)
    sessionStorage.removeItem(PENDING)
    if (!saved) return
    const { state, rideId } = JSON.parse(saved)
    if (!state || state !== params.get('state')) return
    if (rideId === null) history.replaceState(null, '', '/ride/#/connections')
    else if (typeof rideId === 'string' && RIDE_ID.test(rideId)) history.replaceState(null, '', '/ride/#/strava/' + rideId)
    else return
    const code = params.get('code')
    const scope = params.get('scope')
    if (!params.has('error') && code && scope?.split(/[, ]+/).includes('activity:write')) {
      callback = { rideId, state, code, scope }
    }
  } catch { /* Missing or blocked storage fails closed. */ }
}

async function api<T>(getToken: TokenGetter, path: string, body?: object, method = body ? 'POST' : 'GET', language?: string) {
  const owner = currentOwner()
  if (!flagOn('stravaupload') || !canSync(owner)) return null
  const response = await request<T>('/strava/' + path, async () => {
    const token = await getToken()
    return canSync(owner) ? token : null
  }, {
    method, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout?.(40000),
    headers: language ? { 'Accept-Language': language } : undefined,
    body: body && JSON.stringify(body),
  })
  return response.ok && canSync(owner) ? response.data : null
}

export const stravaStatus = (token: TokenGetter) => api<StravaStatus>(token, 'status')
export const disconnectStrava = (token: TokenGetter) => api<object>(token, 'connection', undefined, 'DELETE')

export async function connectStrava(token: TokenGetter, rideId: string | null) {
  // Explicit null means Settings. A missing or malformed ride must never select this flow.
  if (rideId !== null && !RIDE_ID.test(rideId)) return false
  const result = rideId === null
    ? await api<{ url: string }>(token, 'connection', undefined, 'POST')
    : await api<{ url: string }>(token, 'connect', { rideId })
  if (!result) return false
  try {
    const url = new URL(result.url)
    const state = url.searchParams.get('state')
    if (url.origin !== 'https://www.strava.com' || url.pathname !== '/oauth/authorize' || !state ||
      url.searchParams.get('scope') !== 'activity:write' ||
      url.searchParams.get('redirect_uri') !== location.origin + '/ride/strava-callback') return false
    sessionStorage.setItem(PENDING, JSON.stringify({ state, rideId }))
    location.assign(url.href)
    return true
  } catch { return false }
}

export async function finishStravaLink(token: TokenGetter, rideId: string | null) {
  const pending = callback
  callback = null
  if (!pending) return null
  if (pending === 'denied' || pending.rideId !== rideId) return 'denied'
  const { code, state, scope } = pending
  const result = rideId === null
    ? await api<StravaStatus>(token, 'connection/exchange', { code, state, scope })
    : await api<StravaStatus>(token, 'exchange', pending)
  return result?.connected ? 'linked' : 'failed'
}

export async function stravaJob(token: TokenGetter, rideId: string, send = false, language?: string, previewedDescription?: string) {
  if (!RIDE_ID.test(rideId)) return null
  const job = await api<StravaJob>(token, send ? 'uploads' : 'uploads/' + rideId, send ? { rideId, previewedDescription } : undefined, undefined, language)
  if (job?.rideId !== rideId) return null
  if (job.phase === 'done' && !/^[1-9]\d{0,19}$/.test(job.activityId ?? '')) return null
  return job
}
