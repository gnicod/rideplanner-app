import { useMemo } from 'react'
import { OpenWorldMap } from '../components/world3d/OpenWorldMap'
import { RouteTrace } from '../components/indoor/RouteTrace'
import { activityWorlds } from '../lib/indoor/activity-world'
import type { ActivityTrack } from '../lib/indoor/daily-coach'

export default function ActivityWorldMap({ track, fallback }: { track: ActivityTrack; fallback?: number[][] }) {
  const maps = useMemo(() => activityWorlds(track), [track])
  if (!maps.length) return fallback ? <RouteTrace points={fallback} /> : null
  return maps.map((map, i) => <figure key={map.world.def.id + i}>
    <figcaption className="mb-1 font-medium">{map.world.def.name}</figcaption>
    <div className="h-72 overflow-hidden rounded-xl bg-bg-sunken"><OpenWorldMap {...map} /></div>
  </figure>)
}
