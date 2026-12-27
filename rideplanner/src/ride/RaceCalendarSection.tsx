import { REGIONAL_STAGE_COUNT } from './regional-stages'
import { useEffect, useMemo, useState } from 'react'
import { ChevronRight, Flag, Globe, Plus, Trophy } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { registerRaceStrings } from '../components/race-mode/strings'
import { KitDot } from '../components/race-mode/StandingsTable'
import { SEGMENT, SEGMENT_TRACK } from '../components/ui/styles'
import { currentSeasonYear, seasonRoster } from '../lib/race/season-roster'
import { loadUcrStandings, readUcrWindow, type UcrSeasonSummary } from '../lib/race/ucr'
import { CALENDAR_TEMPLATES, simulateCalendarForWindow, type CalendarTerrain } from '../lib/race/world-calendar'
import { calendarEventId } from './calendar-courses'
import { WORLD_TOURS } from './scenic-tours'
import { STAGE_RACE_DURATIONS, WORLD_STAGE_RACES, type StageRaceDuration } from './world-stage-races'
import { hrefFor } from './use-hash-route'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, CARD_LINK, H2, HINT, LABEL } from './ride-ui'

type CalFilter = 'all' | 'classics' | 'stage' | 'world' | 'regional'

function terrainKey(terrain: CalendarTerrain): string {
  switch (terrain) {
    case 'mountain': return 'rideApp.raceHub.terrainMountain'
    case 'hilly': return 'rideApp.raceHub.terrainHilly'
    case 'tt': return 'rideApp.raceHub.terrainTt'
    default: return 'rideApp.raceHub.terrainFlat'
  }
}

