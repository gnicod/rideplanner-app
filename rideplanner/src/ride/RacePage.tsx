import { WorldsPodium } from './WorldChampionships'
import { TeamLabel } from '../components/race-mode/PlayerTeam'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ArrowLeft, Bike } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../hooks/use-auth'
import { coreSummary, linesFromWire, type StandingKind } from '../lib/race/stage-race'
import { clockText } from '../lib/race/race-view'
import { jerseyPalette, type Jersey } from '../lib/race/jerseys'
import { raceDifficulty } from '../lib/race/difficulty'
import { loadUcrStandings, type UcrSeasonSummary } from '../lib/race/ucr'
import { DifficultyChip } from '../components/race-mode/DifficultyChip'
import { JerseyBadge } from '../components/race-mode/JerseyBadge'
import { StandingsTable } from '../components/race-mode/StandingsTable'
import { StageList } from '../components/race-mode/StageList'
import { ResultsTable } from '../components/race-mode/ResultsTable'
import { RaceStartlist } from '../components/race-mode/RaceStartlist'
import { registerRaceStrings } from '../components/race-mode/strings'
import { hrefFor } from './use-hash-route'
import { useStoredRace } from './ride-races'
import { StageProgress } from './RacesSection'
import { getScenicRide, scenicIdFromRouteId } from './scenic-rides'
import { BACK, BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, FOOTER, LABEL, PAGE, TAB_TITLE } from './ride-ui'

type Tab = 'stages' | 'standings' | 'results' | 'peloton'
const STANDINGS: StandingKind[] = ['gc', 'points', 'kom', 'young']
const STANDING_KEY: Record<StandingKind, string> = { gc: 'raceMode.gc', points: 'raceMode.pointsTab', kom: 'raceMode.komTab', young: 'raceMode.youngTab' }
const STANDING_JERSEY: Record<StandingKind, Jersey> = { gc: 'yellow', points: 'green', kom: 'polka', young: 'white' }

const TAB = 'min-h-11 rounded-lg px-2 text-[14px] font-semibold text-text-muted hover:text-text-main aria-selected:bg-bg-card aria-selected:text-text-main aria-selected:shadow-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent'
const CHIP = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-border px-2 text-[14px] font-semibold text-text-main hover:bg-bg-sunken aria-selected:border-accent aria-selected:bg-accent-soft aria-selected:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent'

/** A figure in the race header: a small label over a condensed figure */
function Figure({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <div className="flex min-w-0 flex-col" data-testid={testId}>
      {/* The figure carries its label for screen readers (and "GC 3" reads as one phrase) */}
      <span className={LABEL} aria-hidden="true">{label}</span>
      <span className="font-display text-[26px] font-semibold leading-none tabular-nums">{children}</span>
    </div>
  )
}

/**
 * The race page (#/race/<id>): the race's name, where you stand (stage, GC place and gap, your
 * jerseys) and the stage to ride next, then three tabs: Stages, Standings (GC, Points, KOM and
 * Young, each with its jersey) and Stage results. A one-day race has no standings: its result is
 * the race. "Ride stage N" opens the ride screen; its finish comes back here with the tables updated
 */
