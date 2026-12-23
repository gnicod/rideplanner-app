import { useRouteStore } from '../../store/route-store'
import { useAuth } from '../../hooks/use-auth'
import { useTeamPackStore } from '../../store/team-pack-store'
import { useTheme } from '../../hooks/use-theme'
import { LoginButton } from '../auth/LoginButton'
import { UserMenu } from './UserMenu'
import { CheckRailButton } from '../check/CheckEntry'
import { SayRailButton } from '../say/SayTheRideEntry'
import type { PanelName } from '../../types'
import { Upload, Map as MapIcon, MapPin, FolderOpen, Globe, X, Ban, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { RAIL_BUTTON } from '../ui/styles'

const PANEL_BUTTONS: { panel: PanelName; titleKey: string; labelKey: string; icon: React.ReactNode; needsRoute?: boolean; needsAuth?: boolean }[] = [
  { panel: 'plan', titleKey: 'toolbar.planRoute', labelKey: 'toolbar.rail.plan', icon: <MapIcon size={20} /> },
  { panel: 'pois', titleKey: 'toolbar.pointsOfInterest', labelKey: 'toolbar.rail.places', icon: <MapPin size={20} /> },
  { panel: 'routes', titleKey: 'toolbar.myRoutes', labelKey: 'toolbar.rail.routes', needsAuth: true, icon: <FolderOpen size={20} /> },
  { panel: 'zones', titleKey: 'toolbar.noGoZones', labelKey: 'toolbar.rail.avoid', icon: <Ban size={20} /> },
  { panel: 'explore', titleKey: 'toolbar.exploreRoutes', labelKey: 'toolbar.rail.explore', icon: <Globe size={20} /> },
  { panel: 'upload', titleKey: 'toolbar.importFit', labelKey: 'toolbar.rail.import', icon: <Upload size={20} /> },
]

/**
 * The button's accessible name holds its visible word (WCAG 2.5.3, "label in name") and
 * keeps the full panel name for screen readers and existing links: "Places, Points of
 * Interest"; "Plan Route" already contains "Plan"
 */
function railName(short: string, full: string): string {
  return full.toLowerCase().includes(short.toLowerCase()) ? full : `${short}, ${full}`
}

interface ToolbarProps {
  onClose?: () => void
}

export function Toolbar({ onClose }: ToolbarProps) {
  const activePanel = useRouteStore((s) => s.activePanel)
  const routeCoords = useRouteStore((s) => s.routeCoords)
  const setActivePanel = useRouteStore((s) => s.setActivePanel)
  const isSidebarCollapsed = useRouteStore((s) => s.isSidebarCollapsed)
  const setSidebarCollapsed = useRouteStore((s) => s.setSidebarCollapsed)
  const toggleSidebarCollapsed = useRouteStore((s) => s.toggleSidebarCollapsed)
  const hasRoute = routeCoords.length > 0

  const { isAuthenticated } = useAuth()
  // An open Team pack lives in the Routes panel and needs no login: keep its button
  const hasTeamPack = useTeamPackStore((s) => s.rows !== null)
  const authOk = isAuthenticated || hasTeamPack
  // Always mounted here so the saved theme is applied on load; the toggle lives in UserMenu
  const { theme, toggleTheme } = useTheme()
  const { t } = useTranslation()

  return (
    <nav aria-label={t('toolbar.rail.label')} className="flex flex-col h-full bg-bg-sunken border-r border-border w-[72px] items-center py-3 gap-1 shrink-0">
      {onClose && (
        <button
          className="sm:hidden w-12 h-12 rounded-xl flex items-center justify-center text-text-muted hover:text-text-main hover:bg-bg-main cursor-pointer"
          onClick={onClose}
          title={t('toolbar.closeMenu')}
          aria-label={t('toolbar.closeMenu')}
        >
          <X size={20} />
        </button>
      )}

      <div className="mb-3 mt-1">
        <img src="/favicon.svg" alt="RidePlanner" className="size-10 rounded-control shadow-float" />
      </div>

      {PANEL_BUTTONS.map((btn) => {
        const disabled = (btn.needsRoute && !hasRoute) || (btn.needsAuth && !authOk)
        const active = activePanel === btn.panel
        if (btn.needsAuth && !authOk) return null
        const full = t(btn.titleKey)
        const short = t(btn.labelKey)

        return (
          <button
            key={btn.panel}
            className={`${RAIL_BUTTON} disabled:opacity-30 disabled:cursor-not-allowed`}
            disabled={disabled}
            aria-current={active ? 'page' : undefined}
            onClick={() => {
              if (disabled) return
              setActivePanel(btn.panel)
              // Clicking a panel while collapsed re-opens the sidebar
              if (isSidebarCollapsed) setSidebarCollapsed(false)
            }}
            title={full}
            aria-label={railName(short, full)}
          >
            {btn.icon}
            <span className="text-xs leading-none max-w-full truncate px-0.5" aria-hidden="true">{short}</span>
          </button>
        )
      })}

      {/* Route Check: pick a GPX, see what's really in it (not a panel: the card opens on the map) */}
      <CheckRailButton />
      {/* Say the ride: shown only when the backend has it switched on */}
      <SayRailButton onPicked={onClose} />

      {/* Collapse / expand sidebar — desktop only (mobile uses the drawer) */}
      <button
        className="hidden sm:flex w-12 h-11 mt-1 rounded-xl items-center justify-center transition-all duration-200 text-text-muted hover:text-text-main hover:bg-bg-main cursor-pointer"
        onClick={toggleSidebarCollapsed}
        title={isSidebarCollapsed ? t('toolbar.expandSidebar') : t('toolbar.collapseSidebar')}
      >
        {isSidebarCollapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
      </button>

      <div className="flex-1" />

      {/* Account and settings (language, theme, What's new). Logged out: Log in plus a
          small "more" button that opens the same menu */}
      <div className="flex flex-col items-center gap-1.5">
        {!isAuthenticated && <LoginButton />}
        <UserMenu theme={theme} onToggleTheme={toggleTheme} />
      </div>
    </nav>
  )
}