/** Race > Calendar & Tours (#/races/calendar): playable 20-event UCR Season Calendar + 5-day World Tours + Regional Tours */
export default function RaceCalendarSection() {
  registerRaceStrings()
  const { t } = useTranslation()
  const year = currentSeasonYear()
  const [filter, setFilter] = useState<CalFilter>('all')
  const [duration, setDuration] = useState<'all' | StageRaceDuration>('all')
  const [ucr, setUcr] = useState<UcrSeasonSummary | null>(null)

  useEffect(() => {
    let live = true
    void loadUcrStandings({ window: readUcrWindow(), userName: t('raceMode.you') }).then((s) => {
      if (live) setUcr(s)
    }).catch(() => {})
    return () => { live = false }
  }, [t])

  const roster = useMemo(() => seasonRoster(year), [year])
  const nowMs = Date.now()
  const simulatedById = useMemo(() => {
    const start = Date.UTC(year, 0, 1)
    const end = Math.min(Date.UTC(year, 11, 31, 23, 59, 59), nowMs)
    const list = simulateCalendarForWindow(start, end, roster)
    return new Map(list.map((c) => [c.id, c]))
  }, [year, nowMs, roster])

  const playedMap = ucr?.playedCalendarMap ?? {}
  const ridersById = useMemo(() => new Map((ucr?.riders ?? []).map((r) => [r.rosterId, r])), [ucr])

  const calendarEvents = useMemo(() => {
    return CALENDAR_TEMPLATES.map((tpl) => {
      const id = calendarEventId(year, tpl.slug)
      const dateMs = Date.UTC(year, tpl.month, tpl.day, 12)
      const sim = simulatedById.get(id)
      const winnerEntry = sim?.entries[0]
      const winner = winnerEntry ? roster.byId.get(winnerEntry.rosterId) : undefined
      return {
        tpl,
        id,
        dateMs,
        playedClientId: playedMap[id] ?? null,
        winner,
        fieldSize: sim?.fieldSize ?? tpl.teams * tpl.perTeam,
        isPast: dateMs <= nowMs,
      }
    })
      .filter((ev) => {
        if (filter === 'classics') return ev.tpl.kind === 'one-day'
        if (filter === 'stage') return ev.tpl.kind === 'stage'
        return filter === 'all'
      })
      .slice()
      .sort((a, b) => b.dateMs - a.dateMs)
  }, [year, simulatedById, playedMap, roster, nowMs, filter])

  // Featured monument / classic for quick entry
  const featured = useMemo(() => {
    const tpl = CALENDAR_TEMPLATES.find((c) => c.slug === 'liege-peaks') ?? CALENDAR_TEMPLATES[0]
    const topFavs = (ucr?.riders ?? []).filter((r) => !r.isUser).slice(0, 3)
    return { tpl, topFavs }
  }, [ucr])

  const filteredGlobal = duration === 'all' ? WORLD_STAGE_RACES : WORLD_STAGE_RACES.filter((r) => r.targetMinutes === duration)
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

      {/* Category filter chips */}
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

      {/* Featured playable event hero */}
      {filter === 'all' && (
        <div className={`${CARD} mt-4 border-accent/40 bg-gradient-to-br from-accent/10 via-bg-card to-bg-card p-5`}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-bold text-accent">
                  {t(featured.tpl.kind === 'stage' ? 'rideApp.raceHub.featuredTour' : 'rideApp.raceHub.featuredEvent')}
                </span>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-text-muted">
                  {t(terrainKey(featured.tpl.terrain))} · {featured.tpl.teams * featured.tpl.perTeam} {t('raceMode.riders').toLowerCase()}
                </span>
              </div>
              <h2 className="mt-2 font-display text-[26px] font-bold leading-tight">{featured.tpl.name}</h2>
              {featured.topFavs.length > 0 && (
                <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-text-muted">
                  <span>{t('rideApp.raceHub.favourites')}:</span>
                  {featured.topFavs.map((f) => (
                    <span key={f.rosterId} className="inline-flex items-center gap-1 font-medium text-text-main">
                      <KitDot colour={f.colour} />
                      {f.name.split(' ').at(-1)} <span className="text-text-muted tabular-nums">(#{f.rank})</span>
                    </span>
                  ))}
                </p>
              )}
            </div>
            <a
              href={hrefFor({ name: 'raceNew', calendar: featured.tpl.slug, calendarYear: year })}
              className={`${BUTTON_PRIMARY} shrink-0 px-5`}
            >
              <Flag size={16} aria-hidden="true" />
              {t('rideApp.raceHub.enterRace')}
            </a>
          </div>
        </div>
      )}

      {/* Playable 20-event UCR Season Calendar */}
      {showCalendar && (
        <>
          <div className="mt-6 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className={H2}>{t('rideApp.raceHub.calTitle', { year })}</h2>
            <span className={LABEL}>{t('rideApp.raceHub.calMeta', { count: calendarEvents.length })}</span>
          </div>
          <ul className="mt-3 flex flex-col gap-2" data-testid="ucr-calendar-list">
            {calendarEvents.map((ev) => {
              const dateLabel = new Date(ev.dateMs).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
              const isStage = ev.tpl.kind === 'stage'
              const played = !!ev.playedClientId
              return (
                <li key={ev.id} className={`${CARD} flex flex-wrap items-center gap-3 px-4 py-3 ${played ? 'border-accent/40' : ''}`}>
                  <span className="w-14 shrink-0 text-[12px] font-semibold text-text-muted tabular-nums">{dateLabel}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-[15px] font-semibold text-text-main">{ev.tpl.name}</span>
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium text-text-muted">
                        {t(terrainKey(ev.tpl.terrain))} · {isStage ? t('rideApp.stageCount', { count: ev.tpl.stages?.length ?? 1 }) : t('rideApp.oneDay')}
                      </span>
                      {played && (
                        <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-bold text-accent">
                          {t('rideApp.raceHub.playedTag')}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[12px] text-text-muted">
                      {played ? (
                        <span>{t('rideApp.raceHub.playedTag')} · {t('rideApp.raceHub.viewResults')}</span>
                      ) : ev.winner ? (
                        <>
                          <KitDot colour={ridersById.get(ev.winner.rosterId)?.colour ?? ev.winner.kit.primary} />
                          <span className="truncate">{t('rideApp.raceHub.simulatedWinner', { name: ev.winner.name, code: ev.winner.teamCode })}</span>
                        </>
                      ) : (
                        <span>{t('rideApp.raceHub.upcoming')} · {ev.fieldSize} {t('raceMode.riders').toLowerCase()}</span>
                      )}
                    </p>
                  </div>
                  {played ? (
                    <a href={hrefFor({ name: 'race', id: ev.playedClientId! })} className={`${BUTTON_SECONDARY} shrink-0 min-h-10 px-3 text-[13px]`}>
                      {t('rideApp.raceHub.viewResults')}
                    </a>
                  ) : (
                    <a
                      href={hrefFor({ name: 'raceNew', calendar: ev.tpl.slug, calendarYear: year })}
                      className={`${BUTTON_SECONDARY} shrink-0 min-h-10 px-3 text-[13px]`}
                    >
                      {t(isStage ? 'rideApp.raceHub.enterTour' : 'rideApp.raceHub.raceIt')}
                    </a>
                  )}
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
              <a key={race.id} href={hrefFor({ name: 'raceNew', tour: race.id })} className={`${CARD_LINK} min-w-0`} data-testid="world-stage-race">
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
        </>
      )}

      {/* Regional Stage Races */}
      {showRegional && (
        <>
          <h2 className={`mt-8 ${H2}`}>{t('rideApp.stageRaces')}</h2>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {WORLD_TOURS.map((tour) => (
              <a key={tour.id} href={hrefFor({ name: 'raceNew', tour: tour.id })} className={`${CARD_LINK} min-w-0`}>
                <Trophy className="shrink-0 text-course" size={22} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <strong className="block truncate">{tour.name}</strong>
                  <span className="text-sm text-text-muted">{t('rideApp.stageCount', { count: REGIONAL_STAGE_COUNT })} · {STAGE_RACE_DURATIONS.join(' / ')} min</span>
                </span>
                <ChevronRight size={18} className="shrink-0 text-text-muted" aria-hidden="true" />
              </a>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
