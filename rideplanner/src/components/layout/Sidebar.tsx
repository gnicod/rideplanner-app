import { useRouteStore } from '../../store/route-store'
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
  const activePanel = useRouteStore((s) => s.activePanel)
  const isSidebarCollapsed = useRouteStore((s) => s.isSidebarCollapsed)
  const hasTeamPack = useTeamPackStore((s) => s.rows !== null)
  // The pack survives a reload: stored on this device, offered back in Import and Routes
  useTeamPackPersistence()

  return (
    <aside className={`flex h-full shrink-0 z-50 fixed sm:relative transition-transform duration-300 ${isOpen ? 'translate-x-0' : '-translate-x-full sm:translate-x-0'}`}>
      <Toolbar onClose={onClose} />
      <div className={`w-[calc(100vw-72px)] sm:w-[340px] glass flex flex-col overflow-hidden relative border-r border-border shadow-2xl ${isSidebarCollapsed ? 'sm:hidden' : ''}`}>
        <div className={activePanel === 'upload' ? 'contents' : 'hidden'}>
          <UploadPanel />
        </div>
        <div className={activePanel === 'plan' ? 'contents' : 'hidden'}>
          <PlanPanel />
        </div>
        <div className={activePanel === 'pois' ? 'contents' : 'hidden'}>
          <PoisPanel />
        </div>
        <div className={activePanel === 'routes' ? 'contents' : 'hidden'}>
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
    </aside>
  )
}
