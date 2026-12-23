import type { IndoorWorkout } from './workout'
import type { Coordinate } from '../../types'

export function routeTarget(workout: IndoorWorkout) {
  const peak = Math.max(...workout.steps.map(s => Math.max(s.powerStart, s.powerEnd)))
  return { minutes: workout.totalSeconds / 60, hills: peak >= 0.8, speed: peak < 0.62 ? 21 : 25 }
}

export function suitability(target: ReturnType<typeof routeTarget>, km: number, gain: number) {
  const minutes = 60 * km / target.speed + 3 * gain / 100
  const density = gain / Math.max(1, km)
  return Math.abs(minutes - target.minutes) + Math.abs(density - (target.hills ? 16 : 3)) * 0.65
}

// Two orientations of the same closed triangle. Only the routing service's
// actual road geometry can be exported, never these intermediate waypoints.
export function loopPoints(start: Coordinate, target: ReturnType<typeof routeTarget>, bearing: number) {
  const km = target.speed * target.minutes / 60 / (target.hills ? 4.6 : 4)
  const via = (angle: number) => ({
    lat: start.lat + km * Math.cos(angle) / 111.32,
    lng: start.lng + km * Math.sin(angle) / (111.32 * Math.cos(start.lat * Math.PI / 180)),
  })
  return [start, via(bearing), via(bearing + Math.PI / 3), start]
}

export function gpx(points: number[][]) {
  return '<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="RidePlanner" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>RidePlanner</name><trkseg>' +
    points.map(([lng, lat, ele]) => '<trkpt lat="' + lat + '" lon="' + lng + '">' +
      (Number.isFinite(ele) ? '<ele>' + ele + '</ele>' : '') + '</trkpt>').join('') + '</trkseg></trk></gpx>'
}
