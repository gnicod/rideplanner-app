import { proEvent } from '../lib/race/pro-series'
import { proStages } from './pro-courses'
import { JerseyBadge } from '../components/race-mode/JerseyBadge'
import { JERSEYS } from '../lib/race/jerseys'
import { buildCourse } from '../lib/race/course'
import { grandSprintPlan } from '../lib/race/grand-sprints'
import { GRAND_TOURS, grandStages } from './grand-tours'
import { nationalChampionships } from '../lib/race/nationals'
import { readNation } from '../lib/race/nationality'
import { PlayerTeamEditor } from '../components/race-mode/PlayerTeam'
import { readPlayerTeam } from '../lib/race/player-team'
import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Plus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../hooks/use-auth'
import { apiClient } from '../services/api-client'
import { scenicRoute } from './scenic-routes'
import { TOURS, WORLD_TOURS, championshipCourse, previewStage, tourCourse } from './scenic-tours'
import { QUICK_MINUTES, quickCourses } from './quick-race'
import { lastWorld } from './world-selection'
import { FIELD } from '../components/ui/styles'
import { regionalStages } from './regional-stages'
import { formatDuration, riderFrom } from '../lib/ride-time'
import { STAGE_RACE_DURATIONS, type StageRaceDuration, worldStageRace } from './world-stage-races'
import { calendarEventBySlug, calendarEventId, calendarEventMix, calendarEventStages } from './calendar-courses'
import { savedRouteData } from '../lib/saved-route'
import { createStageRace } from '../lib/race/stage'
import { nationName, parseWorldEvent, worldEvent, worldWords } from './world-championship'
import { accountFinishes, readSchedule } from '../lib/race/championship-schedule'
import { championships } from '../lib/race/championships'
import { currentSeasonYear, seasonRoster } from '../lib/race/season-roster'
import { MAX_STAGES, profilePairs } from '../lib/race/stage-race'
import { localRaces, previousOpponents } from '../lib/race/race-local'
import { createRace } from '../lib/race/race-sync'
import type { RaceStageRef } from '../lib/race/race-local'
import { DEFAULT_DIFFICULTY, type RaceDifficulty } from '../lib/race/difficulty'
import { MAX_FTP_W, MIN_FTP_W } from '../lib/race/adaptive-ftp'
import { raceSeed } from '../lib/race/rating'
import { useRaceHistory } from '../components/race-mode/use-race-seed'
import type { PersonalityMix } from '../lib/race/riders'
import { Choice, DifficultyChoice, RaceFtpField } from '../components/race-mode/RaceSetup'
import { FIELD_SIZES, MIXES, TEAMMATES } from '../components/race-mode/use-race'
import { registerRaceStrings } from '../components/race-mode/strings'
import { useRouteStore } from '../store/route-store'
import { hrefFor, navigate } from './use-hash-route'
import { getScenicRide, getScenicTourRides, scenicIdFromRouteId, scenicRouteId } from './scenic-rides'
import { ScenicThumb } from './ScenicThumb'
import { buildScenicRouteData } from './scenic-route-data'
import { useRaceUser } from './ride-races'
import { BACK, BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, FOOTER, H3, PAGE, TAB_TITLE } from './ride-ui'

interface RouteSummary {
  id: string
  name: string
  totalDistance: number
  elevationGain?: number | null
  durationMin?: number
}

/**
 * New race (#/race/new), in three groups: the race (a name, one day or stages), its stages (2–21
 * picked in order from the saved planner routes, numbered like the planner's course markers) and
 * the field (size, difficulty, style, team-mates), built once around the rider's FTP and weight. The race is kept on the device and sent to the account (race-sync.ts)
 */
function toScenicSummary(r: ReturnType<typeof getScenicTourRides>[number], t: (k: string) => string): RouteSummary {
  return {
    id: scenicRouteId(r.id),
    name: t(r.titleKey),
    totalDistance: r.distanceKm * 1000,
    elevationGain: r.elevationGainM,
  }
}

