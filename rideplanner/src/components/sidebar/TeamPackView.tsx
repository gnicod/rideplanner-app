import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { ArrowDown, ArrowUp, Check, ClipboardList, CloudAlert, CloudCheck, CloudUpload, Copy, Eye, FileDown, GripVertical, Link2, Loader2, LogIn, Map as MapIcon, MoreHorizontal, Printer, RotateCw, Trash2, Users, X } from 'lucide-react'
import { packStageOf, useTeamPackStore } from '../../store/team-pack-store'
import { useTeamPackActions } from '../../hooks/use-team-pack-actions'
import { riderPreviewUrl, useTeamPackRoutes } from '../../hooks/use-team-pack-routes'
import { TEAM_NAME_MAX, useTeamName, writeTeamName } from '../../hooks/use-team-name'
import { effectiveStart, isSafariUserAgent, TEAM_PACK_NAME_MAX } from '../../lib/team-pack'
import { packStageStem, reconKey } from '../../lib/recon-pack'
import { stagePoints, usableStart } from '../../lib/pack-forecast'
import { riderFrom } from '../../lib/ride-time'
import { useReconPack } from '../../hooks/use-recon-pack'
import { ReconPackRow } from '../ui/ReconPackRow'
import { PackRowStart } from './PackRowStart'
import { WeekTargetEditor } from './WeekTargetEditor'
import { PackRowStaff } from './PackRowStaff'
import { linkStartChanged, needsSave, openedSummary } from '../../lib/team-pack-save'
import { formatClock } from '../../lib/ride-eta'
import { todayAt } from '../../lib/soigneur'
import { deserializePack } from '../../lib/team-pack-persist'
import { defaultRaceDay, endOfDayIso, shortDate } from '../../lib/share-link-time'
import { loadPackRecord } from '../../services/team-pack-db'
import { useAuth } from '../../hooks/use-auth'
import { useTeamMode } from '../../hooks/use-team-mode'
import { useRouteStore } from '../../store/route-store'
import { hasGainData } from '../../lib/target-check'
import { PackForecast } from './PackForecast'
import { PackStageForecast } from './PackStageForecast'
import { usePackForecast } from '../../hooks/use-pack-forecast'
import { useNow } from '../../hooks/use-forecast'

// 44 px on touch screens, compact with a mouse
const ICON_BUTTON = 'w-8 h-8 pointer-coarse:w-11 pointer-coarse:h-11 flex items-center justify-center rounded-lg text-text-muted hover:bg-bg-main hover:text-text-main disabled:opacity-30 disabled:pointer-events-none transition-colors'
const FIT_BUTTON = 'relative h-8 pointer-coarse:h-11 min-w-11 pointer-fine:min-w-8 px-2 flex items-center justify-center gap-1 rounded-lg border border-border text-[11.5px] font-bold text-text-main hover:bg-bg-main disabled:opacity-30 disabled:pointer-events-none transition-colors'
const MENU_ITEM_BASE = 'w-full min-h-11 pointer-fine:min-h-8 flex items-center gap-2 px-3 text-[13px] disabled:opacity-40 disabled:pointer-events-none transition-colors'
const MENU_ITEM = `${MENU_ITEM_BASE} text-text-main hover:bg-bg-main`
const INLINE_BUTTON = 'shrink-0 min-h-11 pointer-fine:min-h-7 px-2.5 rounded-lg text-[12px] font-semibold transition-colors disabled:opacity-50'
/** Safari's print() doesn't wait for its dialog: Print all may skip sheets there */
const IS_SAFARI = typeof navigator !== 'undefined' && isSafariUserAgent(navigator.userAgent)

type Expiry = 'raceDay' | 'never'

/**
 * The Team pack: several course files imported at once, one row per file. Rename and
 * reorder them, then download every FIT (one or all in a zip) or print every roadbook.
 * No account needed for that: FIT export works from the coordinates. Logged in, the pack
 * can be saved as routes, and each saved row gets a rider's share link. The pack is kept
 * on this device until it is closed (use-team-pack-persistence)
 */
