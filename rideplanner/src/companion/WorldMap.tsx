import { useMemo } from 'react'
import { compiledWorld, OPEN_WORLDS, isCrossing } from '../../packages/terrae-worlds'
import { localProjection } from '@terrae/engine/routes'
import { OpenWorldMap } from '../components/world3d/OpenWorldMap'
import { Trace, type MapProps } from './LiveMap'

export default function WorldMap(props: MapProps) {
  const { route, frame, follow } = props
  const data = useMemo(() => {
    const id = route.world
    if (!id || (!Object.hasOwn(OPEN_WORLDS, id) && !isCrossing(id))) return null
    const world = compiledWorld(id)
    const [lng, lat] = route.points[0]
    const [x0, z0] = localProjection(world.def.lng, world.def.lat).toLocal(lng, lat)
    const projection = localProjection(lng, lat)
    const point = (lon: number, latitude: number) => {
      const [x,z] = projection.toLocal(lon, latitude)
      return { x: x0 + x, z: z0 + z }
    }
    const coords = route.points.map(([lon,latitude]) => {
      const p = point(lon, latitude)
      return Math.round(p.x) + ',' + Math.round(p.z)
    })
    return { world, point, coords, line: coords.join(' ') }
  }, [route])
  if (!data) return <Trace {...props} />
  const rider = data.point(...frame.rider)
  const ridden = data.coords.slice(0, route.points.filter(p => p[2] <= frame.localM).length).join(' ') + ' ' + rider.x + ',' + rider.z
  return <OpenWorldMap world={data.world} line={data.line} ridden={ridden} rider={rider} follow={follow} />
}
