import { ColPinsRow } from '../map/MapControls'
import { useState, useEffect } from 'react'
import { useRouteStore } from '../../store/route-store'
import { apiClient } from '../../services/api-client'
import { Globe, ArrowUp, User, RefreshCw, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { savedRouteData } from '../../lib/saved-route'
import { afterSavedRouteLoad } from '../../hooks/use-check-file'

function MiniElev({ data }: { data: Array<{ distance: number; elevation: number }> }) {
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
  const color = 'var(--color-text-muted)'
  const gid = `eg-${Math.random().toString(36).slice(2, 7)}`
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" style={{ display: 'block' }}>
      <defs>
        <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.25" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={fill} fill={`url(#${gid})`} />
      <path d={path} fill="none" stroke={color} strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

export function ExplorePanel() {
  const [isLoading, setIsLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [routes, setRoutes] = useState<any[]>([])
  const { addToast, loadSavedRoute, loadPoisForRoute, activePanel, setActivePanel } = useRouteStore()
  const { t, i18n } = useTranslation()

  useEffect(() => {
    if (activePanel === 'explore') fetchRoutes()
  }, [activePanel])

  const fetchRoutes = async () => {
    setIsLoading(true)
    try {
      const data = await apiClient.listPublicRoutes()
      setFailed(false)
      setRoutes(data)
    } catch {
      setFailed(true)
    } finally {
      setIsLoading(false)
    }
  }

  const handleLoad = async (route: any) => {
    try {
      const full = await apiClient.getPublicRoute(route.id)
      const routeData = savedRouteData(full)
      // Someone else's route opens unlinked: Save makes the rider their own copy
      loadSavedRoute(routeData, full.isOwner ? full.id : null)
      afterSavedRouteLoad(full, { shared: !full.isOwner, open: false })
      loadPoisForRoute(full.id)
      ;(window as any).__mapFitBounds?.(routeData.coordinates, 80)
      setActivePanel('plan')
      addToast(t('routes.loaded', { name: full.name }), 'success')
    } catch {
      addToast(t('explore.routeLoadError'), 'error')
    }
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="px-3 py-3 border-b border-border">
        <h2 className="px-1 font-display text-[22px] font-semibold">{t('rideSheet.tabs.climbs')}</h2>
        <ColPinsRow />
      </div>
      <h2 className="px-4 pt-4 font-display text-[22px] font-semibold">{t('explore.title')}</h2>

      {/* Route list */}
      <div className="flex-1 overflow-y-auto custom-scrollbar px-2.5 py-2 flex flex-col gap-2">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-12 text-text-muted">
            <Loader2 size={22} className="animate-spin mb-3" />
            <p className="text-xs">{t('explore.loading')}</p>
          </div>
        ) : failed ? (
          <div className="px-2 text-sm text-text-muted" role="status">
            {t('explore.loadError')}
          </div>
        ) : routes.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 px-4 border border-dashed border-border rounded-2xl text-center mt-2">
            <div className="w-10 h-10 rounded-full bg-bg-main border border-border flex items-center justify-center text-text-muted mb-3">
              <Globe size={20} />
            </div>
            <p className="text-sm font-medium text-text-main">{t('explore.noRoutes')}</p>
            <p className="text-xs text-text-muted mt-1 leading-relaxed">{t('explore.noRoutesHint')}</p>
          </div>
        ) : (
          routes.map((route) => {
            const distKm = (route.totalDistance / 1000).toFixed(1)
            const dateStr = new Date(route.createdAt).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })
            return (
              <div
                key={route.id}
                onClick={() => handleLoad(route)}
                className="relative rounded-xl border border-border p-3 cursor-pointer transition-all group hover:bg-bg-card hover:border-accent/30"
              >
                <p className="font-display font-semibold text-[14px] leading-snug text-text-main truncate mb-1.5">
                  {route.name}
                </p>
                {route.elevationSummary && route.elevationSummary.length > 1 && (
                  <div className="mt-1 mb-2 opacity-80">
                    <MiniElev data={route.elevationSummary} />
                  </div>
                )}
                {route.description && (
                  <p className="text-[11.5px] text-text-muted line-clamp-1 mb-1.5">{route.description}</p>
                )}
                <div className="flex items-center gap-3">
                  <span className="font-mono-data text-[11px] text-text-muted">
                    <b className="text-text-main font-semibold">{distKm}</b> km
                  </span>
                  {(route.elevationGain ?? 0) > 0 && (
                    <span className="font-mono-data text-[11px] text-text-muted flex items-center gap-0.5">
                      <ArrowUp size={10} className="text-text-muted" />
                      <b className="text-text-main font-semibold">{route.elevationGain}</b> m
                    </span>
                  )}
                  <span className="flex-1" />
                  {/* The API only sends a safe display name, null otherwise */}
                  <span className="flex items-center gap-1 text-[10px] text-text-muted min-w-0">
                    <User size={9} className="shrink-0" />
                    <span className="truncate">{route.authorName || t('explore.rider')}</span>
                  </span>
                  <span className="font-mono-data text-[10.5px] text-text-muted">{dateStr}</span>
                </div>
                <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                  <span className="inline-flex items-center h-5 px-2 rounded-full bg-bg-main border border-border text-label font-semibold capitalize text-text-muted">
                    {route.profile}
                  </span>
                  {route.provider && (
                    <span className="inline-flex items-center h-5 px-2 rounded-full bg-bg-main border border-border text-label font-semibold capitalize text-text-muted">
                      {route.provider}
                    </span>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* Footer */}
      <div className="px-3 py-3 border-t border-border bg-bg-card shrink-0">
        <button
          onClick={fetchRoutes}
          disabled={isLoading}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-bg-main text-text-muted border border-border rounded-lg text-[12.5px] font-semibold hover:bg-bg-card hover:text-text-main transition-all disabled:opacity-50"
        >
          <RefreshCw size={13} className={isLoading ? 'animate-spin' : ''} />
          {isLoading ? t('explore.loading') : failed ? t('check.retry') : t('explore.refresh')}
        </button>
      </div>
    </div>
  )
}
