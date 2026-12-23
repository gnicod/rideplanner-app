import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Building2, Loader2, LocateFixed, MapPin, Route as RouteIcon, Search, X } from 'lucide-react'
import { useRaceLanding, type RaceLanding } from '../../store/race-landing-store'
import { useRouteStore } from '../../store/route-store'
import { ApiError } from '../../services/api-client'
import { featureLabel, reverseTown, searchPlaces, type PhotonFeature } from '../../services/photon'
import { checkMineStart, planMyVersion, type MineStart } from '../../lib/race-mine-actions'
import { RACE_MINE_EVENT } from './race-mine-event'

/** Photon is fair-use: wait for a pause in typing, and for a word worth searching */
const DEBOUNCE_MS = 400
const MIN_CHARS = 3
const MAX_RESULTS = 5

/**
 * "Make my version" (RL2): opened from the race landing's button. The rider picks a town or
 * their location (permission asked on the tap), then Plan my version routes them to the race
 * line and keeps the race's own line to the finish. No account needed
 */
export function RaceMineSheet() {
  const landing = useRaceLanding()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const onOpen = () => setOpen(true)
    window.addEventListener(RACE_MINE_EVENT, onOpen)
    return () => window.removeEventListener(RACE_MINE_EVENT, onOpen)
  }, [])
  if (!open || !landing) return null
  return <MineForm landing={landing} onClose={() => setOpen(false)} />
}

type Status = 'idle' | 'loading' | 'done' | 'error'
type Located = 'idle' | 'locating' | 'denied' | 'unavailable'
type Picked = { lat: number; lng: number; name: string | null }