export function TeamPackView() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const storedRows = useTeamPackStore((s) => s.rows)
  const rows = useMemo(() => storedRows ?? [], [storedRows])
  const renameRow = useTeamPackStore((s) => s.renameRow)
  const moveRow = useTeamPackStore((s) => s.moveRow)
  const removeRow = useTeamPackStore((s) => s.removeRow)
  const closePack = useTeamPackStore((s) => s.closePack)
  const saved = useTeamPackStore((s) => s.saved)
  const savedAt = useTeamPackStore((s) => s.savedAt)
  const conflict = useTeamPackStore((s) => s.conflict)
  const acceptConflict = useTeamPackStore((s) => s.acceptConflict)
  const adoptPack = useTeamPackStore((s) => s.adoptPack)
  const touch = useTeamPackStore((s) => s.touch)
  const teamMode = useTeamMode()
  // Every stage's start and finish forecast: one Open-Meteo call per stage on Refresh
  const packForecast = usePackForecast(rows)
  const { openRowRoadbook, openStaffSheet, showRow, downloadRow, downloadingId, downloadZip, zipping, printAll, printing, reconStages } = useTeamPackActions()
  // Recon pack: each stage's FIT and roadbook under one name (`Col du Glandon_D3_132km`)
  const reconStems = useMemo(() => rows.map((r, i) => packStageStem(r.name, i, rows.length, r.distance)), [rows])
  const recon = useReconPack('team', reconKey(reconStems))
  const reconRunning = recon.run?.phase === 'running'
  // Race week: each stage's finish from its start (typed here, else the file's), still air,
  // the same figure as its forecast line
  const currentUser = useRouteStore((s) => s.currentUser)
  const rideEffort = useRouteStore((s) => s.rideEffort)
  const ridePosition = useRouteStore((s) => s.ridePosition)
  // A start more than a day past (an organiser export time) is no start: no finish time either
  const now = useNow()
  const finishAt = useMemo(() => {
    if (!teamMode) return rows.map(() => null)
    const rider = riderFrom(currentUser, { effort: rideEffort, position: ridePosition })
    return rows.map((r) => {
      const start = usableStart(effectiveStart(r), now)
      return start === null ? null : stagePoints(r.data.elevationData, start, rider)[1]?.eta ?? null
    })
  }, [rows, teamMode, currentUser, rideEffort, ridePosition, now])
  const { saveAll, progress, failed, retryRow, retrying, nameFailed, retryName, retryingName, copyLink, linkingId, copyAll, linkProgress, copyExisting, refreshOpens, checkingOpens } = useTeamPackRoutes()
  // The roadbook of a pack route (not saved) reads the draft team name: one name, every cover
  const [teamName, setTeamNameRaw] = useTeamName(null)
  // Stored with the pack too, so a restore brings it back
  const setTeamName = (name: string) => { setTeamNameRaw(name); touch() }
  const [menuFor, setMenuFor] = useState<string | null>(null)
  useEffect(() => {
    if (menuFor === null) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuFor(null) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [menuFor])
  const { isAuthenticated, isLoading: authLoading, login } = useAuth()
  const setActivePanel = useRouteStore((s) => s.setActivePanel)
  // Logged out, the Routes panel has no library to fall back to: back to Import
  const leave = () => {
    closePack()
    if (!isAuthenticated) setActivePanel('upload')
  }
  const remove = (id: string) => {
    if (rows.length <= 1) leave()
    else removeRow(id)
  }
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [dragOver, setDragOver] = useState<number | null>(null)

  // Who opened their link: fetched once when the pack view opens, never polled (the ref
  // also keeps StrictMode's second effect run from fetching twice)
  const opensFetched = useRef(false)
  useEffect(() => {
    if (!isAuthenticated || opensFetched.current) return
    opensFetched.current = true
    void refreshOpens()
  }, [isAuthenticated, refreshOpens])

  // Links expire after race day by default: the latest file date when it is ahead, else a week out
  const lastStart = rows.reduce<number | null>((max, r) => {
    const start = effectiveStart(r)
    return start !== null && (max === null || start > max) ? start : max
  }, null)
  const [expiry, setExpiry] = useState<Expiry>('raceDay')
  const [raceDay, setRaceDay] = useState(() => defaultRaceDay(lastStart !== null ? new Date(lastStart) : null))
  const expiresAt = expiry === 'raceDay' && raceDay ? endOfDayIso(raceDay) : null
  const [missingOpen, setMissingOpen] = useState(false)

  // Stages whose roadbook would print no clock: no start typed, none in the file, or a file
  // time more than a day past (usableStart, the same rule showRow applies)
  const noStart = rows.map((r) => usableStart(effectiveStart(r), now) === null)
  const noStartCount = noStart.filter(Boolean).length
  const focusFirstNoStart = () => {
    const row = document.querySelector<HTMLElement>('[data-testid="team-pack-row"][data-no-start]')
    row?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    row?.querySelector<HTMLElement>('[data-testid="team-pack-start-chip"]')?.focus({ preventScroll: true })
  }

  const totalKm = rows.reduce((sum, r) => sum + r.distance, 0) / 1000
  const saving = progress !== null
  const busy = zipping || printing !== null || downloadingId !== null || saving || linkProgress !== null || reconRunning
  const savedRows = rows.filter((r) => r.routeId).length
  const toSave = rows.filter(needsSave).length
  // "Saved to account" only when every row is a route as shown here; else say it plainly
  const inAccount = isAuthenticated && rows.length > 0 && toSave === 0
  const opened = openedSummary(rows)
  const timeOf = (ms: number) => formatClock(new Date(ms))
  // Race week spans days: the save moment carries its date ("30 Sep 14:02")
  const dayTimeOf = (ms: number) => `${new Date(ms).toLocaleDateString(lang, { day: 'numeric', month: 'short' })} ${timeOf(ms)}`
  const savedWhen = (ms: number) => (teamMode ? dayTimeOf(ms) : timeOf(ms))
  const copyTitle = teamName.trim() || t('teamPack.title')
  // Race week: the pack reads as the team's, and says which stage the map shows
  const packTitle = teamMode ? copyTitle : t('teamPack.title')
  const routeCoords = useRouteStore((s) => s.routeCoords)
  const shown = useTeamPackStore((s) => s.shown)
  const shownStage = teamMode ? packStageOf({ rows, shown }, routeCoords) : null
  const shownRowId = shownStage ? shown?.id : undefined

  const openNewer = async () => {
    const pack = deserializePack(await loadPackRecord())
    if (!pack) { acceptConflict(); return }
    if (pack.teamName.trim()) writeTeamName(null, pack.teamName)
    adoptPack(pack)
  }

  const saveLabel = progress
    ? t('teamPack.savingProgress', { n: progress.n, total: progress.total })
    : toSave === 0 ? t('teamPack.allSaved') : savedRows > 0 ? t('teamPack.saveChanges', { count: toSave }) : t('teamPack.saveAsRoutes')

  return (
    <div className="flex flex-col h-full overflow-hidden" data-testid="team-pack" data-saved={saved}>
      <div className="px-4 pt-4 pb-3 border-b border-border shrink-0">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-label font-medium text-text-muted mb-1">{teamMode ? t('teamPack.raceWeek') : t('teamPack.subtitle')}</p>
            <h2 data-testid="team-pack-title" className="font-display text-[22px] font-semibold leading-none text-text-main truncate">{packTitle}</h2>
          </div>
          <button type="button" onClick={leave} disabled={busy} className={ICON_BUTTON} aria-label={t('teamPack.close')} title={t('teamPack.close')}>
            <X size={16} />
          </button>
        </div>
        <p className="mt-2 text-[11.5px] text-text-muted font-mono-data" data-testid="team-pack-status">
          <b className="text-text-main text-[13px] font-semibold font-display">{rows.length}</b> {teamMode ? t('teamPack.stages', { count: rows.length }) : t('teamPack.routes', { count: rows.length })}
          {' · '}
          <b className="text-text-main text-[13px] font-semibold font-display">{Math.round(totalKm).toLocaleString(lang)}</b> km
          {saved === 'idb' && savedAt !== null && (inAccount ? (
            <>{' · '}<span data-testid="team-pack-save-state" data-state="account" className="whitespace-nowrap">{t('teamPack.savedToAccount', { time: savedWhen(savedAt) })}</span></>
          ) : (
            <>
              {' '}
              {/* Logged in: how many riders the account doesn't have yet; logged out: when it was kept */}
              <span
                data-testid="team-pack-save-state"
                data-state="device"
                title={t('teamPack.deviceOnly', { time: savedWhen(savedAt) })}
                className="inline-flex items-center ml-1 px-1.5 py-px rounded-full bg-warning text-text-inverse text-[10.5px] font-semibold font-sans align-[1px]"
              >
                {isAuthenticated && toSave > 0
                  ? t('teamPack.deviceOnlyUnsaved', { count: toSave })
                  : t('teamPack.deviceOnly', { time: savedWhen(savedAt) })}
              </span>
            </>
          ))}
          {saved === 'memory' && <>{' · '}<span data-testid="team-pack-save-state" data-state="none" className="text-warning font-semibold">{t('teamPack.notSavedHere')}</span></>}
          {checkingOpens && (
            // Never blocks the list: the opens arrive when they arrive
            <span role="status" data-testid="team-pack-checking" className="inline-flex items-center gap-1 ml-1.5 text-text-muted font-sans">
              <Loader2 size={11} className="animate-spin" aria-hidden="true" />
              {t('teamPack.checkingOpens')}
            </span>
          )}
        </p>
        {teamMode && (
          // Race week: every stage's forecast in one tap, then when it was fetched (the
          // oldest stage's time, amber once any stage is older than 6 h or failed)
          <div data-testid="team-pack-forecasts" className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            <button
              type="button"
              data-testid="team-pack-refresh-forecasts"
              onClick={() => void packForecast.refresh()}
              disabled={!packForecast.canRefresh || packForecast.refreshing}
              title={packForecast.canRefresh ? undefined : t('teamPack.forecastNothingOpen')}
              className="min-h-11 px-3 inline-flex items-center gap-1.5 rounded-lg border border-border text-[12px] font-semibold text-text-main hover:bg-bg-main disabled:opacity-50 disabled:pointer-events-none transition-colors"
            >
              {packForecast.refreshing ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <RotateCw size={13} aria-hidden="true" />}
              {t('teamPack.refreshForecasts')}
            </button>
            {packForecast.updatedAt !== null && (
              <span
                data-testid="team-pack-forecasts-updated"
                data-stale={packForecast.stale || undefined}
                className={`text-[11.5px] font-mono-data tabular-nums ${packForecast.stale ? 'text-warning font-semibold' : 'text-text-muted'}`}
              >
                {t('teamPack.forecastsUpdated', { time: timeOf(packForecast.updatedAt) })}
              </span>
            )}
          </div>
        )}
        {shownStage && (
          // The stage the map (and its roadbook) shows, in the pack order
          <p data-testid="team-pack-shown-stage" className="mt-1.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-accent/10 text-[12px] font-semibold text-accent">
            <MapIcon size={12} aria-hidden="true" />
            {t('teamPack.stageOnMap', { n: shownStage.n, total: shownStage.total })}
          </p>
        )}
        {shownStage && <PackForecast />}
        {conflict !== null && (
          // Another tab stored a newer pack: this tab's edits wait until the rider picks
          <div role="group" aria-label={t('teamPack.newerPackLabel')} data-testid="team-pack-conflict" className="mt-2 flex flex-wrap items-center gap-1.5 p-2 rounded-lg border border-warning/40 bg-warning/5">
            <p className="flex-1 min-w-40 text-[12px] leading-snug text-text-main">{t('teamPack.newerPack', { time: timeOf(conflict) })}</p>
            <button type="button" onClick={acceptConflict} className={`${INLINE_BUTTON} bg-accent text-accent-foreground hover:bg-accent-hover`}>{t('teamPack.replace')}</button>
            <button type="button" onClick={() => void openNewer()} className={`${INLINE_BUTTON} text-text-muted hover:bg-bg-main hover:text-text-main`}>{t('teamPack.openNewer')}</button>
          </div>
        )}
        {opened.total > 0 ? (
          <div className="mt-1.5">
            <button
              type="button"
              onClick={() => setMissingOpen((o) => !o)}
              aria-expanded={missingOpen}
              disabled={opened.missing.length === 0}
              data-testid="team-pack-opened-summary"
              className="min-h-11 pointer-fine:min-h-7 -mx-1 px-1 flex items-center gap-1.5 rounded-lg text-[12px] font-semibold text-text-main hover:bg-bg-main disabled:hover:bg-transparent disabled:cursor-default"
            >
              <span className={`w-2 h-2 rounded-full ${opened.missing.length === 0 ? 'bg-success' : 'bg-border-strong'}`} aria-hidden="true" />
              {t('teamPack.openedOf', { n: opened.opened, total: opened.total })}
            </button>
            {missingOpen && opened.missing.length > 0 && (
              <ul aria-label={t('teamPack.missingLabel')} data-testid="team-pack-missing" className="mt-1 flex flex-col gap-0.5 max-h-40 overflow-y-auto custom-scrollbar">
                {opened.missing.map((row) => (
                  <li key={row.id} className="flex items-center gap-2 pl-3.5">
                    <span className="flex-1 min-w-0 truncate text-[12px] text-text-main">{row.name}</span>
                    <button type="button" onClick={() => void copyExisting(row)} className={`${INLINE_BUTTON} flex items-center gap-1 text-text-muted hover:bg-bg-main hover:text-text-main`} aria-label={t('teamPack.copyLinkFor', { name: row.name })}>
                      <Copy size={12} /> {t('teamPack.copy')}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <p className="mt-1 text-[11px] text-text-muted leading-snug">{t('teamPack.hint')}</p>
        )}
        {/* Desktop only: a print queue needs a real print dialog and room for the sheet. At the
            top, where a manager looks for it the evening before a stage */}
        {/* Race week, desktop like Print all: the week target its stage list holds each week against */}
        {teamMode && rows.length > 0 && (
          <div className="hidden md:block">
            <WeekTargetEditor />
          </div>
        )}
        {noStartCount > 0 && rows.length > 0 && (
          // Stages without a usable start print "No start set" and "—" times: say so before
          // printing, with a way to set them (the start chips live on the rows, race week only)
          <p data-testid="team-pack-no-start" className="hidden md:flex mt-2 flex-wrap items-center gap-x-1 text-[11.5px] text-text-muted leading-snug">
            <span className="whitespace-nowrap">{t('teamPack.noStart', { count: noStartCount })}</span>
            {/* The two actions stay together: a wrap moves them as one */}
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <span aria-hidden="true"> · </span>
              {teamMode && (
                <>
                  <button type="button" data-testid="team-pack-set-starts" onClick={focusFirstNoStart} disabled={busy} className="min-h-7 font-semibold text-text-main underline underline-offset-2 hover:text-accent disabled:opacity-50">
                    {t('teamPack.setStarts')}
                  </button>
                  <span aria-hidden="true"> / </span>
                </>
              )}
              <button type="button" data-testid="team-pack-print-anyway" onClick={() => printAll(rows)} disabled={busy} className="min-h-7 font-semibold text-text-main underline underline-offset-2 hover:text-accent disabled:opacity-50">
                {t('teamPack.printAnyway')}
              </button>
            </span>
          </p>
        )}
        <button
          type="button"
          data-testid="team-pack-print-all"
          onClick={() => printAll(rows)}
          disabled={busy || rows.length === 0}
          className="hidden md:flex mt-2 w-full min-h-9 items-center justify-center gap-2 px-4 border border-border rounded-xl text-[12.5px] font-semibold text-text-main hover:bg-bg-main disabled:opacity-60 transition-colors"
        >
          <Printer size={15} />
          <span className="whitespace-nowrap">{t('teamPack.printAll', { count: rows.length })}</span>
        </button>
        {/* Every feed and meeting point of the pack on one page: its geo links on a phone, its
            own Print on a computer. Print all prints it too, after the stage list */}
        <button
          type="button"
          data-testid="team-pack-staff-sheet"
          onClick={openStaffSheet}
          disabled={busy || rows.length === 0}
          className="mt-2 w-full min-h-11 pointer-fine:min-h-9 flex items-center justify-center gap-2 px-4 border border-border rounded-xl text-[12.5px] font-semibold text-text-main hover:bg-bg-main disabled:opacity-60 transition-colors"
        >
          <ClipboardList size={15} aria-hidden="true" />
          <span className="whitespace-nowrap">{t('teamPack.staffSheet')}</span>
        </button>
        {/* Every stage's FIT and roadbook, one tap, on phones too */}
        <div className="mt-2">
          <ReconPackRow
            unit="stages"
            stems={reconStems}
            run={recon.run}
            disabled={busy}
            onStart={() => { void recon.start(reconStages(rows)) }}
            onRetry={() => { void recon.retry(reconStages(rows)) }}
          />
        </div>
        {IS_SAFARI && (
          <p data-testid="team-pack-safari-hint" className="hidden md:block mt-1 text-center text-[11px] text-text-muted leading-snug">
            {t('teamPack.safariPrintHint')}
          </p>
        )}
      </div>

      <ol className="flex-1 overflow-y-auto custom-scrollbar px-2.5 py-2 flex flex-col gap-2" aria-label={t('teamPack.title')}>
        {rows.map((row, i) => {
          const start = effectiveStart(row)
          const date = start !== null
            ? new Date(start).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' })
            : null
          const isSaved = !!row.routeId
          const wasOpened = (row.link?.openCount ?? 0) > 0
          const sentAt = row.link?.sentAt
          // Logged out nothing is in an account: the header's device chip says it once
          const saveState = isAuthenticated && isSaved ? (needsSave(row) ? 'unsaved' : 'saved') : null
          const hasState = saveState !== null || sentAt !== undefined || wasOpened
          return (
            <li
              key={row.id}
              data-testid="team-pack-row"
              data-route-id={row.routeId ?? undefined}
              data-shown={row.id === shownRowId || undefined}
              data-no-start={noStart[i] || undefined}
              draggable={!busy}
              onDragStart={(e) => { setDragFrom(i); e.dataTransfer.effectAllowed = 'move' }}
              onDragOver={(e) => { if (dragFrom === null) return; e.preventDefault(); setDragOver(i) }}
              onDragLeave={() => setDragOver((o) => (o === i ? null : o))}
              onDrop={(e) => {
                e.preventDefault()
                if (dragFrom !== null) moveRow(dragFrom, i)
                setDragFrom(null)
                setDragOver(null)
              }}
              onDragEnd={() => { setDragFrom(null); setDragOver(null) }}
              className={`rounded-xl border p-2.5 bg-bg-card transition-colors ${dragOver === i && dragFrom !== i ? 'border-accent ring-[3px] ring-accent/10' : row.id === shownRowId ? 'border-accent/50' : 'border-border'} ${dragFrom === i ? 'opacity-50' : ''}`}
            >
              <div className="flex items-center gap-1.5">
                <GripVertical size={14} className="text-text-muted shrink-0 cursor-grab hidden pointer-fine:block" aria-hidden="true" />
                <span className="w-5 text-center text-[11px] font-mono-data font-semibold text-text-muted shrink-0">{i + 1}</span>
                <input
                  type="text"
                  value={row.name}
                  maxLength={TEAM_PACK_NAME_MAX}
                  onChange={(e) => renameRow(row.id, e.target.value)}
                  aria-label={t('teamPack.nameLabel', { n: i + 1 })}
                  className="flex-1 min-w-0 h-8 pointer-coarse:h-11 px-2 rounded-lg bg-transparent border border-transparent hover:border-border focus:border-accent/50 focus:bg-bg-main outline-none font-display font-semibold text-[14px] text-text-main"
                />
                {hasState && (
                  // The row's state beside its name, read only and on every screen: saved to
                  // the account (or changes waiting), the link sent at that time, opened
                  <span data-testid="team-pack-row-state" className="shrink-0 inline-flex items-center gap-1.5 pr-1 text-[11px] font-semibold text-text-muted font-mono-data tabular-nums">
                    {saveState === 'saved' && (
                      <span data-testid="team-pack-row-saved" data-state="saved" role="img" aria-label={t('teamPack.rowSaved')} title={t('teamPack.rowSaved')} className="inline-flex">
                        <CloudCheck size={13} aria-hidden="true" />
                      </span>
                    )}
                    {saveState === 'unsaved' && (
                      <span data-testid="team-pack-row-saved" data-state="unsaved" role="img" aria-label={t('teamPack.rowUnsaved')} title={t('teamPack.rowUnsaved')} className="inline-flex text-warning">
                        <CloudAlert size={13} aria-hidden="true" />
                      </span>
                    )}
                    {sentAt !== undefined && (
                      <span
                        data-testid="team-pack-sent"
                        title={t('teamPack.sentAt', { time: timeOf(sentAt) })}
                        aria-label={t('teamPack.sentAt', { time: timeOf(sentAt) })}
                        className="inline-flex items-center gap-0.5"
                      >
                        <Check size={12} strokeWidth={2.5} className="text-success" aria-hidden="true" />
                        {timeOf(sentAt)}
                      </span>
                    )}
                    {wasOpened && (
                      <span role="img" aria-label={t('teamPack.opened')} title={t('teamPack.opened')} data-testid="team-pack-opened" className="w-2.5 h-2.5 rounded-full bg-success" />
                    )}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1 mt-1 pl-7">
                <span className="flex-1 min-w-0 leading-tight text-[11.5px] text-text-muted font-mono-data" data-testid="team-pack-stats">
                  {/* Each figure keeps its unit: "D+ 553 m" never breaks across lines */}
                  <span className="whitespace-nowrap">{(row.distance / 1000).toFixed(1)} km</span>
                  {' · '}
                  {/* A file without altitude: "D+ —", never "0 m" (the target check says no data) */}
                  <span data-testid="team-pack-gain" className="whitespace-nowrap">{hasGainData(row.data.elevationData) ? `D+ ${row.gain} m` : 'D+ —'}</span>
                  {date && <>{' · '}<span className="whitespace-nowrap">{date}</span></>}
                </span>
                <button
                  type="button"
                  onClick={() => downloadRow(row, i, rows.length)}
                  disabled={busy}
                  className={FIT_BUTTON}
                  aria-label={t('teamPack.downloadFit', { name: row.name })}
                  title={t('teamPack.downloadFit', { name: row.name })}
                >
                  {downloadingId === row.id ? <Loader2 size={14} className="animate-spin" /> : <FileDown size={14} />}
                  {t('teamPack.fit')}
                </button>
                {isSaved ? (
                  <button
                    type="button"
                    onClick={() => void copyLink(row, expiresAt)}
                    disabled={busy || linkingId !== null}
                    className={FIT_BUTTON}
                    aria-label={t('teamPack.linkFor', { name: row.name })}
                    title={t('teamPack.linkFor', { name: row.name })}
                  >
                    {linkingId === row.id ? <Loader2 size={14} className="animate-spin" /> : <Link2 size={14} />}
                    {t('teamPack.link')}
                  </button>
                ) : (
                  <button type="button" onClick={() => showRow(row)} disabled={busy} className={ICON_BUTTON} aria-label={t('teamPack.showOnMap', { name: row.name })} title={t('teamPack.showOnMapShort')}>
                    <MapIcon size={14} />
                  </button>
                )}
                {teamMode && (
                  // Race week: each stage's roadbook one click away (desktop prints; phones keep it in ⋯)
                  <button
                    type="button"
                    onClick={() => openRowRoadbook(row)}
                    disabled={busy}
                    className={`${ICON_BUTTON} hidden md:flex`}
                    data-testid="team-pack-roadbook"
                    aria-label={t('teamPack.roadbookFor', { name: row.name })}
                    title={t('teamPack.roadbookFor', { name: row.name })}
                  >
                    <Printer size={14} />
                  </button>
                )}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setMenuFor(menuFor === row.id ? null : row.id)}
                    disabled={busy}
                    className={ICON_BUTTON}
                    aria-label={t('teamPack.more', { name: row.name })}
                    aria-haspopup="menu"
                    aria-expanded={menuFor === row.id}
                  >
                    <MoreHorizontal size={16} />
                  </button>
                  {menuFor === row.id && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setMenuFor(null)} />
                      {/* The last rows open upwards: the list scrolls and would clip it */}
                      <div
                        role="menu"
                        aria-label={t('teamPack.more', { name: row.name })}
                        className={`absolute right-0 z-50 min-w-44 py-1 rounded-xl border border-border bg-bg-card shadow-xl ${i >= rows.length - 2 && rows.length > 2 ? 'bottom-full mb-1' : 'top-full mt-1'}`}
                      >
                        {isSaved && (
                          // Saved rows show Link in the row: the map moves in here
                          <button type="button" role="menuitem" onClick={() => { setMenuFor(null); showRow(row) }} className={MENU_ITEM} aria-label={t('teamPack.showOnMap', { name: row.name })}>
                            <MapIcon size={15} className="text-text-muted" /> {t('teamPack.showOnMapShort')}
                          </button>
                        )}
                        {isSaved && row.link && (
                          <button type="button" role="menuitem" onClick={() => { setMenuFor(null); void copyLink(row, expiresAt) }} disabled={linkingId !== null} className={MENU_ITEM} aria-label={t('teamPack.recopyLinkFor', { name: row.name })}>
                            <Copy size={15} className="text-text-muted" /> {t('teamPack.recopyLink')}
                          </button>
                        )}
                        {isSaved && row.link && (
                          // The rider's exact link in a new tab, not counted as their open
                          <a
                            role="menuitem"
                            href={riderPreviewUrl(row, row.link)}
                            target="_blank"
                            rel="noopener"
                            onClick={() => setMenuFor(null)}
                            className={MENU_ITEM}
                            aria-label={t('teamPack.openAsRiderFor', { name: row.name })}
                          >
                            <Eye size={15} className="text-text-muted" /> {t('teamPack.openAsRider')}
                          </a>
                        )}
                        <button type="button" role="menuitem" onClick={() => { setMenuFor(null); openRowRoadbook(row) }} className={MENU_ITEM}>
                          <Printer size={15} className="text-text-muted" /> {t('teamPack.roadbookShort')}
                        </button>
                        <button type="button" role="menuitem" onClick={() => { setMenuFor(null); moveRow(i, i - 1) }} disabled={i === 0} className={MENU_ITEM} aria-label={t('teamPack.moveUp', { name: row.name })}>
                          <ArrowUp size={15} className="text-text-muted" /> {t('teamPack.moveUpShort')}
                        </button>
                        <button type="button" role="menuitem" onClick={() => { setMenuFor(null); moveRow(i, i + 1) }} disabled={i === rows.length - 1} className={MENU_ITEM} aria-label={t('teamPack.moveDown', { name: row.name })}>
                          <ArrowDown size={15} className="text-text-muted" /> {t('teamPack.moveDownShort')}
                        </button>
                        <button type="button" role="menuitem" onClick={() => { setMenuFor(null); remove(row.id) }} className={`${MENU_ITEM_BASE} text-danger hover:bg-danger/10`} aria-label={t('teamPack.remove', { name: row.name })}>
                          <Trash2 size={15} /> {t('teamPack.removeShort')}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
              {teamMode && (
                // The stage's start, full width under the actions: a 44 px chip with room for its time
                <div className="pl-7">
                  <PackRowStart
                    row={row}
                    finishAt={packForecast.stages[i]?.status === 'ready' ? null : finishAt[i]}
                    disabled={busy}
                  />
                </div>
              )}
              {teamMode && row.link && linkStartChanged(row.link, usableStart(start, now)) && (
                // The link already went out with another start: the rider's times are off until it is sent again
                <div className="mt-1 pl-7">
                  <button
                    type="button"
                    data-testid="team-pack-link-start-changed"
                    onClick={() => void copyLink(row, expiresAt)}
                    disabled={busy || linkingId !== null}
                    className="min-h-11 pointer-fine:min-h-7 px-3 inline-flex items-center gap-1.5 rounded-full bg-warning text-text-inverse text-[12px] font-semibold hover:bg-warning/90 disabled:opacity-60 transition-colors"
                  >
                    {linkingId === row.id ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                    {row.link.sentClock
                      ? t('teamPack.linkSentWithStart', { time: formatClock(todayAt(row.link.sentClock)) })
                      : t('teamPack.linkSentNoStart')}
                  </button>
                </div>
              )}
              {teamMode && <PackStageForecast forecast={packForecast.stages[i]} />}
              {teamMode && (
                // The stage's car note and staff notes: kept with the pack, never on the map
                <div className="pl-7">
                  <PackRowStaff row={row} disabled={busy} />
                </div>
              )}
              {nameFailed.has(row.id) && !failed.has(row.id) && (
                // The route is saved, its link still shows the old name: one filled chip, one tap
                <div className="mt-1 pl-7">
                  <button
                    type="button"
                    data-testid="team-pack-name-failed"
                    onClick={() => void retryName(row)}
                    disabled={retryingName !== null || saving}
                    aria-label={t('teamPack.retryName', { name: row.name })}
                    className="min-h-11 pointer-fine:min-h-7 px-3 inline-flex items-center gap-1.5 rounded-full bg-danger text-text-inverse text-[12px] font-semibold hover:bg-danger/90 disabled:opacity-60 transition-colors"
                  >
                    {retryingName === row.id ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <RotateCw size={12} aria-hidden="true" />}
                    {t('teamPack.nameNotSaved')}
                  </button>
                </div>
              )}
              {failed.has(row.id) && (
                <div className="flex items-center gap-2 mt-1 pl-7" data-testid="team-pack-row-failed">
                  <span className="flex-1 min-w-0 text-[11.5px] font-semibold text-danger">{t('teamPack.rowNotSaved')}</span>
                  <button
                    type="button"
                    onClick={() => void retryRow(row)}
                    disabled={saving || retrying !== null}
                    className={`${INLINE_BUTTON} flex items-center gap-1 border border-border text-text-main hover:bg-bg-main`}
                    aria-label={t('teamPack.retrySave', { name: row.name })}
                  >
                    {retrying === row.id ? <Loader2 size={12} className="animate-spin" /> : <RotateCw size={12} />}
                    {t('teamPack.retry')}
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ol>

      <div className="shrink-0 border-t border-border p-3 flex flex-col gap-2">
        <label className="flex items-center gap-2 h-9 pointer-coarse:h-11 px-2.5 bg-bg-main border border-border rounded-lg focus-within:border-accent/50">
          <Users size={14} className="text-text-muted shrink-0" aria-hidden="true" />
          <span className="sr-only">{t('roadbook.teamLabel')}</span>
          <input
            type="text"
            data-testid="team-pack-team"
            value={teamName}
            maxLength={TEAM_NAME_MAX}
            onChange={(e) => setTeamName(e.target.value)}
            placeholder={t('teamPack.teamPlaceholder')}
            className="flex-1 min-w-0 bg-transparent outline-none text-[12.5px] text-text-main placeholder:text-text-muted"
          />
        </label>
        {isAuthenticated && savedRows > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <select
              value={expiry}
              onChange={(e) => setExpiry(e.target.value as Expiry)}
              aria-label={t('teamPack.linkExpiry')}
              className="flex-1 min-w-32 h-9 pointer-coarse:h-11 px-2 bg-bg-main border border-border rounded-lg text-[12px] text-text-main outline-none focus:border-accent/50"
            >
              <option value="raceDay">{t('teamPack.expireRaceDay', { date: raceDay ? shortDate(endOfDayIso(raceDay), lang) : '' })}</option>
              <option value="never">{t('teamPack.expireNever')}</option>
            </select>
            {expiry === 'raceDay' && (
              <input
                type="date"
                value={raceDay}
                onChange={(e) => setRaceDay(e.target.value)}
                aria-label={t('share.raceDay')}
                className="w-36 h-9 pointer-coarse:h-11 px-2 bg-bg-main border border-border rounded-lg text-[12px] text-text-main outline-none focus:border-accent/50"
              />
            )}
            <button
              type="button"
              onClick={() => void copyAll(copyTitle, expiresAt)}
              disabled={busy || linkingId !== null || nameFailed.size > 0}
              aria-describedby={nameFailed.size > 0 ? 'team-pack-copy-blocked' : undefined}
              className="w-full min-h-11 pointer-fine:min-h-9 flex items-center justify-center gap-2 px-4 border border-border rounded-xl text-[12.5px] font-semibold text-text-main hover:bg-bg-main disabled:opacity-60 transition-colors"
            >
              {linkProgress ? <Loader2 size={14} className="animate-spin" /> : <Copy size={14} />}
              {linkProgress ? t('teamPack.makingLinks', { n: linkProgress.n, total: linkProgress.total }) : t('teamPack.copyAll', { count: savedRows })}
            </button>
            {nameFailed.size > 0 && (
              // Copy all waits: a rider would get a link still named after someone else
              <p id="team-pack-copy-blocked" data-testid="team-pack-copy-blocked" className="w-full -mt-0.5 text-center text-[11.5px] font-semibold text-danger">
                {t('teamPack.namesNotSavedShort', { count: nameFailed.size })}
              </p>
            )}
          </div>
        )}
        {isAuthenticated ? (
          <button
            type="button"
            onClick={() => void saveAll()}
            disabled={busy || rows.length === 0 || toSave === 0}
            aria-live="polite"
            className="w-full min-h-11 pointer-fine:min-h-10 flex items-center justify-center gap-2 px-4 bg-bg-inverse text-text-inverse rounded-xl text-[13px] font-bold hover:bg-bg-inverse/85 disabled:opacity-60 transition-colors"
          >
            {saving ? <Loader2 size={15} className="animate-spin" /> : toSave === 0 ? <Check size={15} /> : <CloudUpload size={15} />}
            {saveLabel}
          </button>
        ) : !authLoading && (
          <button
            type="button"
            onClick={login}
            className="w-full min-h-11 pointer-fine:min-h-10 flex items-center justify-center gap-2 px-4 border border-border rounded-xl text-[12.5px] font-semibold text-text-main hover:bg-bg-main transition-colors"
          >
            <LogIn size={15} />
            {t('teamPack.loginToSave')}
          </button>
        )}
        <button
          type="button"
          onClick={() => downloadZip(rows, 'team-pack.zip')}
          disabled={busy || rows.length === 0}
          className="w-full min-h-11 pointer-fine:min-h-10 flex items-center justify-center gap-2 px-4 bg-accent text-accent-foreground rounded-xl text-[13px] font-bold hover:bg-accent-hover disabled:opacity-60 transition-colors"
        >
          {zipping ? <Loader2 size={15} className="animate-spin" /> : <FileDown size={15} />}
          {zipping ? t('teamPack.zipping') : t('teamPack.downloadZip')}
        </button>
      </div>

      {printing && createPortal(
        <div role="status" className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[1001] px-3 py-2 rounded-full bg-ink text-paper text-[12.5px] font-semibold shadow-lg print:hidden">
          {printing.sheet === 'cover'
            ? t('teamPack.printingCover')
            : printing.sheet === 'staff' ? t('teamPack.printingStaff') : t('teamPack.printing', { n: printing.index + 1, total: printing.total })}
        </div>,
        document.body,
      )}
    </div>
  )
}
