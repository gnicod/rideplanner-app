import { useEffect, useState } from 'react'
import { ChevronRight, Globe, Plus, Trophy } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../hooks/use-auth'
import { coreSummary, type CoreSummary } from '../lib/race/stage-race'
import { clockText } from '../lib/race/race-view'
import { raceDifficulty } from '../lib/race/difficulty'
import { DifficultyChip } from '../components/race-mode/DifficultyChip'
import { JerseyBadge } from '../components/race-mode/JerseyBadge'
import { registerRaceStrings } from '../components/race-mode/strings'
import { WORLD_TOURS } from './scenic-tours'
import { STAGE_RACE_DURATIONS, WORLD_STAGE_RACES, type StageRaceDuration } from './world-stage-races'
import { hrefFor } from './use-hash-route'
import { listRaces, type RaceListItem } from './ride-races'
import { SEGMENT, SEGMENT_TRACK } from '../components/ui/styles'
import { BUTTON_PRIMARY, CARD_LINK, EMPTY, H2, HINT, LABEL, PAGE_TITLE } from './ride-ui'

/** One segment per stage: ridden in the course colour, the next one outlined, the rest grey */
export function StageProgress({ done, total, label }: { done: number; total: number; label: string }) {
  if (total < 2) return null
  return (
    <span className="flex flex-1 items-center gap-1" role="img" aria-label={label} data-testid="race-progress">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`h-1.5 flex-1 max-w-10 rounded-full ${i < done ? 'bg-course' : i === done ? 'border border-course/80' : 'bg-text-muted/30'}`} />
      ))}
    </span>
  )
}

/**
 * The race card's figure column: your GC place (the place in a one-day race) big, the gap to
 * the leader under it. Nothing before the first stage: no figure is better than a fake one
 */
function PlaceFigure({ sum, oneDay }: { sum: CoreSummary; oneDay: boolean }) {
  const { t } = useTranslation()
  if (sum.gcPlace <= 0) return null
  return (
    <span className="flex shrink-0 flex-col items-end text-right">
      <span className={LABEL}>{oneDay ? t('rideApp.place') : t('raceMode.gc')}</span>
      <span className="font-display text-[28px] font-semibold leading-none tabular-nums">{sum.gcPlace}</span>
      {sum.gcGapS > 0 && <span className="mt-0.5 text-[13px] text-text-muted tabular-nums">+{clockText(sum.gcGapS)}</span>}
    </span>
  )
}