export default function RacePage({ clientId }: { clientId: string }) {
  registerRaceStrings()
  const { t } = useTranslation()
  const { getToken, isAuthenticated } = useAuth()
  const safeGetToken = useMemo(() => (isAuthenticated ? getToken : async () => null), [isAuthenticated, getToken])
  const loaded = useStoredRace(clientId, safeGetToken)
  const [tab, setTab] = useState<Tab>('stages')
  const [standing, setStanding] = useState<StandingKind>('gc')
  const [resultStage, setResultStage] = useState<number | null>(null)
  const [ucr, setUcr] = useState<UcrSeasonSummary | null>(null)
  const loadedRace = loaded.kind === 'ready' ? loaded.value : null

  useEffect(() => {
    if (!loadedRace) return
    let live = true
    void loadUcrStandings({ userName: t('raceMode.you') }).then((s) => {
      if (live) setUcr(s)
    }).catch(() => {})
    return () => { live = false }
  }, [loadedRace, t])

  const riderHref = (id: string) => hrefFor({ name: 'ucrRider', id })

  if (loaded.kind === 'loading') return <div className="fixed inset-0 bg-bg-main" aria-busy="true" />
  if (loaded.kind === 'missing') {
    return (
      <main className={PAGE}>
        <p role="alert" className={`${CARD} p-4 text-[15px]`}>{t('rideApp.raceNotFound')}</p>
        <a href={hrefFor({ name: 'home' })} className={`${BUTTON_SECONDARY} mt-4`}>{t('rideApp.backHome')}</a>
      </main>
    )
  }
  const race = loaded.value
  const sum = coreSummary(race)
  const palette = jerseyPalette(race.stages[0]?.routeId)
  const oneDay = race.kind === 'one-day'
  const wires = race.stageResults ?? []
  const shownStage = resultStage ?? wires.length
  const cards = race.stages.map((s) => {
    const scenicId = scenicIdFromRouteId(s.routeId)
    return {
      soloHref: oneDay ? undefined : scenicId ? hrefFor({ name: 'scenic', id: scenicId }) : hrefFor({ name: 'route', id: s.routeId, fromRace: race.clientId }),
      name: s.name,
      distanceM: s.distanceM,
      gainM: s.gainM,
      profile: s.profile,
      format: s.format,
      scenicWorldId: scenicId ? getScenicRide(scenicId)?.worldId : undefined,
    }
  })
  const tabs: Tab[] = oneDay ? ['stages', 'results', 'peloton'] : ['stages', 'standings', 'results', 'peloton']
  const tabKey: Record<Tab, string> = { stages: oneDay ? 'raceMode.routeTab' : 'raceMode.stagesTab', standings: 'raceMode.standingsTab', results: oneDay ? 'raceMode.resultTab' : 'raceMode.resultsTab', peloton: 'raceMode.pelotonTab' }
  const field = race.state.field.riders.length
  const progress = t('raceMode.stagesDone', { done: sum.stagesDone, total: sum.stagesTotal })

  return (
    <main className={`${PAGE} pb-28`} data-testid="race-page">
      <a href={hrefFor({ name: 'home' })} className={BACK}>
        <ArrowLeft size={18} aria-hidden="true" />
        {t('rideApp.backHome')}
      </a>
      <header className="mt-1">
        <h1 className={TAB_TITLE}>{race.name}</h1>
        {race.state.config.playerTeam && <TeamLabel team={race.state.config.playerTeam} />}
        <p className="mt-1.5 flex items-center gap-2"><DifficultyChip difficulty={raceDifficulty(race)} testId="race-page-difficulty" /></p>
        <div className={`${CARD} mt-3 px-4 py-3`} data-testid="race-page-status">
          <div className="flex items-end gap-6">
            {sum.next
              ? <Figure label={t('raceMode.stageLabel')}><span className="sr-only">{t('raceMode.stageLabel')} </span>{t('raceMode.nOfTotal', { n: sum.next.n, total: sum.stagesTotal })}</Figure>
              : <Figure label={t('raceMode.statusLabel')}><span className="sr-only">{t('raceMode.statusLabel')} </span>{t('rideApp.raceDone')}</Figure>}
            {sum.gcPlace > 0 && (
              <Figure label={oneDay ? t('rideApp.place') : t('raceMode.gc')}>
                <span className="sr-only">{oneDay ? t('rideApp.place') : t('raceMode.gc')} </span>{sum.gcPlace}<span className="text-[15px] font-medium text-text-muted">{oneDay ? ` / ${field}` : sum.gcGapS > 0 ? ` +${clockText(sum.gcGapS)}` : ''}</span>
              </Figure>
            )}
            {!oneDay && sum.jerseys.length > 0 && (
              <span className="ml-auto flex items-center gap-1 self-center">
                {sum.jerseys.map((j) => <JerseyBadge palette={palette} key={j} jersey={j} size={26} />)}
              </span>
            )}
          </div>
          {sum.stagesTotal > 1 && <div className="mt-3 flex"><StageProgress done={sum.stagesDone} total={sum.stagesTotal} label={progress} /></div>}
        </div>
      </header>

      <WorldsPodium race={race} />
      <div role="tablist" aria-label={race.name} className={`mt-5 grid ${tabs.length === 4 ? 'grid-cols-4' : 'grid-cols-3'} gap-1 rounded-xl bg-bg-sunken p-1`}>
        {tabs.map((k) => (
          <button key={k} type="button" role="tab" id={`race-tab-btn-${k}`} aria-label={k === 'results' && !oneDay ? t('raceMode.stageResultsTab') : undefined} aria-selected={tab === k} aria-controls="race-tabpanel" onClick={() => setTab(k)} className={TAB}>
            {t(tabKey[k])}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="race-tabpanel" aria-labelledby={`race-tab-btn-${tab}`} className="mt-4" data-testid={`race-tab-${tab === 'standings' ? standing : tab}`}>
        {tab === 'stages' && <StageList stages={cards} state={race.state} results={wires} riderHref={riderHref} />}
        {tab === 'standings' && (
          <>
            <div role="tablist" aria-label={t('raceMode.standingsTab')} className="mb-3 grid grid-cols-4 gap-1.5">
              {STANDINGS.map((k) => (
                <button key={k} type="button" role="tab" aria-selected={standing === k} onClick={() => setStanding(k)} className={CHIP}>
                  <JerseyBadge palette={palette} jersey={STANDING_JERSEY[k]} size={16} decorative />
                  {t(STANDING_KEY[k])}
                </button>
              ))}
            </div>
            {race.state.done > 0 ? <StandingsTable palette={palette} state={race.state} kind={standing} riderHref={riderHref} /> : <p className="rounded-xl border border-dashed border-border-strong px-4 py-4 text-[15px] text-text-muted">{t('raceMode.notRidden')}</p>}
          </>
        )}
        {tab === 'results' && (wires.length === 0 ? <p className="rounded-xl border border-dashed border-border-strong px-4 py-4 text-[15px] text-text-muted">{t('raceMode.notRidden')}</p> : (
          <>
            {wires.length > 1 && (
              <div role="group" aria-label={t('raceMode.stageResultsTab')} className="mb-3 flex flex-wrap gap-1.5">
                {wires.map((_, i) => (
                  <button key={i} type="button" aria-pressed={shownStage === i + 1} onClick={() => setResultStage(i + 1)} className={`${CHIP} px-3 aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent`}>{t('raceMode.stageN', { n: i + 1 })}</button>
                ))}
              </div>
            )}
            <ResultsTable lines={linesFromWire(race.state, wires[shownStage - 1])} riderHref={riderHref} />
          </>
        ))}
        {tab === 'peloton' && <RaceStartlist state={race.state} ucr={ucr} riderHref={riderHref} />}
      </div>

      {sum.next && (
        <footer className={FOOTER}>
          <div className="mx-auto flex max-w-xl items-center gap-3">
            <span className="min-w-0 flex-1 text-[14px] leading-snug">
              <span className="block truncate font-semibold text-text-main">{sum.next.name}</span>
              <span className="block text-text-muted tabular-nums">{t('rideApp.km', { km: (sum.next.distanceM / 1000).toFixed(1) })}</span>
            </span>
            <a href={hrefFor({ name: 'stage', id: race.clientId, n: sum.next.n })} className={`${BUTTON_PRIMARY} min-h-12 text-[16px]`}>
              <Bike size={20} aria-hidden="true" />
              {t('rideApp.rideStage', { n: sum.next.n })}
            </a>
          </div>
        </footer>
      )}
    </main>
  )
}
