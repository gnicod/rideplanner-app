import { useState, useEffect, useMemo, useRef } from 'react'
import { useRouteStore } from '../../store/route-store'
import { apiClient } from '../../services/api-client'
import { parseGpxFile } from '../../lib/gpx-parser'
import { Plus, Search, Filter, Globe, Lock, Link2, Share2, Trash2, Loader2, ArrowUp, MoreHorizontal, Bike } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRouteVisibility, visibilityOf, type Visibility } from '../../hooks/use-route-visibility'
import { TeamPackRestore } from './TeamPackRestore'
import { gainChangeSeen } from '../../lib/gain-change'
import { savedRouteData } from '../../lib/saved-route'
import { afterSavedRouteLoad } from '../../hooks/use-check-file'
import { withRiderDetail } from '../../lib/error-text'
import { rideSavedRoute } from '../../hooks/use-ride-launch'
import { flagOn } from '../../config/flags'

function MiniElev({ data, active }: { data: Array<{ distance: number; elevation: number }>; active: boolean }) {
  if (!data || data.length < 2) return null
  const W = 240, H = 38, pad = 1
  const maxE = Math.max(...data.map((p) => p.elevation))
  const minE = Math.min(...data.map((p) => p.elevation))
  const span = Math.max(1, maxE - minE)
  const totalD = data[data.length - 1].distance
  const x = (d: number) => pad + (d / totalD) * (W - pad * 2)
  const y = (e: number) => H - pad - ((e - minE) / span) * (H - pad * 2)
  const path = data.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.distance).toFixed(1)},${y(p.elevation).toFixed(1)}`).join(' ')
  const fill = `${path} L${x(totalD).toFixed(1)},${H - pad} L${x(0).toFixed(1)},${H - pad} Z`
  const color = active ? 'var(--color-accent)' : 'var(--color-text-muted)'
  const gid = `mg-${Math.random().toString(36).slice(2, 7)}`
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" style={{ display: 'block' }}>
      <defs>
        <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.3" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={fill} fill={`url(#${gid})`} />
      <path d={path} fill="none" stroke={color} strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}


function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLng = (lng2 - lng1) * Math.PI / 180
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

type SortKey = 'recent' | 'distance' | 'name' | 'elevation'

const VISIBILITY_OPTIONS: { id: Visibility; icon: typeof Lock }[] = [
  { id: 'private', icon: Lock },
  { id: 'link', icon: Link2 },
  { id: 'public', icon: Globe },
]

// Mouse gets a compact row; touch keeps 44px targets
const TOUCH_TARGET = 'min-h-11 pointer-fine:min-h-8'

