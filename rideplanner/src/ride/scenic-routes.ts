import { localProjection } from '@terrae/engine/routes'
import { WorldRide } from '../lib/free-ride/world-ride'
import { compiledWorld, routePoints, type Heading } from '../../packages/terrae-worlds'
import type { ElevationPoint, RouteData } from '../types'

export const SCENIC_ROUTES = [
  { id: 'scenic-costa-brava', name: 'Costa Brava', landscape: 'coast', km: 8, lat: 41.72, lng: 2.92 },
  { id: 'scenic-montserrat', name: 'Montserrat', landscape: 'massif', km: 6, lat: 41.59, lng: 1.78 },
  { id: 'scenic-jura', name: 'Jura · Lac de Chalain', landscape: 'jura', km: 9, lat: 46.66, lng: 5.77 },
  { id: 'scenic-red-centre', name: 'Red Centre', landscape: 'outback', km: 12, lat: -23.72, lng: 133.66 },
  { id: 'scenic-yorkshire', name: 'Yorkshire Dales', landscape: 'dales', km: 7, lat: 54.2, lng: -2.37 },
] as const

/** Fictional eastbound profiles. The region anchors the sun and live weather.
 * Integrate a unit heading so the distance on the card equals the ride. */
export interface ScenicCourse {
  id: string
  name: string
  landscape: (typeof SCENIC_ROUTES)[number]['landscape']
  km: number
  lat: number
  lng: number
  heights?: number[]
  world?: { id: string; route: string; free?: boolean }
  bend?: number
}

export function scenicRoute(route: ScenicCourse, start?: Heading): RouteData {
  const world = route.world
  if (world) {
    const w = compiledWorld(world.id)
    const elevationData = world.free ? new WorldRide(w, undefined, start).points() : routePoints(w, world.route)
    return {
      courseName: route.name,
      totalDistance: elevationData[elevationData.length - 1].distance,
      elevationData,
      existingCoursePoints: [],
      coordinates: elevationData.map((p) => [p.lng, p.lat]),
    }
  }
  const profile = {
    coast: (s: number) => 24 + 8 * Math.sin(s / 234) + 2.2 * Math.sin(s / 93),
    massif: (s: number) => 530 + s * 0.052 + 5 * Math.sin(s / 162) + 1.3 * Math.sin(s / 77),
    jura: (s: number) => 514 + 14 * Math.sin(s / 390) + 3 * Math.sin(s / 110) + 22 * (1 - Math.cos(s / 1200)),
    outback: (s: number) => 575 + 9 * Math.sin(s / 660) + 2.6 * Math.sin(s / 215),
    dales: (s: number) => 245 + 18 * Math.sin(s / 320) + 4 * Math.sin(s / 127) + 13 * Math.sin(s / 855),
  }[route.landscape]
  const elevationData: ElevationPoint[] = []
  const totalDistance = route.km * 1000
  const proj = localProjection(route.lng, route.lat)
  let x = 0
  let z = 0
  for (let distance = 0; distance <= totalDistance; distance += 5) {
    const s = distance / (route.bend ?? 1)
    let elevation = profile(distance)
    if (route.heights) {
      const km = distance / 1000
      const i = Math.min(route.heights.length - 2, Math.floor(km))
      const mix = (1 - Math.cos(Math.PI * (km - i))) / 2
      elevation = route.heights[i] * (1 - mix) + route.heights[i + 1] * mix + 1.1 * Math.sin(s / 107)
    }
    const [lng, lat] = proj.toLngLat(x, z)
    elevationData.push({ lat, lng, elevation, distance })
    const angle = route.id === 'tour-garraf'
      ? 0.51 * Math.cos(s / 94 + 0.95) - 0.17 * Math.sin(s / 43)
      :
      route.landscape === 'outback'
        ? 0.28 * Math.sin(s / 340 - 0.65) + 0.09 * Math.sin(s / 102)
        : route.landscape === 'jura'
          ? 0.54 * Math.sin(s / 183 - 1.13) + 0.15 * Math.sin(s / 62)
          : route.landscape === 'dales'
            ? 0.61 * Math.sin(s / 142 - 0.75) + 0.18 * Math.sin(s / 49)
            : (route.landscape === 'coast' ? 0.53 : 0.74) * Math.sin(s / 119 - 0.95) + 0.21 * Math.sin(s / 51)
    x += 5 * Math.cos(angle)
    z += 5 * Math.sin(angle)
  }
  return {
    courseName: route.name,
    totalDistance,
    elevationData,
    existingCoursePoints: [],
    coordinates: elevationData.map((p) => [p.lng, p.lat]),
  }
}
