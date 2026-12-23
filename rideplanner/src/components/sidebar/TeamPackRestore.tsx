import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Users } from 'lucide-react'
import { useTeamPackStore } from '../../store/team-pack-store'
import { useRouteStore } from '../../store/route-store'
import { clearPackRecord, loadPackRecord, loadStoredSavedAt } from '../../services/team-pack-db'
import { deserializePack, isNewerPack } from '../../lib/team-pack-persist'
import { writeTeamName } from '../../hooks/use-team-name'
import { formatClock } from '../../lib/ride-eta'

const BUTTON = 'shrink-0 min-h-11 pointer-fine:min-h-8 px-3 rounded-lg text-[12.5px] transition-colors'
const PRIMARY = `${BUTTON} bg-accent text-accent-foreground font-bold hover:bg-accent-hover`
const QUIET = `${BUTTON} px-2.5 font-semibold text-text-muted hover:bg-bg-main hover:text-text-main`

/**
 * "Team pack · 28 routes · 14:02 — Restore / Discard": the pack from before a reload,
 * offered back in Import and Routes. Nothing reopens without the rider asking. When
 * another tab stored a newer pack since this offer was read, the row asks first
 * ("Replaces the open pack (edited 14:30)?") and offers that newer one
 */
export function TeamPackRestore() {
  const { t, i18n } = useTranslation()
  const pending = useTeamPackStore((s) => s.pendingRestore)
  const restorePack = useTeamPackStore((s) => s.restorePack)
  const setPendingRestore = useTeamPackStore((s) => s.setPendingRestore)
  const setBaseSavedAt = useTeamPackStore((s) => s.setBaseSavedAt)
  const setActivePanel = useRouteStore((s) => s.setActivePanel)
  const [newerAt, setNewerAt] = useState<number | null>(null)
  if (!pending) return null

  const { pack } = pending
  const format = (ms: number) => {
    const d = new Date(ms)
    const time = formatClock(d)
    return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })} ${time}`
  }

  const doRestore = () => {
    if (pack.teamName.trim()) writeTeamName(null, pack.teamName)
    restorePack()
    setActivePanel('routes')
  }

  const restore = async () => {
    const base = useTeamPackStore.getState().baseSavedAt
    const storedAt = await loadStoredSavedAt()
    if (!isNewerPack(storedAt, base)) return doRestore()
    // Another tab has a pack open and saved it after this offer was read: offer that one
    const fresh = deserializePack(await loadPackRecord())
    if (fresh) setPendingRestore({ pack: fresh })
    setNewerAt(storedAt)
  }

  const confirmReplace = () => {
    if (newerAt !== null) setBaseSavedAt(Math.max(useTeamPackStore.getState().baseSavedAt, newerAt))
    setNewerAt(null)
    doRestore()
  }

  const discard = () => {
    setPendingRestore(null)
    void clearPackRecord(Math.max(useTeamPackStore.getState().baseSavedAt, pack.savedAt))
  }

  return (
    <div role="group" aria-label={t('teamPack.restoreLabel')} data-testid="team-pack-restore" className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl border border-accent/40 bg-accent/5">
      <Users size={15} className="text-accent shrink-0" aria-hidden="true" />
      <p className="flex-1 min-w-0 text-[12px] leading-snug text-text-main">
        <b className="font-display font-semibold text-[13px]">{t('teamPack.title')}</b>
        <span className="text-text-muted font-mono-data">
          {' · '}{t('teamPack.routeCount', { count: pack.rows.length })}{' · '}{format(pack.savedAt)}
        </span>
      </p>
      {newerAt === null ? (
        <>
          <button type="button" onClick={() => void restore()} className={PRIMARY}>{t('teamPack.restore')}</button>
          <button type="button" onClick={discard} className={QUIET}>{t('teamPack.discard')}</button>
        </>
      ) : (
        // Inline, on the row itself: never a modal
        <div className="basis-full flex flex-wrap items-center gap-1.5" data-testid="team-pack-restore-confirm">
          <p className="flex-1 min-w-40 text-[12px] leading-snug text-text-main">{t('teamPack.newerPack', { time: format(newerAt) })}</p>
          <button type="button" onClick={confirmReplace} className={PRIMARY}>{t('teamPack.replace')}</button>
          <button type="button" onClick={() => setNewerAt(null)} className={QUIET}>{t('teamPack.cancel')}</button>
        </div>
      )}
    </div>
  )
}
