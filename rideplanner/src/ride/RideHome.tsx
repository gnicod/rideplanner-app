import './ride-home.css'
import { SectionNav } from './SectionNav'
import { riderPages } from './rider-pages'
import { WorldGallery } from './WorldGallery'
import { NAV_STATE, SEGMENT, SEGMENT_TRACK } from '../components/ui/styles'
import { accountsEnabled } from '../lib/access'
import { useLayoutEffect, useRef, lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Bike, CalendarDays, Dumbbell, Compass, Flag, Earth, UserRound, ChevronRight, LogOut, LogIn, Map as MapIcon, RotateCcw, X, TrendingUp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../hooks/use-auth'
import { apiClient } from '../services/api-client'
import { registerWorld3dStrings } from '../components/world3d/strings'
import { hrefFor, type RideRoute } from './use-hash-route'
import { RacesSection } from './RacesSection'
import { FreeRideLink } from './FreeRideLink'
import { MenuLink } from './MenuLink'
import { AroundCard } from './AroundCard'
import { Today } from './Today'
import { WorkoutLibrary } from './WorkoutLibrary'
import { TrainerLink } from './RideShortcuts'
import { WorldLibrary } from './WorldLibrary'
import { WhatsNewLink, WhatsNewDot } from './RideWhatsNew'
import { useRideWhatsNew } from './use-ride-whats-new'
import { InstallApp } from '../components/ui/InstallApp'
import { PLANNER_ROUTE_ID, readHandoff, takeRideReturn, type HandoffRoute } from '../lib/ride-handoff'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD_LINK, EMPTY, HINT, TAB_PAGE, PAGE_TITLE } from './ride-ui'

/** A saved route as GET /v1/routes lists it (the fields Home shows) */
interface RouteSummary {
  id: string
  name: string
  totalDistance: number
  elevationGain?: number | null
  createdAt: string
}

type ListState = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; routes: RouteSummary[] }

const ROUTES_LIMIT = 100

/** Three grey rows while the routes load: the list keeps its place, nothing jumps */
function LoadingRows({ label }: { label: string }) {
  return (
    <div className="mt-4 flex flex-col gap-2" aria-busy="true">
      <p className="sr-only">{label}</p>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-16 rounded-xl bg-bg-card animate-pulse" aria-hidden="true" />
      ))}
    </div>
  )
}

/** The last route handed over by the planner's "Ride indoors" (not saved, or edited): ride it again */
function FromPlanner() {
  const { t } = useTranslation()
  const [route, setRoute] = useState<HandoffRoute | null>(null)
  useEffect(() => {
    let live = true
    void readHandoff().then((r) => {
      if (live) setRoute(r)
    })
    return () => {
      live = false
    }
  }, [])
  if (!route) return null
  const name = route.name || t('rideApp.plannerRoute')
  return (
    <a
      href={hrefFor({ name: 'route', id: PLANNER_ROUTE_ID })}
      aria-label={t('rideApp.openRoute', { name })}
      className={`${CARD_LINK} mt-4`}
      data-testid="ride-from-planner"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[12px] font-medium text-text-muted">{t('rideApp.fromPlanner')}</span>
        <span className="block truncate text-[16px] font-semibold">{name}</span>
        <span className="mt-0.5 block text-[14px] text-text-muted tabular-nums">
          {t('rideApp.km', { km: (route.totalDistance / 1000).toFixed(1) })}
        </span>
      </span>
      <ChevronRight size={20} className="shrink-0 text-text-muted" aria-hidden="true" />
    </a>
  )
}

const TrainingHistory = lazy(() => import('./TrainingHistory'))
const RideGarage = lazy(() => import('./RideGarage'))
const UcrSection = lazy(() => import('./UcrSection'))
const SeasonSection = lazy(() => import('./SeasonSection'))
const RaceCalendarSection = lazy(() => import('./RaceCalendarSection'))

/** All tabs share a frame, including while Garage loads. */
type HomePage = Extract<RideRoute, { name: 'home' }>['page'] | 'garage'