function defaultPresetFormats(preset: 'world-icons' | 'dreamscapes' | 'catalunya' | 'jura' | 'tdf' | undefined): Array<'road' | 'itt'> {
  if (!preset) return []
  return getScenicTourRides(preset).map((r) => r.defaultFormat ?? 'road')
}

function defaultPresetStages(preset: 'world-icons' | 'dreamscapes' | 'catalunya' | 'jura' | 'tdf' | undefined, t: (k: string) => string): RouteSummary[] {
  if (!preset) return []
  return getScenicTourRides(preset).map((r) => toScenicSummary(r, t))
}

function defaultSingleScenic(scenic: string | undefined, t: (k: string) => string): { summary: RouteSummary; title: string; format: 'road' | 'itt' } | null {
  if (!scenic) return null
  const stage = tourCourse(scenic)
  if (stage?.world && !stage.world.free) return { summary: previewStage(stage), title: stage.name, format: stage.format }
  const spec = getScenicRide(scenic)
  if (!spec) return null
  const summary = toScenicSummary(spec, t)
  return { summary, title: summary.name, format: spec.defaultFormat ?? 'road' }
}

function presetTitle(preset: 'world-icons' | 'dreamscapes' | 'catalunya' | 'jura' | 'tdf' | undefined): string {
  if (preset === 'world-icons') return 'World Icons Tour'
  if (preset === 'dreamscapes') return 'Dream Worlds Tour'
  if (preset === 'tdf') return 'Tour de France'
  if (preset === 'catalunya') return 'Volta a Catalunya'
  if (preset === 'jura') return 'Tour du Jura'
  return ''
}

