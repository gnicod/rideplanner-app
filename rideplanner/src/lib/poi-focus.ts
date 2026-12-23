/** Window event RouteNotePopup listens to: open the popup of the POI with this id (detail) */
export const OPEN_POI_EVENT = 'rideplanner:open-poi'

/**
 * Select a POI on the map from a list: centre the map on it and open its popup (the same
 * card a tap on the pin opens). The caller drops the phone sheet to peek so it shows
 */
export function focusPoiOnMap(poi: { id: string; lng: number; lat: number }) {
  const bridge = window as Window & { __mapFlyTo?: (c: [number, number], z?: number) => void }
  bridge.__mapFlyTo?.([poi.lng, poi.lat], 15)
  window.dispatchEvent(new CustomEvent<string>(OPEN_POI_EVENT, { detail: poi.id }))
}
