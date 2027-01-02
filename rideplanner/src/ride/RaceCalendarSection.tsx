import { seriesPreview } from './series-preview'
import { GRAND_TOURS } from './grand-tours'
import { NationalHonours, WorldsPanel } from './WorldChampionships'
import { DurationLimit } from './DurationLimit'
import { REGIONAL_STAGE_COUNT } from './regional-stages'
import { useEffect, useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { registerRaceStrings } from '../components/race-mode/strings'
import { KitDot } from '../components/race-mode/StandingsTable'
import { loadUcrStandings, type UcrSeasonSummary } from '../lib/race/ucr'
import { CALENDAR_TEMPLATES } from '../lib/race/world-calendar'
import { RaceCard, RACE_GRID, SeriesCard } from './RaceCard'
import { WORLD_TOURS } from './scenic-tours'
import { STAGE_RACE_DURATIONS, WORLD_STAGE_RACES } from './world-stage-races'
import { hrefFor } from './use-hash-route'
import { BUTTON_SECONDARY, H2, HINT, LABEL } from './ride-ui'

type CalFilter = 'all' | 'classics' | 'stage' | 'world' | 'regional'

const FEATURED = 'liege-peaks'

/** Legacy #/races/tours bookmarks open the same catalogue with World Tours selected. */
export default function RaceCalendarSection({ initialFilter }: { initialFilter: CalFilter }) {
  registerRaceStrings()
  const { t } = useTranslation()
  const [filter, setFilter] = useState<CalFilter>(initialFilter)
  const [limit, setLimit] = useState(() => {
    try { return Number(sessionStorage.getItem('ride:race-duration')) || 0 } catch { return 0 }
  })
  function changeLimit(minutes: number) {
    setLimit(minutes)
    try { sessionStorage.setItem('ride:race-duration', String(minutes)) } catch { /* Private browsing */ }
  }
  const [ucr, setUcr] = useState<UcrSeasonSummary | null>(null)

  useEffect(() => {
    let live = true
    void loadUcrStandings({ userName: t('raceMode.you') }).then((s) => {
      if (live) setUcr(s)
    }).catch(() => {})
    return () => { live = false }
  }, [t])

  const calendarEvents = useMemo(() => {
    if (filter === 'world' || filter === 'regional') return []
    const events = CALENDAR_TEMPLATES
      .filter(tpl => filter === 'all' || tpl.kind === (filter === 'classics' ? 'one-day' : 'stage'))
      .map(seriesPreview)
      .filter(event => !limit || event.minimum <= limit)
    return events.sort((a, b) => Number(b.tpl.slug === FEATURED) - Number(a.tpl.slug === FEATURED) || a.longest - b.longest)
  }, [filter, limit])

  const favourites = (ucr?.riders ?? []).filter(r => !r.isUser && !r.isUserMate && r.points > 0).slice(0, 3)
  const filteredGlobal = WORLD_STAGE_RACES.filter(r => !limit || r.targetMinutes <= limit)
  const regionalMinutes = STAGE_RACE_DURATIONS.filter(min => !limit || min <= limit)
  const showCalendar = filter === 'all' || filter === 'classics' || filter === 'stage'
  const showWorld = filter === 'all' || filter === 'world'
  const showRegional = filter === 'all' || filter === 'regional'

  return (
    <section aria-label={t('rideApp.raceNav.calendar')} data-testid="race-calendar-section">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <p className={HINT}>{t('rideApp.raceHub.calHint')}</p>
        <a href={hrefFor({ name: 'raceNew' })} className={`${BUTTON_SECONDARY} shrink-0`}>
          <Plus size={16} aria-hidden="true" />
          {t('rideApp.raceHub.customRace')}
        </a>
      </div>

      <WorldsPanel />
      <NationalHonours />
      <div className="mt-4"><DurationLimit value={limit} change={changeLimit} stage /></div>
      <div className="mt-4 flex flex-wrap gap-1.5" role="group" aria-label={t('rideApp.raceNav.calendar')}>
        {([
          ['all', 'rideApp.raceHub.calAll'],
          ['classics', 'rideApp.raceHub.calClassics'],
          ['stage', 'rideApp.raceHub.calStageRaces'],
          ['world', 'rideApp.raceHub.calWorldTours'],
          ['regional', 'rideApp.raceHub.calRegionalTours'],
        ] as const).map(([key, labelKey]) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
            className="min-h-9 rounded-full border border-border px-3.5 text-[13px] font-semibold text-text-muted hover:border-border-strong hover:text-text-main aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent focus-visible:outline-2 focus-visible:outline-accent"
          >
            {t(labelKey)}
          </button>
        ))}
      </div>
      {(filter === 'all' || filter === 'stage' || filter === 'world') && (
        <>
          <h2 className={`mt-6 ${H2}`}>{t('rideApp.grandTours')}</h2>
          <div className={RACE_GRID} data-testid="grand-tours">
            {GRAND_TOURS.map(tour => (
              <RaceCard key={tour.id} title={tour.name} cover={tour.cover} stages={tour.stages.length}
                href={hrefFor({ name: 'raceNew', tour: tour.id, minutes: limit === 20 || limit === 45 ? limit : 30 })}
                time={STAGE_RACE_DURATIONS.filter(n => !limit || n <= limit).join(' / ') + ' min'}
                detail={tour.via} />
            ))}
          </div>
        </>
      )}
      {/* Playable UCR Race Series */}
      {showCalendar && (
        <>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-baseline gap-3">
              <h2 className={H2}>{t('rideApp.raceHub.calTitle')}</h2>
              <span className={LABEL}>{t('rideApp.raceHub.calMeta', { count: calendarEvents.length })}</span>
            </div>
          </div>
          {!calendarEvents.length && <p role="status" className={HINT}>{t('rideApp.libraryEmpty')}</p>}
          <ul className={RACE_GRID} data-testid="ucr-calendar-list">
            {calendarEvents.map(event => {
              const featured = event.tpl.slug === FEATURED
              return (
                <li key={event.tpl.slug} className="min-w-0">
                  <SeriesCard event={event} minutes={limit === 20 || limit === 45 ? limit : 30} featured={featured} playedId={ucr?.playedCalendarMap[event.tpl.slug]}>
                    {featured && favourites.length > 0 && (
                      <p className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-text-muted">
                        {t('rideApp.raceHub.favourites')}
                        {favourites.map(f => (
                          <span key={f.rosterId} className="inline-flex items-center gap-1">
                            <KitDot colour={f.colour} />{f.name.split(' ').at(-1)} (#{f.rank})
                          </span>
                        ))}
                      </p>
                    )}
                  </SeriesCard>
                </li>
              )
            })}
          </ul>
        </>
      )}

      {/* 5-day World Races */}
      {showWorld && (
        <>
          <h2 className={`mt-8 ${H2}`}>{t('rideApp.worldStageRaces')}</h2>
          <p className={HINT}>{t('rideApp.worldStageRacesHint')}</p>
          <div className={RACE_GRID} data-testid="world-stage-races">
            {filteredGlobal.map(race => (
              <RaceCard key={race.id} testId="world-stage-race" title={race.name}
                href={hrefFor({ name: 'raceNew', tour: race.id })} cover={race.stages[0].world!.id}
                stages={race.stages.length} time={t('rideApp.scenicMinutes', { min: race.targetMinutes })}
                detail={race.worlds.join(' · ')} />
            ))}
          </div>
        </>
      )}

      {/* Regional Stage Races */}
      {showRegional && (
        <>
          <h2 className={`mt-8 ${H2}`}>{t('rideApp.stageRaces')}</h2>
          <div className={RACE_GRID} data-testid="regional-stage-races">
            {WORLD_TOURS.map(tour => (
              <RaceCard key={tour.id} title={tour.name} cover={tour.world}
                href={hrefFor({ name: 'raceNew', tour: tour.id, minutes: limit ? regionalMinutes.at(-1) : undefined })} stages={REGIONAL_STAGE_COUNT}
                time={regionalMinutes.join(' / ') + ' min'} detail={t('rideApp.raceHub.calRegionalTours')} />
            ))}
          </div>
        </>
      )}
    </section>
  )
}
