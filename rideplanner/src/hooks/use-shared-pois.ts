import { useEffect } from 'react'
import { useAuth0 } from '@auth0/auth0-react'
import { useRouteStore } from '../store/route-store'
import { apiClient } from '../services/api-client'

const NEARBY_THRESHOLD_DEG = 0.00045 // ~50m in degrees (rough)

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLng = ((lng2 - lng1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function useSharedPois() {
  const { isAuthenticated } = useAuth0()
  const sharedPois = useRouteStore((s) => s.sharedPois)
  const setSharedPois = useRouteStore((s) => s.setSharedPois)
  const routeCoords = useRouteStore((s) => s.routeCoords)
  const elevationData = useRouteStore((s) => s.elevationData)
  const selectedPois = useRouteStore((s) => s.selectedPois)
  const pois = useRouteStore((s) => s.pois)
  const togglePoiSelection = useRouteStore((s) => s.togglePoiSelection)

  // Load shared POIs once authenticated
  useEffect(() => {
    if (!isAuthenticated) return
    apiClient.getSharedPois().then(setSharedPois).catch(() => {})
  }, [isAuthenticated, setSharedPois])

  // When route changes, auto-add shared POIs that are within 50m of any route point
  useEffect(() => {
    if (routeCoords.length === 0 || sharedPois.length === 0) return

    for (const sp of sharedPois) {
      // Skip if already selected
      if (selectedPois.some((p) => Math.abs(p.lat - sp.lat) < NEARBY_THRESHOLD_DEG && Math.abs(p.lng - sp.lng) < NEARBY_THRESHOLD_DEG)) continue

      // Check if close to any route coordinate
      const nearby = routeCoords.some(([lng, lat]) => haversineMeters(lat, lng, sp.lat, sp.lng) <= 50)
      if (!nearby) continue

      // Find distanceAlongRoute using elevation data
      let distanceAlongRoute = 0
      let distanceFromRoute = 0
      if (elevationData.length > 0) {
        let minDist = Infinity
        let nearestIdx = 0
        for (let i = 0; i < elevationData.length; i++) {
          const d = haversineMeters(elevationData[i].lat, elevationData[i].lng, sp.lat, sp.lng)
          if (d < minDist) { minDist = d; nearestIdx = i }
        }
        distanceAlongRoute = elevationData[nearestIdx].distance
        distanceFromRoute = Math.round(minDist)
      }

      const poiAlreadyInList = pois.some((p) => Math.abs(p.lat - sp.lat) < NEARBY_THRESHOLD_DEG && Math.abs(p.lng - sp.lng) < NEARBY_THRESHOLD_DEG)
      const newPoi = {
        id: `shared-${sp.id}`,
        name: sp.poiName,
        category: sp.category,
        lat: sp.lat,
        lng: sp.lng,
        distanceFromRoute,
        distanceAlongRoute,
      }

      if (!poiAlreadyInList) {
        useRouteStore.setState((s) => ({ pois: [...s.pois, newPoi] }))
      }
      togglePoiSelection(newPoi)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeCoords, sharedPois])
}
