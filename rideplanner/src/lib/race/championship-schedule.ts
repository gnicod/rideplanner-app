import { savePreference } from '../progress-events'
import { scopedKey } from '../access'

export interface ChampionshipSchedule {
  mode: 'races' | 'days' | 'monthly'
  races: number
  days: number
}

export const DEFAULT_SCHEDULE: ChampionshipSchedule = { mode: 'races', races: 8, days: 7 }
export const MAX_INTERVAL = 9999
export const NATIONAL_SCHEDULE: ChampionshipSchedule = { ...DEFAULT_SCHEDULE, races: 10 }
const key = (national: boolean) => scopedKey(national ? 'rideplanner:national-schedule' : 'ride:championship-schedule')

export function readSchedule(national = false): ChampionshipSchedule {
  try {
    const value = JSON.parse(localStorage.getItem(key(national)) ?? 'null')
    if (value && ['races', 'days', 'monthly'].includes(value.mode)
      && Number.isInteger(value.races) && value.races >= 0 && value.races <= MAX_INTERVAL
      && Number.isInteger(value.days) && value.days >= 1 && value.days <= MAX_INTERVAL) return value
  } catch { /* Storage may be disabled or corrupt. */ }
  return national ? NATIONAL_SCHEDULE : DEFAULT_SCHEDULE
}

export function saveSchedule(schedule: ChampionshipSchedule, national = false) {
  try {
    if (national) savePreference(localStorage, key(true), JSON.stringify(schedule))
    else localStorage.setItem(key(false), JSON.stringify(schedule))
    return true
  } catch { return false }
}

// Count local calendar days, including 23- and 25-hour days at DST changes.
export function nextOpening(schedule: ChampionshipSchedule, completedAt: number) {
  const date = new Date(completedAt)
  if (schedule.mode === 'monthly') return new Date(date.getFullYear(), date.getMonth() + 1, 1)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + schedule.days)
}

// Keep existing first-stage IDs compatible with the offline cache.
// A NUL separator cannot occur in a PostgreSQL client_id.
export function finishKey(clientId: string, index: number) {
  return index === 0 ? clientId : clientId + '\0' + index
}

// Keep only ordinary finishes, scoped like the schedule so offline riders
// keep their progress without copying every route and rider field.
const historyKey = () => scopedKey('ride:championship-finishes')
let memory: { key: string; finishes: Map<string, number> } | undefined

export function saveAccountFinishes(finishes: Map<string, number>) {
  const key = historyKey()
  try {
    localStorage.setItem(key, JSON.stringify([...finishes]))
    memory = undefined
  } catch { memory = { key, finishes } }
}

export function accountFinishes(): ReadonlyMap<string, number> {
  const key = historyKey()
  if (memory?.key === key) return memory.finishes
  try {
    const entries = JSON.parse(localStorage.getItem(key) ?? '[]')
    return new Map(entries.filter(([id, at]: [unknown, unknown]) => typeof id === 'string' && Number.isFinite(at)))
  } catch { return new Map() }
}