export function RoutesPanel() {
  const [isLoading, setIsLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('recent')
  const { t, i18n } = useTranslation()
  const userRoutes = useRouteStore((s) => s.userRoutes)
  const setUserRoutes = useRouteStore((s) => s.setUserRoutes)
  const addToast = useRouteStore((s) => s.addToast)
  const loadSavedRoute = useRouteStore((s) => s.loadSavedRoute)
  const loadPoisForRoute = useRouteStore((s) => s.loadPoisForRoute)
  const removeUserRoute = useRouteStore((s) => s.removeUserRoute)
  const savedRouteId = useRouteStore((s) => s.savedRouteId)
  const setActivePanel = useRouteStore((s) => s.setActivePanel)
  const activePanel = useRouteStore((s) => s.activePanel)
  const setRouteFromGpx = useRouteStore((s) => s.setRouteFromGpx)
  const setLoading = useRouteStore((s) => s.setLoading)
  const gpxInputRef = useRef<HTMLInputElement>(null)
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const openExportShare = useRouteStore((s) => s.openExportShare)
  // Links live in the Export and share dialog, opened on its Links section
  const openLinks = (route: { id: string; name: string }) =>
    openExportShare({ section: 'links', routeId: route.id, routeName: route.name })
  const { busyId, handleVisibility, confirmDialogs } = useRouteVisibility(openLinks)

  const handleImportGpx = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // allow re-importing the same file
    if (!file) return
    setLoading(true, 'Parsing GPX file...')
    try {
      setRouteFromGpx(parseGpxFile(await file.text()))
      addToast(t('upload.success'), 'success')
    } catch (err) {
      addToast(withRiderDetail(t('upload.error'), err), 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (activePanel === 'routes') fetchRoutes()
  }, [activePanel])

  const totalKm = useMemo(
    () => userRoutes.reduce((sum, r) => sum + r.totalDistance / 1000, 0).toFixed(0),
    [userRoutes]
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    let list = userRoutes
    if (q) list = list.filter((r) => r.name.toLowerCase().includes(q))
    if (sort === 'distance') return [...list].sort((a, b) => b.totalDistance - a.totalDistance)
    if (sort === 'elevation') return [...list].sort((a, b) => (b.elevationGain ?? 0) - (a.elevationGain ?? 0))
    if (sort === 'name') return [...list].sort((a, b) => a.name.localeCompare(b.name))
    const center = (window as any).__mapGetCenter?.() as { lat: number; lng: number } | undefined
    if (center) {
      return [...list].sort((a, b) => {
        const da = a.startLat != null && a.startLng != null ? haversineKm(center.lat, center.lng, a.startLat, a.startLng) : Infinity
        const db = b.startLat != null && b.startLng != null ? haversineKm(center.lat, center.lng, b.startLat, b.startLng) : Infinity
        return da - db
      })
    }
    return [...list].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  }, [userRoutes, query, sort])

  const fetchRoutes = async () => {
    setIsLoading(true)
    try {
      const routes = await apiClient.listRoutes()
      setUserRoutes(routes)
    } catch {
      addToast(t('routes.loadError'), 'error')
    } finally {
      setIsLoading(false)
    }
  }

  const handleLoadRoute = async (routeId: string) => {
    try {
      const route = await apiClient.getRoute(routeId)
      const routeData = savedRouteData(route)
      loadSavedRoute(routeData, route.id)
      // A route saved from a check: its card waits behind "Show the check"
      afterSavedRouteLoad(route, { shared: false, open: false })
      loadPoisForRoute(route.id)
      addToast(t('routes.loaded', { name: route.name }), 'success')
      ;(window as any).__mapFitBounds?.(routeData.coordinates, 80)
    } catch {
      addToast(t('routes.loadError'), 'error')
    }
  }

  const handleDeleteRoute = async (routeId: string, routeName: string) => {
    if (!confirm(t('routes.deleteConfirm', { name: routeName }))) return
    try {
      await apiClient.deleteRoute(routeId)
      removeUserRoute(routeId)
      addToast(t('routes.deleted'), 'success')
    } catch {
      addToast(t('routes.deleteError'), 'error')
    }
  }

  const handleCopyPublicLink = (routeId: string) => {
    const url = `${window.location.origin}/?r=${routeId}`
    navigator.clipboard.writeText(url)
      .then(() => addToast(t('routes.linkCopied'), 'success'))
      .catch(() => addToast(t('share.copyError'), 'error'))
  }

  const SORTS: { id: SortKey; label: string }[] = [
    { id: 'recent', label: t('routes.sortRecent') },
    { id: 'distance', label: t('routes.sortDistance') },
    { id: 'elevation', label: 'D+' },
    { id: 'name', label: t('routes.sortName') },
  ]

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="px-4 pt-4 pb-3 border-b border-border shrink-0">
        <div className="flex items-start justify-between mb-3">
          <div>
            <p className="text-label font-medium text-text-muted mb-1">
              {t('routes.library')}
            </p>
            <h2 className="font-display text-[22px] font-semibold leading-none text-text-main">
              {t('routes.title')}
            </h2>
          </div>
          <button
            className="w-8 h-8 rounded-lg bg-accent text-accent-foreground flex items-center justify-center hover:opacity-90 transition-opacity shrink-0 mt-0.5"
            title={t('routes.new')}
            onClick={() => setActivePanel('plan')}
          >
            <Plus size={15} />
          </button>
        </div>

        {/* Stats strip */}
        <div className="flex items-baseline gap-4 py-2 border-b border-border mb-3">
          {isLoading ? (
            <div className="h-4 w-32 bg-border rounded animate-pulse" />
          ) : (
            <>
              <span className="text-[11.5px] text-text-muted font-mono-data">
                <b className="text-text-main text-[13px] font-semibold font-display">{userRoutes.length}</b>{' '}
                {t('routes.count')}
              </span>
              <span className="text-[11.5px] text-text-muted font-mono-data">
                <b className="text-text-main text-[13px] font-semibold font-display">{totalKm}</b>{' '}
                km
              </span>
              <span className="ml-auto text-[10.5px] text-text-muted font-mono-data">
                {new Date().getFullYear()}
              </span>
            </>
          )}
        </div>

        {/* Search */}
        <div className="flex items-center gap-2 h-8 px-2.5 bg-bg-main border border-border rounded-lg mb-2.5 focus-within:border-accent/50 transition-colors">
          <Search size={12} className="text-text-muted shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('routes.search')}
            className="flex-1 bg-transparent border-0 outline-none text-text-main text-[12.5px] placeholder:text-text-muted"
          />
          <kbd className="font-mono-data text-[10px] px-1.5 py-0.5 bg-bg-card border border-border rounded text-text-muted leading-none">
            ⌘K
          </kbd>
        </div>

        {/* Sort chips */}
        <div className="flex gap-1.5">
          <button className="flex items-center gap-1 h-[22px] px-2 rounded-full bg-bg-main border border-border text-[10px] text-text-muted font-semibold hover:bg-bg-card transition-colors shrink-0">
            <Filter size={9} /> {t('routes.filter')}
          </button>
          {SORTS.map((s) => (
            <button
              key={s.id}
              onClick={() => setSort(s.id)}
              className={`h-[22px] px-2.5 rounded-full text-[10px] font-semibold transition-colors ${
                sort === s.id
                  ? 'bg-text-main text-bg-main'
                  : 'bg-bg-main border border-border text-text-muted hover:bg-bg-card'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Route list */}
      <div className="flex-1 overflow-y-auto custom-scrollbar px-2.5 py-2 flex flex-col gap-2">
        <TeamPackRestore />
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-12 text-text-muted">
            <Loader2 size={22} className="animate-spin mb-3" />
            <p className="text-xs">{t('routes.loading')}</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 px-4 border border-dashed border-border rounded-2xl text-center mt-2">
            <p className="text-sm font-medium text-text-main">
              {query ? t('routes.noResults') : t('routes.noRoutes')}
            </p>
            {!query && (
              <p className="text-xs text-text-muted mt-1 leading-relaxed">{t('routes.noRoutesHint')}</p>
            )}
          </div>
        ) : (
          filtered.map((route) => {
            const isActive = savedRouteId === route.id
            const visibility = visibilityOf(route)
            const distKm = (route.totalDistance / 1000).toFixed(1)
            const dateStr = new Date(route.createdAt).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })

            return (
              <div
                key={route.id}
                onClick={() => handleLoadRoute(route.id)}
                className={`relative rounded-xl border p-3 cursor-pointer transition-all group ${
                  isActive
                    ? 'bg-bg-card border-accent ring-[3px] ring-accent/10'
                    : 'bg-transparent border-border hover:bg-bg-card'
                }`}
              >
                {/* Title row */}
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <span className={`font-display font-semibold text-[14.5px] leading-snug ${isActive ? 'text-accent' : 'text-text-main'}`}>
                    {route.name}
                  </span>
                  <div className="relative shrink-0 -mr-1.5 -mt-1.5">
                    <button
                      onClick={(e) => { e.stopPropagation(); setMenuFor(menuFor === route.id ? null : route.id) }}
                      aria-label={t('routes.moreActions')}
                      aria-haspopup="menu"
                      aria-expanded={menuFor === route.id}
                      className={`${TOUCH_TARGET} min-w-11 pointer-fine:min-w-8 flex items-center justify-center rounded-lg text-text-muted hover:text-text-main hover:bg-bg-main transition-colors`}
                    >
                      <MoreHorizontal size={16} />
                    </button>
                    {menuFor === route.id && (
                      <>
                        <div className="fixed inset-0 z-40" onClick={(e) => { e.stopPropagation(); setMenuFor(null) }} />
                        <div
                          role="menu"
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-0 top-full mt-1 z-50 min-w-48 py-1 rounded-xl border border-border bg-bg-card shadow-xl"
                        >
                          {/* RidePlanner Ride (ride-app-plan.md A4): this route in the 3D world, indoors */}
                          {flagOn('rideapp') && (
                            <button
                              role="menuitem"
                              onClick={() => { setMenuFor(null); rideSavedRoute(route.id) }}
                              className={`${TOUCH_TARGET} w-full flex items-center gap-2 px-3 text-sm text-text-main hover:bg-bg-main transition-colors`}
                            >
                              <Bike size={15} className="text-accent" /> {t('routes.rideIndoors')}
                            </button>
                          )}
                          {visibility !== 'private' && (
                            <button
                              role="menuitem"
                              onClick={() => { setMenuFor(null); openLinks(route) }}
                              className={`${TOUCH_TARGET} w-full flex items-center gap-2 px-3 text-sm text-text-main hover:bg-bg-main transition-colors`}
                            >
                              <Link2 size={15} className="text-accent" /> {t('routes.shareLink')}
                            </button>
                          )}
                          {visibility === 'public' && (
                            <button
                              role="menuitem"
                              onClick={() => { setMenuFor(null); handleCopyPublicLink(route.id) }}
                              className={`${TOUCH_TARGET} w-full flex items-center gap-2 px-3 text-sm text-text-main hover:bg-bg-main transition-colors`}
                            >
                              <Share2 size={15} className="text-accent" /> {t('routes.copyLink')}
                            </button>
                          )}
                          <button
                            role="menuitem"
                            onClick={() => { setMenuFor(null); handleDeleteRoute(route.id, route.name) }}
                            className={`${TOUCH_TARGET} w-full flex items-center gap-2 px-3 text-sm text-danger hover:bg-danger/10 transition-colors`}
                          >
                            <Trash2 size={15} /> {t('routes.delete')}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Mini elevation sparkline */}
                {route.elevationSummary && route.elevationSummary.length > 1 && (
                  <div className="mt-2 mb-1.5 opacity-90">
                    <MiniElev data={route.elevationSummary} active={isActive} />
                  </div>
                )}


                {/* Stats row */}
                <div className="flex items-center gap-3 mb-2">
                  <span className="font-mono-data text-[11px] text-text-muted">
                    <b className="text-text-main font-semibold">{distKm}</b> km
                  </span>
                  {(route.elevationGain ?? 0) > 0 && (
                    <span className="font-mono-data text-[11px] text-text-muted flex items-center gap-0.5">
                      <ArrowUp size={10} className={isActive ? 'text-accent' : 'text-text-muted'} />
                      <b className="text-text-main font-semibold">{route.elevationGain}</b> m
                    </span>
                  )}
                  {/* Saved with the old D+ rule and not opened here since: said once, quietly */}
                  {(route.previousElevationGain ?? 0) > 0 && !gainChangeSeen(route.id) && (
                    <span data-testid="route-gain-updated" className="text-[11px] text-text-muted">{t('routes.gainUpdated')}</span>
                  )}
                  <span className="flex-1" />
                  <span className="font-mono-data text-[10.5px] text-text-muted">{dateStr}</span>
                </div>

                {/* Tag chips */}
                <div className="flex items-center gap-1.5 flex-wrap mb-2">
                  <span className="inline-flex items-center h-6 px-2 rounded-full bg-bg-main border border-border text-xs font-medium text-text-muted">
                    {route.profile}
                  </span>
                  <span className="inline-flex items-center h-6 px-2 rounded-full bg-bg-main border border-border text-xs font-medium text-text-muted">
                    {route.provider}
                  </span>
                </div>

                {/* Visibility: always visible and labelled, so the state never hides behind hover */}
                <div
                  role="radiogroup"
                  aria-label={t('routes.visibility')}
                  onClick={(e) => e.stopPropagation()}
                  className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-bg-main border border-border"
                >
                  {VISIBILITY_OPTIONS.map(({ id, icon: Icon }) => {
                    const checked = visibility === id
                    const label = t(`routes.visibility${id[0].toUpperCase()}${id.slice(1)}`)
                    return (
                      <button
                        key={id}
                        role="radio"
                        aria-checked={checked}
                        disabled={busyId === route.id}
                        onClick={() => handleVisibility(route, id)}
                        title={t(`routes.visibility${id[0].toUpperCase()}${id.slice(1)}Hint`)}
                        className={`${TOUCH_TARGET} flex items-center justify-center gap-1.5 rounded-md text-xs font-semibold transition-colors disabled:opacity-60 ${
                          checked
                            ? 'bg-bg-card text-accent shadow-sm border border-accent/30'
                            : 'text-text-muted hover:text-text-main border border-transparent'
                        }`}
                      >
                        {busyId === route.id && checked ? <Loader2 size={13} className="animate-spin" /> : <Icon size={13} />}
                        {label}
                      </button>
                    )
                  })}
                </div>
                {/* Links nobody opened yet: a nudge to resend, straight to the links list */}
                {visibility !== 'private' && (route.unopenedLinks ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); openLinks(route) }}
                    className="min-h-11 pointer-fine:min-h-6 mt-2 inline-flex items-center gap-1.5 px-2 rounded-full border border-accent/40 bg-accent-soft text-xs font-semibold text-accent hover:border-accent transition-colors"
                  >
                    <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-accent" />
                    {t('routes.unopenedLinks', { count: route.unopenedLinks })}
                  </button>
                )}
              </div>
            )
          })
        )}
      </div>

      {/* Footer */}
      <div className="px-3.5 py-2.5 border-t border-border bg-bg-card flex items-center justify-between shrink-0">
        <button
          onClick={() => gpxInputRef.current?.click()}
          className="flex items-center gap-1.5 h-7 px-3 rounded-lg border border-border bg-transparent text-[11.5px] text-text-muted font-medium hover:bg-bg-main transition-colors"
        >
          <ArrowUp size={12} /> {t('routes.importGpx')}
        </button>
        <input
          ref={gpxInputRef}
          type="file"
          accept=".gpx"
          className="hidden"
          onChange={handleImportGpx}
        />
        <button
          onClick={fetchRoutes}
          disabled={isLoading}
          className="h-7 px-3 rounded-lg border border-border bg-transparent text-[11.5px] text-text-muted font-medium hover:bg-bg-main transition-colors disabled:opacity-40"
        >
          {t('routes.refresh')}
        </button>
      </div>

      {confirmDialogs}
    </div>
  )
}
