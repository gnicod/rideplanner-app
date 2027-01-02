import { seriesPreview } from './series-preview'
import { WorldsPanel } from './WorldChampionships'
import { SeriesCard } from './RaceCard'
import { DurationLimit } from './DurationLimit'
import { segmentSpeed, riderFrom } from '../lib/ride-time'
import { useEffect, useMemo, useState } from 'react'
import { Bike, ChevronRight, Plus, Trophy } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../hooks/use-auth'
import { coreSummary, type CoreSummary } from '../lib/race/stage-race'
import { clockText } from '../lib/race/race-view'
import { raceDifficulty } from '../lib/race/difficulty'
import { loadUcrStandings, type UcrSeasonSummary } from '../lib/race/ucr'
import { CALENDAR_TEMPLATES } from '../lib/race/world-calendar'
import { DifficultyChip } from '../components/race-mode/DifficultyChip'
import { jerseyColours, jerseyPalette } from '../lib/race/jerseys'
import { JerseyBadge } from '../components/race-mode/JerseyBadge'
import { KitDot } from '../components/race-mode/StandingsTable'
import { registerRaceStrings } from '../components/race-mode/strings'
import { hrefFor } from './use-hash-route'
import { listRaces, type RaceListItem } from './ride-races'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, CARD_LINK, EMPTY, H2, HINT, LABEL } from './ride-ui'

/** One segment per stage: ridden in the course colour, the next one outlined, the rest grey */
export function StageProgress({ done, total, label }: { done: number; total: number; label: string }) {
  if (total < 2) return null
  return (
    <span className="flex flex-1 items-center gap-1" role="img" aria-label={label} data-testid="race-progress">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`h-1.5 flex-1 max-w-12 rounded-full ${i < done ? 'bg-course' : i === done ? 'border border-course/80' : 'bg-text-muted/30'}`} />
      ))}
    </span>
  )
}

/** Figure column for race list cards */
function PlaceFigure({ sum, oneDay }: { sum: CoreSummary; oneDay: boolean }) {
  const { t } = useTranslation()
  if (sum.gcPlace <= 0) return null
  return (
    <span className="flex shrink-0 flex-col items-end text-right">
      <span className={LABEL}>{oneDay ? t('rideApp.place') : t('raceMode.gc')}</span>
      <span className="font-display text-[26px] font-semibold leading-none tabular-nums">{sum.gcPlace}</span>
      {sum.gcGapS > 0 && <span className="mt-0.5 text-[12px] text-text-muted tabular-nums">+{clockText(sum.gcGapS)}</span>}
    </span>
  )
}

function nextUnplayedCalendarEvent(playedMap: Record<string, string>) {
  return CALENDAR_TEMPLATES.find(tpl => !playedMap[tpl.slug]) ?? CALENDAR_TEMPLATES[0]
}

