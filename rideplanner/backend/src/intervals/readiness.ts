// Port of IntervalAI web/src/lib/readiness.ts. No model call or stored wellness history.
// Differences: no carry-forward of old readings, no score on fewer than two signals,
// and no calendar override of the readiness verdict. The rider chooses how to adapt.
type Row = Record<string, unknown>
export type Signal = 'form' | 'hrv' | 'sleep' | 'restingHR' | 'ramp'
type Impact = 'good' | 'neutral' | 'bad'

export function rows(input: unknown): Row[] {
  return Array.isArray(input)
    ? input.filter((row): row is Row => !!row && typeof row === 'object' && !Array.isArray(row))
    : []
}

export function dayOffset(date: string, days: number) {
  return new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10)
}

function value(row: Row, keys: string[], min: number, max: number) {
  for (const key of keys) {
    const n = row[key]
    if (typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max) return n
  }
  return null
}

const mean = (series: number[]) => series.reduce((sum, n) => sum + n, 0) / series.length
const positive = (n: number | null): n is number => n !== null
const sleep = (row: Row) => value(row, ['sleepSecs', 'sleep_secs'], 1, 86400)
const pulse = (row: Row) => value(row, ['restingHR', 'resting_hr'], 1, 250)
const variability = (row: Row) => value(row, ['hrv', 'rmssd'], 1, 1000)

const load = (row: Row, key: 'ctl' | 'atl') => value(row, [key], 0, 2000)
const BASELINE_DAYS = 5

export function readinessReport(input: unknown, date: string) {
  const oldest = dayOffset(date, -28)
  const days = new Map<string, Row>()
  for (const row of rows(input)) {
    if (typeof row.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.id) && row.id >= oldest && row.id <= date) {
      days.set(row.id, row)
    }
  }
  const today = days.get(date) ?? {}
  days.delete(date)
  const history = [...days.values()]
  const signals: { key: Signal; impact: Impact; value: number }[] = []
  let points = 70
  function add(
    key: Signal,
    n: number,
    delta: number,
    impact: Impact = delta < 0 ? 'bad' : delta > 0 ? 'good' : 'neutral',
  ) {
    points += delta
    signals.push({ key, value: Math.round(n * 10) / 10, impact })
  }

  const ctl = load(today, 'ctl')
  const atl = load(today, 'atl')
  if (ctl !== null && atl !== null) {
    const form = ctl - atl
    add('form', form, form > 5 ? 10 : form >= -10 ? 5 : form >= -20 ? -10 : form >= -30 ? -22 : -35)
  }

  const hrv = variability(today)
  const baselines = history.map(variability).filter(positive)
  if (hrv !== null && baselines.length >= BASELINE_DAYS) {
    const base = mean(baselines)
    const sd = Math.sqrt(baselines.reduce((s, n) => s + (n - base) ** 2, 0) / (baselines.length - 1))
    const z = (hrv - base) / Math.max(sd, base * 0.1, 3)
    const delta = z >= 0.5 ? 10 : z <= -2 ? -25 : z <= -1 ? -15 : z < -0.5 ? -5 : 0
    add('hrv', hrv, delta, delta === -5 ? 'neutral' : undefined)
  }

  const seconds = sleep(today)
  if (seconds !== null) {
    const past = history.map(sleep).filter(positive)
    const usual = past.length >= 5 ? mean(past) / 3600 : 7.5
    const h = seconds / 3600
    const delta = h < 5 ? -20 : h < 6 ? -10 : h >= usual + 0.5 || h >= 8 ? 5 : h < usual - 1 ? -5 : 0
    add('sleep', h, delta, delta === -5 ? 'neutral' : undefined)
  }

  const hr = pulse(today)
  const pastHR = history.map(pulse).filter(positive)
  if (hr !== null && pastHR.length >= BASELINE_DAYS) {
    const diff = hr - mean(pastHR)
    add('restingHR', hr, diff >= 8 ? -15 : diff >= 5 ? -10 : diff <= -3 ? 3 : 0)
  }

  if (signals.length < 2) {
    // Explain missing inputs without sending past measurements or treating yesterday as today.
    function status(key: Exclude<Signal, 'ramp'>, hasReading: (row: Row) => boolean, baseline?: number) {
      if (signals.some((s) => s.key === key)) return { key, state: 'ready' as const }
      if (hasReading(today) && baseline !== undefined) {
        return { key, state: 'baseline' as const, daysNeeded: BASELINE_DAYS - baseline }
      }
      const lastDate = [...days]
        .filter(([, row]) => hasReading(row))
        .map(([day]) => day)
        .sort()
        .at(-1)
      return { key, state: 'missing' as const, lastDate: lastDate ?? null }
    }
    const pendingSignals = [
      status('form', (row) => load(row, 'ctl') !== null && load(row, 'atl') !== null),
      status('sleep', (row) => sleep(row) !== null),
      status('hrv', (row) => variability(row) !== null, baselines.length),
      status('restingHR', (row) => pulse(row) !== null, pastHR.length),
    ]
    return { readiness: null, pendingSignals }
  }
  const confidence = signals.length >= 3 ? 'high' : 'medium'
  const ramp = value(today, ['rampRate', 'ramp_rate'], -1000, 1000)
  if (ramp !== null && ramp > 7) add('ramp', ramp, -5)
  const score = Math.round(Math.max(0, Math.min(100, points)))
  const verdict = score >= 65 ? 'go' : score >= 45 ? 'easy' : 'rest'
  return { readiness: { date, score, verdict, confidence, signals, ctl, atl }, pendingSignals: null }
}

