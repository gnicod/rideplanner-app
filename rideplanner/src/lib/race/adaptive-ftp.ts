// Race calibration uses sustained, terrain-filtered effort. The optional profile
// estimate uses the original 1 Hz recording, including coasting and attacks.
import type { Field } from './riders'

export const MIN_FTP_W = 50
export const MAX_FTP_W = 700
export const PEDAL_MIN_W = 25
export const MIN_ESTIMATE_SECONDS = 180
export const INITIAL_WKG = 2.5
export const TAU_S = 85
export const GUEST_FTP_KEY = 'rideplanner:guest-ftp-w'

const CANDIDATE_WINDOWS_S = [60, 120, 180, 240, 300, 360, 480, 600, 720, 900, 1200, 1800, 2700, 3600] as const

export interface AdaptiveState {
  baseFtpW: number
  currentFtpW: number
  efforts: number[]
  learned: boolean
  settledW?: number
  openingW?: number
  risingAt?: number
  activeS: number
  secAcc: number
  secWork: number
  samplesW: number[]
}

export function makeAdaptiveState(baseFtpW: number, learned = false): AdaptiveState {
  return {
    baseFtpW,
    currentFtpW: baseFtpW,
    efforts: [],
    learned,
    activeS: 0,
    secAcc: 0,
    secWork: 0,
    samplesW: [],
  }
}

/** Critical-power duration factor relative to 60 min: ~0.95 at 20 min, 1.00 at 60 min, ~0.87 at 8 min */
export function ftpFactor(durationS: number): number {
  if (durationS >= 3600) return 1
  const d = Math.max(1, durationS)
  return (1 + TAU_S / 3600) / (1 + TAU_S / d)
}

/** Max mean power across sliding windows >= minSeconds; null when under minSeconds or < 50 W */
export function estimateFtpFromPower(samplesW: readonly number[], minSeconds = MIN_ESTIMATE_SECONDS): number | null {
  const n = samplesW.length
  if (n < minSeconds) return null
  const windows: number[] = []
  for (const w of CANDIDATE_WINDOWS_S) {
    if (w >= minSeconds && w <= n) windows.push(w)
  }
  if (!windows.includes(n)) windows.push(n)

  let bestFtp = 0
  for (const w of windows) {
    let sum = 0
    for (let i = 0; i < w; i++) sum += samplesW[i]
    let maxSum = sum
    for (let i = w; i < n; i++) {
      sum += samplesW[i] - samplesW[i - w]
      if (sum > maxSum) maxSum = sum
    }
    const est = (maxSum / w) * ftpFactor(w)
    if (est > bestFtp) bestFtp = est
  }
  const rounded = Math.round(bestFtp)
  if (rounded < MIN_FTP_W) return null
  return Math.min(MAX_FTP_W, rounded)
}

/** Record actual watts independently from calibration eligibility */
export function recordAdaptiveStep(state: AdaptiveState, dt: number, userPowerW: number, grade = 0): void {
  if (dt <= 0) return
  const w = Number.isFinite(userPowerW) ? Math.max(0, userPowerW) : 0
  let rem = dt
  while (rem > 1e-9) {
    const need = 1 - state.secAcc
    if (rem + 1e-9 >= need) {
      state.secWork += w * need
      const sample = Math.round(state.secWork)
      state.samplesW.push(sample)
      // Older saved races only have samplesW. Do not mix in their unfiltered history.
      state.efforts ??= []
      if (sample >= PEDAL_MIN_W && grade > -0.02) {
        state.activeS++
        state.efforts.push(sample)
        if (state.efforts.length > 90) state.efforts.shift()
      }
      state.secAcc = 0
      state.secWork = 0
      rem -= need
    } else {
      state.secAcc += rem
      state.secWork += w * rem
      rem = 0
    }
  }
}

export interface AdaptiveTickInput {
  state: AdaptiveState
  isItt: boolean
  grade: number
  draft: number
  dropped: boolean
  progress: number
  courseLengthM: number
  easyRoad?: boolean
}

