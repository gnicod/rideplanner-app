import { FIELD } from '../components/ui/styles'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ArrowLeft, LocateFixed, MapPin, RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ElevationPoint, RouteData } from '../types'
import { TERRAIN_SOURCE } from '../config/constants'
import { browserTileFetcher } from '../lib/dem-elevation'
import { totalGain } from '../lib/elevation-gain'
import { buildFreeRide, type FreeRideFailure } from '../lib/free-ride/free-ride'
import { roadsFetcher } from '../lib/free-ride/roads-source'
import type { FreeRidePath } from '../lib/free-ride/turns'
import { featureLabel, isArea, searchPlaces, type PhotonFeature } from '../services/photon'
import { useRouteStore } from '../store/route-store'
import { registerWorld3dStrings } from '../components/world3d/strings'
import { hrefFor } from './use-hash-route'
import { BACK, BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, CARD_LINK, HINT, PAGE, TAB_TITLE } from './ride-ui'

// The planner's 3D world, unchanged: the free ride hands it a route walked straight on
const World3dView = lazy(() => import('../components/world3d/World3dView'))

/** The last start, so the next free ride is one tap away */
const START_KEY = 'rideplanner:free-ride-start'
const SEARCH_DELAY_MS = 350
const INPUT = FIELD + ' mt-2'

interface Start {
  lng: number
  lat: number
  name: string
}

// Real road starts from tools/shots, with the same graph search as a typed address.
const STARTS: Start[] = [
  { name: 'Bédoin · FR', lat: 44.123994, lng: 5.178051 },
  { name: 'Barcelona · ES', lat: 41.40402, lng: 2.145024 },
  { name: 'Prato allo Stelvio · IT', lat: 46.619189, lng: 10.59239 },
]

type Phase =
  | { kind: 'pick' }
  | { kind: 'finding'; start: Start }
  | { kind: 'ready'; start: Start; data: RouteData; path: FreeRidePath }
  | { kind: 'error'; start: Start; reason: FreeRideFailure }
  | { kind: 'riding'; start: Start; data: RouteData; path: FreeRidePath; points: ElevationPoint[] }

const ERROR_KEY: Record<FreeRideFailure, string> = {
  'no-road': 'rideApp.freeRideErrNoRoad',
  roads: 'rideApp.freeRideErrRoads',
  short: 'rideApp.freeRideErrShort',
  heights: 'rideApp.freeRideErrHeights',
}

function readStart(): Start | null {
  try {
    const v = JSON.parse(localStorage.getItem(START_KEY) ?? 'null') as Start | null
    return v && Number.isFinite(v.lng) && Number.isFinite(v.lat) && typeof v.name === 'string' ? v : null
  } catch {
    return null
  }
}

function writeStart(s: Start): void {
  try {
    localStorage.setItem(START_KEY, JSON.stringify(s))
  } catch {
    // Storage blocked: no "last start" next time
  }
}

