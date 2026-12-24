import { Compass, FolderOpen, PanelLeftClose, PanelLeftOpen, Route, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../../store/route-store'
import { useAuth } from '../../hooks/use-auth'
import { useTeamPackStore } from '../../store/team-pack-store'
import { useTheme } from '../../hooks/use-theme'
import { LoginButton } from '../auth/LoginButton'
import { UserMenu } from './UserMenu'

export function Toolbar({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const { isAuthenticated } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const pack = useTeamPackStore((s) => s.rows !== null)
  const active = useRouteStore((s) => s.activePanel)
  const select = useRouteStore((s) => s.setActivePanel)
  const collapsed = useRouteStore((s) => s.isSidebarCollapsed)
  const toggle = useRouteStore((s) => s.toggleSidebarCollapsed)
  const tabs = [
    { id: 'plan', name: t('toolbar.rail.plan'), title: t('toolbar.planRoute'), icon: Route },
    { id: 'explore', name: t('toolbar.rail.explore'), title: t('toolbar.exploreRoutes'), icon: Compass },
    { id: 'routes', name: t('workspace.routes'), title: t('toolbar.myRoutes'), icon: FolderOpen },
  ] as const
  const side = 'size-11 grid place-items-center rounded-control text-text-muted hover:text-text-main hover:bg-bg-sunken'
  return (
    <>
      {collapsed && (
        <button className={side + ' hidden sm:grid absolute left-4 top-4 bg-bg-card shadow-float border border-border'}
          onClick={toggle} title={t('toolbar.expandSidebar')}>
          <PanelLeftOpen size={19} />
        </button>
      )}
      <header className={collapsed ? 'sm:hidden' : ''}>
        <div className="flex items-center px-3 py-2">
          <img src="/favicon.svg" alt="" className="size-9 rounded-control" />
          <span className="ml-2 mr-auto font-display text-xl font-bold tracking-tight">RidePlanner</span>
          {!isAuthenticated && <LoginButton />}
          <UserMenu theme={theme} onToggleTheme={toggleTheme} />
          <button className={side + ' hidden sm:grid'} onClick={toggle} title={t('toolbar.collapseSidebar')}><PanelLeftClose size={18} /></button>
          <button className={side + ' sm:hidden'} onClick={onClose} title={t('toolbar.closeMenu')}><X size={20} /></button>
        </div>
        <nav aria-label={t('toolbar.rail.label')} className="grid grid-cols-[1fr_1.15fr_1.35fr] px-3 bg-bg-main border-b border-border">
          {tabs.map(({ id, name, title, icon: Icon }) => (
            <button key={id} type="button" title={title}
              aria-current={active === id || (id === 'routes' && active === 'upload') ? 'page' : undefined}
              onClick={() => select(id === 'routes' && !isAuthenticated && !pack ? 'upload' : id)}
              className="flex min-h-12 items-center justify-center gap-1.5 border-b-2 border-transparent text-[13px] font-semibold text-text-muted hover:text-text-main aria-[current=page]:border-accent aria-[current=page]:text-accent">
              <Icon size={16} /><span>{name}</span>
            </button>
          ))}
        </nav>
      </header>
    </>
  )
}
