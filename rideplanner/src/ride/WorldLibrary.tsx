import { PRO_SERIES } from '../lib/race/pro-series'
import { worldRaceCourses } from './pro-courses'
import { DurationLimit } from './DurationLimit'
import { FIELD } from '../components/ui/styles'
import { STAGE_RACE_DURATIONS } from './world-stage-races'
import { REGIONAL_STAGE_COUNT } from './regional-stages'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Compass, Search, Trophy } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { compiledWorld, OPEN_WORLDS } from '../../packages/terrae-worlds'
import { WorldStartMap } from './WorldStartMap'
import { lastWorld, rememberWorld } from './world-selection'
import { previewStage, WORLD_RIDES, WORLD_TOURS } from './scenic-tours'
import { hrefFor } from './use-hash-route'
import { passport, passportStorage } from '../lib/free-ride/passport'
import { WorldPercent, WeeklyWorlds } from './LivingWorlds'
import { HighRoadCard } from './HighRoadCard'
import { SignatureStage } from './SignatureStage'
import { AroundCard } from './AroundCard'
import { AdventureBook } from './AdventureBook'
import { WorldPassport } from './WorldPassport'
import { RideShortcuts } from './RideShortcuts'
import { FreeRideLink } from './FreeRideLink'

const searchNames: Record<string,string> = {
  ardennaise:'Belgium Belgique Bélgica Ardennes Wallonie Liège Bastogne Flèche Wallonne',
  flandrienne:'Belgium Belgique Bélgica Flanders Flandres Flandes Vlaanderen Ronde',
  ardennes:'Belgium Belgique Bélgica Liege Liège Ardenas Ourthe Redoute',
  rio:'Brasil Brésil Rio', cape:'Afrique du Sud Sudáfrica Cape Town Le Cap', nepal:'Népal Himalaya',
  vietnam:'Viêt Nam Hà Giang', greece:'Grèce Grecia Santorini Cyclades',
  lapland:'Laponie Laponia', jordan:'Jordanie Jordania Petra Pétra',
  egypt:'Égypte Egipto', sweden:'Suède Suecia', scotland:'Écosse Escocia',
}
const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

function usePassport(id?: string) {
  return useMemo(() => id ? passport(compiledWorld(id), passportStorage()) : undefined, [id])
}

function useStageTimes(world: string | undefined) {
  return useMemo(() => {
    const tour = WORLD_TOURS.find(item => item.world === world)
    return new Map(tour?.stages.map(stage => [stage.id, previewStage(stage).durationMin]))
  }, [world])
}

function useWorldCourses(world: string | undefined, minutes: (typeof STAGE_RACE_DURATIONS)[number]) {
  return useMemo(() => world ? worldRaceCourses(WORLD_TOURS, world, minutes) : [], [world, minutes])
}

