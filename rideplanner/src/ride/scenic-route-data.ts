import { buildAtelierWorldData, type AtelierWorldId } from '../../packages/atelier/src'
import type { ElevationPoint, RouteData } from '../types'

/** Convert a handcrafted Atelier 3D scenic world into RidePlanner points & RouteData */
export function buildScenicRouteData(
  worldId: AtelierWorldId | string,
  name: string,
): { points: ElevationPoint[]; routeData: RouteData } {
  const data = buildAtelierWorldData(worldId)
  const points: ElevationPoint[] = data.points.map((p) => ({
    lng: p.lng,
    lat: p.lat,
    elevation: p.elevation,
    distance: p.distance,
  }))
  const totalDistance = points[points.length - 1]?.distance ?? data.track.total
  return {
    points,
    routeData: {
      coordinates: points.map((p) => [p.lng, p.lat] as [number, number]),
      elevationData: points,
      totalDistance,
      courseName: name,
      existingCoursePoints: [],
    },
  }
}
