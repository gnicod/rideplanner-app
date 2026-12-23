import { useEffect, useState } from 'react'
import { Popup, useMap } from 'react-map-gl/maplibre'
import type { MapMouseEvent } from 'maplibre-gl'
import { Pencil, Route, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../../store/route-store'
import { NOTE_CATEGORIES, POI_CATEGORIES } from '../../config/constants'
import { isCustomPoi, poiMarkerAt, waypointInsertIndex } from '../../lib/route-notes'
import { CategoryIcon } from '../ui/CategoryIcon'
import { OPEN_POI_EVENT } from '../../lib/poi-focus'

/** Popup on POI markers: shows the note text; notes can be edited or deleted from it */
export function RouteNotePopup() {
  const { current: mapRef } = useMap()
  const { t } = useTranslation()
  const [poiId, setPoiId] = useState<string | null>(null)
  const poi = useRouteStore((s) => (poiId ? s.selectedPois.find((p) => p.id === poiId) ?? s.pois.find((p) => p.id === poiId) : undefined))
  const openNoteEditor = useRouteStore((s) => s.openNoteEditor)
  const removePoi = useRouteStore((s) => s.removePoi)
  const addToast = useRouteStore((s) => s.addToast)
  const insertWaypoint = useRouteStore((s) => s.insertWaypoint)
  // Plan mode with a route started: a POI can become a waypoint
  const canRouteVia = useRouteStore((s) => s.activePanel === 'plan' && s.plannerWaypoints.length > 0)

  useEffect(() => {
    const map = mapRef?.getMap()
    if (!map) return
    const onClick = (e: MapMouseEvent) => {
      const { isDrawingNoGo, isDrawingCircle } = useRouteStore.getState()
      if (isDrawingNoGo || isDrawingCircle) return
      setPoiId(poiMarkerAt(map, e.point))
    }
    map.on('click', onClick)
    return () => { map.off('click', onClick) }
  }, [mapRef])

  // A list row (phone Refills tab) selects its place: the same popup as a tap on the pin
  useEffect(() => {
    const onOpen = (e: Event) => setPoiId((e as CustomEvent<string>).detail)
    window.addEventListener(OPEN_POI_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_POI_EVENT, onOpen)
  }, [])

  if (!poi) return null

  const custom = isCustomPoi(poi)
  const typeLabel = NOTE_CATEGORIES.includes(poi.category) ? t(`notes.types.${poi.category}`) : POI_CATEGORIES[poi.category].name
  const showTitle = !poi.note || poi.name !== poi.note

  const routeVia = () => {
    const { plannerWaypoints, routeCoords } = useRouteStore.getState()
    const idx = waypointInsertIndex(plannerWaypoints, routeCoords, poi.lat, poi.lng)
    insertWaypoint(idx, { id: Date.now().toString(), lat: poi.lat, lng: poi.lng })
    setPoiId(null)
    addToast(t('notes.routedVia'), 'success')
  }

  return (
    <Popup
      longitude={poi.lng}
      latitude={poi.lat}
      anchor="bottom"
      offset={44}
      maxWidth="280px"
      closeButton={false}
      closeOnClick={false}
      onClose={() => setPoiId(null)}
    >
      <div className="flex flex-col gap-2 text-text-main">
        <div className="flex items-start gap-2">
          <CategoryIcon category={poi.category} size="md" />
          <div className="flex-1 min-w-0">
            <div className="text-label font-medium text-text-muted">
              {typeLabel} · <span className="font-mono-data">{t('notes.atKm', { km: (poi.distanceAlongRoute / 1000).toFixed(1) })}</span>
            </div>
            {showTitle && <div className="text-[13px] font-semibold break-words">{poi.name}</div>}
          </div>
          <button
            onClick={() => setPoiId(null)}
            aria-label={t('notes.cancel')}
            className="w-11 h-11 -mr-3 -mt-3 flex items-center justify-center rounded-lg text-text-muted hover:text-text-main hover:bg-bg-sunken transition-colors shrink-0"
          >
            <X size={14} />
          </button>
        </div>

        {poi.note && <p className="text-[13px] leading-snug whitespace-pre-wrap break-words">{poi.note}</p>}

        {canRouteVia && (
          <button
            onClick={routeVia}
            className="min-h-11 flex items-center justify-center gap-1.5 rounded-lg border border-accent/60 text-[13px] font-semibold text-text-main hover:bg-accent/10 transition-colors"
          >
            <Route size={14} className="text-accent" />
            {t('notes.routeVia')}
          </button>
        )}

        {custom && (
          <div className="flex gap-2">
            <button
              onClick={() => { setPoiId(null); openNoteEditor({ poiId: poi.id, lat: poi.lat, lng: poi.lng }) }}
              className="flex-1 min-h-11 flex items-center justify-center gap-1.5 rounded-lg border border-border text-[13px] font-medium hover:border-accent/50 hover:text-accent transition-colors"
            >
              <Pencil size={14} />
              {t('notes.edit')}
            </button>
            <button
              onClick={() => { removePoi(poi.id); setPoiId(null); addToast(t('notes.deleted'), 'info') }}
              aria-label={t('notes.delete')}
              className="min-h-11 min-w-11 flex items-center justify-center rounded-lg border border-border text-danger hover:bg-danger hover:text-text-inverse hover:border-danger transition-colors"
            >
              <Trash2 size={14} />
            </button>
          </div>
        )}
      </div>
    </Popup>
  )
}