export function WorldLibrary() {
  const { t } = useTranslation()
  const strip = useRef<HTMLDivElement>(null)
  function scroll(direction: number) {
    const row = strip.current
    if (row) row.scrollBy({ left: direction * Math.max(168, row.clientWidth - 168) })
  }
  const [limit, setLimit] = useState(0)
  const [terrain, setTerrain] = useState('all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(lastWorld)
  const search = normalize(query.trim())
  const matches = WORLD_TOURS.filter(item =>
    normalize([item.name,item.signatureRide.name,item.highRoad ? item.highRoad.name + ' spectacular roads routes spectaculaires carreteras espectaculares' : '', searchNames[item.world],
      ...PRO_SERIES.filter(r => r.finales.some(f => f.world === item.world)).map(r => r.name), OPEN_WORLDS[item.world].title, ...item.stages.map(s => s.name), ...OPEN_WORLDS[item.world].stops.filter(s => !s.secret).map(s => s.name)].join(' ')).includes(search))
  const tour = matches.includes(selected) ? selected : matches[0]
  useEffect(() => {
    const row = strip.current
    const active = row?.querySelector('button[aria-pressed=true]')
    if (!row || !active) return
    const bounds = row.getBoundingClientRect()
    const tile = active.getBoundingClientRect()
    if (tile.left < bounds.left || tile.right > bounds.right) row.scrollBy({ left: tile.left - bounds.left })
  }, [tour?.id, query])
  const ride = WORLD_RIDES.find(r => r.world?.id === tour?.world)
  // Only compile the selected world's legs, even for multi-region tours.
  const [length, setLength] = useState<(typeof STAGE_RACE_DURATIONS)[number]>(30)
  const lengths = STAGE_RACE_DURATIONS.filter(n => !limit || n <= limit)
  const minutes = lengths.includes(length) ? length : lengths.at(-1) ?? 20
  const courses = useWorldCourses(tour?.world, minutes)
  const raceMatches = courses.filter(s => normalize(s.name).includes(search))
  const filtered = tour?.stages.filter(s => normalize(s.name).includes(search))
  const wholeWorld = tour && [tour.name, OPEN_WORLDS[tour.world].title].some(name => normalize(name).includes(search))
  const times = useStageTimes(tour?.world)
  const narrow = !wholeWorld && (!!filtered?.length || !!raceMatches.length)
  const candidates = narrow ? filtered ?? [] : tour?.stages ?? []
  function fits(stage: { km: number, ascentM?: number }) {
    const climbPerKm = (stage.ascentM ?? 0) / Math.max(0.1, stage.km)
    const type = climbPerKm >= 20 ? 'Mountain' : climbPerKm >= 8 ? 'Hilly' : 'Flat'
    return terrain === 'all' || terrain === type
  }
  const stages = candidates.filter(stage => (!limit || (times.get(stage.id) ?? Infinity) <= limit) && fits(stage))
  const races = (narrow ? raceMatches : courses).filter(fits)
  const world = tour && compiledWorld(tour.world)
  const progress = usePassport(tour?.world)
  const classicClimbs = tour?.stages.filter(s => s.climbGrade !== undefined) ?? []
  const climb = tour && [...(classicClimbs.length ? classicClimbs : tour.stages)]
    .sort((a, b) => (b.ascentM ?? 0) - (a.ascentM ?? 0))[0]
  const km = world && Array.from(world.roads.values()).reduce((m, r) => m + r.track.total, 0) / 1000
  // Put the expansion first in the picker. The stage race keeps its original order.
  const groups = classicClimbs.length ? [
    { title: t('rideApp.classicsClimbs'), stages: stages.filter(s => s.climbGrade !== undefined) },
    { title: '', stages: stages.filter(s => s.climbGrade === undefined) },
  ] : tour?.stages.some(s => s.district) ? [
    { title: t('rideApp.mountainDistrict'), stages: stages.filter(s => s.district) },
    { title: t('rideApp.originalStages'), stages: stages.filter(s => !s.district) },
  ] : [{ title: '', stages }]

  const raceTitle = t('rideApp.worldRaceCourses')
  const sections = races.length ? [{ title: raceTitle, stages: races }, ...groups] : groups

  return (
    <section aria-label={t('rideApp.navExplore')}>
      {!search && <AroundCard />}
      {!search && <WeeklyWorlds />}
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <label className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-border bg-bg-card px-3 text-text-muted focus-within:border-accent">
          <Search size={17} aria-hidden="true" />
          <input type="search" aria-label={t('rideApp.searchLibrary')} placeholder={t('rideApp.searchLibrary')}
            className="w-full bg-transparent text-base text-text-main outline-none placeholder:text-text-muted"
            value={query} onChange={event => setQuery(event.target.value)} />
        </label>
      </div>
      {!tour || !ride || !progress ? <p role="status">{t('rideApp.libraryEmpty')}</p> : <>
        <div className="mb-3 flex min-w-0 items-center gap-2">
          <button type="button" className="hidden min-h-14 min-w-11 place-items-center rounded-lg bg-bg-card hover:text-accent sm:grid"
            aria-label={t('rideApp.hub.backWorlds')} onClick={() => scroll(-1)}><ChevronLeft size={20} /></button>
          <div ref={strip} className="flex min-w-0 flex-1 snap-x gap-2 overflow-x-auto py-1 [scrollbar-width:thin] motion-safe:scroll-smooth">
          {matches.map(item => (
            <button type="button" key={item.id} aria-pressed={tour === item}
              onClick={() => {
                setSelected(item)
                rememberWorld(item.id)
              }}
              className="relative isolate flex min-h-20 w-32 shrink-0 snap-start items-end overflow-hidden rounded-xl border-2 border-transparent p-2 text-left text-sm font-bold text-white focus-visible:outline-offset-[-4px] aria-pressed:border-accent sm:w-40">
              <img src={'/ride/thumbs/' + item.id + '.webp'} alt="" className="absolute inset-0 -z-20 size-full object-cover" />
              <span className="absolute inset-0 -z-10 bg-gradient-to-t from-black/85 to-transparent" />
              <WorldPercent id={item.world} />
              {OPEN_WORLDS[item.world].title}
            </button>
          ))}
          </div>
          <button type="button" className="hidden min-h-14 min-w-11 place-items-center rounded-lg bg-bg-card hover:text-accent sm:grid"
            aria-label={t('rideApp.hub.nextWorlds')} onClick={() => scroll(1)}><ChevronRight size={20} /></button>
        </div>
        <div className="overflow-hidden rounded-2xl border border-border bg-bg-card text-text-main">
          <div className="relative isolate grid min-h-72 items-end md:min-h-96 md:grid-cols-[1fr_36%]">
            <img alt="" src={'/ride/thumbs/' + tour.id + '.webp'} className="absolute inset-0 -z-20 size-full object-cover" />
            <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/95 via-black/55 to-black/5" />
            <div className="p-5">
              <p className="mb-1 text-sm font-bold text-accent">{Math.round(100 * progress.covered / Math.max(progress.total, 1))}% {t('rideApp.hub.discovery')}</p>
              <h3 className="font-display text-3xl font-semibold leading-tight text-white sm:text-5xl">{tour.name}</h3>
              <p className="mt-1 text-sm font-bold text-white">{t('rideApp.roadNetwork', { km: km.toFixed(1) })} · {t('rideApp.stageCount', { count: REGIONAL_STAGE_COUNT })} · {STAGE_RACE_DURATIONS.join(' / ')} min</p>
              <p className="mt-1 text-sm text-white/85">{t('rideApp.exploreRoads')}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <a href={hrefFor({ name: 'route', id: ride.id })} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-accent px-4 font-bold text-accent-foreground hover:bg-accent-hover">
                  <Compass size={18} /> {t('rideApp.hub.quick')}
                </a>
                <WorldStartMap world={world} routeId={ride.id} progress={progress} preview />
                <a href={hrefFor({ name: 'raceNew', tour: tour.id })} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-black/60 px-4 font-bold">
                  <Trophy size={17} /> {t('rideApp.stageRace')}
                </a>
              </div>
              <RideShortcuts route={ride.id} />
            </div>
          </div>
          {tour.highRoad && <HighRoadCard stage={tour.highRoad} world={world} />}
          {classicClimbs.length > 0 && (
            <small className="mx-4 my-2 block text-xs text-text-muted">
              {t('rideApp.classicsProfiles')}{' '}
              <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
              {' · '}
              {tour.world === 'ardennaise'
                ? <a className="underline" href="https://geoportail.wallonie.be/catalogue/a004e570-99d6-4fe5-b83d-49b774409278.html" target="_blank" rel="noreferrer">SPW · MNT 2021–2022</a>
                : <a className="underline" href="https://metadata.vlaanderen.be/srv/api/records/f52b1a13-86bc-4b64-8256-88cc0d1a8735" target="_blank" rel="noreferrer">Digitaal Vlaanderen · DHM II</a>}
            </small>
          )}
          <SignatureStage key={'signature-'+world.def.id} world={world} stage={tour.signatureRide} progress={progress} />
          {!search && <AdventureBook key={world.def.id} world={world} progress={progress} />}
          {climb && <a className="mx-3 mt-3 flex min-h-14 flex-wrap items-center justify-between gap-2 rounded-xl bg-bg-sunken px-4 py-2 text-sm hover:text-accent" href={hrefFor({ name: 'route', id: climb.id })}>
            <span className="text-text-muted">{t('rideApp.hub.climb')}</span><strong>{climb.name} · ↗ {climb.ascentM} m</strong>
          </a>}
          <div className="m-3"><WorldPassport key={world.def.id} world={world} progress={progress} /></div>
          <div className="flex flex-wrap gap-3 px-4 py-3">
            <DurationLimit value={limit} change={setLimit} />
            <label className="flex flex-wrap items-center gap-2 text-sm text-text-muted">{t('rideApp.hub.terrain')}
              <select className={FIELD + ' max-w-44 text-text-main'} value={terrain} onChange={e => setTerrain(e.target.value)}>
                <option value="all">{t('rideApp.library.all')}</option>
                {['Flat', 'Hilly', 'Mountain'].map(type => <option key={type} value={type}>{t('rideApp.raceHub.terrain' + type)}</option>)}
              </select>
            </label>
          </div>
          {!stages.length && !races.length && <p role="status" className="p-4">{t('rideApp.libraryEmpty')}</p>}
          {sections.filter(group => group.stages.length).map(group => <div key={group.title} className="divide-y divide-white/15 px-4 pb-2">
            {group.title && <h4 className="pt-4 pb-2 text-sm font-bold text-accent">{group.title}</h4>}
            {group.title === raceTitle && lengths.length > 1 && (
              <div role="group" aria-label={t('rideApp.stageLength')} className="flex gap-1 py-2" data-testid="world-race-minutes">
                {lengths.map(n => (
                  <button type="button" className="min-h-11 rounded-lg px-3 text-sm font-bold text-text-muted aria-pressed:bg-accent-soft aria-pressed:text-accent"
                    key={n} aria-pressed={minutes === n} onClick={() => setLength(n)}>{n} min</button>
                ))}
              </div>
            )}
            {group.stages.map(stage => (
              <div className="flex items-center gap-2" key={stage.id}>
                <a className="flex min-h-14 min-w-0 flex-1 flex-wrap items-center justify-between gap-2 text-sm font-semibold hover:underline"
                  href={hrefFor({ name: 'route', id: stage.id })}>
                  <span className="min-w-0 break-words">{stage.name}</span>
                  <span className="flex shrink-0 flex-col items-end gap-x-3 text-text-muted tabular-nums sm:flex-row">
                    <span>~{times.get(stage.id) ?? minutes} min</span>
                    {stage.climbGrade !== undefined
                      ? <span>{Math.round(stage.km * 1000)} m · {stage.climbGrade.toFixed(1)}%</span>
                      : <span>{t('rideApp.km', { km: stage.km.toFixed(1) })}</span>}
                    <span className="text-xs sm:min-w-20 sm:text-right sm:text-sm">
                      {stage.peakGrade !== undefined && <>{t('rideApp.classicsPeak', { grade: stage.peakGrade.toFixed(1) })} · </>}
                      ↗ {stage.ascentM} m
                    </span>
                  </span>
                </a>
                <a href={hrefFor({ name: 'raceNew', scenic: stage.id })} title={t('rideApp.scenicRaceOneDay')}
                  aria-label={t('rideApp.scenicRaceOneDay') + ' · ' + stage.name} className="grid size-11 shrink-0 place-items-center rounded-lg text-accent hover:bg-accent-soft">
                  <Trophy size={18} />
                </a>
              </div>
            ))}
          </div>)}
        </div>
      </>}
      <div className="mt-4"><FreeRideLink /></div>
    </section>
  )
}
