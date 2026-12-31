import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Flag, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { RaceDifficulty } from '../../lib/race/difficulty'
import { localRaces } from '../../lib/race/race-local'
import type { ResultLine } from '../../lib/race/race-view'
import { buildRiderFiche, type RiderFiche } from '../../lib/race/ucr'
import type { RideRecord } from '../../lib/indoor/recorder'
import { FtpPrompt } from '../indoor/FtpPrompt'
import { RaceGoals } from './RaceGoals'
import type { StageRaceState } from '../../lib/race/stage'
import type { StandingKind } from '../../lib/race/stage-race'
import { StandingsTable } from './StandingsTable'
import './race-results.css'
import { finishRows } from './finish-rows'
import type { RaceStageContext } from './use-race'
import { TeamReport } from './TeamReport'
import { ResultsTable } from './ResultsTable'
import { RiderFicheView } from './RiderFicheView'

/** The results sheet (race mode): finish order, gaps (same time for a group), points and KOM points */
export function RaceResults({
  eventName, stage, standings,
  lines,
  onClose,
  closeLabel,
  difficulty,
  recording,
}: {
  eventName?: string
  stage?: Pick<RaceStageContext, 'n' | 'total' | 'saveState' | 'retrySave'> | null
  standings?: StageRaceState | null
  lines: ResultLine[]
  onClose: () => void
  closeLabel?: string
  difficulty?: RaceDifficulty
  recording?: RideRecord
}) {
  const { t } = useTranslation()
  const [board, setBoard] = useState<StandingKind | 'stage'>('stage')
  const labels = { stage: 'stageLabel', gc: 'gc', points: 'pointsTab', kom: 'komTab', young: 'youngTab' }
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [selectedRider, setSelectedRider] = useState<string | null>(null)
  const [fiche, setFiche] = useState<RiderFiche | null>(null)

  const saving = stage?.saveState === 'saving'
  const failed = stage?.saveState === 'failed'
  const rotate = !!standings && !!stage && stage.total > 1 && !selectedRider
  useEffect(() => {
    if (!rotate || (board !== 'stage' && board !== 'gc')) return
    const timer = window.setTimeout(() => setBoard(board === 'stage' ? 'gc' : 'stage'), 10_000)
    return () => window.clearTimeout(timer)
  }, [board, rotate])

  useEffect(() => {
    if (!selectedRider) {
      setFiche(null)
      return
    }
    let live = true
    void localRaces().then((races) => {
      if (!live) return
      setFiche(buildRiderFiche(selectedRider, races, { userName: t('raceMode.you') }))
    }).catch(() => {
      if (live) setFiche(null)
    })
    return () => { live = false }
  }, [selectedRider, t])

  useEffect(() => { titleRef.current?.focus() }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      if (selectedRider) setSelectedRider(null)
      else if (!saving && !failed) onClose()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onClose, selectedRider, saving, failed])
  const me = lines.find((l) => l.isUser)
  const isTT = !!me?.splits
  return (
    <div className="race-results finish-broadcast absolute inset-0 z-20 flex items-end justify-center sm:items-center sm:justify-start">
      <section role="dialog" aria-modal="true" aria-labelledby="race-results-title" data-testid="race-results" data-tt={isTT || undefined} className="relative flex flex-col overflow-hidden w-full max-w-[520px] rounded-xl shadow-2xl">
        <header className="flex items-center gap-3 bg-[#ffdc36] text-[#111923] pl-4 pr-1 py-1">
          <Flag size={21} fill="currentColor" aria-hidden="true" />
          <div className="flex-1 min-w-0">
            <p className="truncate text-xs font-semibold">
              {stage && stage.total > 1 && <>{t('raceMode.stageOf', { n: stage.n, total: stage.total })} · </>}{eventName || t('raceMode.race')}
            </p>
            <h2 id="race-results-title" ref={titleRef} tabIndex={-1} className="font-display text-xl font-bold outline-none">{t(board === 'stage' ? 'raceMode.finishOrder' : `raceMode.tv.${board}`)}</h2>
          </div>
          <span className="rounded bg-[#bd1733] text-white px-2 py-1 text-xs font-bold uppercase">{t(isTT ? 'raceMode.ttFinal' : 'raceMode.live')}</span>
          <button type="button" disabled={saving || failed} onClick={onClose} aria-label={t('raceMode.close')} className="size-11 grid place-items-center rounded-lg hover:bg-black/10">
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        {standings && <div className="flex overflow-x-auto shrink-0 border-b border-border">
          {(['stage', 'gc', 'points', 'kom', 'young'] as const).map(key => (
            <button type="button" key={key} aria-pressed={key === board} onClick={() => setBoard(key)}
              className="min-h-11 flex-1 px-2 whitespace-nowrap text-sm font-semibold border-b-2 border-transparent aria-pressed:border-[#ffdc36] aria-pressed:text-[#ffdc36]">
              {t('raceMode.' + labels[key])}
            </button>
          ))}
        </div>}
        <div key={board} className="overflow-auto px-2 pb-2">
          {standings && board !== 'stage'
            ? <StandingsTable broadcast state={standings} kind={board} onSelectRider={setSelectedRider} />
            : <>
              <div className="px-2 pt-2 flex flex-wrap items-baseline justify-between gap-x-2">
                {me?.finished && <p className="font-semibold text-[#ffdc36]" data-testid="race-your-place">{t('raceMode.yourPlace', { position: me.position, field: lines.length })}</p>}
                {difficulty && <p className="text-sm text-text-muted" data-testid="race-results-difficulty">{t('raceMode.difficultyIs', { name: t(`raceMode.${difficulty}`) })}</p>}
              </div>
              {isTT && me.finished && <div className="px-2 py-1 tabular-nums" data-testid="tt-result">
                <p>{t('raceMode.ttResult')} <b>{me.elapsed}</b> {me.gap && <b className="ml-2 text-[#ffdc36]">{me.gap}</b>}</p>
                {!!me.fasterLater && <p className="text-text-muted">{t('raceMode.ttLater', { count: me.fasterLater })}</p>}
              </div>}
              <ResultsTable lines={finishRows(lines)} onSelectRider={setSelectedRider} />
              <div className="px-2"><RaceGoals goals={me?.goals} /></div>
              {me?.finished && recording && <FtpPrompt key={recording.id} ride={recording} race />}
              {me?.report && <TeamReport report={me.report} />}
            </>}
        </div>
        {failed && <p role="alert" className="px-3 py-2 text-sm">{t('raceMode.finishSaveError')}</p>}
        <footer className="flex justify-end border-t border-border px-3 py-2">
          <button type="button" disabled={saving} onClick={failed ? stage?.retrySave : onClose} className="min-h-11 px-5 rounded-lg bg-[#ffdc36] text-[#111923] font-semibold hover:bg-yellow-200">{saving ? t('raceMode.finishSaving') : failed ? t('raceMode.finishRetry') : closeLabel ?? t('raceMode.close')}</button>
        </footer>
        {selectedRider && (
          <div className="absolute inset-0 z-10 flex flex-col bg-bg-main text-text-main sm:rounded-2xl" data-testid="race-results-fiche-overlay">
            <header className="flex items-center justify-between gap-2 border-b border-border px-4 pt-[calc(env(safe-area-inset-top,0px)+0.75rem)] pb-2">
              <button type="button" onClick={() => setSelectedRider(null)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-[14px] font-semibold text-text-muted hover:bg-bg-sunken hover:text-text-main focus-visible:outline-2 focus-visible:outline-accent">
                <ArrowLeft size={18} aria-hidden="true" />
                {t('raceMode.results')}
              </button>
              <button type="button" onClick={() => setSelectedRider(null)} aria-label={t('raceMode.close')} className="grid h-11 w-11 place-items-center rounded-lg hover:bg-bg-sunken focus-visible:outline-2 focus-visible:outline-accent">
                <X size={20} aria-hidden="true" />
              </button>
            </header>
            <div className="flex-1 overflow-y-auto p-4">
              {fiche ? (
                <RiderFicheView fiche={fiche} onSelectRider={setSelectedRider} />
              ) : (
                <p className="rounded-xl border border-dashed border-border-strong p-4 text-[14px] text-text-muted">
                  {t('raceMode.ucr.riderNotFound')}
                </p>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
