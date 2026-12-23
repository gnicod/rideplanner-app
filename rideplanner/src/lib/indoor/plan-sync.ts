import { currentOwner, DEVICE } from '../access'
import { request } from './coach-request'
import { HISTORY_MS, summarizeRide, trainingHistory, type DailyHistory } from './daily-coach'
import type { IntervalsData } from './intervals'
import { recentRideSummaries } from './ride-store'
import { accountSummaries, type TokenGetter } from './ride-sync'
import type { TrainingPlan } from './weekly-plan'

export async function readHistory(owner: string, getToken: TokenGetter, ftp: number | null | undefined, direct: Promise<IntervalsData> | IntervalsData) {
  const [device, account, data] = await Promise.all([
    recentRideSummaries(owner, Date.now() - HISTORY_MS, ride => summarizeRide(ride, ftp)),
    accountSummaries(getToken),
    direct,
  ])
  const asOf = Date.now()
  return { asOf, direct: data, localOnly: account === null, rides: trainingHistory(device, account, asOf, data.rides) }
}

export interface SavedPlan {
  plan: TrainingPlan | null
  history?: DailyHistory
}

// A failed read is distinct from an explicitly empty plan. Only the latter
// offers creation, so a temporary failure can't overwrite an existing goal.
export async function readPlan(owner: string, getToken: TokenGetter, ftp: number | null | undefined,
  direct: IntervalsData, history?: DailyHistory): Promise<SavedPlan | null> {
  if (owner === DEVICE) {
    try {
      const plan: TrainingPlan | null = JSON.parse(localStorage.getItem('rideplanner:device:plan') ?? 'null')
      return { plan, history: history ?? (plan ? await readHistory(owner, getToken, ftp, direct) : undefined) }
    } catch { return null }
  }
  const res = await request<{ plan: TrainingPlan | null }>('/rides/plan', getToken, {
    cache: 'no-store', signal: typeof AbortSignal !== 'undefined' ? AbortSignal.timeout?.(6000) : undefined,
  })
  if (!res.ok) return null
  const { plan } = res.data
  return { plan, history: history ?? (plan ? await readHistory(owner, getToken, ftp, direct) : undefined) }
}

export async function savePlan(getToken: TokenGetter, plan: TrainingPlan | null) {
  if (currentOwner() === DEVICE) {
    try {
      localStorage.setItem('rideplanner:device:plan', JSON.stringify(plan))
      return true
    } catch { return false }
  }
  return (await request('/rides/plan', getToken, plan
    ? { method: 'PUT', body: JSON.stringify(plan) }
    : { method: 'DELETE' })).ok
}
