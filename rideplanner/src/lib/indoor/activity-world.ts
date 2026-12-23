import { localProjection } from '@terrae/engine/routes'
import { compiledWorld, OPEN_WORLDS, isCrossing, passes, WorldGraph } from '../../../packages/terrae-worlds'
import type { ActivityTrack } from './daily-coach'

const anchors = [
  ...Object.values(OPEN_WORLDS),
  ...Object.entries(passes).map(([id, pass]) => ({ id, lng: pass[3], lat: pass[4] })),
]

export function activityWorld({ worldId, points }: ActivityTrack) {
  if (points.length < 2) return null
  const [lon, lat] = points[0]
  const known = worldId && (Object.hasOwn(OPEN_WORLDS, worldId) || isCrossing(worldId))
  for (const anchor of anchors) {
    if (known && anchor.id !== worldId) continue
    const [x0, z0] = localProjection(anchor.lng, anchor.lat).toLocal(lon, lat)
    const bounds = OPEN_WORLDS[anchor.id]?.bounds
    if (!known && (bounds
      ? x0 < bounds.x0 || x0 > bounds.x1 || z0 < bounds.z0 || z0 > bounds.z1
      : Math.abs(x0) > 5300 || Math.abs(z0) > 2900)) continue
    const world = compiledWorld(anchor.id)
    // The simulator projects offsets relative to the route start, not the world centre.
    const projection = localProjection(lon, lat)
    const coords = points.map(([lng, latitude]) => {
      const [x, z] = projection.toLocal(lng, latitude)
      return { x: x0 + x, z: z0 + z }
    })
    if (!known) {
      // Older recordings and imported streams have no world ID. Require a moving
      // track that follows virtual roads, since the anchors overlap real places.
      if (!coords.some(p => Math.hypot(p.x - x0, p.z - z0) > 30)) continue
      const graph = new WorldGraph(world)
      const probes = Math.min(9, coords.length)
      const onRoad = Array.from({ length: probes }, (_, i) => coords[Math.round(i * (coords.length - 1) / (probes - 1))])
        .every(p => graph.nearest(p.x, p.z).d <= 8)
      if (!onRoad) continue
    }
    const ridden = coords.map(p => Math.round(p.x) + ',' + Math.round(p.z)).join(' ')
    return { world, ridden, rider: coords[coords.length - 1] }
  }
  return null
}

// Around the World switches coordinate systems at each border. Draw each
// leg separately so the transition never appears as a road across the map.
export function activityWorlds(track: ActivityTrack) {
  const legs: ActivityTrack[] = []
  if (track.journey) {
    for (const point of track.points) {
      const prev = legs.at(-1)?.points.at(-1)
      if (!prev || Math.hypot(point[0] - prev[0], point[1] - prev[1]) > 0.15) legs.push({ points: [] })
      legs.at(-1)!.points.push(point)
    }
  } else legs.push(track)
  return legs.map(activityWorld).filter(map => map !== null)
}
