import { useEffect, useState, useSyncExternalStore } from 'react'
import i18n from '../i18n'
import { useRouteStore } from '../store/route-store'

// The browser asks for location the first time we watch it. We only watch once the rider
// has asked for it (Locate, or Start near me), or when the site already has the permission,
// so a first visit never opens with a location prompt
let watchRequested = false
const listeners = new Set<() => void>()

/** Start following the rider's position (may show the browser's location prompt) */
export function requestLocationWatch() {
  if (watchRequested) return
  watchRequested = true
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

const isWatchRequested = () => watchRequested

export function useGeolocation() {
  const [position, setPosition] = useState<{ lng: number; lat: number; accuracy?: number } | null>(null)
  const enabled = useSyncExternalStore(subscribe, isWatchRequested)

  // Location already allowed for this site: follow it silently, no prompt can appear
  useEffect(() => {
    if (watchRequested || !navigator.permissions?.query) return
    let cancelled = false
    navigator.permissions
      .query({ name: 'geolocation' as PermissionName })
      .then((status) => { if (!cancelled && status.state === 'granted') requestLocationWatch() })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!enabled || !navigator.geolocation) return
    let cancelled = false
    // High accuracy = GPS + WiFi + cell, same as Google Maps
    const watchId = navigator.geolocation.watchPosition(
      (pos) => { if (!cancelled) setPosition({ lng: pos.coords.longitude, lat: pos.coords.latitude, accuracy: pos.coords.accuracy }) },
      (err) => {
        // Leave position null, don't guess via IP. Refused: say how to turn it back on
        if (!cancelled && err.code === err.PERMISSION_DENIED) {
          useRouteStore.getState().addToast(i18n.t('map.locationDenied'), 'info')
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 },
    )
    return () => {
      cancelled = true
      navigator.geolocation.clearWatch(watchId)
    }
  }, [enabled])

  return position
}