export function readiness(input: unknown, date: string) {
  return readinessReport(input, date).readiness
}

export const CYCLING = new Set([
  'Ride',
  'GravelRide',
  'MountainBikeRide',
  'EBikeRide',
  'EMountainBikeRide',
  'Handcycle',
  'Velomobile',
  'VirtualRide',
])

// Each historical score uses the
// preceding 28 days, never readings from later in the displayed period.
export function trainingLoad(row: Row) {
  const ctl = load(row, 'ctl')
  const atl = load(row, 'atl')
  const form = ctl === null || atl === null ? null : Math.round((ctl - atl) * 10) / 10
  return { ctl, atl, form }
}

export function trainingTrend(input: unknown, end: string, count = 28) {
  const records = rows(input)
  const byDate = new Map(records.map((row) => [row.id, row]))
  return Array.from({ length: count }, (_, i) => {
    const date = dayOffset(end, i + 1 - count)
    const row = byDate.get(date)
    return {
      date,
      ...trainingLoad(row ?? {}),
      score: row ? (readiness(records, date)?.score ?? null) : null,
      ...(row && variability(row) !== null && { hrv: variability(row) }),
      ...(row && sleep(row) !== null && { sleep: sleep(row)! / 3600 }),
      ...(row && pulse(row) !== null && { restingHR: pulse(row) }),
    }
  })
}

function rideMetrics(row: Row) {
  const values = {
    gain: value(row, ['total_elevation_gain'], 0, 100000),
    watts: value(row, ['icu_average_watts', 'average_watts'], 1, 3000),
    normalized: value(row, ['icu_weighted_avg_watts', 'weighted_average_watts'], 1, 3000),
    maxWatts: value(row, ['max_watts'], 1, 4000),
    hr: value(row, ['average_heartrate'], 20, 260),
    rpm: value(row, ['average_cadence'], 1, 250),
    ftp: value(row, ['icu_ftp'], 50, 700),
    compliance: value(row, ['compliance', 'icu_compliance'], 0, 1000),
  }
  const zones = (data: unknown) =>
    Array.isArray(data)
      ? data.slice(0, 10).map((item: unknown) => {
          const n = typeof item === 'number' ? item : rows([item])[0]?.secs
          return typeof n === 'number' && n >= 0 && n <= 604800 ? Math.round(n) : 0
        })
      : []
  const powerZones = zones(row.icu_zone_times)
  const hrZones = zones(row.icu_hr_zone_times)
  return {
    ...Object.fromEntries(Object.entries(values).filter(([, n]) => n !== null)),
    ...(powerZones.some(Boolean) && { powerZones }),
    ...(hrZones.some(Boolean) && { hrZones }),
    ...(typeof row.name === 'string' && row.name.trim() && { title: row.name.trim().slice(0, 160) }),
    ...((row.type === 'VirtualRide' || row.trainer === true || row.indoor === true) && { indoor: true }),
  }
}

export function cyclingSummary(input: unknown, date: string, days = 14) {
  const oldest = dayOffset(date, 1 - days)
  const rides = new Map<
    string,
    { id: string; startedAt: string; movingS: number; distanceM: number; load: number | null }
  >()
  let ftp: number | null = null
  let ftpDate = ''
  for (const row of rows(input)) {
    if (typeof row.type !== 'string' || !CYCLING.has(row.type) || row.ignored === true) continue
    const local = row.start_date_local
    if (
      typeof local !== 'string' ||
      local.slice(0, 10) < oldest ||
      local.slice(0, 10) > date ||
      !Number.isFinite(Date.parse(local))
    )
      continue
    if (row.deleted === true || row.is_private_stub === true) continue
    const watts = value(row, ['icu_ftp'], 50, 700)
    if (watts !== null && local > ftpDate) {
      ftp = Math.round(watts)
      ftpDate = local
    }
    const id = typeof row.id === 'string' || typeof row.id === 'number' ? String(row.id) : ''
    const movingS = value(row, ['moving_time'], 1, 7 * 86400)
    const distanceM = value(row, ['distance'], 0, 10_000_000)
    if (!id || !movingS || distanceM === null) continue
    const startedAt =
      typeof row.start_date === 'string' && Number.isFinite(Date.parse(row.start_date)) ? row.start_date : local
    rides.set(id, {
      id,
      startedAt,
      movingS,
      distanceM,
      ...rideMetrics(row),
      load: value(row, ['icu_training_load'], 0, 5000),
    })
  }
  return { rides: [...rides.values()], ftp }
}
