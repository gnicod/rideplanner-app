// Local calendar Mondays. Count civil dates in UTC so daylight saving never
// moves the weekly selection on Sunday evening.
export function livingWeek(date = new Date()) {
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  return Math.floor((day - Date.UTC(1970, 0, 5)) / 604800000)
}
