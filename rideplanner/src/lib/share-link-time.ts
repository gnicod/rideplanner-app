/** Date helpers for the share link list: "2 h ago", race-day end of day */

const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
]

/** "2 hours ago", "yesterday", "now", in the app language */
export function timeAgo(iso: string, lang: string, now = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000)
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto', style: 'short' })
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit)
  }
  return rtf.format(0, 'minute')
}

/** "12 Oct" (plus the year when it isn't this year) */
export function shortDate(iso: string, lang: string, now = new Date()): string {
  const date = new Date(iso)
  const sameYear = date.getFullYear() === now.getFullYear()
  return date.toLocaleDateString(lang, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })
}

/** Whole calendar days from today to the local day of `iso` (negative when past) */
export function calendarDaysUntil(iso: string, now = new Date()): number {
  const date = new Date(iso)
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((day - today) / 86400_000)
}

/** "in 12 days", "tomorrow", "today", in the app language: the hint after an expiry date */
export function relativeDay(iso: string, lang: string, now = new Date()): string {
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' })
  return rtf.format(calendarDaysUntil(iso, now), 'day')
}

/**
 * The last instant of a local calendar day, as ISO: a link that expires "after race day"
 * still works during the whole day, in the rider's time zone. `day` is an <input type="date"> value
 */
export function endOfDayIso(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d, 23, 59, 59, 999).toISOString()
}

/** Today as an <input type="date"> value, local time */
export function todayInputValue(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** Days after today used as race day when the plan has no departure date */
export const DEFAULT_RACE_DAY_OFFSET_DAYS = 7

/**
 * Race day for a new link's default expiry, as an <input type="date"> value: the day the
 * plan ends (the last day's departure) when the rider picked a departure, else a week
 * from today. Never before today, so the default is always a valid choice
 */
export function defaultRaceDay(lastDeparture: Date | null, now = new Date()): string {
  const today = todayInputValue(now)
  if (lastDeparture) {
    const day = todayInputValue(lastDeparture)
    if (day >= today) return day
  }
  const later = new Date(now.getFullYear(), now.getMonth(), now.getDate() + DEFAULT_RACE_DAY_OFFSET_DAYS)
  return todayInputValue(later)
}

/** Order for the links list: live links nobody opened first, then opened ones, expired last */
export function sortLinks<T extends { openCount: number; expired: boolean }>(links: T[]): T[] {
  const rank = (l: T) => (l.expired ? 2 : l.openCount > 0 ? 1 : 0)
  return links
    .map((l, i) => [l, i] as const)
    .sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1])
    .map(([l]) => l)
}
