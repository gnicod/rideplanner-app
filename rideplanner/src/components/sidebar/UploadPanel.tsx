import { useCallback, useState } from 'react'
import { useRouteStore } from '../../store/route-store'
import { useTeamPackImport } from '../../hooks/use-team-pack-import'
import { useTeamMode } from '../../hooks/use-team-mode'
import { useAuth } from '../../hooks/use-auth'
import { accountsEnabled } from '../../lib/access'
import { TeamPackRestore } from './TeamPackRestore'
import { Upload, FolderOpen } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export function UploadPanel() {
  const { isAuthenticated, login } = useAuth()
  const [dragOver, setDragOver] = useState(false)
  const setActivePanel = useRouteStore((s) => s.setActivePanel)
  const { t } = useTranslation()
  // One file opens on the map; several open the Team pack in the Routes panel
  const handleFiles = useTeamPackImport()
  const teamMode = useTeamMode()

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? [])
      e.target.value = '' // the same files can be picked again
      if (files.length > 0) handleFiles(files)
    },
    [handleFiles],
  )

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setDragOver(false)
      handleFiles(e.dataTransfer.files)
    },
    [handleFiles],
  )

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="px-4 pt-4 pb-3 border-b border-border shrink-0">
        <p className="text-label font-medium text-text-muted mb-1">
          {t('upload.subtitle')}
        </p>
        <h2 className="font-display text-[22px] font-semibold leading-none text-text-main">
          {t('upload.title')}
        </h2>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar p-4 flex flex-col gap-4">
        {/* The Team pack from before a reload, if this device kept one */}
        <TeamPackRestore />

        {/* Drop zone */}
        <label tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click() } }}
          className={`group flex flex-col items-center justify-center p-8 border-2 border-dashed rounded-2xl cursor-pointer transition-all duration-300 gap-4 text-center ${
            dragOver
              ? 'border-accent bg-accent/5 ring-4 ring-accent/5'
              : 'border-border hover:border-accent/50 hover:bg-bg-main'
          }`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
        >
          <div className={`p-4 rounded-full transition-colors duration-300 ${
            dragOver ? 'bg-accent text-accent-foreground' : 'bg-bg-main border border-border text-text-muted group-hover:border-accent/40 group-hover:text-accent'
          }`}>
            <Upload size={28} />
          </div>
          <div>
            {/* Race week (team tools on): the stage files, one per day */}
            <span className="text-[13.5px] font-semibold text-text-main block">{t(teamMode ? 'upload.dropStages' : 'upload.dropZone')}</span>
            <span className="text-[11.5px] text-text-muted mt-1 block">{t(teamMode ? 'upload.dropStagesHint' : 'upload.dropOr')}</span>
          </div>
          <input type="file" accept=".fit,.gpx" multiple className="hidden" onChange={handleChange} />
        </label>

        {(isAuthenticated || accountsEnabled) && (
          <button className="min-h-11 flex items-center justify-center gap-2 text-sm text-accent" onClick={() => isAuthenticated ? setActivePanel('routes') : login()}>
            <FolderOpen size={16} /> {isAuthenticated ? t('workspace.routes') : t('workspace.loginRoutes')}
          </button>
        )}
        {!isAuthenticated && <p className="text-sm text-text-muted">{t(accountsEnabled ? 'start.loggedOutNote' : 'start.deviceNote')}</p>}
      </div>
    </div>
  )
}
