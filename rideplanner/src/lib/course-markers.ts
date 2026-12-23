/**
 * Waypoint markers read like a course: A the start, B the finish, numbers for the points
 * the route passes through. The same letters on the map and in the plan panel's list
 */
export function courseMarker(index: number, count: number): string {
  if (index === 0) return 'A'
  if (index === count - 1) return 'B'
  return String(index)
}

export type CourseRole = 'start' | 'via' | 'finish'

export function courseRole(index: number, count: number): CourseRole {
  if (index === 0) return 'start'
  if (index === count - 1) return 'finish'
  return 'via'
}