/** Home, "Races": races in progress and finished (this device and the account), and New race */
export function RacesSection() {
  registerRaceStrings()
  const { t } = useTranslation()
  const { getToken, isAuthenticated } = useAuth()
  const [items, setItems] = useState<RaceListItem[] | null>(null)
  const [duration, setDuration] = useState<'all' | StageRaceDuration>('all')
  const filteredGlobal = duration === 'all' ? WORLD_STAGE_RACES : WORLD_STAGE_RACES.filter((r) => r.targetMinutes === duration)

  useEffect(() => {
    let live = true
    void listRaces(getToken, isAuthenticated).then((list) => { if (live) setItems(list) })
    return () => { live = false }
  }, [getToken, isAuthenticated])

  return (
    <section aria-labelledby="ride-races-title" data-testid="ride-races">
      <div className="flex flex-col justify-between gap-3 min-[400px]:flex-row min-[400px]:items-start">
        <div className="min-w-0">
          <h1 id="ride-races-title" className={PAGE_TITLE}>{t('rideApp.racesTitle')}</h1>
          <p className={HINT}>{t('rideApp.racesHint')}</p>
        </div>
        <a href={hrefFor({ name: 'raceNew' })} data-testid="new-race-cta" className={`${BUTTON_PRIMARY} shrink-0 px-4`}>
          <Plus size={18} aria-hidden="true" />
          {t('rideApp.newRace')}
        </a>
      </div>
      {items && items.length === 0 && (
        <div className={`${EMPTY} mt-4`}>
          <Trophy size={22} className="mt-0.5 shrink-0 text-text-muted" aria-hidden="true" />
          <p className="text-[15px] text-text-main">{t('rideApp.noRaces')}</p>
        </div>
      )}
      {items && items.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2">
          {items.map((it) => {
            const id = it.where === 'local' ? it.race.clientId : it.clientId
            const name = it.where === 'local' ? it.race.name : it.name
            const sum = it.where === 'local' ? coreSummary(it.race) : null
            const oneDay = it.where === 'local' && it.race.kind === 'one-day'
            const total = sum ? sum.stagesTotal : it.where === 'account' ? it.stages : 1
            const done = sum ? sum.stagesDone : it.where === 'account' ? it.done : 0
            const progress = t('raceMode.stagesDone', { done, total })
            // A one-day race has a result, not jerseys
            const jerseys = sum && !oneDay ? sum.jerseys : []
            return (
              <li key={id}>
                <a href={hrefFor({ name: 'race', id })} className={`${CARD_LINK} items-stretch`} data-testid="ride-race-item">
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-[17px] font-semibold leading-tight">{name}</span>
                      <DifficultyChip difficulty={it.where === 'local' ? raceDifficulty(it.race) : it.difficulty} />
                    </span>
                    {sum ? (
                      sum.next ? (
                        <span className="min-w-0 text-[14px] leading-snug">
                          <span className="block text-text-main">{t('rideApp.raceNext', { n: sum.next.n, total: sum.stagesTotal })}</span>
                          <span className="block truncate text-text-muted">{sum.next.name}</span>
                        </span>
                      ) : (
                        <span className="text-[14px] text-text-main">{t('rideApp.raceDone')}{oneDay ? '' : ` · ${progress}`}</span>
                      )
                    ) : (
                      <span className="text-[14px] text-text-main">{done >= total ? t('rideApp.raceDone') : t('raceMode.stageOf', { n: Math.min(done + 1, total), total })}</span>
                    )}
                    {(total > 1 || jerseys.length > 0) && (
                      <span className="mt-1 flex min-h-5 items-center gap-2">
                        <StageProgress done={done} total={total} label={progress} />
                        {jerseys.map((j) => <JerseyBadge key={j} jersey={j} />)}
                      </span>
                    )}
                  </span>
                  {sum && <PlaceFigure sum={sum} oneDay={oneDay} />}
                  <ChevronRight size={20} className="shrink-0 self-center text-text-muted" aria-hidden="true" />
                </a>
              </li>
            )
          })}
        </ul>
      )}
      <h2 className={`mt-8 ${H2}`}>{t('rideApp.worldStageRaces')}</h2>
      <p className={HINT}>{t('rideApp.worldStageRacesHint')}</p>
      <div role="group" aria-label={t('rideApp.stageLength')} className={`${SEGMENT_TRACK} mt-4 inline-grid w-full grid-cols-4 sm:w-auto`}>
        {(['all', ...STAGE_RACE_DURATIONS] as const).map((opt) => (
          <button
            key={opt}
            type="button"
            aria-pressed={duration === opt}
            onClick={() => setDuration(opt)}
            className={`${SEGMENT} px-3 text-sm`}
          >
            {opt === 'all' ? t('rideApp.library.all') : t('rideApp.scenicMinutes', { min: opt })}
          </button>
        ))}
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2" data-testid="world-stage-races">
        {filteredGlobal.map((race) => (
          <a key={race.id} href={hrefFor({ name: 'raceNew', tour: race.id })} className={CARD_LINK} data-testid="world-stage-race">
            <Globe className="shrink-0 text-course" size={22} aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <strong className="block truncate">{race.name}</strong>
              <span className="block text-sm text-text-muted tabular-nums">
                {t('rideApp.stageCount', { count: race.stages.length })} · {t('rideApp.scenicMinutes', { min: race.targetMinutes })}
              </span>
              <span className="mt-0.5 block truncate text-xs text-text-muted">{race.worlds.join(' · ')}</span>
            </span>
            <ChevronRight size={18} className="shrink-0 text-text-muted" aria-hidden="true" />
          </a>
        ))}
      </div>
      <h2 className={`mt-8 ${H2}`}>{t('rideApp.stageRaces')}</h2>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {WORLD_TOURS.map(tour => (
          <a key={tour.id} href={hrefFor({ name: 'raceNew', tour: tour.id })} className={CARD_LINK}>
            <Trophy className="shrink-0 text-course" size={22} />
            <span className="flex-1">
              <strong className="block">{tour.name}</strong>
              <span className="text-sm text-text-muted">{t('rideApp.stageCount', { count: tour.stages.length })}</span>
            </span>
            <ChevronRight size={18} />
          </a>
        ))}
      </div>
    </section>
  )
}