/** A trimmed mean rejects brief attacks. Never feed personal bests back into a live field. */
export function nextAdaptiveFtp(input: AdaptiveTickInput): number {
  const { state, progress, courseLengthM, draft, dropped, isItt } = input
  const current = state.currentFtpW
  const n = state.efforts?.length ?? 0
  const opening = Math.max(5, Math.min(30, courseLengthM / 100))
  // A low opening needs a quick downward correction before the draft is lost.
  const slowStart = state.efforts?.[0] < state.baseFtpW * 0.6
  if (progress >= 0.8 || n < (slowStart ? 3 : Math.ceil(opening / 3)) || input.grade <= -0.02 ||
      (state.samplesW.at(-1) ?? 0) < PEDAL_MIN_W) return current

  // Once an opening pace exists, quarantine isolated surges even while
  // the window is still filling. A sustained step can still correct a slow start.
  const sorted = state.efforts.slice().sort((a, b) => a - b)
  const baseline = sorted[Math.floor(n * 0.35)]
  const high = sorted.findIndex(w => w > baseline * 1.35)
  if (high >= 0 && n - high <= 25) sorted.length = high
  const trim = Math.floor(sorted.length * 0.3)
  const middle = sorted.slice(trim, sorted.length - trim)
  const sustained = middle.reduce((a, b) => a + b, 0) / middle.length
  const target = sustained / 0.96
  const elapsed = state.activeS / opening
  const sheltered = !isItt && !dropped && draft < 0.85
  // A ramp is a sustained increase across several minutes, not a single
  // attack. Extend calibration only while the opening effort is still rising.
  if (n >= 30) state.openingW ??= sustained
  if (state.settledW === undefined && n >= 80 && state.openingW &&
      sustained > state.openingW * 1.12 && elapsed >= 4) {
    const median = (a: number[]) => a.sort((a, b) => a - b)[Math.floor(a.length / 2)]
    const early = median(state.efforts.slice(0, 30))
    const recent = median(state.efforts.slice(-30))
    if (recent > early * 1.04 && recent < early * 1.45) state.risingAt = state.activeS
  }
  const warming = state.risingAt !== undefined && state.activeS - state.risingAt < 110
  // Once settled, only a sustained mismatch can change the field, by at most
  // 5% in total. The anchor cannot drift over repeated attacks or tactical lulls.
  if ((!warming && (elapsed >= 10 || progress >= 0.5)) || progress >= 0.74) state.settledW ??= current
  if (state.settledW !== undefined) {
    if (n < 80 || Math.abs(target / current - 1) < 0.15 || (!isItt && !dropped && target < current)) return current
  }
  // Short Easy races can end before a returning rider finishes warming up.
  // Seed the field from history, then let today's effort set the pace.
  const historyWeight = input.easyRoad ? Math.max(0, Math.min(1, (courseLengthM - 3000) / 5000)) : 1
  const useHistory = state.learned && historyWeight > 0
  if (target < current && !isItt && !dropped && (elapsed >= 4 || (sheltered && (useHistory || elapsed >= 1)))) return current
  // Give an established rating more weight when opening in the wheels.
  // A hard sustained effort can supersede an easy training ride in history.
  const stronger = n >= 60 && target > state.baseFtpW * 1.15
  // Do not drag a returning rider back to yesterday's pace during a gentle roll-out.
  const easingIn = slowStart && target < state.baseFtpW * 0.85
  const prior = useHistory && !dropped && !stronger && !easingIn ? 0.65 * historyWeight : 0
  let want = target * (1 - prior) + state.baseFtpW * prior
  if (state.settledW !== undefined) want = Math.max(state.settledW * 0.95, Math.min(state.settledW * 1.05, want))
  const rate = state.settledW !== undefined ? 0.005 : slowStart && n < 15 && want < current ? 0.32 : elapsed < 1 ? 0.09 : elapsed < 4 ? 0.025 : 0.008
  return Math.max(MIN_FTP_W, Math.min(MAX_FTP_W, Math.max(current * (1 - rate), Math.min(current * (1 + rate), want))))
}

/** Scale an existing field's W/kg and CP to match a target user FTP (W) */
export function scaleFieldToFtp(field: Field, targetFtpW: number): Field {
  const user = field.riders.find((r) => r.isUser)
  if (!user || user.cp <= 0) return field
  const clamped = Math.max(MIN_FTP_W, Math.min(MAX_FTP_W, targetFtpW))
  const ratio = clamped / user.cp
  return {
    ...field,
    riders: field.riders.map((p) => ({
      ...p,
      ftpWkg: p.ftpWkg * ratio,
      cp: p.cp * ratio,
      sprintW: p.sprintW * ratio,
      wPrimeJ: p.isUser ? p.wPrimeJ : p.wPrimeJ * ratio,
    })),
  }
}

function defaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

export function readGuestFtpW(storage: Storage | null = defaultStorage()): number | null {
  if (!storage) return null
  try {
    const raw = storage.getItem(GUEST_FTP_KEY)
    if (!raw) return null
    const n = Number(raw)
    return Number.isInteger(n) && n >= MIN_FTP_W && n <= MAX_FTP_W ? n : null
  } catch {
    return null
  }
}

export function writeGuestFtpW(ftpW: number | null, storage: Storage | null = defaultStorage()): void {
  if (!storage) return
  try {
    if (ftpW === null) storage.removeItem(GUEST_FTP_KEY)
    else {
      const clamped = Math.round(Math.max(MIN_FTP_W, Math.min(MAX_FTP_W, ftpW)))
      storage.setItem(GUEST_FTP_KEY, String(clamped))
    }
  } catch {
    // Blocked storage: ignore
  }
}
