'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouteStore } from '../../store/route-store'
import { apiClient } from '../../services/api-client'
import { coordsWithElevation, routeFitTotals } from '../../lib/course-coords'
import { PoiItem } from './PoiItem'
import { isCustomPoi } from '../../lib/route-notes'
import { SEARCHABLE_CATEGORIES, POI_CATEGORIES } from '../../config/constants'
import { usePoiSearch } from '../../hooks/use-poi-search'
import { useArrivalHours } from '../../hooks/use-arrival-hours'
import { savePoisWithFeedback } from '../../services/save-pois'
import { REFILL_CATEGORIES } from '../../lib/refill-gaps'
import {
  Download,
  ListChecks,
  MapPin,
  Trash2,
  PlusCircle,
  Search,
  RefreshCw,
  CheckCircle2,
  Route,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRouteName } from '../../hooks/use-route-name'
import { CategoryIcon } from '../ui/CategoryIcon'
import { StaleSearchNote } from '../ui/StaleSearchNote'
import { riderErrorDetail } from '../../lib/error-text'

export function PoisPanel() {
  const pois = useRouteStore((s) => s.pois)
  const selectedPois = useRouteStore((s) => s.selectedPois)
  const visibleCategories = useRouteStore((s) => s.visibleCategories)
  const routeCoords = useRouteStore((s) => s.routeCoords)
  const elevationData = useRouteStore((s) => s.elevationData)
  const routeName = useRouteName()
  const routingProfile = useRouteStore((s) => s.routingProfile)
  const savedRouteId = useRouteStore((s) => s.savedRouteId)
  const sharedPois = useRouteStore((s) => s.sharedPois)
  const staleFrom = useRouteStore((s) => s.poiSearch?.staleFrom)
  const dataDate = useRouteStore((s) => s.poiSearch?.dataDate)
  const togglePoiSelection = useRouteStore((s) => s.togglePoiSelection)
  const addAllPois = useRouteStore((s) => s.addAllPois)
  const clearSelectedPois = useRouteStore((s) => s.clearSelectedPois)
  const removePoiFromSelection = useRouteStore((s) => s.removePoiFromSelection)
  const openNoteEditor = useRouteStore((s) => s.openNoteEditor)
  const addSharedPoiToStore = useRouteStore((s) => s.addSharedPoiToStore)
  const removeSharedPoiFromStore = useRouteStore((s) => s.removeSharedPoiFromStore)
  const toggleCategory = useRouteStore((s) => s.toggleCategory)
  const setActivePanel = useRouteStore((s) => s.setActivePanel)
  const setLoading = useRouteStore((s) => s.setLoading)
  const addToast = useRouteStore((s) => s.addToast)

  const [radius, setRadius] = useState(500)
  const [showSearch, setShowSearch] = useState(false)

  const { search: searchPois, searching, retrying } = usePoiSearch()
  const { arrivalFor, departure } = useArrivalHours()
  const { t } = useTranslation()

  const hasRoute = routeCoords.length > 0
  const hasPois = pois.length > 0

  // Auto-expand search config when route is loaded but no POIs found yet
  useEffect(() => {
    if (hasRoute && !hasPois) setShowSearch(true)
  }, [hasRoute, hasPois])

  const handleSearch = useCallback(async () => {
    // A refill check on this route stays covered: Find water hides the café and shop pins
    // (food stops off), but the refill gaps still use them (counted with food on, named with it
    // off), so they are searched again
    const { poiSearch, routeCoords: coords } = useRouteStore.getState()
    const keepRefills = !!poiSearch && poiSearch.routeCoords === coords && REFILL_CATEGORIES.every((c) => poiSearch.categories.includes(c))
    const shown = visibleCategories.filter((c) => SEARCHABLE_CATEGORIES.includes(c))
    const categoriesToSearch = keepRefills && shown.length ? [...new Set([...shown, ...REFILL_CATEGORIES])] : shown
    setLoading(true, 'Searching for POIs...')
    try {
      const ok = await searchPois(categoriesToSearch.length ? categoriesToSearch : SEARCHABLE_CATEGORIES, radius)
      if (ok) setShowSearch(false)
    } finally {
      setLoading(false)
    }
  }, [radius, visibleCategories, searchPois, setLoading])

  // The loading overlay says why it takes longer while the automatic retry waits
  useEffect(() => {
    if (retrying) setLoading(true, t('search.retryingButton'))
  }, [retrying, setLoading, t])

  const handleShareToggle = useCallback(async (poi: typeof pois[number]) => {
    const existing = sharedPois.find((s) => s.lat === poi.lat && s.lng === poi.lng)
    if (existing) {
      try {
        await apiClient.removeSharedPoi(existing.id)
        removeSharedPoiFromStore(existing.id)
        addToast('Removed from shared POIs', 'info')
      } catch {
        addToast('Failed to remove shared POI', 'error')
      }
    } else {
      try {
        const created = await apiClient.addSharedPoi({ name: poi.name, category: poi.category, lat: poi.lat, lng: poi.lng })
        addSharedPoiToStore(created)
        addToast('POI shared — will auto-add to future routes nearby', 'success')
      } catch {
        addToast('Failed to share POI', 'error')
      }
    }
  }, [sharedPois, addSharedPoiToStore, removeSharedPoiFromStore, addToast])

  useEffect(() => {
    if (!savedRouteId) return
    const timer = setTimeout(() => { savePoisWithFeedback(savedRouteId, selectedPois) }, 800)
    return () => clearTimeout(timer)
  }, [selectedPois, savedRouteId])

  const visiblePois = pois.filter((p) => visibleCategories.includes(p.category))
  const sortedSelected = [...selectedPois].sort((a, b) => a.distanceAlongRoute - b.distanceAlongRoute)

  const flyTo = useCallback((poi: { lng: number; lat: number }) => {
    ;(window as any).__mapFlyTo?.([poi.lng, poi.lat], 15)
  }, [])

  const handleDownload = useCallback(async () => {
    if (selectedPois.length === 0) { addToast(t('pois.needSelection'), 'error'); return }
    const courseName = routeName
    const safeFileName = courseName.replace(/[^a-z0-9_-]/gi, '_').toLowerCase()
    setLoading(true, 'Generating FIT...')
    try {
      const blob = await apiClient.exportCurrentFit(coordsWithElevation(routeCoords, elevationData), selectedPois, courseName, routingProfile, routeFitTotals(elevationData))
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = `${safeFileName}.fit`; a.click()
      URL.revokeObjectURL(url)
      addToast(t('pois.exported', { count: selectedPois.length }), 'success')
    } catch (err) {
      addToast(riderErrorDetail(err) ? t('pois.exportError', { message: riderErrorDetail(err) }) : t('pois.exportFailed'), 'error')
    } finally {
      setLoading(false)
    }
  }, [selectedPois, routeCoords, elevationData, routeName, routingProfile, setLoading, addToast, t])

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="px-4 pt-4 pb-3 border-b border-border shrink-0">
        <p className="text-label font-medium text-text-muted mb-1">
          {t('search.subtitle')}
        </p>
        <div className="flex items-center justify-between">
          <h2 className="font-display text-[22px] font-semibold leading-none text-text-main">
            {t('toolbar.pointsOfInterest')}
          </h2>
          {hasRoute && hasPois && (
            <button
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-text-muted hover:text-accent hover:bg-accent/10 rounded-lg border border-border hover:border-accent/30 transition-all"
              onClick={() => setShowSearch((v) => !v)}
            >
              <Search size={12} />
              {showSearch ? t('pois.hideSearch') : t('pois.refineSearch')}
            </button>
          )}
        </div>
      </div>

      {/* No route empty state */}
      {!hasRoute && (
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-accent/10 flex items-center justify-center">
            <Route size={28} className="text-accent/60" />
          </div>
          <div>
            <p className="text-[14px] font-semibold text-text-main mb-1">{t('pois.noRouteTitle')}</p>
            <p className="text-[12px] text-text-muted leading-relaxed">{t('pois.noRouteHint')}</p>
          </div>
          <button
            className="flex items-center gap-2 px-4 py-2 bg-accent text-accent-foreground rounded-xl text-[13px] font-bold shadow-lg shadow-accent/20 hover:bg-accent-hover transition-all"
            onClick={() => setActivePanel('plan')}
          >
            <MapPin size={14} />
            {t('pois.goToPlan')}
          </button>
        </div>
      )}

      {/* Search config — shown when route loaded */}
      {hasRoute && showSearch && (
        <div className="px-3 py-4 border-b border-border shrink-0 flex flex-col gap-4 bg-bg-main">
          {/* Categories */}
          <div>
            <div className="flex items-center gap-1.5 mb-2">
              <CheckCircle2 size={12} className="text-accent" />
              <span className="text-label font-medium text-text-muted">{t('search.categories')}</span>
            </div>
            {/* Neutral rows: the colour lives in the icon tile only, the switch says on or off */}
            <div className="flex flex-col rounded-control border border-border bg-bg-card divide-y divide-border overflow-hidden">
              {SEARCHABLE_CATEGORIES.map((cat) => {
                const checked = visibleCategories.includes(cat)
                const config = POI_CATEGORIES[cat]
                return (
                  <button
                    key={cat}
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    onClick={() => toggleCategory(cat)}
                    className="w-full min-h-12 flex items-center gap-3 px-3 text-left hover:bg-bg-main transition-colors"
                  >
                    <CategoryIcon category={cat} size="md" />
                    <span className={`flex-1 text-[13px] font-medium ${checked ? 'text-text-main' : 'text-text-muted'}`}>
                      {config.name}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`relative w-9 h-5 rounded-full shrink-0 transition-colors ${checked ? 'bg-accent' : 'bg-border-strong'}`}
                    >
                      <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-paper shadow transition-all ${checked ? 'left-[18px]' : 'left-0.5'}`} />
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Radius */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5">
                <MapPin size={12} className="text-accent" />
                <span className="text-label font-medium text-text-muted">{t('search.radius')}</span>
              </div>
              <span className="font-mono-data text-[12px] font-semibold text-accent bg-accent/10 px-2 py-0.5 rounded-lg border border-accent/20">
                {radius}m
              </span>
            </div>
            <input
              type="range"
              min={100} max={2000} step={100}
              value={radius}
              onChange={(e) => setRadius(Number(e.target.value))}
              className="w-full h-1.5 rounded-full bg-border appearance-none cursor-pointer accent-accent"
            />
            <div className="flex justify-between mt-1.5 text-[10px] text-text-muted font-mono-data">
              <span>100m</span><span>1km</span><span>2km</span>
            </div>
          </div>

          {/* Search button */}
          <button
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-accent text-accent-foreground rounded-xl text-[13px] font-bold shadow-lg shadow-accent/20 hover:bg-accent-hover hover:-translate-y-0.5 transition-all active:translate-y-0 disabled:opacity-40 disabled:shadow-none disabled:translate-y-0 disabled:cursor-not-allowed"
            disabled={searching}
            onClick={handleSearch}
          >
            {searching ? <RefreshCw size={16} className="animate-spin" /> : <Search size={16} />}
            {searching ? (retrying ? t('search.retryingButton') : t('search.searching')) : t('search.searchButton')}
          </button>
        </div>
      )}

      {/* POI results — shown after search */}
      {hasRoute && !showSearch && (
        <>
          {/* Available POIs */}
          <div className="flex-[4] flex flex-col overflow-hidden border-b border-border">
            <div className="px-4 py-3 flex justify-between items-center bg-bg-card border-b border-border shrink-0">
              <div className="flex items-center gap-2">
                <MapPin size={13} className="text-accent" />
                <span className="text-label font-medium text-text-muted">
                  {t('pois.available', { count: visiblePois.length })}
                </span>
              </div>
              <button
                className="flex items-center gap-1 h-6 px-2.5 text-label font-semibold bg-accent/10 text-accent rounded-full border border-accent/20 hover:bg-accent/20 transition-all"
                onClick={addAllPois}
              >
                <PlusCircle size={10} />
                {t('pois.addAll')}
              </button>
            </div>
            <div className="flex-1 overflow-y-auto custom-scrollbar px-2.5 py-2 flex flex-col gap-1.5">
              <StaleSearchNote fetchedAt={staleFrom} dataDate={dataDate} className="px-1.5 py-1" />
              {visiblePois.length === 0 ? (
                <div className="text-center text-text-muted text-[11.5px] py-8 px-4 border border-dashed border-border rounded-xl">
                  {t('pois.emptyHint')}
                </div>
              ) : (
                visiblePois.map((poi) => (
                  <PoiItem
                    key={poi.id}
                    poi={poi}
                    isSelected={selectedPois.some((p) => p.id === poi.id)}
                    isShared={sharedPois.some((s) => s.lat === poi.lat && s.lng === poi.lng)}
                    onToggle={() => togglePoiSelection(poi)}
                    onClick={() => flyTo(poi)}
                    onShareToggle={() => handleShareToggle(poi)}
                    arrival={hasRoute ? arrivalFor(poi) : null}
                    departure={departure}
                  />
                ))
              )}
            </div>
          </div>

          {/* Selected POIs */}
          <div className="flex-[3] flex flex-col overflow-hidden bg-bg-main">
            <div className="px-4 py-3 flex justify-between items-center border-b border-border shrink-0">
              <div className="flex items-center gap-2">
                <ListChecks size={13} className="text-success" />
                <span className="text-label font-medium text-text-muted">
                  {t('pois.selected', { count: selectedPois.length })}
                </span>
              </div>
              {selectedPois.length > 0 && (
                <button
                  className="flex items-center gap-1 text-[10px] font-semibold text-danger hover:underline transition-colors"
                  onClick={clearSelectedPois}
                >
                  <Trash2 size={10} />
                  {t('pois.clear')}
                </button>
              )}
            </div>
            <div className="flex-1 overflow-y-auto custom-scrollbar px-2.5 py-2 flex flex-col gap-1.5">
              {sortedSelected.length === 0 ? (
                <div className="text-center text-text-muted text-[11.5px] py-8">
                  {t('pois.noneSelected')}
                </div>
              ) : (
                sortedSelected.map((poi) => (
                  <PoiItem
                    key={poi.id}
                    poi={poi}
                    isSelected
                    isInSelectedList
                    onToggle={() => removePoiFromSelection(poi.id)}
                    onClick={() => flyTo(poi)}
                    onEdit={isCustomPoi(poi) ? () => openNoteEditor({ poiId: poi.id, lat: poi.lat, lng: poi.lng }) : undefined}
                    arrival={hasRoute ? arrivalFor(poi) : null}
                    departure={departure}
                  />
                ))
              )}
            </div>

            <div className="px-3 py-3 border-t border-border shrink-0">
              <button
                className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-bg-inverse text-text-inverse rounded-xl text-[13px] font-bold shadow-lg shadow-ink/20 hover:bg-bg-inverse/85 hover:-translate-y-0.5 transition-all active:translate-y-0 disabled:opacity-50 disabled:shadow-none disabled:translate-y-0 disabled:cursor-not-allowed"
                onClick={handleDownload}
                disabled={selectedPois.length === 0}
              >
                <Download size={16} />
                {t('pois.export')}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
