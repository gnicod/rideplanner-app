import { useRouteStore } from '../../store/route-store'
import { useAuth } from '../../hooks/use-auth'
import { Toolbar } from '../sidebar/Toolbar'
import { UploadPanel } from '../sidebar/UploadPanel'
import { PlanPanel } from '../sidebar/PlanPanel'
import { PoisPanel } from '../sidebar/PoisPanel'
import { RoutesPanel } from '../sidebar/RoutesPanel'
import { ExplorePanel } from '../sidebar/ExplorePanel'
import { ZonesPanel } from '../sidebar/ZonesPanel'
import { TeamPackView } from '../sidebar/TeamPackView'
import { useTeamPackStore } from '../../store/team-pack-store'
import { useTeamPackPersistence } from '../../hooks/use-team-pack-persistence'

interface SidebarProps {
  isOpen: boolean
  onClose: () => void
}

export function Sidebar({ isOpen, onClose }: SidebarProps) {
  const { isAuthenticated } = useAuth()
  const activePanel = useRouteStore((s) => s.activePanel)
  const isSidebarCollapsed = useRouteStore((s) => s.isSidebarCollapsed)
  const hasTeamPack = useTeamPackStore((s) => s.rows !== null)
  // The pack survives a reload: stored on this device, offered back in Import and Routes
  useTeamPackPersistence()

  return (
    <aside className={`flex flex-col h-full bg-bg-main text-text-main shrink-0 z-50 fixed sm:relative w-[min(100vw,360px)] ${isSidebarCollapsed ? 'sm:w-0' : 'sm:w-[302px] lg:w-[328px] sm:border-r border-border'} motion-safe:transition-transform duration-200 ${isOpen ? 'translate-x-0' : '-translate-x-full invisible sm:visible sm:translate-x-0'}`}>
      <Toolbar onClose={onClose} />
      <div className={`flex-1 min-h-0 flex flex-col ${isSidebarCollapsed ? 'sm:hidden' : ''}`}>
        <div className={activePanel === 'upload' || (activePanel === 'routes' && !hasTeamPack && !isAuthenticated) ? 'contents' : 'hidden'}>
          <UploadPanel />
        </div>
        <div className={activePanel === 'plan' ? 'contents' : 'hidden'}>
          <PlanPanel onClose={onClose} />
        </div>
        <div className={activePanel === 'pois' ? 'contents' : 'hidden'}>
          <PoisPanel />
        </div>
        <div className={activePanel === 'routes' && (hasTeamPack || isAuthenticated) ? 'contents' : 'hidden'}>
          {/* An open Team pack takes the Routes panel; the library (and its fetch) waits */}
          {hasTeamPack ? <TeamPackView /> : <RoutesPanel />}
        </div>
        <div className={activePanel === 'explore' ? 'contents' : 'hidden'}>
          <ExplorePanel />
        </div>
        <div className={activePanel === 'zones' ? 'contents' : 'hidden'}>
          <ZonesPanel />
        </div>
      </div>
      {import.meta.env.VITE_SOURCE_URL && (
        <a className={`shrink-0 flex items-center min-h-11 px-4 text-xs text-text-muted underline hover:text-accent ${isSidebarCollapsed ? 'sm:hidden' : ''}`}
          href={import.meta.env.VITE_SOURCE_URL} target="_blank" rel="noopener noreferrer">Source code</a>
      )}
    </aside>
  )
}
