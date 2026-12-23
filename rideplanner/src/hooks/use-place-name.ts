import { useEffect, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { placeNameAt, requestPlaceName, subscribePlaceNames } from '../services/photon'

/**
 * The place name at a waypoint (Photon reverse, cached on the device). undefined while it
 * is on its way, null when there is none: the caller shows the coordinates instead
 */
export function usePlaceName(lat: number, lng: number): string | null | undefined {
  const { i18n } = useTranslation()
  const name = useSyncExternalStore(subscribePlaceNames, () => placeNameAt(lat, lng))
  useEffect(() => {
    // NaN: no point to name (the caller has nothing to ask for)
    if (name === undefined && Number.isFinite(lat) && Number.isFinite(lng)) requestPlaceName(lat, lng, i18n.language)
  }, [name, lat, lng, i18n.language])
  return name
}
