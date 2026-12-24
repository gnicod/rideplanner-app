import { savePreference } from '../progress-events'
import type { TrainingRide } from './daily-coach'
import { localDate } from './workout'
import type { Intensity } from './ride-workouts'

export const DREAMS = {
  fit: { weeks: 4, regions: ['catalunya', 'provence', 'tuscany', 'atlantic'] },
  active: { weeks: 6, regions: ['sweden', 'bali', 'egypt', 'mexico', 'jordan', 'canaries'] },
  weightLoss: { weeks: 8, regions: ['catalunya', 'tuscany', 'bali', 'atlantic', 'sweden', 'provence', 'mexico', 'japan'] },
  climb: { weeks: 6, regions: ['jura', 'alps', 'pyrenees', 'asturias', 'dolomites', 'provence'] },
  power: { weeks: 8, regions: ['jura', 'alps', 'dolomites'] },
  event: { weeks: 10, regions: ['catalunya', 'japan', 'tuscany', 'provence'] },
  explore: { weeks: 52, regions: ['lapland', 'norway', 'scotland', 'iceland', 'peru', 'patagonia', 'newzealand', 'outback', 'china', 'bali', 'japan'] },
  race: { weeks: 8, regions: ['catalunya', 'dales', 'rockies', 'utah', 'dolomites'] },
  fun: { weeks: 12, regions: ['japan'] },
}
export type Dream = keyof typeof DREAMS
export interface JourneyFocus {
  dream: Dream
  intensity: Intensity
}
export interface Journey {
  dream: Dream
  start: string
  target: number
  event?: string
  days: string[]
  recovery: number[]
}

const key = (owner: string) => 'rideplanner:journey:v1:' + encodeURIComponent(owner)
export function readJourney(owner: string): Journey | null {
  try {
    const j = JSON.parse(localStorage.getItem(key(owner)) ?? 'null') as Journey | null
    if (j && Object.hasOwn(DREAMS, j.dream) && typeof j.start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(j.start) && Number.isFinite(Date.parse(j.start)) &&
      Number.isInteger(j.target) && j.target >= 1 && j.target <= 5 && Array.isArray(j.days) &&
      j.days.every(d => typeof d === 'string') && Array.isArray(j.recovery)) return j
  } catch { /* Optional device preference */ }
  return null
}

export function saveJourney(owner: string, value: Journey | null) {
  try {
    savePreference(localStorage, key(owner), JSON.stringify(value))
    return true
  } catch { return false }
}

// Retain only credited calendar dates as the 14-day Today window rolls forward.
export function credit(j: Journey, rides: TrainingRide[], today: string) {
  const days = new Set(j.days)
  const minutes = new Map<string, number>()
  for (const ride of rides) {
    const date = localDate(new Date(ride.startedAt))
    if (date < j.start || date > today) continue
    const sum = (minutes.get(date) ?? 0) + ride.movingS / 60
    minutes.set(date, sum)
    if (sum >= 20 || ride.review?.completed) days.add(date)
  }
  return days.size === j.days.length ? j : { ...j, days: [...days].sort() }
}

export function chapter(j: Journey, today: string) {
  const spec = DREAMS[j.dream]
  const index = (date: string) => Math.floor((Date.parse(date) - Date.parse(j.start)) / 604800000)
  const week = Math.max(0, index(today))
  const counts = new Map<number, number>()
  for (const date of j.days) {
    const n = index(date)
    if (n >= 0 && date <= today) counts.set(n, (counts.get(n) ?? 0) + 1)
  }
  let streak = 0
  let finished = 0
  for (let i = 0; i <= week; i++) {
    if ((counts.get(i) ?? 0) >= j.target) {
      finished++
      streak++
    } else if (i !== week && !j.recovery.includes(i)) streak = 0
  }
  const done = counts.get(week) ?? 0
  const recovery = j.recovery.includes(week) && done < j.target
  const current = Math.min(finished, spec.weeks - 1)
  const region = spec.regions[current % spec.regions.length]
  const eventIn = j.event ? (Date.parse(j.event) - Date.parse(today)) / 86400000 : null
  let intensity: Intensity = 'endurance'
  if (recovery || (eventIn !== null && eventIn >= 0 && eventIn <= 2) || current % 4 === 3) intensity = 'recovery'
  else if (!done && current > 0) {
    if (j.dream === 'power' || j.dream === 'race') intensity = 'intervals'
    else if (j.dream === 'climb' || j.dream === 'event') intensity = 'tempo'
  }
  return { week, finished: Math.min(finished, spec.weeks), complete: finished >= spec.weeks, current, region,
    intensity, weeks: spec.weeks, streak, done, recovery, eventIn }
}
