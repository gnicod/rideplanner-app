import { useEffect, useRef, useState } from 'react'
import { useRouteStore } from '../../store/route-store'
import { openStreetView } from '../../utils/streetview-window'
import { Navigation, MapPin, Eye, PlusCircle, X, Check, StickyNote } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { POICategoryKey } from '../../types'
import { POI_CATEGORIES } from '../../config/constants'
import { distanceToRouteM, NOTE_MAX_OFF_ROUTE_M } from '../../lib/route-notes'
import { CategoryIcon } from '../ui/CategoryIcon'

interface ContextMenuState {
  x: number
  y: number
  lng: number
  lat: number
}

const CATEGORIES = Object.entries(POI_CATEGORIES) as [POICategoryKey, { name: string }][]

export function ContextMenu() {
  const [menu, setMenu] = useState<ContextMenuState | null>(null)
  const [addingPoi, setAddingPoi] = useState(false)
  const [poiName, setPoiName] = useState('')
  const [poiCategory, setPoiCategory] = useState<POICategoryKey>('rest')
  const nameInputRef = useRef<HTMLInputElement>(null)

  const setActivePanel = useRouteStore((s) => s.setActivePanel)
  const clearRoute = useRouteStore((s) => s.clearRoute)
  const addWaypoint = useRouteStore((s) => s.addWaypoint)
  const addToast = useRouteStore((s) => s.addToast)
  const setStreetViewPosition = useRouteStore((s) => s.setStreetViewPosition)
  const addCustomPoi = useRouteStore((s) => s.addCustomPoi)
  const openNoteEditor = useRouteStore((s) => s.openNoteEditor)
  const hasRoute = useRouteStore((s) => s.elevationData.length > 0)
  const { t } = useTranslation()

  useEffect(() => {
    ;(window as any).__setContextMenu = (state: ContextMenuState | null) => {
      setMenu(state)
      setAddingPoi(false)
      setPoiName('')
      setPoiCategory('rest')
    }
    return () => { delete (window as any).__setContextMenu }
  }, [])

  useEffect(() => {
    const close = () => {
      setMenu(null)
      setAddingPoi(false)
    }
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [])

  // Focus name input when POI form opens
  useEffect(() => {
    if (addingPoi) {
      setTimeout(() => nameInputRef.current?.focus(), 50)
    }
  }, [addingPoi])

  if (!menu) return null

  const handleAction = (action: string) => {
    setMenu(null)
    const { lng, lat } = menu

    if (action === 'goto') {
      ;(window as any).__mapFlyTo?.([lng, lat], 16)
    } else if (action === 'startfrom') {
      clearRoute()
      setActivePanel('plan')
      addWaypoint({ id: Date.now().toString(), lng, lat })
      addToast(t('context.startSet'), 'info')
    } else if (action === 'streetview') {
      openStreetView(lat, lng)
      setStreetViewPosition({ lng, lat })
    }
  }

  const handleAddPoi = () => {
    if (!menu) return
    addCustomPoi({ lat: menu.lat, lng: menu.lng, name: poiName.trim() || POI_CATEGORIES[poiCategory].name, category: poiCategory })
    addToast(t('context.poiAdded', { name: poiName.trim() || POI_CATEGORIES[poiCategory].name }), 'success')
    setMenu(null)
    setAddingPoi(false)
  }

  return (
    <div
      className="absolute z-[1000] bg-bg-card/95 backdrop-blur-xl border border-border rounded-2xl shadow-2xl p-1.5 min-w-[220px] animate-in fade-in zoom-in-95 duration-200"
      style={{ left: menu.x, top: menu.y }}
      onClick={(e) => e.stopPropagation()}
    >
      {!addingPoi ? (
        <>
          <button
            className="flex items-center gap-3 w-full px-4 py-3 text-sm font-semibold text-text-main rounded-xl hover:bg-bg-sunken transition-colors text-left group"
            onClick={() => handleAction('goto')}
          >
            <Navigation size={18} className="text-accent group-hover:scale-110 transition-transform" />
            {t('context.zoomHere')}
          </button>
          <button
            className="flex items-center gap-3 w-full px-4 py-3 text-sm font-semibold text-text-main rounded-xl hover:bg-bg-sunken transition-colors text-left group"
            onClick={() => handleAction('startfrom')}
          >
            <MapPin size={18} className="text-text-muted group-hover:text-accent group-hover:scale-110 transition-transform" />
            {t('context.startRoute')}
          </button>
          <div className="h-px bg-border/50 mx-2 my-1.5" />
          <button
            className="flex items-center gap-3 w-full px-4 py-3 text-sm font-semibold text-text-main rounded-xl hover:bg-bg-sunken transition-colors text-left group"
            onClick={() => handleAction('streetview')}
          >
            <Eye size={18} className="text-text-muted group-hover:text-accent group-hover:scale-110 transition-transform" />
            {t('context.openStreetSide')}
          </button>
          <div className="h-px bg-border/50 mx-2 my-1.5" />
          {hasRoute && (
            <button
              className="flex items-center gap-3 w-full px-4 py-3 text-sm font-semibold text-text-main rounded-xl hover:bg-bg-sunken transition-colors text-left group"
              onClick={() => {
                setMenu(null)
                // Notes snap to the track; refuse a click far off it instead of moving it silently
                if (distanceToRouteM(useRouteStore.getState().elevationData, menu.lat, menu.lng) > NOTE_MAX_OFF_ROUTE_M) {
                  addToast(t('notes.tooFar'), 'info')
                  return
                }
                openNoteEditor({ lat: menu.lat, lng: menu.lng })
              }}
            >
              <StickyNote size={18} className="text-text-muted group-hover:text-accent group-hover:scale-110 transition-transform" />
              {t('notes.add')}
            </button>
          )}
          <button
            className="flex items-center gap-3 w-full px-4 py-3 text-sm font-semibold text-text-main rounded-xl hover:bg-bg-sunken transition-colors text-left group"
            onClick={() => setAddingPoi(true)}
          >
            <PlusCircle size={18} className="text-text-muted group-hover:text-accent group-hover:scale-110 transition-transform" />
            {t('context.addPoi')}
          </button>
        </>
      ) : (
        <div className="px-3 py-2 flex flex-col gap-2.5">
          <div className="flex items-center justify-between mb-0.5">
            <span className="text-label font-medium text-text-muted">{t('context.addPoi')}</span>
            <button
              className="text-text-muted hover:text-text-main transition-colors"
              onClick={() => setAddingPoi(false)}
            >
              <X size={14} />
            </button>
          </div>
          <input
            ref={nameInputRef}
            type="text"
            placeholder={t('context.poiNamePlaceholder')}
            value={poiName}
            onChange={(e) => setPoiName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleAddPoi() }}
            className="w-full bg-bg-main border border-border rounded-lg px-3 py-2 text-sm text-text-main placeholder:text-text-muted outline-none focus:border-accent transition-colors"
          />
          <div className="grid grid-cols-3 gap-1">
            {CATEGORIES.map(([key, cat]) => (
              <button
                key={key}
                title={cat.name}
                onClick={() => setPoiCategory(key)}
                aria-label={cat.name}
                aria-pressed={poiCategory === key}
                className={`min-h-11 flex flex-col items-center justify-center py-2 rounded-control transition-all border ${
                  poiCategory === key
                    ? 'border-accent bg-accent-soft'
                    : 'border-transparent hover:bg-bg-sunken'
                }`}
              >
                <CategoryIcon category={key} size="md" />
              </button>
            ))}
          </div>
          <div className="text-label text-center text-text-muted">{POI_CATEGORIES[poiCategory].name}</div>
          <button
            className="flex items-center justify-center gap-2 w-full py-2 bg-accent text-accent-foreground rounded-lg text-sm font-bold hover:bg-accent-hover transition-colors"
            onClick={handleAddPoi}
          >
            <Check size={14} />
            {t('context.addPoiConfirm')}
          </button>
        </div>
      )}
    </div>
  )
}