/** Race > My races (#/races): hero active race, live UCR & next calendar event, recent results */
export function RacesSection() {
  registerRaceStrings()
  const { t } = useTranslation()
  const { getToken, isAuthenticated } = useAuth()
  const [items, setItems] = useState<RaceListItem[] | null>(null)
  const [ucr, setUcr] = useState<UcrSeasonSummary | null>(null)

  useEffect(() => {
    let live = true
    void listRaces(getToken, isAuthenticated).then((list) => { if (live) setItems(list) })
    void loadUcrStandings({ userName: t('raceMode.you') }).then((s) => { if (live) setUcr(s) }).catch(() => {})
    return () => { live = false }
  }, [getToken, isAuthenticated, t])

  const [limit, setLimit] = useState(0)
  const visible = useMemo(() => {
    const rider = riderFrom(null, { effort: 'race' })
    if (!limit) return items ?? []
    return (items ?? []).filter(item => item.where === 'local' && item.race.stages.every(({ profile }) => {
      let seconds = 0
      for (let i = 1; i < profile.length; i++) {
        const d = profile[i][0] - profile[i - 1][0]
        if (d > 0) seconds += d / segmentSpeed(rider, (profile[i][1] - profile[i - 1][1]) / d)
      }
      return Math.round(seconds / 60) <= limit
    }))
  }, [items, limit])
  const localItems = visible.filter((it): it is Extract<RaceListItem, { where: 'local' }> => it.where === 'local')
  const hero = localItems.find((it) => !coreSummary(it.race).done) ?? null
  const otherActive = visible.filter((it) => {
    if (it === hero) return false
    if (it.where === 'local') return !coreSummary(it.race).done
    return it.done < it.stages
  })
  const finished = visible.filter((it) => {
    if (it === hero) return false
    if (it.where === 'local') return coreSummary(it.race).done
    return it.done >= it.stages
  })

  const nextCal = nextUnplayedCalendarEvent(ucr?.playedCalendarMap ?? {})

  return (
    <section aria-label={t('rideApp.raceNav.myRaces')} data-testid="ride-races">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <p className={HINT}>{t('rideApp.racesHint')}</p>
        <a href={hrefFor({ name: 'raceNew' })} data-testid="new-race-cta" className={`${BUTTON_PRIMARY} shrink-0 px-4`}>
          <Plus size={18} aria-hidden="true" />
          {t('rideApp.newRace')}
        </a>
      </div>

      <WorldsPanel />
      {items && items.length > 0 && <div className="mt-4">
        <DurationLimit value={limit} change={setLimit} stage />
        {!visible.length && <p role="status" className={HINT}>{t('rideApp.libraryEmpty')}</p>}
        {!!limit && items.some(item => item.where === 'account') && <p className={HINT}>{t('rideApp.hub.localFilter')}</p>}
      </div>}

      <div className="mt-4 grid items-start gap-4 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3 md:self-stretch">
          {/* Active race hero card */}
          {hero && (() => {
            const race = hero.race
            const sum = coreSummary(race)
            const oneDay = race.kind === 'one-day'
            const progress = t('raceMode.stagesDone', { done: sum.stagesDone, total: sum.stagesTotal })
            return (
              <div className={`${CARD} flex flex-1 flex-col justify-center border-accent/40 bg-gradient-to-br from-accent/10 via-bg-card to-bg-card p-5`} data-testid="race-hero-card">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-bold text-accent">
                        {oneDay ? t('rideApp.raceHub.activeOneDay') : t('rideApp.raceHub.activeStageRace')}
                      </span>
                      <DifficultyChip difficulty={raceDifficulty(race)} />
                      {!oneDay && sum.jerseys.map((j) => <JerseyBadge palette={jerseyPalette(race.stages[0]?.routeId)} key={j} jersey={j} size={20} />)}
                    </div>
                    <a href={hrefFor({ name: 'race', id: race.clientId })} className="mt-2 block font-display text-[26px] font-bold leading-tight text-text-main hover:text-accent">
                      {race.name}
                    </a>
                    {sum.next && (
                      <p className="mt-1 text-[14px] text-text-muted">
                        {t('rideApp.raceNext', { n: sum.next.n, total: sum.stagesTotal })}: <strong className="text-text-main">{sum.next.name}</strong>
                        {' · '}<span className="tabular-nums">{t('rideApp.km', { km: (sum.next.distanceM / 1000).toFixed(1) })}</span>
                      </p>
                    )}
                  </div>
                  {sum.gcPlace > 0 && <PlaceFigure sum={sum} oneDay={oneDay} />}
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                  {!oneDay && (
                    <div className="min-w-[180px] flex-1">
                      <span className={LABEL}>{progress}</span>
                      <div className="mt-1.5 flex"><StageProgress done={sum.stagesDone} total={sum.stagesTotal} label={progress} /></div>
                    </div>
                  )}
                  {sum.next && (
                    <a href={hrefFor({ name: 'stage', id: race.clientId, n: sum.next.n })} className={`${BUTTON_PRIMARY} min-h-11 px-5`}>
                      <Bike size={18} aria-hidden="true" />
                      {t('rideApp.rideStage', { n: sum.next.n })}
                    </a>
                  )}
                </div>
              </div>
            )
          })()}

          {/* Empty state when no races exist yet */}
          {items && items.length === 0 && (
            <div className={`${EMPTY} flex-1 flex-col justify-center p-5`}>
              <Trophy size={22} className="shrink-0 text-text-muted" aria-hidden="true" />
              <p className="text-[15px] text-text-main">{t('rideApp.noRaces')}</p>
              <a href={hrefFor({ name: 'home', page: 'raceCalendar' })} className={`${BUTTON_SECONDARY} shrink-0`}>
                {t('rideApp.raceHub.browseCalendar')}
              </a>
            </div>
          )}

          {ucr && ucr.riders[0] && (
            <a href={hrefFor({ name: 'home', page: 'ucr' })} className={`${CARD_LINK} min-w-0`} data-testid="ucr-teaser-card">
              <Trophy size={20} className="shrink-0 text-accent" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-semibold text-text-main">
                  {!ucr.riders[0].points ? t('rideApp.ucrTab') : t('rideApp.ucrBanner', {
                    period: t('raceMode.ucr.bestTen'),
                    name: ucr.riders[0].isUser ? t('raceMode.you') : ucr.riders[0].name,
                    pts: ucr.riders[0].points,
                  })}
                </span>
                {ucr.user && (
                  <span className="block truncate text-[12px] text-text-muted tabular-nums">
                    {t('raceMode.ucr.yourStanding')}: {ucr.user.points ? `#${ucr.user.rank}` : '—'} · {t('raceMode.ucr.ptsShort', { pts: ucr.user.points })}
                  </span>
                )}
              </span>
              <ChevronRight size={18} className="shrink-0 text-text-muted" aria-hidden="true" />
            </a>
          )}
        </div>
        <SeriesCard event={seriesPreview(nextCal)} testId="next-calendar-card" />
      </div>

      {/* Additional active races */}
      {otherActive.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2">
          {otherActive.map((it) => {
            const id = it.where === 'local' ? it.race.clientId : it.clientId
            const name = it.where === 'local' ? it.race.name : it.name
            const sum = it.where === 'local' ? coreSummary(it.race) : null
            const oneDay = it.where === 'local' && it.race.kind === 'one-day'
            const total = sum ? sum.stagesTotal : it.where === 'account' ? it.stages : 1
            const done = sum ? sum.stagesDone : it.where === 'account' ? it.done : 0
            const progress = t('raceMode.stagesDone', { done, total })
            const jerseys = sum && !oneDay ? sum.jerseys : []
              const palette = it.where === 'local' ? jerseyPalette(it.race.stages[0]?.routeId) : undefined
            return (
              <li key={id}>
                <a href={hrefFor({ name: 'race', id })} className={`${CARD_LINK} items-stretch`} data-testid="ride-race-item">
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-[16px] font-semibold leading-tight">{name}</span>
                      <DifficultyChip difficulty={it.where === 'local' ? raceDifficulty(it.race) : it.difficulty} />
                    </span>
                    {sum?.next && (
                      <span className="truncate text-[13px] text-text-muted">
                        {t('rideApp.raceNext', { n: sum.next.n, total: sum.stagesTotal })} · {sum.next.name}
                      </span>
                    )}
                    {(total > 1 || jerseys.length > 0) && (
                      <span className="mt-1 flex min-h-5 items-center gap-2">
                        <StageProgress done={done} total={total} label={progress} />
                        {jerseys.map((j) => <JerseyBadge palette={palette} key={j} jersey={j} />)}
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

      {/* Finished races archive */}
      {finished.length > 0 && (
        <>
          <div className="mt-6 flex items-baseline justify-between gap-2">
            <h2 className={H2}>{t('rideApp.raceHub.recentResults')}</h2>
            <span className={LABEL}>{t('rideApp.raceHub.finishedCount', { count: finished.length })}</span>
          </div>
          <ul className="mt-3 flex flex-col gap-2">
            {finished.map((it) => {
              const id = it.where === 'local' ? it.race.clientId : it.clientId
              const name = it.where === 'local' ? it.race.name : it.name
              const sum = it.where === 'local' ? coreSummary(it.race) : null
              const oneDay = it.where === 'local' && it.race.kind === 'one-day'
              const fieldSize = it.where === 'local' ? it.race.state.field.riders.length : 0
              const jerseys = sum && !oneDay ? sum.jerseys : []
              const palette = it.where === 'local' ? jerseyPalette(it.race.stages[0]?.routeId) : undefined
              return (
                <li key={id}>
                  <a href={hrefFor({ name: 'race', id })} className={CARD_LINK} data-testid="ride-race-item">
                    <KitDot colour={jerseys.length > 0 ? jerseyColours(palette)[jerseys[0]] : '#e0187a'} />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-[15px] font-semibold">{name}</span>
                        <DifficultyChip difficulty={it.where === 'local' ? raceDifficulty(it.race) : it.difficulty} />
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-text-muted">
                        <span>{oneDay ? t('rideApp.oneDay') : t('rideApp.stageCount', { count: sum?.stagesTotal ?? (it.where === 'account' ? it.stages : 1) })}</span>
                        {jerseys.map((j) => <JerseyBadge palette={palette} key={j} jersey={j} size={14} />)}
                      </span>
                    </span>
                    {sum && sum.gcPlace > 0 && (
                      <span className="shrink-0 text-right font-display text-[22px] font-semibold leading-none tabular-nums">
                        {sum.gcPlace}<span className="text-[13px] font-medium text-text-muted"> / {fieldSize}</span>
                      </span>
                    )}
                    <ChevronRight size={18} className="shrink-0 text-text-muted" aria-hidden="true" />
                  </a>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}