export function RideHome({ page, syncWaiting }: { page?: HomePage; syncWaiting?: boolean }) {
  registerWorld3dStrings()
  const { t } = useTranslation()
  const menu = useRef<HTMLDialogElement>(null)
  const { hasUnread } = useRideWhatsNew()
  const { isAuthenticated, isLoading, login, logout, user } = useAuth()
  useLayoutEffect(() => {
    menu.current?.close()
    document.querySelector('[data-testid="ride-scroll"]')?.scrollTo(0, 0)
  }, [page])
  const progress = page === 'passport' || page === 'progress' || page === 'activities' || page === 'training' || page === 'recovery' || page === 'performance'
  const rankings = page === 'ucr' || page === 'ucrTeams' || page === 'rivals' || page === 'palmares'
  const racing = page === 'season' || page === 'races' || page === 'raceTours' || page === 'raceCalendar' || rankings
  const training = page === 'train' || page === 'coach' || page === 'workouts' || page === 'goals' || page === 'readiness'
  const personal = page === 'rider' || page === 'profile' || page === 'bike' || page === 'devices' ||
    page === 'settings' || page === 'connections' || page === 'preferences' || page === 'scenery' || page === 'garage'
  const activeTab = racing ? 'races' : training ? 'train' : personal ? undefined : progress ? 'progress'
    : page === 'routes' || page === 'worlds' ? 'ride' : page
  const [list, setList] = useState<ListState>({ kind: 'loading' })

  const fetchList = useCallback(
    () =>
      apiClient
        .listRoutes(1, ROUTES_LIMIT)
        .then((routes) => setList({ kind: 'ready', routes: routes as RouteSummary[] }))
        .catch(() => setList({ kind: 'error' })),
    [],
  )

  useEffect(() => {
    if (page === 'routes' && isAuthenticated) void fetchList()
  }, [page, isAuthenticated, fetchList])

  // On Home the rider stays in the Ride app: a later Close no longer goes back to the planner
  useEffect(() => {
    takeRideReturn()
  }, [])

  const retry = () => {
    setList({ kind: 'loading' })
    void fetchList()
  }

  return (
    <main className={'ride-home ' + TAB_PAGE} data-testid={page === 'garage' ? 'ride-garage' : undefined}>
      <header className="mb-4 flex min-h-16 items-center justify-between gap-2 border-b border-border lg:sticky lg:top-0 lg:z-30 lg:mb-6 lg:min-h-20 lg:bg-bg-main">
        <a href={hrefFor({ name: 'home' })} aria-label={t('rideApp.appName')}
          className="flex min-h-11 min-w-0 items-center gap-3 rounded-xl lg:shrink-0 focus-visible:outline-2 focus-visible:outline-accent">
          <span className="grid size-8 shrink-0 place-items-center text-accent" aria-hidden="true">
            <Bike size={32} />
          </span>
          <span className="font-display text-2xl font-bold leading-tight sm:text-[28px]">
            RidePlanner<span className="sr-only"> Ride</span>
          </span>
          <span className="sr-only">{t('rideApp.tagline')}</span>
        </a>
        <nav aria-label={t('rideApp.appName')} className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-border bg-bg-sunken px-1 pt-1 pb-[max(.25rem,env(safe-area-inset-bottom))] lg:static lg:flex lg:gap-1 lg:border-0 lg:bg-transparent lg:p-0">
          {(
            [
              [undefined, CalendarDays, 'navToday'],
              ['ride', Compass, 'navRide'],
              ['races', Flag, 'navRace'],
              ['train', Dumbbell, 'navTrain'],
              ['progress', TrendingUp, 'navProgress'],
            ] as const
          ).map(([id, Icon, key]) => (
            <a
              key={key}
              href={hrefFor({ name: 'home', page: id })}
              aria-label={t('rideApp.' + key)}
              aria-current={activeTab === id ? 'page' : undefined}
              className={`flex min-h-12 min-w-0 flex-col items-center gap-1 rounded-xl px-0.5 py-1.5 text-center text-[11px] min-[380px]:text-xs font-semibold leading-tight text-balance ${NAV_STATE} lg:flex-row lg:gap-1.5 lg:px-1.5 lg:text-[13px] lg:aria-[current=page]:bg-accent-soft sm:text-sm xl:gap-2 xl:px-2 xl:text-sm`}
            >
              <Icon size={18} className="shrink-0" aria-hidden="true" />
              <span className="sm:hidden">{t('rideApp.shortTabs.' + key)}</span>
              <span className="hidden sm:inline">{t('rideApp.' + key)}</span>
            </a>
          ))}
        </nav>
        <span className="flex shrink-0">
          <TrainerLink />
          <button type="button" aria-haspopup="dialog" aria-label={t('rideApp.navRider')}
            onClick={() => menu.current?.showModal()} aria-current={personal ? 'page' : undefined}
            className="relative grid size-11 place-items-center rounded-full bg-bg-card hover:text-accent aria-[current=page]:text-accent">
            <UserRound size={21} />
            {hasUnread && <WhatsNewDot />}
          </button>
        </span>
      </header>
      {accountsEnabled && !isLoading && (
        <div className="mb-4 flex min-w-0 items-center justify-between gap-3">
          {isAuthenticated ? (
            <>
              <a href="#/profile" className="flex min-w-0 items-center gap-2 text-sm font-medium hover:underline">
                <UserRound size={18} aria-hidden="true" className="shrink-0 text-accent" />
                <span className="truncate">{user?.name || user?.nickname || user?.email || t('toolbar.account')}</span>
              </a>
              <button type="button" onClick={logout} className={BUTTON_SECONDARY + ' shrink-0'}>
                <LogOut size={18} aria-hidden="true" />
                {t('toolbar.logout')}
              </button>
            </>
          ) : (
            <>
              <span className="text-sm text-text-muted">{t('rideApp.guestProgress')}</span>
              <button type="button" onClick={login} className={BUTTON_PRIMARY + ' shrink-0'}>
                <LogIn size={18} aria-hidden="true" />
                {t('rideApp.logIn')}
              </button>
            </>
          )}
        </div>
      )}
      {isAuthenticated && syncWaiting && <p className="col-span-full text-sm text-text-muted" role="status">{t('rideApp.syncWaiting')}</p>}

      <dialog ref={menu} className="m-auto max-h-[90dvh] w-[min(94vw,25rem)] space-y-2 overflow-auto rounded-2xl border border-border bg-bg-main p-4 text-text-main backdrop:bg-black/70"
        aria-label={t('rideApp.navRider')} onClick={event => {
          if ((event.target as Element).closest('a')) menu.current?.close()
        }}>
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold">{t('rideApp.navRider')}</h2>
          <button type="button" className="grid size-11 place-items-center" aria-label={t('rideApp.plan.cancel')} onClick={() => menu.current?.close()}><X size={20} /></button>
        </div>
        {riderPages.filter(([id]) => id !== 'connections' || accountsEnabled).map(([id, label]) =>
          <a key={id} href={hrefFor({ name: 'home', page: id })} className={CARD_LINK} data-testid={id === 'settings' ? 'ride-garage-link' : undefined}>
            <span className="flex-1">{t('rideApp.' + label)}</span><ChevronRight size={18} />
          </a>)}
        <div className="flex items-center gap-2"><WhatsNewLink /><InstallApp placement="ride" /></div>
      </dialog>
      {!page && <Today />}
      {page === 'ride' && <section className="space-y-4">
        <h1 className={PAGE_TITLE}>{t('rideApp.navRide')}</h1>
        <AroundCard />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <MenuLink page="worlds" icon={Earth} label={t('rideApp.navExplore')} />
          <MenuLink page="routes" icon={MapIcon} label={t('rideApp.navRoutes')} />
          <FreeRideLink />
        </div>
        <WorldGallery />
      </section>}
      {(racing || training || progress) && <SectionNav page={rankings ? 'ucr' : page === 'train' ? 'workouts' : page === 'raceTours' ? 'raceCalendar' : page} />}
      {page === 'coach' && <Today calendar />}
      {(page === 'train' || page === 'workouts') && <WorkoutLibrary />}
      {(page === 'goals' || page === 'readiness') && <Today section={page} />}
      {progress && <Suspense fallback={<LoadingRows label={t('rideApp.loading')} />}>
        <TrainingHistory view={page} />
      </Suspense>}
      {(page === 'worlds' || page === 'routes') && <>
        <h1 className={PAGE_TITLE}>{t('rideApp.navRide')}</h1>
        <div className={SEGMENT_TRACK + ' my-4 grid grid-cols-2'} role="group" aria-label={t('rideApp.navRide')}>
          {(['worlds', 'routes'] as const).map(key => (
            <a key={key} href={hrefFor({ name: 'home', page: key })} aria-current={page === key ? 'page' : undefined}
              className={SEGMENT + ' grid place-items-center px-2 text-center text-sm'}>
              {t(key === 'worlds' ? 'rideApp.navExplore' : 'rideApp.navRoutes')}
            </a>
          ))}
        </div>
      </>}
      {page === 'worlds' && <WorldLibrary />}
      {page === 'races' && <RacesSection />}
      {page === 'season' && (
        <Suspense fallback={<LoadingRows label={t('rideApp.loading')} />}>
          <SeasonSection />
        </Suspense>
      )}
      {(page === 'raceCalendar' || page === 'raceTours') && (
        <Suspense fallback={<LoadingRows label={t('rideApp.loading')} />}>
          <RaceCalendarSection key={page} initialFilter={page === 'raceTours' ? 'world' : 'all'} />
        </Suspense>
      )}
      {rankings && (
        <Suspense fallback={<LoadingRows label={t('rideApp.loading')} />}>
          <UcrSection board={page} />
        </Suspense>
      )}
      {personal && page !== 'garage' && <SectionNav page={page === 'bike' ? 'rider' : page === 'preferences' ? 'settings' : page} />}
      {personal && (
        <Suspense fallback={<div aria-busy="true" className="h-40 rounded-xl bg-bg-card" />}>
          <RideGarage key={page} page={page} />
        </Suspense>
      )}
      {page === 'routes' && (
        <section aria-labelledby="ride-routes-title">
          <h2 id="ride-routes-title" className="sr-only">{t('rideApp.navRoutes')}</h2>
          <p className={HINT}>{t('rideApp.routesHint')}</p>
          {isAuthenticated && <div className="mt-4"><FreeRideLink /></div>}
          {isAuthenticated && <FromPlanner />}

          {!accountsEnabled ? <a href="#/worlds" className="block py-4 underline">Explore built-in worlds</a> : isLoading ? (
            <LoadingRows label={t('rideApp.loading')} />
          ) : !isAuthenticated ? (
            <div className={`${EMPTY} mt-4 flex-col`}>
              <p className="text-[15px] text-text-main">{t('rideApp.logInHint')}</p>
              <button type="button" onClick={login} className={BUTTON_PRIMARY}>
                <LogIn size={18} aria-hidden="true" />
                {t('rideApp.logIn')}
              </button>
            </div>
          ) : list.kind === 'loading' ? (
            <LoadingRows label={t('rideApp.loading')} />
          ) : list.kind === 'error' ? (
            <div className={`${EMPTY} mt-4 flex-col border-solid border-danger/60`} role="alert">
              <p className="text-[15px] text-text-main">{t('rideApp.loadError')}</p>
              <button type="button" onClick={retry} className={BUTTON_SECONDARY}>
                <RotateCcw size={18} aria-hidden="true" />
                {t('rideApp.retry')}
              </button>
            </div>
          ) : list.routes.length === 0 ? (
            <div className={`${EMPTY} mt-4`}>
              <MapIcon size={22} className="mt-0.5 shrink-0 text-text-muted" aria-hidden="true" />
              <div className="flex flex-col items-start gap-3">
                <p className="text-[15px] text-text-main">{t('rideApp.noRoutes')}</p>
                <a href="/" className={BUTTON_SECONDARY}>
                  {t('rideApp.backToPlanner')}
                </a>
              </div>
            </div>
          ) : (
            <ul className="mt-4 flex flex-col gap-2" data-testid="ride-routes">
              {list.routes.map((r) => (
                <li key={r.id}>
                  <a
                    href={hrefFor({ name: 'route', id: r.id })}
                    aria-label={t('rideApp.openRoute', { name: r.name })}
                    className={CARD_LINK}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[16px] font-semibold">{r.name}</span>
                      <span className="mt-0.5 block text-[14px] text-text-muted tabular-nums">
                        {t('rideApp.km', { km: (r.totalDistance / 1000).toFixed(1) })}
                        {r.elevationGain != null && ` · ${t('rideApp.gain', { m: Math.round(r.elevationGain) })}`}
                      </span>
                    </span>
                    <ChevronRight size={20} className="shrink-0 text-text-muted" aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  )
}
