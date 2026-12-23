import { apiClient } from '../../services/api-client'
import { canSync, currentOwner, scopedKey } from '../access'
import { bestPower, EFFORTS } from '../indoor/power-bests'
import { recentRideSummaries } from '../indoor/ride-store'
import { ftpFactor, INITIAL_WKG, MAX_FTP_W, MIN_FTP_W } from './adaptive-ftp'
import type { Race } from './race'

export interface RatingEffort {
  at: number
  watts: number
  estimate: number
  seconds: number
}

interface Rating {
  efforts: RatingEffort[]
  watts: number
  races: number
  updated: number
}

const MONTH = 30 * 86400_000
const clamp = (w: number) => Math.round(Math.max(MIN_FTP_W, Math.min(MAX_FTP_W, w)))
const key = () => scopedKey('rideplanner:race-rating-v1')

// Keep the newest eight observations. The same race arriving via a retry
// or a second tab must never count twice towards confidence.
export function mergeRating(entries: RatingEffort[], now: number): Rating | null {
  const valid = entries.filter(e => Number.isSafeInteger(e?.at) && e.at > now - 3 * MONTH && e.at <= now + 300_000 &&
    Number.isInteger(e.watts) && e.watts === clamp(e.watts) &&
    Number.isInteger(e.estimate) && (e.estimate === 0 || e.estimate === clamp(e.estimate)) &&
    Number.isInteger(e.seconds) && e.seconds >= 0 && e.seconds <= 86400)
  const efforts = [...new Map(valid.map(e => [e.at, e])).values()].sort((a, b) => a.at - b.at).slice(-8)
  if (!efforts.length) return null
  const watts = efforts.reduce((w, e) => 0.6 * w + 0.4 * e.watts, efforts[0].watts)
  return { watts: clamp(watts), races: efforts.length, updated: efforts.at(-1)!.at, efforts }
}

export function readRating(): Rating | null {
  try {
    const value = JSON.parse(localStorage.getItem(key()) ?? 'null')
    if (!value) return null
    return mergeRating(value.efforts ?? [{ at: value.updated, watts: value.watts, seconds: 0, estimate: 0 }], Date.now())
  } catch { /* Storage is optional. */ }
  return null
}

/** Use the best sustained effort from recent completed local recordings, never a peak sprint. */
export async function historyWatts(owner: string): Promise<number | null> {
  const values = await recentRideSummaries(owner, Date.now() - MONTH, ride => {
    const best = bestPower(ride.samples)
    return Math.max(...EFFORTS.map((seconds, i) => seconds >= 300 ? (best[i] ?? 0) * ftpFactor(seconds) : 0))
  })
  const best = Math.max(0, ...values)
  return best >= MIN_FTP_W ? clamp(best) : null
}

export function raceSeed(kg: number, history: number | null) {
  const watts = readRating()?.watts ?? history
  return { ftpW: clamp(watts ?? INITIAL_WKG * kg), learned: watts !== null }
}

/** Result adjustments are modest, difficulty-relative and only affect future starts. */
export function rateRace(race: Race, place: number, previous: Rating | null, now: number, estimate = 0): Rating | null {
  const { data } = race
  const e = data.effort
  if (!e || e.seconds < 180 || (data.adaptive && data.adaptive.activeS < 90)) return null
  const watts = data.field.riders[data.userId].cp
  const expected = { easy: 0.12, normal: 0.34, hard: 0.56, pro: 0.76 }[data.config.tier ?? 'normal']
  const result = expected - (place - 1) / Math.max(1, data.riders.length - 1)
  const signal = (ratio: number) => Math.max(-1, Math.min(1, ratio))
  const climb = e.climbS >= 90 ? signal(e.climbW / e.climbS / watts - 1) : 0
  const late = e.lateS >= 60 ? signal(e.lateW / e.lateS / watts - 0.9) : 0
  const bunch = data.tt ? 0 : e.bunch / e.seconds - 0.7
  const sprint = e.sprintW > watts ? signal(e.sprintW / watts - 2.5) : 0
  const adjustment = 0.06 * result + 0.02 * (climb + late + bunch) + 0.01 * sprint
  const effort = {
    watts: clamp(watts * (1 + adjustment)), at: now, estimate,
    seconds: Math.min(86400, Math.round(data.adaptive?.activeS ?? e.seconds)),
  }
  return mergeRating([...(previous?.efforts ?? []), effort], now)
}

function writeRating(rating: Rating) {
  try { localStorage.setItem(key(), JSON.stringify(rating)) } catch { /* Private browsing. */ }
}

export async function syncRating(owner: string, local = readRating()) {
  if (!canSync(owner)) return
  try {
    const remote = await apiClient.syncRaceRating(owner, local?.efforts ?? [])
    if (!canSync(owner)) return
    const merged = mergeRating([...(readRating()?.efforts ?? []), ...remote], Date.now())
    if (merged) writeRating(merged)
  } catch { /* Keep offline results. Retry on reconnect or the next race. */ }
}

export function rememberRace(race: Race, place: number, estimate = 0) {
  const rating = rateRace(race, place, readRating(), Date.now(), estimate)
  if (rating) {
    writeRating(rating)
    void syncRating(currentOwner(), rating)
  }
  return rating
}

/** Confidence describes repeatability, not a medical or laboratory test. */
export function ftpSuggestion(rating: Rating | null, current: number) {
  const recent = (rating?.efforts ?? []).filter(e => e.estimate > 0).slice(-3)
  const matching = recent.filter(e => Math.abs(e.estimate / current - 1) <= 0.1)
  const sustained = matching.filter(e => e.seconds >= 480)
  const confidence = sustained.length === 3 && sustained.some(e => e.seconds >= 1200) ? 'high' as const
    : matching.length >= 2 && sustained.length > 0 ? 'moderate' as const : 'low' as const
  const ftpW = matching.length ? Math.round(matching.reduce((sum, e) => sum + e.estimate, 0) / matching.length) : current
  return { confidence, ftpW, count: matching.length || 1 }
}