/** "Where do you start?": Photon places as the rider types (rate-limited and cached in services/photon) */
function PlaceSearch({ onPick, bias }: { onPick: (s: Start) => void; bias: Start | null }) {
  const { t, i18n } = useTranslation()
  const [q, setQ] = useState('')
  // The answer for the query it was asked for: a shorter or changed query shows nothing stale
  const [answer, setAnswer] = useState<{ q: string; list: PhotonFeature[] } | null>(null)
  const query = q.trim()
  const found = query.length >= 3 && answer?.q === query ? answer.list : null
  useEffect(() => {
    if (query.length < 3) return
    const ctrl = new AbortController()
    const timer = window.setTimeout(() => {
      searchPlaces(query, i18n.language, bias, ctrl.signal)
        .then((list) => setAnswer({ q: query, list: list.filter((f) => !isArea(f)) }))
        .catch(() => { if (!ctrl.signal.aborted) setAnswer({ q: query, list: [] }) })
    }, SEARCH_DELAY_MS)
    return () => {
      window.clearTimeout(timer)
      ctrl.abort()
    }
  }, [query, i18n.language, bias])
  return (
    <div>
      <label className="block text-[15px] font-semibold" htmlFor="free-ride-search">{t('rideApp.freeRideSearch')}</label>
      <input
        id="free-ride-search"
        type="search"
        autoComplete="off"
        className={INPUT}
        placeholder={t('rideApp.freeRideSearchPlaceholder')}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {found && found.length === 0 && <p className="mt-2 text-[14px] text-text-muted">{t('rideApp.freeRideNoResults')}</p>}
      {found && found.length > 0 && (
        <ul className="mt-2 flex flex-col gap-2" data-testid="free-ride-places">
          {found.map((f, i) => {
            const label = featureLabel(f)
            return (
              <li key={`${label}-${i}`}>
                <button
                  type="button"
                  className={`${CARD_LINK} w-full text-left`}
                  onClick={() => onPick({ lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], name: f.properties.name ?? label })}
                >
                  <MapPin size={18} className="shrink-0 text-text-muted" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-[15px]">{label}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** Start from the local road graph. The rider keeps following the road until they choose a turn. */
export default function FreeRideScreen() {
  registerWorld3dStrings()
  const { t } = useTranslation()
  const [phase, setPhase] = useState<Phase>({ kind: 'pick' })
  const [last, setLast] = useState<Start | null>(() => readStart())
  const [locating, setLocating] = useState<'idle' | 'busy' | 'failed'>('idle')
  const ctrl = useRef<AbortController | null>(null)
  useEffect(() => () => ctrl.current?.abort(), [])

  const go = (start: Start) => {
    ctrl.current?.abort()
    const c = new AbortController()
    ctrl.current = c
    writeStart(start)
    setLast(start)
    setPhase({ kind: 'finding', start })
    buildFreeRide(start, {
      // Only fetch the first few kilometres. World3dView extends the walk while riding.
      lengthM: 3000,
      roads: roadsFetcher(),
      dem: browserTileFetcher(TERRAIN_SOURCE.tiles[0]),
      signal: c.signal,
      name: t('rideApp.freeRideName', { name: start.name }),
    })
      .then((r) => {
        if (c.signal.aborted) return
        setPhase(r.ok ? { kind: 'ready', start, data: r.data, path: r.path } : { kind: 'error', start, reason: r.reason })
      })
      .catch(() => { if (!c.signal.aborted) setPhase({ kind: 'error', start, reason: 'roads' }) })
  }

  const locate = () => {
    if (!('geolocation' in navigator)) {
      setLocating('failed')
      return
    }
    setLocating('busy')
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating('idle')
        go({ lng: p.coords.longitude, lat: p.coords.latitude, name: t('rideApp.freeRideHere') })
      },
      () => setLocating('failed'),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    )
  }

  const ride = (start: Start, data: RouteData, path: FreeRidePath) => {
    // As the route screen does: the world reads the surface (and a later save) from the store
    const store = useRouteStore.getState()
    store.loadSavedRoute(data, null)
    setPhase({ kind: 'riding', start, data, path: path.fresh(), points: [...useRouteStore.getState().elevationData] })
  }

  if (phase.kind === 'riding') {
    return (
      <Suspense fallback={<div role="dialog" aria-modal="true" aria-label={t('world3d.title')} aria-busy="true" className="fixed inset-0 z-[60] bg-bg-main" />}>
        <World3dView
          points={phase.points}
          routeName={phase.data.courseName}
          freeRide={phase.path}
          onClose={() => setPhase({ kind: 'ready', start: phase.start, data: phase.data, path: phase.path })}
        />
      </Suspense>
    )
  }

  return (
    <main className={`${PAGE} pb-12`} data-testid="free-ride">
      <a href={hrefFor({ name: 'home' })} className={BACK}>
        <ArrowLeft size={18} aria-hidden="true" />
        {t('rideApp.backHome')}
      </a>
      <h1 className={`${TAB_TITLE} mt-3`}>{t('rideApp.freeRide')}</h1>
      <p className={HINT}>{t('rideApp.freeRideIntro')}</p>

      {phase.kind === 'pick' && (
        <div className="mt-6 flex flex-col gap-5">
          {last && (
            <button type="button" className={`${CARD_LINK} w-full text-left`} onClick={() => go(last)} data-testid="free-ride-last">
              <RotateCcw size={18} className="shrink-0 text-text-muted" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{t('rideApp.freeRideLast', { name: last.name })}</span>
            </button>
          )}
          <PlaceSearch onPick={go} bias={last} />
          <div className="flex flex-wrap gap-2" data-testid="free-ride-starts">
            {STARTS.map((start) => (
              <button key={start.name} type="button" className={BUTTON_SECONDARY} onClick={() => go(start)}>
                <MapPin size={16} className="text-accent" aria-hidden="true" />
                {start.name}
              </button>
            ))}
          </div>
          <div>
            <button type="button" className={BUTTON_SECONDARY} onClick={locate} disabled={locating === 'busy'}>
              <LocateFixed size={18} aria-hidden="true" />
              {locating === 'busy' ? t('rideApp.freeRideLocating') : t('rideApp.freeRideMyLocation')}
            </button>
            {locating === 'failed' && <p role="alert" className="mt-2 text-[14px] text-text-muted">{t('rideApp.freeRideNoLocation')}</p>}
          </div>
        </div>
      )}

      {phase.kind === 'finding' && (
        <div className={`${CARD} mt-6 p-4 text-[15px]`} data-testid="free-ride-finding">
          <p aria-busy="true">{t('rideApp.freeRideFinding', { name: phase.start.name })}</p>
          <button type="button" className={`${BUTTON_SECONDARY} mt-4`} onClick={() => {
            ctrl.current?.abort()
            setPhase({ kind: 'pick' })
          }}>{t('rideApp.freeRideAnother')}</button>
        </div>
      )}

      {phase.kind === 'error' && (
        <div className={`${CARD} mt-6 flex flex-col items-start gap-3 p-4`}>
          <p role="alert" className="text-[15px]">{t(ERROR_KEY[phase.reason])}</p>
          <div className="flex flex-wrap gap-2">
            {(phase.reason === 'roads' || phase.reason === 'heights') && (
              <button type="button" className={BUTTON_SECONDARY} onClick={() => go(phase.start)}>
                <RotateCcw size={18} aria-hidden="true" />
                {t('rideApp.retry')}
              </button>
            )}
            <button type="button" className={BUTTON_SECONDARY} onClick={() => setPhase({ kind: 'pick' })}>{t('rideApp.freeRideAnother')}</button>
          </div>
        </div>
      )}

      {phase.kind === 'ready' && (
        <section className={`${CARD} mt-6 p-4`} data-testid="free-ride-ready" aria-labelledby="free-ride-from">
          <h2 id="free-ride-from" className="text-[17px] font-semibold">{t('rideApp.freeRideFrom', { name: phase.start.name })}</h2>
          <p className="mt-1 text-[15px] tabular-nums" data-testid="free-ride-summary">
            {t('rideApp.freeRideSummary', {
              km: (phase.data.totalDistance / 1000).toFixed(1),
              m: Math.round(totalGain(phase.data.elevationData.map((p) => p.elevation))),
            })}
          </p>
          <p className="mt-2 text-[14px] text-text-muted">{t('rideApp.freeRideStraightNote')}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={BUTTON_PRIMARY} onClick={() => ride(phase.start, phase.data, phase.path)}>{t('rideApp.freeRideGo')}</button>
            <button type="button" className={BUTTON_SECONDARY} onClick={() => setPhase({ kind: 'pick' })}>{t('rideApp.freeRideAnother')}</button>
          </div>
        </section>
      )}
    </main>
  )
}