export default function RaceNewScreen({
  tourId,
  initialMinutes,
  preset,
  scenic,
  calendar,
  calendarYear,
}: {
  tourId?: string
  initialMinutes?: StageRaceDuration
  preset?: 'world-icons' | 'dreamscapes' | 'catalunya' | 'jura' | 'tdf'
  scenic?: string
  calendar?: string
  calendarYear?: number
}) {
  const globalTour = worldStageRace(tourId)
  const { i18n } = useTranslation()
  const worlds = !tourId && !scenic && !preset ? parseWorldEvent(calendar) : undefined
  const words = worldWords(i18n.language)
  const country = worlds?.nation ?? readNation()
  const domesticSize = worlds?.nation ? seasonRoster().riders.filter(r => r.nationality === country).length + 1 : undefined
  const calEvent = worlds ? worldEvent(worlds, i18n.language) : calendarEventBySlug(calendar)
  const pro = proEvent(calEvent?.slug)
  const calYear = calendarYear ?? currentSeasonYear()
  const calTour = calEvent
    ? { id: calendarEventId(calYear, calEvent.slug), name: calEvent.name, stages: worlds || pro ? [] : calendarEventStages(calEvent) }
    : undefined
  const region = WORLD_TOURS.find(item => item.id === tourId)
  const [first, setFirst] = useState(() => WORLD_TOURS.indexOf(lastWorld()))
  const [count, setCount] = useState(5)
  const [target, setTarget] = useState<typeof QUICK_MINUTES[number]>(30)
  const [minutes, setMinutes] = useState<StageRaceDuration>(initialMinutes ?? 30)
  const presetTour = TOURS.find(item => item.id === tourId) ?? globalTour ?? calTour
  const grand = GRAND_TOURS.find(item => item.id === tourId)
  const fullTeamField = !!(pro || grand || scenic?.includes('-cup-'))
  const timedTour = grand ?? region ?? pro
  const tour = timedTour ?? presetTour
  registerRaceStrings()
  const { t } = useTranslation()
  const { getToken, isAuthenticated } = useAuth()
  const user = useRaceUser(isAuthenticated)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [single] = useState(() => defaultSingleScenic(scenic, t))
  const initialDefaults = single ? [single.summary] : defaultPresetStages(preset, t)
  const initialFormats = single ? [single.format] : defaultPresetFormats(preset)

  const [routes, setRoutes] = useState<RouteSummary[] | null>(null)
  const [name, setName] = useState(() => tour?.name ?? (single ? single.title : presetTitle(preset)))
  const [kind, setKind] = useState<'one-day' | 'stage'>(() => (calEvent ? calEvent.kind : single ? 'one-day' : 'stage'))
  const [customPicks, setPicks] = useState<RouteSummary[]>(() => presetTour?.stages.map(stage => previewStage(stage)) ?? initialDefaults)
  // Each stage is a road stage or a time trial (stage 1 as a time trial: a prologue)
  const [customFormats, setFormats] = useState<Array<'road' | 'itt'>>(() => presetTour?.stages.map(s => s.format) ?? initialFormats)
  const flip = (i: number) => setFormats((f) => f.map((x, k) => (k === i ? (x === 'itt' ? 'road' : 'itt') : x)))
  const [size, setSize] = useState<(typeof FIELD_SIZES)[number]>(worlds || pro ? 40 : 20)
  const [difficulty, setDifficulty] = useState<RaceDifficulty>(DEFAULT_DIFFICULTY)
  const [mix, setMix] = useState<PersonalityMix>(() => (calEvent ? calendarEventMix(calEvent.terrain) : 'balanced'))
  const [teammates, setTeammates] = useState<(typeof TEAMMATES)[number]>(2)
  const [ftpOverride, setFtpOverride] = useState('')
  const [busy, setBusy] = useState(false)

  const ftpText = ftpOverride
  const ftpN = Number(ftpText)
  const ftpOk = ftpText === '' || (Number.isInteger(ftpN) && ftpN >= MIN_FTP_W && ftpN <= MAX_FTP_W)
  const adaptive = ftpText === ''
  const history = useRaceHistory(adaptive)
  const seedPower = raceSeed(user.kg, history ?? user.profileFtpW)
  const seedFtpW = adaptive || !ftpOk ? seedPower.ftpW : ftpN
  const edition = worlds?.edition
  const discipline = worlds?.discipline
  const timed = useMemo(() => {
    if (!timedTour && !(edition && discipline)) return
    const rider = riderFrom({ weightKg: user.kg, ftpW: seedFtpW }, { effort: 'race' })
    const stages = pro ? proStages(WORLD_TOURS, pro, minutes, rider)
      : grand ? grandStages(grand, minutes, rider) : region ? regionalStages(region, minutes, rider)
      : [championshipCourse(edition!, discipline!, minutes, rider)]
    return {
      stages,
      picks: stages.map(stage => previewStage(stage, rider)),
      formats: stages.map(stage => stage.format),
      gates: grand && stages.map(stage => {
        if (typeof stage.style !== 'object') return []
        if (stage.format === 'itt') {
          return buildCourse(scenicRoute(stage).elevationData, { timeTrial: true }).lines
            .filter(line => line.kind === 'checkpoint').map(line => line.at)
        }
        return grandSprintPlan(stage.style.landmark, stage.km * 1000)?.sprintsAt ?? []
      }),
    }
  }, [grand, region, pro, timedTour, edition, discipline, minutes, user.kg, seedFtpW])
  const picks = timed?.picks ?? customPicks
  const formats = timed?.formats ?? customFormats

  useEffect(() => {
    if (tour || !isAuthenticated) return
    apiClient.listRoutes(1, 100).then((r) => setRoutes(r as RouteSummary[])).catch(() => setRoutes([]))
  }, [isAuthenticated, tour])

  const min = kind === 'stage' ? 2 : 1
  const max = kind === 'stage' ? MAX_STAGES : 1
  const add = (r: RouteSummary) => {
    if (max === 1) {
      setPicks([r])
      setFormats((f) => [f[0] ?? 'road'])
      return
    }
    if (picks.length >= max) return
    setPicks((p) => [...p, r])
    setFormats((f) => [...f, 'road'])
  }
  const remove = (i: number) => {
    setPicks((p) => p.filter((_, k) => k !== i))
    setFormats((f) => f.filter((_, k) => k !== i))
  }
  const pickKind = (k: 'one-day' | 'stage') => {
    setKind(k)
    if (k === 'one-day') {
      setPicks((p) => p.slice(0, 1))
      setFormats((f) => f.slice(0, 1))
    }
  }

  const generate = () => {
    try {
      const rider = riderFrom({ weightKg: user.kg, ftpW: seedFtpW }, { effort: 'race' })
      const courses = quickCourses(first, kind === 'one-day' ? 1 : count, target, rider)
      setPicks(courses.map(stage => previewStage(stage, rider)))
      setFormats(courses.map(stage => kind === 'one-day' ? formats[0] ?? 'road' : stage.format))
    } catch {
      useRouteStore.getState().addToast(t('rideApp.createFailed'), 'error')
    }
  }

  const create = async () => {
    if (picks.length < min || !ftpOk || busy) return
    setBusy(true)
    try {
      const races = await localRaces()
      const current = worlds?.nation ? nationalChampionships(races)
        : championships(races, readSchedule(), Date.now(), accountFinishes())
      if (worlds && (current.next.nation !== worlds.nation || !current.eligible || current.next.edition !== worlds.edition || current.next.discipline !== worlds.discipline)) {
        navigate(current.active ? { name: 'race', id: current.active.clientId } : { name: 'home', page: 'races' })
        return
      }
      const stages: RaceStageRef[] = []
      for (const r of picks) {
        const scenicId = scenicIdFromRouteId(r.id)
        const scenicSpec = scenicId ? getScenicRide(scenicId) : undefined
        let points = [] as ReturnType<typeof buildScenicRouteData>['points']
        const course = tourCourse(r.id)
        if (course) {
          points = scenicRoute(course).elevationData
        } else if (scenicSpec) {
          points = buildScenicRouteData(scenicSpec.worldId, r.name).points
        } else {
          const data = savedRouteData(await apiClient.getRoute(r.id))
          points = data.elevationData ?? []
        }
        if (points.length < 2) throw new Error('no profile')
        const profile = profilePairs(points)
        const format = formats[stages.length] === 'itt' ? 'itt' as const : undefined
        stages.push({ routeId: r.id, name: r.name, distanceM: profile.at(-1)?.[0] ?? r.totalDistance, gainM: r.elevationGain != null ? Math.round(r.elevationGain) : undefined, profile, ...(format ? { format } : {}) })
      }
      const seed = Date.now() & 0x7fffffff
      const raceDateMs = Date.now()
      const seasonYear = calEvent ? calYear : currentSeasonYear()
      const config = {
        size: domesticSize ?? size,
        difficulty,
        mix,
        teammates,
        seed,
        seasonYear,
        raceDateMs,
        ...(worlds ? { championship: current.next } : {}),
        ...(calEvent ? { calendarEventId: calendarEventId(calYear, calEvent.slug) } : {}),
      }
      const state = createStageRace({
        nationality: country,
        ...(!worlds || worlds.nation ? { playerTeam: readPlayerTeam() } : {}),
        ...(worlds ? { worldField: {
          country, domestic: !!worlds.nation, discipline: worlds.discipline, defender: current[worlds.discipline]?.winner,
        } } : {}),
        fullTeamField,
        previousOpponents: previousOpponents(races), size: domesticSize ?? size, difficulty: 'amateur', tier: difficulty, mix, teammates, adaptive, learned: adaptive && seedPower.learned, seasonYear, raceDateMs, user: { ftpW: seedFtpW, weightKg: user.kg, cda: user.cda, name: t('raceMode.you') } }, stages.length, seed)
      const raceName = timedTour ? `${timedTour.name} · ${kind === 'stage' ? picks.length + ' × ' : ''}${minutes} min` : name.trim() || (kind === 'stage' ? t('rideApp.raceNamePlaceholder') : picks[0].name)
      const clientId = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `race-${seed}-${Math.random().toString(36).slice(2)}`
      const { race } = await createRace({ clientId: worlds ? (worlds.nation ? 'nationals-' : 'worlds-') + clientId : clientId, name: raceName, kind, config, stages, state }, isAuthenticated ? getToken : async () => null)
      navigate({ name: 'race', id: race.clientId })
    } catch {
      useRouteStore.getState().addToast(t('rideApp.createFailed'), 'error')
      setBusy(false)
    }
  }

  const full = picks.length >= max
  return (
    <main className={`${PAGE} pb-28`} data-testid="race-new">
      <a href={hrefFor({ name: 'home' })} className={BACK}>
        <ArrowLeft size={18} aria-hidden="true" />
        {t('rideApp.backHome')}
      </a>
      <h1 className={TAB_TITLE + ' mt-1'}>{tour?.name ?? t('rideApp.newRaceTitle')}</h1>

      <div className="mt-5 flex flex-col gap-7">
        {(timedTour || worlds) && (
          <Choice label={t('rideApp.stageLength')} value={minutes} options={STAGE_RACE_DURATIONS}
            text={min => t('rideApp.scenicMinutes', { min })} onPick={setMinutes} testId={worlds ? "championship-duration" : "regional-duration"} />
        )}
        {worlds ? null : tour ? (
          <p className="text-sm text-text-muted">
            {timedTour && <strong className="mb-1 block text-text-main tabular-nums" aria-live="polite">
              {t('rideApp.stageCount', { count: picks.length })} · ~{formatDuration(60 * (pro ? picks.reduce((sum, stage) => sum + (stage.durationMin ?? minutes), 0) : minutes * picks.length))} · +{picks.reduce((sum, stage) => sum + (stage.elevationGain ?? 0), 0)} m
            </strong>}
            {grand && <span className="mb-2 flex flex-wrap gap-x-4 gap-y-2 text-[13px]" data-testid="grand-jerseys">
              {JERSEYS.map((j, i) => <span key={j} className="inline-flex items-center gap-1">
                <JerseyBadge jersey={j} palette={grand.id === 'giro-2027' ? 'giro' : 'tour'} size={21} />
                {t('raceMode.' + ['gc', 'pointsTab', 'komTab', 'youngTab'][i])}
              </span>)}
            </span>}
            {globalTour
              ? `${t('rideApp.stageCount', { count: globalTour.stages.length })} · ${t('rideApp.scenicMinutes', { min: globalTour.targetMinutes })} · ${t(isAuthenticated ? 'rideApp.accountProgress' : 'rideApp.tourLocal')}`
              : t(isAuthenticated ? 'rideApp.accountProgress' : 'rideApp.tourLocal')}
          </p>
        ) : (
        <section className="flex flex-col gap-4" aria-labelledby="race-new-race">
          <h2 id="race-new-race" className={H3}>{t('rideApp.raceSection')}</h2>
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-text-muted">{t('rideApp.raceName')}</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('rideApp.raceNamePlaceholder')} maxLength={80} className="min-h-12 rounded-lg border border-border-strong bg-bg-card px-3 text-[16px] text-text-main placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-accent" />
          </label>
          <Choice label={t('rideApp.raceType')} value={kind} options={['one-day', 'stage'] as const} text={(v) => t(v === 'stage' ? 'rideApp.stageRace' : 'rideApp.oneDay')} onPick={pickKind} testId="race-new-kind" />
          {kind === 'one-day' && <Choice label={t('raceMode.format')} value={formats[0] ?? 'road'} options={['road', 'itt'] as const} text={(v) => t(`raceMode.${v}`)} onPick={(f) => setFormats([f])} testId="race-new-format" />}
          <div className={CARD + ' grid gap-3 p-4'} data-testid="race-quick">
            <h3 className={H3}>{t('rideApp.hub.quickSetup')}</h3>
            <label className="min-w-0 text-sm">{t('rideApp.library.world')}
              <select className={FIELD + ' mt-1'} value={first} onChange={event => setFirst(Number(event.target.value))}>
                {WORLD_TOURS.map((world, i) => <option key={world.id} value={i}>{world.name}</option>)}
              </select>
            </label>
            <div className="flex gap-3">
              {kind === 'stage' && <label className="min-w-0 flex-1 text-sm">{t('rideApp.stageList')}
                <select className={FIELD + ' mt-1'} value={count} onChange={event => setCount(Number(event.target.value))}>
                  {Array.from({ length: MAX_STAGES - 1 }, (_, i) => <option key={i}>{i + 2}</option>)}
                </select>
              </label>}
              <label className="min-w-0 flex-1 text-sm">{t(kind === 'stage' ? 'rideApp.stageLength' : 'rideApp.library.time')}
                <select className={FIELD + ' mt-1'} value={target} onChange={event => setTarget(Number(event.target.value) as typeof target)}>
                  {QUICK_MINUTES.map(m => <option value={m} key={m}>{m} min</option>)}
                </select>
              </label>
            </div>
            <button type="button" className={BUTTON_SECONDARY} disabled={!ftpOk || busy} onClick={generate} data-testid="race-generate">
              {t(picks.length ? 'rideApp.hub.replaceStages' : kind === 'stage' ? 'rideApp.hub.generateStages' : 'rideApp.hub.generateCourse')}
              {' · ~'}{formatDuration(target * (kind === 'stage' ? count : 1) * 60)}
            </button>
          </div>
        </section>)}

        <section className="flex flex-col gap-3" aria-labelledby="race-new-stages-title">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="race-new-stages-title" className={H3}>{kind === 'stage' ? t('rideApp.stageList') : t('rideApp.routeTitle')}</h2>
            {!tour && kind === 'stage' && <span className="text-[14px] text-text-muted tabular-nums" data-testid="race-new-count">{t('rideApp.stagesPicked', { n: picks.length, max })}</span>}
          </div>
          <ol className="flex flex-col gap-1.5" data-testid="race-new-stages">
            {picks.map((r, i) => {
              const gates = timed?.gates?.[i]
              const timedCheck = formats[i] === 'itt'
              const gateColour = timedCheck ? '#bd2932' : grand?.id === 'giro-2027' ? '#b52480' : '#068444'
              const scenicId = scenicIdFromRouteId(r.id)
              const spec = scenicId ? getScenicRide(scenicId) : undefined
              return (
                <li key={`${r.id}-${i}`} className={`${CARD} flex items-center gap-3 py-1.5 pl-3 pr-1`}>
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink text-[13px] font-bold tabular-nums text-paper ring-2 ring-paper" aria-hidden="true">{i + 1}</span>
                  {spec && <ScenicThumb variant="compact" worldId={spec.worldId} stageNumber={spec.tour === 'tdf' ? spec.stageNumber : undefined} />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">{r.name}</span>
                    <span className="block text-[13px] text-text-muted tabular-nums">
                      {t('rideApp.km', { km: (r.totalDistance / 1000).toFixed(1) })}
                      {r.durationMin && !tour ? ` · ~${r.durationMin} min` : null}
                      {tour && (
                        <>
                          {' · '}+{r.elevationGain} m
                          {r.durationMin ? ` · ${t('rideApp.scenicMinutes', { min: r.durationMin })}` : ''}
                          {' · '}{t(formats[i] === 'itt' ? (i === 0 && kind === 'stage' ? 'raceMode.prologue' : 'raceMode.stageItt') : 'raceMode.stageRoad')}
                        </>
                      )}
                    </span>
                    {gates && gates.length > 0 && (
                      <span className="mt-1 flex items-center gap-1.5 text-[13px] font-medium tabular-nums">
                        <span className="h-2 w-2 shrink-0 rounded-full" aria-hidden="true" style={{ backgroundColor: gateColour }} />
                        {t(timedCheck ? 'raceMode.checkKm' : 'raceMode.sprintKm', {
                          km: gates.map(d => (d / 1000).toFixed(2)).join(' · '),
                        })}
                      </span>
                    )}
                    {kind === 'stage' && <a className="inline-flex min-h-11 items-center text-sm font-semibold text-accent"
                      aria-label={t('rideApp.rideSolo') + ' · ' + r.name}
                      href={hrefFor(scenicId ? { name: 'scenic', id: scenicId } : { name: 'route', id: r.id })}>{t('rideApp.rideSolo')}</a>}
                  </span>
                  {grand && timed && <StageProfile heights={timed.stages[i].heights}
                    gates={gates ?? []} colour={gateColour} length={r.totalDistance} />}
                  {!tour && <>
                  {kind === 'stage' && (
                    <button type="button" onClick={() => flip(i)} aria-pressed={formats[i] === 'itt'} data-testid="race-new-stage-format" className="min-h-11 shrink-0 rounded-lg border border-border-strong px-2.5 text-[13px] font-semibold aria-pressed:bg-accent aria-pressed:text-accent-foreground focus-visible:outline-2 focus-visible:outline-accent">
                      {formats[i] === 'itt' ? (i === 0 ? t('raceMode.prologue') : t('raceMode.stageItt')) : t('raceMode.stageRoad')}
                    </button>
                  )}
                  <button type="button" onClick={() => remove(i)} aria-label={t('rideApp.removeStage', { n: i + 1, name: r.name })} title={t('rideApp.removeStage', { n: i + 1, name: r.name })} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-text-muted hover:bg-bg-sunken hover:text-text-main focus-visible:outline-2 focus-visible:outline-accent">
                    <X size={18} aria-hidden="true" />
                  </button>
                  </>}
                </li>
              )
            })}
          </ol>
          {picks.length === 0 && (
            <p className="rounded-xl border border-dashed border-border-strong px-4 py-3 text-[14px] text-text-muted">{kind === 'stage' ? t('rideApp.pickStages') : t('rideApp.pickRoute')}</p>
          )}
          {!tour && <details className="space-y-3">
            <summary className="cursor-pointer py-3 font-semibold text-accent">{t('rideApp.navExplore')} · {t('rideApp.navRoutes')}</summary>
            <div className="flex flex-col gap-2" data-testid="race-new-worlds">
              <p className="text-sm font-medium text-text-muted">{t('rideApp.navExplore')}</p>
              {WORLD_TOURS.map(world => (
                <div key={world.id} className="rounded-xl border border-border bg-bg-card px-3">
                  <button type="button" className="min-h-12 w-full text-left text-sm font-semibold" aria-expanded={expanded === world.id}
                    onClick={() => setExpanded(expanded === world.id ? null : world.id)}>
                    {world.name} · {t('rideApp.stageCount', { count: world.stages.length })}
                  </button>
                  {expanded === world.id && <ul className="mb-2 flex flex-col gap-1">
                    {world.stages.map(stage => (
                      <li key={stage.id}>
                        <button type="button" onClick={() => add(previewStage(stage))} disabled={kind === 'stage' && full}
                          aria-label={t('rideApp.addRoute', { name: stage.name })}
                          className="flex min-h-12 w-full items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-bg-sunken disabled:opacity-50">
                          <Plus size={18} className="shrink-0 text-accent" aria-hidden="true" />
                          <span className="flex-1">{stage.name}</span>
                          <span className="text-text-muted">{t('rideApp.km', { km: stage.km.toFixed(1) })}</span>
                        </button>
                      </li>
                    ))}
                  </ul>}
                </div>
              ))}
            </div>
            {!isAuthenticated ? (
              <p className="rounded-xl border border-dashed border-border-strong px-4 py-3 text-[14px] text-text-main">{t('rideApp.logInHint')}</p>
            ) : routes === null ? (
              <div className="flex flex-col gap-1.5" aria-busy="true">
                {[0, 1].map((i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-bg-card" aria-hidden="true" />)}
              </div>
            ) : routes.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border-strong px-4 py-3 text-[14px] text-text-main">{t('rideApp.noRoutes')}</p>
            ) : (
              <>
                <p className="mt-1 text-[13px] font-medium text-text-muted">{full && kind === 'stage' ? t('rideApp.stagesFull', { max }) : t('rideApp.yourRoutes')}</p>
                <ul className="flex flex-col gap-1.5" data-testid="race-new-routes">
                  {routes.map((r) => (
                    <li key={r.id}>
                      <button type="button" onClick={() => add(r)} disabled={kind === 'stage' && full} aria-label={t('rideApp.addRoute', { name: r.name })} className="flex w-full min-h-12 items-center gap-3 rounded-lg border border-border px-3 py-2 text-left hover:border-border-strong hover:bg-bg-card disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-accent">
                        <Plus size={18} className="shrink-0 text-accent" aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate text-[15px]">{r.name}</span>
                        <span className="shrink-0 text-[13px] text-text-muted tabular-nums">{t('rideApp.km', { km: (r.totalDistance / 1000).toFixed(1) })}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </details>}
        </section>

        <section className="flex flex-col gap-4" aria-labelledby="race-new-field">
          <h2 id="race-new-field" className={H3}>{t('rideApp.fieldSection')}</h2>
          {worlds ? <div className="grid gap-2 font-semibold">
            <span>{worlds.nation ? words.nationality : words.country} · {nationName(country, i18n.language)}</span>
            <span className="text-sm text-text-muted">{domesticSize ? domesticSize + ' · ' + words.domestic : words.field}</span>
          </div> : <Choice label={t('raceMode.riders')} value={size} options={fullTeamField ? FIELD_SIZES.filter(n => n >= 20) : FIELD_SIZES} text={(v) => String(v)} onPick={setSize} testId="race-new-size" />}
          <DifficultyChoice value={difficulty} onPick={setDifficulty} testId="race-new-difficulty" />
          <details className="space-y-3">
            <summary className="cursor-pointer py-3 font-semibold text-accent">{t('rideApp.hub.advanced')}</summary>
            {!worlds && <><Choice label={t('raceMode.field')} value={mix} options={MIXES} text={(v) => t(`raceMode.${v}`)} onPick={setMix} testId="race-new-mix" />
            <Choice label={t('raceMode.teammates')} value={teammates} options={TEAMMATES} text={(v) => (v === 0 ? t('raceMode.solo') : String(v))} onPick={setTeammates} testId="race-new-teammates" /><PlayerTeamEditor /></>}
            <RaceFtpField value={ftpText} onChange={setFtpOverride} profileFtpW={user.profileFtpW} ftpOk={ftpOk} testIdPrefix="race-new" />
            <p className="text-[14px] leading-snug text-text-muted" data-testid="race-new-built-around">
              {!ftpOk
                ? t('raceMode.ftpRange')
                : adaptive
                  ? t('raceMode.builtAdaptive', { kg: user.kg })
                  : t('raceMode.builtAround', { ftp: ftpN, kg: user.kg })}
            </p>
          </details>
        </section>
      </div>

      <footer className={FOOTER}>
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <span className="min-w-0 flex-1 text-[14px] leading-snug text-text-muted">{picks.length < min ? (min === 1 ? t('rideApp.pickRoute') : t('rideApp.needStages', { min })) : ''}</span>
          <button type="button" onClick={() => void create()} disabled={picks.length < min || !ftpOk || busy} className={`${BUTTON_PRIMARY} min-h-12 text-[16px]`}>
            {busy ? t('rideApp.creating') : t('rideApp.createRace')}
          </button>
        </div>
      </footer>
    </main>
  )
}

function StageProfile({ heights, gates, colour, length }: {
  heights: number[]
  gates: number[]
  colour: string
  length: number
}) {
  const low = Math.min(...heights)
  const scale = 44 / Math.max(130, Math.max(...heights) - low)
  const points = heights.map((h, i) => `${i * 144 / (heights.length - 1)},${48 - (h - low) * scale}`).join(' ')
  return <svg aria-hidden="true" viewBox="0 0 144 52" className="mr-2 w-20 shrink-0 text-accent sm:w-40">
    <polygon points={`0,51 ${points} 144,51`} fill="currentColor" fillOpacity=".18" />
    <polyline points={points} fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="2.5" />
    {gates.map(at => {
      const x = at / length * 144
      return <g key={at} stroke={colour}>
        <path d={`M${x},9V51`} strokeWidth="1.8" />
        <circle cx={x} cy={8} r={5.5} fill={colour} stroke="white" strokeWidth="1.5" />
      </g>
    })}
  </svg>
}
