import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { RaceDifficulty } from '../../lib/race/difficulty'
import type { ResultLine } from '../../lib/race/race-view'
import { localRaces } from '../../lib/race/race-local'
import { buildRiderFiche, readUcrWindow, type RiderFiche } from '../../lib/race/ucr'
import type { RideRecord } from '../../lib/indoor/recorder'
import { FtpPrompt } from '../indoor/FtpPrompt'
import { BroadcastCard } from './RaceBroadcast'
import { RaceGoals } from './RaceGoals'
import { ResultsTable } from './ResultsTable'
import { RiderFicheView } from './RiderFicheView'

/** The results sheet (race mode): finish order, gaps (same time for a group), points and KOM points */
export function RaceResults({
  broadcast = false,
  lines,
  onClose,
  closeLabel,
  difficulty,
  recording,
}: {
  broadcast?: boolean
  lines: ResultLine[]
  onClose: () => void
  closeLabel?: string
  difficulty?: RaceDifficulty
  recording?: RideRecord
}) {
  const { t } = useTranslation()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [recap, setRecap] = useState(broadcast && lines[0]?.finished ? 2 : 0)
  const [selectedRider, setSelectedRider] = useState<string | null>(null)
  const [fiche, setFiche] = useState<RiderFiche | null>(null)
  useEffect(() => {
    if (!selectedRider) {
      setFiche(null)
      return
    }
    let live = true
    void localRaces().then((races) => {
      if (!live) return
      setFiche(buildRiderFiche(selectedRider, races, { window: readUcrWindow(), userName: t('raceMode.you') }))
    }).catch(() => {
      if (live) setFiche(null)
    })
    return () => { live = false }
  }, [selectedRider, t])
  useEffect(() => {
    if (!recap) { titleRef.current?.focus(); return }
    const timer = window.setTimeout(() => setRecap(recap - 1), 4500)
    return () => window.clearTimeout(timer)
  }, [recap])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      if (selectedRider) setSelectedRider(null)
      else if (recap) setRecap(0)
      else onClose()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onClose, recap, selectedRider])
  if (recap) return (
    <div className="tv-air z-20">
      <BroadcastCard key={recap} card={recap === 2
        ? { title: 'winner', headline: lines[0].name, detail: lines[0].time }
        : { title: 'results', rows: lines.filter(l => l.finished).slice(0, 3).map(l => ({ name: l.name, value: l.gap || l.time })) }} />
      <button type="button" className="pointer-events-auto bg-black/80 px-4 py-3" onClick={() => setRecap(0)}>{t('raceMode.tv.results')} →</button>
    </div>
  )
  const me = lines.find((l) => l.isUser)
  return (
    <div className="absolute inset-0 z-20 sm:grid sm:place-items-center sm:bg-scrim/50 sm:p-6">
      <section role="dialog" aria-modal="true" aria-labelledby="race-results-title" data-testid="race-results" className="relative flex flex-col overflow-y-auto h-full w-full bg-bg-main text-text-main sm:h-auto sm:max-h-[90vh] sm:w-[520px] sm:rounded-2xl sm:shadow-2xl">
        <header className="flex items-center justify-between gap-2 px-4 pt-[calc(env(safe-area-inset-top,0px)+0.75rem)] pb-2">
          <h2 id="race-results-title" ref={titleRef} tabIndex={-1} className="font-display text-[22px] font-semibold outline-none">{t('raceMode.results')}</h2>
          <button type="button" onClick={onClose} aria-label={t('raceMode.close')} title={t('raceMode.close')} className="w-11 h-11 grid place-items-center rounded-lg hover:bg-bg-sunken focus-visible:outline-2 focus-visible:outline-accent">
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        {me && me.finished && <p className="px-4 pb-1 text-[16px] font-semibold" data-testid="race-your-place">{t('raceMode.yourPlace', { position: me.position, field: lines.length })}</p>}
        <div className="px-4"><RaceGoals goals={me?.goals} /></div>
        {difficulty && <p className="px-4 pb-2 text-[14px] text-text-muted" data-testid="race-results-difficulty">{t('raceMode.difficultyIs', { name: t(`raceMode.${difficulty}`) })}</p>}
        {me?.finished && recording && <div className="px-4 empty:hidden mb-2"><FtpPrompt key={recording.id} ride={recording} race /></div>}
        <div className="flex-1 min-h-32 overflow-y-auto px-2 pb-4">
          <ResultsTable lines={lines} onSelectRider={setSelectedRider} />
        </div>
        <footer className="sticky bottom-0 flex justify-end border-t border-border bg-bg-card px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)]">
          <button type="button" onClick={onClose} className="min-h-12 px-5 rounded-xl bg-accent text-accent-foreground text-[16px] font-semibold hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">{closeLabel ?? t('raceMode.close')}</button>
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
