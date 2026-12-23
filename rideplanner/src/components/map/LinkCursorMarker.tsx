import { Marker } from 'react-map-gl/maplibre'
import { useRouteStore } from '../../store/route-store'

/**
 * The km a share link pointed at (`&fly=`), on the map: after its flight ("Open in planner")
 * or on a device without 3D. Only for the line it was set on: an edit drops it
 */
export function LinkCursorMarker() {
  const cursor = useRouteStore((s) => (s.linkCursor && s.linkCursor.coords === s.routeCoords ? s.linkCursor : null))
  const flying = useRouteStore((s) => s.isFlyoverActive)
  if (!cursor || flying) return null
  return (
    <Marker longitude={cursor.lng} latitude={cursor.lat} anchor="center">
      <div data-testid="link-cursor" className="flyover-marker">
        <div className="flyover-marker-dot" />
      </div>
    </Marker>
  )
}