function MineForm({ landing, onClose }: { landing: RaceLanding; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const titleId = useId()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<PhotonFeature[]>([])
  const [status, setStatus] = useState<Status>('idle')
  const [located, setLocated] = useState<Located>('idle')
  const [picked, setPicked] = useState<Picked | null>(null)
  const [routing, setRouting] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  // A located start is named by its town only (never a stop or a street); '…' while it is
  // looked up, its coordinates when no town is known
  const [town, setTown] = useState<{ key: string; name: string | null } | 'pending' | null>(null)
  const locatedKey = picked && picked.name === null ? `${picked.lat},${picked.lng}` : null
  useEffect(() => {
    if (!locatedKey || !picked) return
    const controller = new AbortController()
    setTown('pending')
    reverseTown(picked.lat, picked.lng, i18n.language, controller.signal)
      .then((name) => setTown({ key: locatedKey, name }))
      .catch(() => { if (!controller.signal.aborted) setTown({ key: locatedKey, name: null }) })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key holds the point
  }, [locatedKey, i18n.language])
  const townPending = locatedKey !== null && (town === 'pending' || town === null || town.key !== locatedKey)
  const townName = !townPending && town && town !== 'pending' ? town.name : null
  const startName = !picked ? null : picked.name ?? (townPending ? '…' : townName ?? `${picked.lat.toFixed(3)}, ${picked.lng.toFixed(3)}`)

  useEffect(() => { inputRef.current?.focus() }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !routing) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, routing])

  useEffect(() => {
    const q = query.trim()
    if (q.length < MIN_CHARS || picked) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      setStatus('loading')
      // Nearby places first: around the race's finish
      const end = useRouteStore.getState().elevationData.at(-1)
      searchPlaces(q, i18n.language, end ? { lat: end.lat, lng: end.lng } : null, controller.signal)
        .then((f) => { setResults(f.slice(0, MAX_RESULTS)); setStatus('done') })
        .catch(() => { if (!controller.signal.aborted) setStatus('error') })
    }, DEBOUNCE_MS)
    return () => { clearTimeout(timer); controller.abort() }
  }, [query, picked, i18n.language])

  const pickFeature = (f: PhotonFeature) => {
    const [lng, lat] = f.geometry.coordinates
    const name = f.properties.name ?? featureLabel(f)
    setPicked({ lat, lng, name })
    setQuery(name)
    setResults([])
    setFailed(null)
  }

  const locate = () => {
    if (!('geolocation' in navigator)) { setLocated('unavailable'); return }
    setLocated('locating')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocated('idle')
        setPicked({ lat: pos.coords.latitude, lng: pos.coords.longitude, name: null })
        setQuery('')
        setResults([])
        setFailed(null)
      },
      (err) => setLocated(err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    )
  }

  const check = picked ? checkMineStart(picked) : null
  const canPlan = !!picked && check?.kind === 'ok' && !routing && !townPending

  const plan = async () => {
    if (!picked || !startName || townPending || check?.kind !== 'ok') return
    setRouting(true)
    setFailed(null)
    try {
      const start: MineStart = { lat: picked.lat, lng: picked.lng, name: startName }
      const applied = await planMyVersion(landing, start)
      if (applied) onClose()
    } catch (err) {
      setFailed(err instanceof ApiError && err.status === 429 ? t('plan.tooManyRequests') : t('plan.routeUnavailable'))
    } finally {
      setRouting(false)
    }
  }

  const row = 'w-full min-h-11 flex items-start gap-2.5 px-3 py-2.5 text-left text-[13.5px] text-text-main hover:bg-bg-main'

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
      <div className="absolute inset-0 bg-scrim/45" onClick={routing ? undefined : onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="race-mine-sheet"
        className="relative w-full sm:max-w-md max-h-[85dvh] overflow-y-auto bg-bg-card border border-border rounded-t-2xl sm:rounded-xl shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col gap-3"
      >
        <div className="flex items-start gap-2">
          <div className="flex-1 min-w-0">
            <h2 id={titleId} className="font-display text-[19px] font-semibold leading-tight text-text-main">{t('race.mineTitle')}</h2>
            <p className="mt-1 text-[12.5px] leading-snug text-text-muted">{t('race.mineHint')}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={routing}
            aria-label={t('elevation.close')}
            title={t('elevation.close')}
            className="shrink-0 w-11 h-11 -mr-2 -mt-2 rounded-lg flex items-center justify-center text-text-muted hover:text-text-main hover:bg-bg-main disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${titleId}-q`} className="text-label font-medium text-text-muted">{t('race.mineStart')}</label>
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" aria-hidden="true" />
            <input
              ref={inputRef}
              id={`${titleId}-q`}
              type="search"
              data-testid="race-mine-search"
              value={query}
              autoComplete="off"
              onChange={(e) => { setQuery(e.target.value); setPicked(null); setFailed(null); if (e.target.value.trim().length < MIN_CHARS) { setResults([]); setStatus('idle') } }}
              className="w-full h-11 pl-9 pr-3 rounded-control border border-border bg-bg-main text-[14px] text-text-main placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
            {status === 'loading' && !picked && <Loader2 size={15} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-text-muted" aria-hidden="true" />}
          </div>
          {!picked && results.length > 0 && (
            <ul role="listbox" aria-label={t('race.mineStart')} className="rounded-control border border-border overflow-hidden divide-y divide-border">
              {results.map((f, i) => (
                <li key={`${featureLabel(f)}-${i}`} role="option" aria-selected={false}>
                  <button type="button" className={row} onClick={() => pickFeature(f)}>
                    <Building2 size={15} className="mt-0.5 shrink-0 text-text-muted" aria-hidden="true" />
                    <span className="min-w-0">{featureLabel(f)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!picked && status === 'done' && results.length === 0 && query.trim().length >= MIN_CHARS && (
            <p className="text-[12.5px] text-text-muted">{t('start.noResults', { query: query.trim() })}</p>
          )}
          {!picked && status === 'error' && <p className="text-[12.5px] text-text-muted">{t('start.searchError')}</p>}
        </div>

        <button
          type="button"
          onClick={locate}
          disabled={located === 'locating' || routing}
          data-testid="race-mine-locate"
          className="self-start inline-flex items-center gap-2 min-h-11 px-3 rounded-control border border-border text-[13px] font-semibold text-text-main hover:bg-bg-main disabled:opacity-60"
        >
          {located === 'locating' ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <LocateFixed size={15} aria-hidden="true" />}
          {located === 'locating' ? t('start.locating') : t('start.nearMe')}
        </button>
        {located === 'denied' && <p className="text-[12.5px] text-text-muted">{t('start.locationDenied')}</p>}
        {located === 'unavailable' && <p className="text-[12.5px] text-text-muted">{t('start.locationUnavailable')}</p>}

        {picked && check && (
          <p data-testid="race-mine-start" className="flex items-center gap-2 text-[13px] text-text-main">
            <MapPin size={15} className="shrink-0 text-text-muted" aria-hidden="true" />
            <span className="font-semibold truncate">{startName}</span>
            {check.kind !== 'none' && (
              <span className="shrink-0 text-text-muted tabular-nums">· {t('cols.fromRoute', { km: (check.straightM / 1000).toFixed(1) })}</span>
            )}
          </p>
        )}

        {failed && <p role="status" className="text-[12.5px] font-medium text-text-main">{failed}</p>}

        <button
          type="button"
          data-testid="race-mine-go"
          onClick={() => void plan()}
          disabled={!canPlan}
          className="w-full h-12 inline-flex items-center justify-center gap-2 rounded-control bg-ink text-paper text-[14px] font-semibold hover:opacity-90 disabled:opacity-45"
        >
          {routing ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <RouteIcon size={16} aria-hidden="true" />}
          {t('race.mineGo')}
        </button>
        <p className="text-[11.5px] text-text-muted">{t('race.saveHint')}</p>
      </div>
    </div>
  )
}
